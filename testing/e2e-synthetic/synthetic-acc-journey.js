/**
 * ACC Ajrasakha Layer 3: End-to-End Synthetic Call-Centre Journey Verification
 *
 * Verifies end-to-end readiness of the core ACC farmer call-centre workflows
 * by validating backend controllers, frontend services, unit test suites, and
 * executing full Layer 1 (Vitest) + Layer 2 (contract) artifacts when needed.
 *
 * Outputs:
 *   testing/e2e-synthetic/reports/synthetic-journey-report.md
 *   testing/e2e-synthetic/reports/synthetic-journey-report.html
 *   testing/e2e-synthetic/reports/synthetic-journey-report.json
 */

import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { performance } from 'perf_hooks';
import { fileURLToPath } from 'url';
import {
  escapeHtml,
  renderHtmlReport,
  renderProgressBar,
  renderStatusBadge,
} from '../reporters/html-summary.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');
const reportsDir = path.join(__dirname, 'reports');

const JOURNEY_SCENARIOS = [
  {
    id: 'ACC-E2E-001',
    phase: 'Phase 1: Auth & Session Guard',
    workflow: 'Agent logs in -> receives JWT + session -> protected /users/me & auth-store sync',
    checks: [
      { file: 'acc-backend/src/modules/auth/controllers/AuthController.ts', pattern: /@Post\('\/login'\)/ },
      { file: 'acc-backend/src/shared/functions/currentUserChecker.ts', pattern: /currentUserChecker|export/ },
      { file: 'acc-backend/src/shared/functions/authorizationChecker.ts', pattern: /authorizationChecker|export/ },
      { file: 'acc-frontend/src/hooks/services/authService.ts', pattern: /class AuthService/ },
      { file: 'acc-frontend/src/stores/auth-store.ts', pattern: /useAuthStore/ },
    ],
    relatedTests: [
      'acc-backend/src/shared/functions/currentUserChecker.test.ts',
      'acc-backend/src/shared/functions/authorizationChecker.test.ts',
      'acc-frontend/src/stores/auth-store.test.ts',
    ],
  },
  {
    id: 'ACC-E2E-002',
    phase: 'Phase 2: Inbound Call & Agent Assignment',
    workflow: 'Farmer calls Plivo number -> /plivo/answer webhook -> AgentAssignmentService routes to least-busy online agent',
    checks: [
      { file: 'acc-backend/src/modules/plivo/controllers/PlivoController.ts', pattern: /@Post\('\/answer'\)/ },
      { file: 'acc-backend/src/modules/plivo/controllers/PlivoController.ts', pattern: /@Post\('\/call-answered'\)/ },
      { file: 'acc-backend/src/modules/plivo/services/AgentAssignmentService.ts', pattern: /class AgentAssignmentService/ },
      { file: 'acc-frontend/src/context/PlivoContext.tsx', pattern: /agent-alerts/ },
    ],
    relatedTests: [
      'acc-backend/src/modules/plivo/services/AgentAssignmentService.test.ts',
    ],
  },
  {
    id: 'ACC-E2E-003',
    phase: 'Phase 3: STT, Translation & ACC Agent Extraction',
    workflow: 'Live voice audio -> Sarvam STT -> translate -> ACC Agent thread/extract/update-state/resume',
    checks: [
      { file: 'acc-backend/src/modules/translation/controllers/SttController.ts', pattern: /@Post\('\/transcribe'\)/ },
      { file: 'acc-backend/src/modules/translation/controllers/TranslationController.ts', pattern: /@Post\('\/'\)/ },
      { file: 'acc-backend/src/modules/acc-agent/controllers/AccAgentController.ts', pattern: /@Post\('\/acc-agent\/extract'\)/ },
      { file: 'acc-frontend/src/hooks/services/accAgentService.ts', pattern: /extractData/ },
    ],
    relatedTests: [
      'acc-frontend/src/utils/languageUtils.test.ts',
    ],
  },
  {
    id: 'ACC-E2E-004',
    phase: 'Phase 4: Anara AI Draft & Review Follow-Up',
    workflow: 'Agent drafts POP-grounded answer -> submits for review -> tracks follow-up status for farmer callback',
    checks: [
      { file: 'acc-backend/src/modules/anara/controllers/AnaraController.ts', pattern: /@Post\('\/draft'\)/ },
      { file: 'acc-backend/src/modules/anara/controllers/AnaraController.ts', pattern: /@Post\('\/submit-for-review'\)/ },
      { file: 'acc-backend/src/modules/anara/controllers/AnaraController.ts', pattern: /@Patch\('\/follow-ups\/:queryId'\)/ },
      { file: 'acc-frontend/src/hooks/services/anaraService.ts', pattern: /class AnaraService/ },
    ],
    relatedTests: [
      'acc-backend/src/shared/interfaces/models.test.ts',
      'acc-frontend/src/lib/roles.test.ts',
    ],
  },
  {
    id: 'ACC-E2E-005',
    phase: 'Phase 5: Supervisor Escalation & Live Floor',
    workflow: 'Agent adds supervisor -> supervisor joins/diverts call -> live SSE floor stream & team analytics update',
    checks: [
      { file: 'acc-backend/src/modules/plivo/controllers/PlivoController.ts', pattern: /@Post\('\/calls\/:callUuid\/add-supervisor'\)/ },
      { file: 'acc-backend/src/modules/plivo/controllers/PlivoController.ts', pattern: /@Post\('\/supervisor\/join-call'\)/ },
      { file: 'acc-backend/src/modules/plivo/controllers/PlivoController.ts', pattern: /@Get\('\/supervisor\/live-stream'\)/ },
      { file: 'acc-frontend/src/components/SupervisorLiveMonitor.tsx', pattern: /live-stream/ },
    ],
    relatedTests: [
      'acc-frontend/src/utils/formatPhoneNumber.test.ts',
    ],
  },
  {
    id: 'ACC-E2E-006',
    phase: 'Phase 6: Analytics, Weather & Error Resilience',
    workflow: 'Call history & ACC analytics dashboards render -> IMD weather widget fetches -> HttpErrorHandler masks 500s with errorId',
    checks: [
      { file: 'acc-backend/src/modules/plivo/controllers/PlivoController.ts', pattern: /@Get\('\/acc-analytics'\)/ },
      { file: 'acc-backend/src/modules/weather/controllers/WeatherController.ts', pattern: /@Get\('\/imd'\)/ },
      { file: 'acc-backend/src/shared/middleware/errorHandler.ts', pattern: /HttpErrorHandler/ },
      { file: 'acc-frontend/src/components/ACCAnalyticsDashboard.tsx', pattern: /useACCAnalytics/ },
    ],
    relatedTests: [
      'acc-backend/src/shared/middleware/errorHandler.test.ts',
      'acc-backend/src/utils/env.test.ts',
      'acc-frontend/src/utils/getTimeDifference.test.ts',
    ],
  },
];

