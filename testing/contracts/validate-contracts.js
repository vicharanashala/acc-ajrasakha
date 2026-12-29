/**
 * ACC Ajrasakha Layer 2: Cross-Boundary Contract & Schema Gate
 *
 * Validates:
 *   1. Frontend <-> Backend REST Route & Method Parity
 *   2. Auth & RBAC Guard Contracts on Sensitive ACC Endpoints
 *   3. Shared Role & Type Parity (acc-backend <-> acc-frontend)
 *   4. CI / Test Configuration Integrity
 *
 * Outputs:
 *   testing/contracts/reports/contracts-verification-report.md
 *   testing/contracts/reports/contracts-verification-report.html
 *   testing/contracts/reports/contracts-verification-report.json
 */

import fs from 'fs';
import path from 'path';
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
const backendSrc = path.join(rootDir, 'acc-backend', 'src');
const frontendSrc = path.join(rootDir, 'acc-frontend', 'src');
const reportsDir = path.join(__dirname, 'reports');

function walkFiles(dir, matchFn) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== 'build' && entry.name !== 'dist') {
        out.push(...walkFiles(full, matchFn));
      }
    } else if (matchFn(entry.name, full)) {
      out.push(full);
    }
  }
  return out;
}

function normalizePath(p) {
  const cleaned = ('/' + (p || '')).replace(/\/+/g, '/');
  return cleaned.length > 1 ? cleaned.replace(/\/$/, '') : cleaned;
}

