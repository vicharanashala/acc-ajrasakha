/**
 * Formats Vitest JSON output for acc-backend or acc-frontend into structured
 * Markdown and HTML verification reports suitable for Jenkins publishHTML.
 *
 * Usage:
 *   node testing/reporters/format-acc-report.js backend
 *   node testing/reporters/format-acc-report.js frontend
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  escapeHtml,
  renderHtmlReport,
  renderProgressBar,
  renderStatusBadge,
} from './html-summary.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '../..');

const TARGETS = {
  backend: {
    dir: path.join(rootDir, 'acc-backend'),
    title: 'ACC Backend — Layer 1 Verification Report',
    layerBadge: 'Layer 1 • ACC Backend (Node / TypeScript / Vitest)',
    mdFile: 'acc-backend-verification-report.md',
    htmlFile: 'acc-backend-verification-report.html',
  },
  frontend: {
    dir: path.join(rootDir, 'acc-frontend'),
    title: 'ACC Frontend — Layer 1 Verification Report',
    layerBadge: 'Layer 1 • ACC Frontend (React / Vite / Vitest)',
    mdFile: 'acc-frontend-verification-report.md',
    htmlFile: 'acc-frontend-verification-report.html',
  },
};

function formatDuration(ms) {
  if (typeof ms !== 'number' || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${ms.toFixed(0)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export function generateAccReport(targetKey) {
  const cfg = TARGETS[targetKey];
  if (!cfg) {
    throw new Error(`Unknown target "${targetKey}". Expected "backend" or "frontend".`);
  }

  const reportsDir = path.join(cfg.dir, 'reports');
  const jsonPath = path.join(reportsDir, 'vitest-results.json');
  if (!fs.existsSync(jsonPath)) {
    throw new Error(`Vitest JSON report not found at ${jsonPath}. Run "pnpm run test:ci" first.`);
  }

  const data = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const suites = data.testResults || [];
  const totalTests = data.numTotalTests ?? 0;
  const passedTests = data.numPassedTests ?? 0;
  const failedTests = data.numFailedTests ?? 0;
  const pendingTests = data.numPendingTests ?? 0;
  const totalSuites = data.numTotalTestSuites ?? suites.length;
  const passRate = totalTests > 0 ? Math.round((passedTests / totalTests) * 100) : 0;
  const totalDurationMs = suites.reduce(
    (sum, s) => sum + ((s.endTime ?? 0) - (s.startTime ?? 0)),
    0
  );
  const ok = failedTests === 0 && data.success !== false;
  const timestamp = new Date().toISOString();

  const failures = [];
  const assertionRows = [];
  const suiteRows = [];

  for (const suite of suites) {
    const relName = path.relative(cfg.dir, suite.name || 'unknown').replace(/\\/g, '/');
    const assertions = suite.assertionResults || [];
    const sPassed = assertions.filter((a) => a.status === 'passed').length;
    const sFailed = assertions.filter((a) => a.status === 'failed').length;
    const sPct = assertions.length > 0 ? Math.round((sPassed / assertions.length) * 100) : 100;
    const sDur = (suite.endTime ?? 0) - (suite.startTime ?? 0);

    suiteRows.push({
      status: sFailed === 0 ? 'pass' : 'fail',
      cells: [
        `<code>${escapeHtml(relName)}</code>`,
        renderStatusBadge(sFailed === 0 ? 'PASS' : 'FAIL', sFailed === 0 ? 'pass' : 'fail'),
        `${sPassed}/${assertions.length}`,
        renderProgressBar(sPct, sFailed === 0),
        escapeHtml(formatDuration(sDur)),
      ],
    });

    for (const a of assertions) {
      const aOk = a.status === 'passed';
      assertionRows.push({
        status: aOk ? 'pass' : 'fail',
        cells: [
          `<code>${escapeHtml(relName)}</code>`,
          escapeHtml((a.ancestorTitles || []).join(' › ') || '—'),
          escapeHtml(a.title || ''),
          renderStatusBadge(a.status.toUpperCase(), aOk ? 'pass' : a.status === 'pending' ? 'warn' : 'fail'),
          escapeHtml(formatDuration(a.duration)),
        ],
      });

      if (!aOk && a.status === 'failed') {
        failures.push({
          title: `${relName} — ${a.fullName || a.title}`,
          detail: (a.failureMessages || []).join('\n\n') || 'Test assertion failed.',
        });
      }
    }
  }

  fs.mkdirSync(reportsDir, { recursive: true });

  // Markdown report
  let md = `# ${cfg.title}\n\n`;
  md += `**Execution Time:** ${timestamp}  \n`;
  md += `**Status:** ${ok ? '🟢 PASSED' : '🔴 FAILED'}  \n`;
  md += `**Test Suites:** ${totalSuites} | **Total Tests:** ${totalTests} | **Passed:** ${passedTests} | **Failed:** ${failedTests} | **Skipped:** ${pendingTests}  \n`;
  md += `**Pass Rate:** ${passRate}% | **Duration:** ${formatDuration(totalDurationMs)}\n\n`;
  md += `## Suite Summary\n\n`;
  md += `| Suite | Status | Passed | Pass Rate | Duration |\n`;
  md += `| :--- | :---: | :---: | :---: | :---: |\n`;
  for (const suite of suites) {
    const relName = path.relative(cfg.dir, suite.name || 'unknown').replace(/\\/g, '/');
    const assertions = suite.assertionResults || [];
    const sPassed = assertions.filter((a) => a.status === 'passed').length;
    const sFailed = assertions.filter((a) => a.status === 'failed').length;
    const sPct = assertions.length > 0 ? Math.round((sPassed / assertions.length) * 100) : 100;
    const sDur = (suite.endTime ?? 0) - (suite.startTime ?? 0);
    md += `| \`${relName}\` | ${sFailed === 0 ? '✅ PASS' : '❌ FAIL'} | ${sPassed}/${assertions.length} | ${sPct}% | ${formatDuration(sDur)} |\n`;
  }
  if (failures.length > 0) {
    md += `\n## Failures\n\n`;
    for (const f of failures) {
      md += `### ${f.title}\n\`\`\`\n${f.detail}\n\`\`\`\n\n`;
    }
  }
  const mdPath = path.join(reportsDir, cfg.mdFile);
  fs.writeFileSync(mdPath, md, 'utf8');

  // HTML report
  const html = renderHtmlReport({
    title: cfg.title,
    layerBadge: cfg.layerBadge,
    subtitle: `Generated ${timestamp} • Source: ${targetKey === 'backend' ? 'acc-backend/reports/vitest-results.json' : 'acc-frontend/reports/vitest-results.json'}`,
    banner: {
      ok,
      html: ok
        ? `<strong>All ${passedTests} unit tests passed</strong> across ${suites.length} suite(s) in ${formatDuration(totalDurationMs)}.`
        : `<strong>${failedTests} test failure(s)</strong> detected out of ${totalTests} tests. Review details below.`,
    },
    cards: [
      { label: 'Pass Rate', value: `${passRate}%`, badge: ok ? 'HEALTHY' : 'ACTION NEEDED', badgeType: ok ? 'pass' : 'fail' },
      { label: 'Passed Tests', value: passedTests, sub: `of ${totalTests} total`, badge: 'PASS', badgeType: 'pass' },
      { label: 'Failed Tests', value: failedTests, sub: `${pendingTests} skipped`, badge: failedTests === 0 ? 'ZERO DEFECTS' : 'FAILED', badgeType: failedTests === 0 ? 'pass' : 'fail' },
      { label: 'Suites Executed', value: suites.length, sub: `Duration: ${formatDuration(totalDurationMs)}`, badge: 'VITEST', badgeType: 'info' },
    ],
    failures,
    sections: [
      {
        title: 'Test Suite Breakdown',
        meta: `${suites.length} file(s)`,
        headers: ['Suite File', 'Status', 'Passed', 'Pass Rate', 'Duration'],
        rows: suiteRows,
      },
      {
        title: 'Assertion Details',
        meta: `${assertionRows.length} assertion(s)`,
        headers: ['Suite', 'Group', 'Test Case', 'Status', 'Duration'],
        rows: assertionRows,
        filterable: true,
      },
    ],
  });
  const htmlPath = path.join(reportsDir, cfg.htmlFile);
  fs.writeFileSync(htmlPath, html, 'utf8');

  console.log(`[format-acc-report:${targetKey}] Wrote ${mdPath}`);
  console.log(`[format-acc-report:${targetKey}] Wrote ${htmlPath}`);
  return ok ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = process.argv[2];
  if (!target) {
    console.error('Usage: node testing/reporters/format-acc-report.js <backend|frontend>');
    process.exit(1);
  }
  const code = generateAccReport(target);
  process.exit(code);
}
