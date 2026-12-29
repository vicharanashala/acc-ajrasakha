# ACC 3-Layer Testing & Jenkins CI Pipeline

This repository uses the same **3-Layer Hybrid Testing Architecture** as `vicharanashala/ajrasakha`, running on the shared cloud Jenkins controller provisioned via `vicharanashala/ajrasakha/testing/jenkins/casc.yaml`.

## Layers

| Layer | Purpose | Runner | Reports |
| :--- | :--- | :--- | :--- |
| **Layer 1** | App-isolated build & Vitest unit suites (`acc-backend`, `acc-frontend`) | `npm run test:layer1` | `acc-backend/reports/` & `acc-frontend/reports/` (JUnit XML, JSON, MD, HTML) |
| **Layer 2** | Cross-boundary contract gate (`acc-frontend ↔ acc-backend` routes, RBAC guards, `UserRole` parity, CI config) | `npm run test:layer2:contracts` | `testing/contracts/reports/` (JSON, MD, HTML) |
| **Layer 3** | E2E synthetic call-centre journey verification (6 phases from auth → Plivo routing → STT/ACC Agent → Anara review → supervisor live floor → analytics/errors) | `npm run test:layer3:synthetic` | `testing/e2e-synthetic/reports/` (JSON, MD, HTML) |

## Running Locally

```bash
# Individual layers
npm run test:layer1:backend
npm run test:layer1:frontend
npm run test:layer1
npm run test:layer2:contracts
npm run test:layer3:synthetic

# Everything
npm run test:all
```

## Shared Cloud Jenkins Integration

The shared Jenkins controller (`vicharanashala/ajrasakha/testing/jenkins/casc.yaml`) provisions:
- `ajrasakha-pr-pipeline` — PRs & pushes in `vicharanashala/ajrasakha` (Layers 1 & 2)
- `ajrasakha-layer3-nightly` — Nightly cron for `vicharanashala/ajrasakha` (Layer 3)
- `acc-ajrasakha-pr-pipeline` — PRs & pushes in `vicharanashala/acc-ajrasakha` (Layers 1 & 2)
- `acc-ajrasakha-layer3-nightly` — Nightly cron for `vicharanashala/acc-ajrasakha` (Layer 3)

### Pipeline Parameters
- `RUN_SCOPE`:
  - `auto` *(default)*: On PRs/feature branches, runs path-filtered **Layer 1** + contract-gated **Layer 2**; on scheduled nightly / `layer3` jobs, runs **Layer 3**; on `main`, runs **Layer 1 + Layer 2**.
  - `all`: Runs Layers 1, 2, and 3.
  - `layer1-only` / `layer2-only` / `layer3-only`: Runs a single layer.
- `STRICT_LAYER2_GATE`: *(default `true`)* Fails the build if any Layer 2 contract check fails.

### Cloud GitHub Webhook Setup
In **both** `vicharanashala/ajrasakha` **and** `vicharanashala/acc-ajrasakha`:
**Settings → Webhooks → Add webhook**
- **Payload URL:** `https://<jenkins-domain>/github-webhook/`
- **Content type:** `application/json`
- **Events:** **Pull requests** and **Pushes**

### Jenkins Reports
After each build:
- **Test Result (JUnit):** `acc-backend/reports/junit.xml`, `acc-frontend/reports/junit.xml`
- **HTML Dashboards (Left Sidebar):**
  - *L1 ACC Backend Report*
  - *L1 ACC Frontend Report*
  - *L2 Cross-Boundary Contracts Report*
  - *L3 E2E Synthetic Journey Report*
- **Build Artifacts:** All XML, JSON, Markdown, HTML, and build log outputs.