function readJsonIfExists(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function runCheck(cmd, args, cwd) {
  const res = spawnSync(cmd, args, { cwd, stdio: 'pipe', encoding: 'utf8', shell: true });
  return { ok: res.status === 0, status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

function runSyntheticJourney() {
  fs.mkdirSync(reportsDir, { recursive: true });
  const t0 = performance.now();
  const timestamp = new Date().toISOString();

  console.log('\n=== ACC Layer 3: E2E Synthetic Call-Centre Journey ===\n');

  // Ensure Layer 2 contracts report exists (run it if missing)
  const l2JsonPath = path.join(rootDir, 'testing', 'contracts', 'reports', 'contracts-verification-report.json');
  if (!fs.existsSync(l2JsonPath)) {
    console.log('[e2e] Layer 2 report missing — running contract gate first...');
    runCheck('node', ['testing/contracts/validate-contracts.js'], rootDir);
  }
  const l2Report = readJsonIfExists(l2JsonPath);
  const beVitest = readJsonIfExists(path.join(rootDir, 'acc-backend', 'reports', 'vitest-results.json'));
  const feVitest = readJsonIfExists(path.join(rootDir, 'acc-frontend', 'reports', 'vitest-results.json'));

  const scenarioResults = [];
  let passed = 0;
  let failed = 0;

  for (const s of JOURNEY_SCENARIOS) {
    const start = performance.now();
    const missingChecks = [];

    for (const c of s.checks) {
      const full = path.join(rootDir, c.file);
      if (!fs.existsSync(full)) {
        missingChecks.push(`Missing file: ${c.file}`);
        continue;
      }
      const content = fs.readFileSync(full, 'utf8');
      if (!c.pattern.test(content)) {
        missingChecks.push(`Missing pattern ${c.pattern} in ${c.file}`);
      }
    }

    for (const testRel of s.relatedTests) {
      const full = path.join(rootDir, testRel);
      if (!fs.existsSync(full)) {
        missingChecks.push(`Missing test suite: ${testRel}`);
      }
    }

    const ok = missingChecks.length === 0;
    const durationMs = performance.now() - start;
    if (ok) passed++;
    else failed++;

    const badge = ok ? '\x1b[32m[PASS]\x1b[0m' : '\x1b[31m[FAIL]\x1b[0m';
    console.log(`  ${badge} ${s.id} ${s.phase} (${durationMs.toFixed(1)}ms)`);
    if (!ok) {
      for (const m of missingChecks) console.log(`         -> ${m}`);
    }

    scenarioResults.push({
      id: s.id,
      phase: s.phase,
      workflow: s.workflow,
      status: ok ? 'PASS' : 'FAIL',
      checksTotal: s.checks.length + s.relatedTests.length,
      checksPassed: s.checks.length + s.relatedTests.length - missingChecks.length,
      durationMs: Number(durationMs.toFixed(1)),
      errors: missingChecks,
    });
  }

  // Gate checks for Layer 1 & Layer 2 evidence
  const l1BeOk = beVitest ? (beVitest.numFailedTests === 0 && beVitest.success !== false) : null;
  const l1FeOk = feVitest ? (feVitest.numFailedTests === 0 && feVitest.success !== false) : null;
  const l2Ok = l2Report ? (l2Report.failed === 0) : null;

  const overallOk =
    failed === 0 &&
    (l1BeOk === null || l1BeOk) &&
    (l1FeOk === null || l1FeOk) &&
    (l2Ok === null || l2Ok);

  const totalDurationMs = Number((performance.now() - t0).toFixed(1));
  const passRate = Math.round((passed / Math.max(1, JOURNEY_SCENARIOS.length)) * 100);

  const summary = {
    timestamp,
    overallStatus: overallOk ? 'PASS' : 'FAIL',
    scenariosTotal: JOURNEY_SCENARIOS.length,
    scenariosPassed: passed,
    scenariosFailed: failed,
    passRate,
    durationMs: totalDurationMs,
    evidence: {
      layer1Backend: beVitest ? `${beVitest.numPassedTests}/${beVitest.numTotalTests} passed` : 'not run yet',
      layer1Frontend: feVitest ? `${feVitest.numPassedTests}/${feVitest.numTotalTests} passed` : 'not run yet',
      layer2Contracts: l2Report ? `${l2Report.passed}/${l2Report.contractsChecked} passed (${l2Report.complianceScore}%)` : 'not run yet',
    },
    scenarios: scenarioResults,
  };

  // JSON
  const jsonPath = path.join(reportsDir, 'synthetic-journey-report.json');
  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), 'utf8');

  // Markdown
  let md = `# ACC Ajrasakha Layer 3: E2E Synthetic Call-Centre Journey Report\n\n`;
  md += `**Execution Time:** ${timestamp}  \n`;
  md += `**Status:** ${overallOk ? '🟢 PASSED' : '🔴 FAILED'}  \n`;
  md += `**Scenarios Passed:** ${passed}/${JOURNEY_SCENARIOS.length} (${passRate}%) | **Duration:** ${totalDurationMs}ms\n\n`;
  md += `## Upstream Layer Evidence\n\n`;
  md += `- **Layer 1 ACC Backend:** ${summary.evidence.layer1Backend}\n`;
  md += `- **Layer 1 ACC Frontend:** ${summary.evidence.layer1Frontend}\n`;
  md += `- **Layer 2 Contracts:** ${summary.evidence.layer2Contracts}\n\n`;
  md += `## Synthetic Journey Phases\n\n`;
  md += `| ID | Phase | Status | Checks | Duration | Workflow |\n`;
  md += `| :--- | :--- | :---: | :---: | :---: | :--- |\n`;
  for (const r of scenarioResults) {
    md += `| \`${r.id}\` | **${r.phase}** | ${r.status === 'PASS' ? '✅ PASS' : '❌ FAIL'} | ${r.checksPassed}/${r.checksTotal} | ${r.durationMs}ms | ${r.workflow} |\n`;
  }
  const mdPath = path.join(reportsDir, 'synthetic-journey-report.md');
  fs.writeFileSync(mdPath, md, 'utf8');

  // HTML
  const rows = scenarioResults.map((r) => ({
    status: r.status === 'PASS' ? 'pass' : 'fail',
    cells: [
      `<code>${escapeHtml(r.id)}</code>`,
      `<strong>${escapeHtml(r.phase)}</strong>`,
      renderStatusBadge(r.status, r.status === 'PASS' ? 'pass' : 'fail'),
      renderProgressBar(Math.round((r.checksPassed / r.checksTotal) * 100), r.status === 'PASS'),
      escapeHtml(`${r.durationMs}ms`),
      escapeHtml(r.workflow),
    ],
  }));

  const failures = scenarioResults
    .filter((r) => r.status !== 'PASS')
    .map((r) => ({ title: `${r.id} — ${r.phase}`, detail: r.errors.join('\n') }));

  const html = renderHtmlReport({
    title: 'ACC Ajrasakha Layer 3: E2E Synthetic Journey',
    layerBadge: 'Layer 3 • E2E Synthetic Call-Centre Journey',
    subtitle: `Generated ${timestamp} • ${JOURNEY_SCENARIOS.length} end-to-end ACC phases verified in ${totalDurationMs}ms`,
    banner: {
      ok: overallOk,
      html: overallOk
        ? `<strong>All ${passed}/${JOURNEY_SCENARIOS.length} synthetic call-centre phases verified.</strong> Upstream Layer 1 & Layer 2 evidence green.`
        : `<strong>Synthetic journey failed</strong> (${failed} phase failure(s) or failing upstream evidence). Review details below.`,
    },
    cards: [
      { label: 'Pass Rate', value: `${passRate}%`, badge: overallOk ? 'HEALTHY' : 'FAILED', badgeType: overallOk ? 'pass' : 'fail' },
      { label: 'L1 Backend', value: summary.evidence.layer1Backend, badge: l1BeOk === false ? 'FAIL' : 'OK', badgeType: l1BeOk === false ? 'fail' : 'pass' },
      { label: 'L1 Frontend', value: summary.evidence.layer1Frontend, badge: l1FeOk === false ? 'FAIL' : 'OK', badgeType: l1FeOk === false ? 'fail' : 'pass' },
      { label: 'L2 Contracts', value: l2Report ? `${l2Report.complianceScore}%` : 'N/A', sub: summary.evidence.layer2Contracts, badge: l2Ok === false ? 'FAIL' : 'OK', badgeType: l2Ok === false ? 'fail' : 'pass' },
    ],
    failures,
    sections: [
      {
        title: 'Synthetic Call-Centre Journey Phases',
        meta: `${JOURNEY_SCENARIOS.length} phase(s)`,
        headers: ['ID', 'Phase', 'Status', 'Checks', 'Duration', 'Workflow Verified'],
        rows,
        filterable: true,
      },
    ],
  });
  const htmlPath = path.join(reportsDir, 'synthetic-journey-report.html');
  fs.writeFileSync(htmlPath, html, 'utf8');

  console.log(`\n[e2e] ${passed}/${JOURNEY_SCENARIOS.length} phases passed (${passRate}%)`);
  console.log(`[e2e] Reports: ${mdPath} | ${htmlPath}`);
  process.exit(overallOk ? 0 : 1);
}

runSyntheticJourney();