function parseBackendRoutes() {
  const controllerFiles = walkFiles(backendSrc, (name) => name.endsWith('Controller.ts'));
  const routes = [];

  for (const file of controllerFiles) {
    const relFile = path.relative(rootDir, file).replace(/\\/g, '/');
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);

    let basePath = '';
    let classAuthorized = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const baseMatch = line.match(/@(?:JsonController|Controller)\(\s*['"]([^'"]*)['"]/);
      if (baseMatch) {
        basePath = baseMatch[1];
        // Check if @Authorized is on the class (within 3 lines before/after controller decorator before `export class`)
        const window = lines.slice(Math.max(0, i - 3), Math.min(lines.length, i + 4)).join('\n');
        if (/@Authorized\(/.test(window) && /export\s+class\s+/.test(window)) {
          classAuthorized = true;
        }
        continue;
      }

      const methodMatch = line.match(/@(Get|Post|Put|Patch|Delete)\(\s*(?:['"]([^'"]*)['"])?\s*\)/);
      if (methodMatch) {
        const httpMethod = methodMatch[1].toUpperCase();
        const subPath = methodMatch[2] || '';
        const fullPath = normalizePath(`${basePath}/${subPath}`);

        // Scan decorator block around this method (until method signature line)
        let authFound = classAuthorized;
        let authRoles = null;
        for (let j = i + 1; j < Math.min(lines.length, i + 12); j++) {
          const next = lines[j];
          const authMatch = next.match(/@Authorized\(\s*(?:\[([^\]]*)\])?\s*\)/);
          if (authMatch) {
            authFound = true;
            if (authMatch[1]) {
              authRoles = authMatch[1]
                .split(',')
                .map((r) => r.trim().replace(/['"]/g, ''))
                .filter(Boolean);
            }
          }
          if (/^\s*(?:async\s+)?[a-zA-Z0-9_]+\s*\(/.test(next)) break;
        }

        routes.push({
          method: httpMethod,
          path: fullPath,
          authorized: authFound,
          roles: authRoles,
          file: relFile,
          line: i + 1,
        });
      }
    }
  }

  return routes;
}

function parseUnionStringType(filePath, typeName) {
  const content = fs.readFileSync(filePath, 'utf8');
  const match = content.match(new RegExp(`export\\s+type\\s+${typeName}\\s*=([\\s\\S]*?);`));
  if (!match) return [];
  return [...match[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
}

function parseFrontendRoles(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const coordMatch = content.match(/export\s+const\s+COORDINATOR_ROLES\s*=\s*\[([\s\S]*?)\]/);
  const coordRoles = coordMatch ? [...coordMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]) : [];
  const allMatch = content.match(/export\s+const\s+USER_ROLES\s*=\s*\[([\s\S]*?)\]/);
  const allRoles = allMatch ? [...allMatch[1].matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]) : [];
  return [...new Set([...allRoles, ...coordRoles])];
}

function runContracts() {
  fs.mkdirSync(reportsDir, { recursive: true });

  const results = {
    timestamp: new Date().toISOString(),
    contractsChecked: 0,
    passed: 0,
    failed: 0,
    categories: {},
    details: [],
  };

  function record(category, name, ok, message) {
    results.contractsChecked++;
    if (ok) results.passed++;
    else results.failed++;

    if (!results.categories[category]) {
      results.categories[category] = { total: 0, passed: 0, failed: 0 };
    }
    results.categories[category].total++;
    if (ok) results.categories[category].passed++;
    else results.categories[category].failed++;

    const badge = ok ? '\x1b[32m[PASS]\x1b[0m' : '\x1b[31m[FAIL]\x1b[0m';
    console.log(`  ${badge} [${category}] ${name} — ${message}`);

    results.details.push({
      category,
      name,
      status: ok ? 'PASS' : 'FAIL',
      message,
    });
  }

  console.log('\n=== ACC Layer 2: Cross-Boundary Contract Gate ===\n');

  const routes = parseBackendRoutes();
  const findRoute = (method, targetPath) =>
    routes.find((r) => r.method === method && r.path === normalizePath(targetPath));

  // 1. Frontend <-> Backend REST Route Parity
  const expectedContracts = [
    // Auth
    { method: 'POST', path: '/auth/login', desc: 'AuthService.login' },
    { method: 'POST', path: '/auth/signup', desc: 'AuthService.signup' },
    { method: 'POST', path: '/auth/refresh', desc: 'AuthService.refreshToken' },
    { method: 'POST', path: '/auth/logout', desc: 'AuthService.logout' },
    { method: 'POST', path: '/auth/verify-email', desc: 'AuthService.verifyEmail' },
    { method: 'POST', path: '/auth/resend-verification', desc: 'AuthService.resendVerification' },
    { method: 'POST', path: '/auth/forgot-password', desc: 'AuthService.forgotPassword' },
    { method: 'POST', path: '/auth/reset-password', desc: 'AuthService.resetPassword' },
    { method: 'PATCH', path: '/auth/change-password', desc: 'AuthService.changePassword' },
    // Users
    { method: 'GET', path: '/users/me', desc: 'UserService.getCurrentUser' },
    { method: 'GET', path: '/users/call-agents', desc: 'UserService.getCallAgents' },
    { method: 'GET', path: '/users/supervisors', desc: 'UserService.getSupervisors' },
    { method: 'GET', path: '/users/team-members', desc: 'UserService.getTeamMembers' },
    { method: 'GET', path: '/users/online-supervisors', desc: 'UserService.getOnlineSupervisors' },
    { method: 'GET', path: '/users/online-agents', desc: 'UserService.getOnlineAgents' },
    { method: 'GET', path: '/users/call-centre-managers', desc: 'UserService.getCallCentreManagers' },
    { method: 'GET', path: '/users/admins', desc: 'UserService.getAllAdmins' },
    { method: 'POST', path: '/users/set-call-agents', desc: 'UserService.setCallAgentStatus' },
    { method: 'POST', path: '/users/set-supervisor', desc: 'UserService.setSupervisorStatus' },
    { method: 'PATCH', path: '/users/:id/daily-target', desc: 'UserService.updateDailyCallTarget' },
    { method: 'POST', path: '/users/set-call-centre-manager', desc: 'UserService.setCallCentreManagerStatus' },
    { method: 'PATCH', path: '/users/call-agents/:id/toggle-active', desc: 'UserService.toggleCallAgentActive' },
    { method: 'POST', path: '/users/:id/unlock-session', desc: 'UserService.unlockUserSession' },
    { method: 'POST', path: '/users/call-agents/toggle-status', desc: 'UserService.toggleAgentStatus' },
    { method: 'POST', path: '/users/call-agents/available', desc: 'UserService.markAgentAsAvailable' },
    { method: 'POST', path: '/users/call-agents/heartbeat', desc: 'UserService.sendHeartbeat' },
    { method: 'PUT', path: '/users', desc: 'UserService.edit' },
    { method: 'GET', path: '/users/list', desc: 'UserService.useGetAllExperts' },
    // ACC Agent
    { method: 'POST', path: '/questions/acc-agent/thread', desc: 'AccAgentService.createThread' },
    { method: 'POST', path: '/questions/acc-agent/extract', desc: 'AccAgentService.extractData' },
    { method: 'POST', path: '/questions/acc-agent/update-state', desc: 'AccAgentService.updateState' },
    { method: 'POST', path: '/questions/acc-agent/resume', desc: 'AccAgentService.resumeAndGetAnswer' },
    // Anara
    { method: 'POST', path: '/anara/draft', desc: 'AnaraService.draft' },
    { method: 'GET', path: '/anara/documents/:documentId/pdf', desc: 'AnaraService.openLibraryPdf' },
    { method: 'POST', path: '/anara/submit-for-review', desc: 'AnaraService.submitForReview' },
    { method: 'GET', path: '/anara/follow-ups', desc: 'AnaraService.getFollowUps' },
    { method: 'PATCH', path: '/anara/follow-ups/:queryId', desc: 'AnaraService.updateFollowUp' },
    // Plivo & Analytics
    { method: 'GET', path: '/plivo/history', desc: 'plivoApi.getHistory' },
    { method: 'GET', path: '/plivo/analytics', desc: 'plivoApi.getAnalytics' },
    { method: 'GET', path: '/plivo/acc-analytics', desc: 'useACCAnalytics' },
    { method: 'GET', path: '/plivo/acc-queries', desc: 'plivoApi.getAccQueries' },
    { method: 'GET', path: '/plivo/agent-alerts', desc: 'PlivoContext SSE alerts' },
    { method: 'GET', path: '/plivo/supervisor/live-stream', desc: 'SupervisorLiveMonitor SSE' },
    { method: 'GET', path: '/plivo/supervisor/live-floor', desc: 'Supervisor live floor' },
    { method: 'GET', path: '/plivo/supervisor/team-analytics', desc: 'Supervisor team analytics' },
    { method: 'POST', path: '/plivo/calls/:callUuid/hangup', desc: 'Call hangup' },
    { method: 'POST', path: '/plivo/calls/:callUuid/add-supervisor', desc: 'Escalate call to supervisor' },
    { method: 'POST', path: '/plivo/calls/:callUuid/route-agent', desc: 'Route call to agent' },
    // Supporting Services
    { method: 'GET', path: '/farmer', desc: 'Farmer list' },
    { method: 'POST', path: '/stt/transcribe', desc: 'Sarvam STT transcribe' },
    { method: 'POST', path: '/translate', desc: 'Translation endpoint' },
    { method: 'GET', path: '/weather/imd', desc: 'WeatherWidget IMD endpoint' },
  ];

  for (const c of expectedContracts) {
    const found = findRoute(c.method, c.path);
    record(
      'Frontend <-> Backend Routes',
      `${c.method} ${c.path}`,
      Boolean(found),
      found ? `Matched ${found.file}:${found.line} (${c.desc})` : `Missing backend handler for ${c.desc}`
    );
  }

  // 2. Auth & RBAC Guard Contracts
  const rbacContracts = [
    { method: 'GET', path: '/plivo/supervisor/live-stream', mustBeAuth: true, mustAllow: ['supervisor', 'admin'] },
    { method: 'GET', path: '/plivo/supervisor/live-floor', mustBeAuth: true, mustAllow: ['supervisor', 'admin'] },
    { method: 'GET', path: '/plivo/supervisor/team-analytics', mustBeAuth: true, mustAllow: ['supervisor', 'admin'] },
    { method: 'POST', path: '/plivo/supervisor/join-call', mustBeAuth: true, mustAllow: ['supervisor', 'admin'] },
    { method: 'POST', path: '/plivo/supervisor/divert-call', mustBeAuth: true, mustAllow: ['supervisor', 'admin'] },
    { method: 'POST', path: '/plivo/calls/:callUuid/hangup', mustBeAuth: true, mustAllow: ['call_agent', 'supervisor', 'admin'] },
    { method: 'POST', path: '/plivo/calls/:callUuid/add-supervisor', mustBeAuth: true, mustAllow: ['call_agent', 'supervisor'] },
    { method: 'POST', path: '/plivo/calls/:callUuid/route-agent', mustBeAuth: true, mustAllow: ['supervisor', 'admin'] },
    { method: 'GET', path: '/plivo/agent-alerts', mustBeAuth: true, mustAllow: ['call_agent', 'supervisor'] },
    { method: 'GET', path: '/users/call-agents', mustBeAuth: true, mustAllow: ['admin', 'supervisor'] },
    { method: 'POST', path: '/users/set-call-agents', mustBeAuth: true, mustAllow: ['admin'] },
    { method: 'GET', path: '/users/list', mustBeAuth: true, mustAllow: ['admin'] },
    { method: 'PATCH', path: '/anara/follow-ups/:queryId', mustBeAuth: true, mustAllow: ['call_agent', 'supervisor'] },
    { method: 'POST', path: '/stt/transcribe', mustBeAuth: true },
    { method: 'GET', path: '/weather/imd', mustBeAuth: true },
    { method: 'PATCH', path: '/auth/change-password', mustBeAuth: true },
  ];

  for (const g of rbacContracts) {
    const found = findRoute(g.method, g.path);
    if (!found) {
      record('Auth & RBAC Guards', `${g.method} ${g.path}`, false, 'Route not found');
      continue;
    }
    const authOk = !g.mustBeAuth || found.authorized;
    const rolesOk = !g.mustAllow || (Array.isArray(found.roles) && g.mustAllow.every((r) => found.roles.includes(r)));
    record(
      'Auth & RBAC Guards',
      `${g.method} ${g.path}`,
      authOk && rolesOk,
      authOk && rolesOk
        ? `Protected (${found.roles ? found.roles.join(', ') : 'any authenticated user'})`
        : `Guard mismatch: authorized=${found.authorized}, roles=${JSON.stringify(found.roles)}`
    );
  }

  // 3. Shared Role & Type Parity (acc-backend <-> acc-frontend)
  const beRolesPath = path.join(backendSrc, 'shared', 'interfaces', 'models.ts');
  const feRolesPath = path.join(frontendSrc, 'lib', 'roles.ts');
  const beRoles = parseUnionStringType(beRolesPath, 'UserRole').sort();
  const feRoles = parseFrontendRoles(feRolesPath).sort();
  const missingInFe = beRoles.filter((r) => !feRoles.includes(r));
  const missingInBe = feRoles.filter((r) => !beRoles.includes(r));

  record(
    'Type & Enum Parity',
    'UserRole (backend <-> frontend)',
    beRoles.length > 0 && missingInFe.length === 0 && missingInBe.length === 0,
    missingInFe.length === 0 && missingInBe.length === 0
      ? `Exact parity across ${beRoles.length} roles: ${beRoles.join(', ')}`
      : `Mismatch — missingInFrontend=[${missingInFe.join(', ')}], missingInBackend=[${missingInBe.join(', ')}]`
  );

  // 4. CI & Test Config Contracts
  for (const app of ['acc-backend', 'acc-frontend']) {
    const pkgPath = path.join(rootDir, app, 'package.json');
    const vitestPath = path.join(rootDir, app, 'vitest.config.ts');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const hasScripts = Boolean(pkg.scripts?.test && pkg.scripts?.['test:ci'] && pkg.scripts?.build);
    record(
      'CI & Config Parity',
      `${app} scripts & vitest.config.ts`,
      hasScripts && fs.existsSync(vitestPath),
      hasScripts && fs.existsSync(vitestPath)
        ? `Verified build, test, test:ci scripts and vitest.config.ts`
        : `Missing required scripts or vitest.config.ts`
    );
  }

  const passRate = Math.round((results.passed / Math.max(1, results.contractsChecked)) * 100);
  const ok = results.failed === 0;

  // Write JSON
  const jsonPath = path.join(reportsDir, 'contracts-verification-report.json');
  fs.writeFileSync(jsonPath, JSON.stringify({ ...results, complianceScore: passRate }, null, 2), 'utf8');

  // Write Markdown
  let md = `# ACC Ajrasakha Layer 2: Cross-Boundary Contract Verification Report\n\n`;
  md += `**Execution Time:** ${results.timestamp}  \n`;
  md += `**Total Contracts Checked:** ${results.contractsChecked}  \n`;
  md += `**Passed:** ${results.passed} | **Failed:** ${results.failed}  \n`;
  md += `**Compliance Score:** ${passRate}%  \n`;
  md += `**Gate Status:** ${ok ? '🟢 PASSED (PR Eligible for Merge)' : '🔴 FAILED (Contract Regressions Detected)'}\n\n`;
  md += `## Category Summary\n\n| Category | Total | Passed | Failed | Rate |\n| :--- | :---: | :---: | :---: | :---: |\n`;
  for (const [cat, stats] of Object.entries(results.categories)) {
    const rate = Math.round((stats.passed / stats.total) * 100);
    md += `| **${cat}** | ${stats.total} | ${stats.passed} | ${stats.failed} | ${stats.failed === 0 ? '🟢 100%' : `🔴 ${rate}%`} |\n`;
  }
  md += `\n## Detailed Results\n\n| Category | Contract | Status | Summary |\n| :--- | :--- | :---: | :--- |\n`;
  for (const d of results.details) {
    md += `| **${d.category}** | \`${d.name}\` | ${d.status === 'PASS' ? '✅ PASS' : '❌ FAIL'} | ${d.message} |\n`;
  }
  const mdPath = path.join(reportsDir, 'contracts-verification-report.md');
  fs.writeFileSync(mdPath, md, 'utf8');

  // Write HTML
  const categoryRows = Object.entries(results.categories).map(([cat, s]) => {
    const pct = Math.round((s.passed / s.total) * 100);
    return [
      `<strong>${escapeHtml(cat)}</strong>`,
      `${s.total}`,
      `${s.passed}`,
      `${s.failed}`,
      renderProgressBar(pct, s.failed === 0),
    ];
  });

  const detailRows = results.details.map((d) => ({
    status: d.status === 'PASS' ? 'pass' : 'fail',
    cells: [
      escapeHtml(d.category),
      `<code>${escapeHtml(d.name)}</code>`,
      renderStatusBadge(d.status, d.status === 'PASS' ? 'pass' : 'fail'),
      escapeHtml(d.message),
    ],
  }));

  const failures = results.details
    .filter((d) => d.status !== 'PASS')
    .map((d) => ({ title: `[${d.category}] ${d.name}`, detail: d.message }));

  const html = renderHtmlReport({
    title: 'ACC Ajrasakha Layer 2: Cross-Boundary Contract Gate',
    layerBadge: 'Layer 2 • Cross-Boundary Contracts & RBAC Gate',
    subtitle: `Generated ${results.timestamp} • ${results.contractsChecked} contracts verified across ${routes.length} backend routes`,
    banner: {
      ok,
      html: ok
        ? `<strong>All ${results.passed} cross-boundary contracts passed</strong> (100% compliance across routes, RBAC guards, roles & configs).`
        : `<strong>${results.failed} contract failure(s)</strong> detected out of ${results.contractsChecked} checks. Resolve before merging.`,
    },
    cards: [
      { label: 'Compliance Score', value: `${passRate}%`, badge: ok ? 'GATE PASSED' : 'GATE FAILED', badgeType: ok ? 'pass' : 'fail' },
      { label: 'Contracts Checked', value: results.contractsChecked, sub: `${routes.length} routes parsed`, badge: 'LAYER 2', badgeType: 'info' },
      { label: 'Passed', value: results.passed, badge: 'PASS', badgeType: 'pass' },
      { label: 'Failed', value: results.failed, badge: results.failed === 0 ? 'ZERO DRIFT' : 'DRIFT DETECTED', badgeType: results.failed === 0 ? 'pass' : 'fail' },
    ],
    failures,
    sections: [
      {
        title: 'Category Score Summary',
        headers: ['Category', 'Total', 'Passed', 'Failed', 'Compliance Rate'],
        rows: categoryRows,
      },
      {
        title: 'Detailed Contract Breakdown',
        meta: `${results.details.length} contract(s)`,
        headers: ['Category', 'Contract', 'Status', 'Summary'],
        rows: detailRows,
        filterable: true,
      },
    ],
  });
  const htmlPath = path.join(reportsDir, 'contracts-verification-report.html');
  fs.writeFileSync(htmlPath, html, 'utf8');

  console.log(`\n[contracts] ${results.passed}/${results.contractsChecked} passed (${passRate}%)`);
  console.log(`[contracts] Reports: ${mdPath} | ${htmlPath}`);
  process.exit(ok ? 0 : 1);
}

runContracts();
