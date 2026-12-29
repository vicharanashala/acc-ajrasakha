pipeline {
  agent any

  options {
    ansiColor('xterm')
    timestamps()
    disableConcurrentBuilds()
    timeout(time: 30, unit: 'MINUTES')
    buildDiscarder(logRotator(numToKeepStr: '20', artifactNumToKeepStr: '10'))
  }

  parameters {
    choice(
      name: 'RUN_SCOPE',
      choices: ['auto', 'all', 'layer1-only', 'layer2-only', 'layer3-only'],
      description: 'auto: PR/branch path-filtered Layer 1 + contract-gated Layer 2, scheduled-only Layer 3; all: run every layer'
    )
    booleanParam(
      name: 'STRICT_LAYER2_GATE',
      defaultValue: true,
      description: 'Fail the pipeline if Layer 2 cross-boundary contract checks report any failure'
    )
  }

  environment {
    CI = 'true'
    NODE_ENV = 'test'
  }

  stages {
    stage('Prepare & Scope Detection') {
      steps {
        script {
          def isPR = (env.CHANGE_ID != null && env.CHANGE_ID.trim() != '')
          def targetBranch = (env.CHANGE_TARGET ?: 'main').trim()

          env.CHANGED_FILES = sh(
            script: """
              TARGET_BRANCH='${targetBranch}'
              git fetch --no-tags origin "+refs/heads/\${TARGET_BRANCH}:refs/remotes/origin/\${TARGET_BRANCH}" >/dev/null 2>&1 || true
              if [ -f "\$(git rev-parse --git-dir)/shallow" ]; then
                git fetch --unshallow >/dev/null 2>&1 || git fetch --deepen=100 >/dev/null 2>&1 || true
              fi
              if git rev-parse --verify "origin/\${TARGET_BRANCH}" >/dev/null 2>&1; then
                git diff --name-only "origin/\${TARGET_BRANCH}...HEAD" 2>/dev/null || git diff --name-only "origin/\${TARGET_BRANCH}..HEAD" 2>/dev/null || echo "__ALL__"
              else
                git diff --name-only HEAD~1..HEAD 2>/dev/null || echo "__ALL__"
              fi
            """,
            returnStdout: true
          ).trim()

          def isNightly = currentBuild.getBuildCauses('hudson.triggers.TimerTrigger$TimerTriggerCause').size() > 0
          def isLayer3Job = (env.JOB_NAME?.contains('layer3') ?: false)
          def isScheduledE2E = (isNightly || isLayer3Job)
          def isMain = (env.BRANCH_NAME == 'main' || env.GIT_BRANCH == 'main' || env.GIT_BRANCH?.endsWith('/main'))
          def forceAll = (params.RUN_SCOPE == 'all' || (!isPR && isMain) || env.CHANGED_FILES == '__ALL__' || env.CHANGED_FILES == '')

          def changedLines = env.CHANGED_FILES.split(/\r?\n/).collect { it.trim() }.findAll { it }
          def hasChangedPrefix = { List<String> prefixes ->
            changedLines.any { file -> prefixes.any { prefix -> file == prefix || file.startsWith(prefix) } }
          }

          env.RUN_L1_BACKEND = (forceAll || hasChangedPrefix(['acc-backend/', 'testing/reporters/', 'package.json', 'Jenkinsfile'])).toString()
          env.RUN_L1_FRONTEND = (forceAll || hasChangedPrefix(['acc-frontend/', 'testing/reporters/', 'package.json', 'Jenkinsfile'])).toString()

          def anyLayer1App = (env.RUN_L1_BACKEND == 'true' || env.RUN_L1_FRONTEND == 'true')
          def interconnectedChanged = (
            forceAll ||
            hasChangedPrefix([
              'acc-backend/',
              'acc-frontend/',
              'testing/contracts/',
              'package.json',
              'Jenkinsfile'
            ])
          )

          if (params.RUN_SCOPE == 'all') {
            env.RUN_LAYER1 = 'true'
            env.RUN_LAYER2 = 'true'
            env.RUN_LAYER3 = 'true'
          } else if (params.RUN_SCOPE == 'layer1-only') {
            env.RUN_LAYER1 = 'true'
            env.RUN_LAYER2 = 'false'
            env.RUN_LAYER3 = 'false'
          } else if (params.RUN_SCOPE == 'layer2-only') {
            env.RUN_LAYER1 = 'false'
            env.RUN_LAYER2 = 'true'
            env.RUN_LAYER3 = 'false'
          } else if (params.RUN_SCOPE == 'layer3-only') {
            env.RUN_LAYER1 = 'false'
            env.RUN_LAYER2 = 'false'
            env.RUN_LAYER3 = 'true'
          } else if (isScheduledE2E) {
            // Scheduled nightly / dedicated Layer 3 job runs full E2E without being blocked by Layer 1
            env.RUN_LAYER1 = 'false'
            env.RUN_LAYER2 = 'false'
            env.RUN_LAYER3 = 'true'
          } else {
            // auto mode on PRs & branch pushes: app-isolated Layer 1 + contract-triggered Layer 2
            env.RUN_LAYER1 = anyLayer1App.toString()
            env.RUN_LAYER2 = interconnectedChanged.toString()
            env.RUN_LAYER3 = 'false'
          }

          def nodeVer = sh(script: 'node -v', returnStdout: true).trim()
          def pnpmVer = sh(script: 'pnpm -v', returnStdout: true).trim()
          echo "Trigger -> PR=${isPR} (ID=${env.CHANGE_ID ?: 'none'}, target=${targetBranch}), Main=${isMain}, ScheduledE2E=${isScheduledE2E}"
          echo "Runtime -> Node: ${nodeVer}, pnpm: ${pnpmVer}"
          echo "Changed files (${changedLines.size()}): ${changedLines.take(25).join(', ')}${changedLines.size() > 25 ? ' ...' : ''}"
          echo "Scope -> Layer1=${env.RUN_LAYER1} (BE=${env.RUN_L1_BACKEND}, FE=${env.RUN_L1_FRONTEND}) | Layer2=${env.RUN_LAYER2} | Layer3=${env.RUN_LAYER3}"
        }
      }
    }

    stage('Layer 1: App-Isolated Suites') {
      when {
        expression { return env.RUN_LAYER1 == 'true' }
      }
      parallel {
        stage('L1: ACC Backend') {
          when { expression { return env.RUN_L1_BACKEND == 'true' || params.RUN_SCOPE == 'layer1-only' || params.RUN_SCOPE == 'all' } }
          steps {
            catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
              sh '''
                cd acc-backend
                mkdir -p reports
                pnpm install --no-frozen-lockfile
                pnpm run build 2>&1 | tee reports/backend-build.log
                pnpm run test:ci
                cd ..
                node testing/reporters/format-acc-report.js backend
              '''
            }
          }
        }

        stage('L1: ACC Frontend') {
          when { expression { return env.RUN_L1_FRONTEND == 'true' || params.RUN_SCOPE == 'layer1-only' || params.RUN_SCOPE == 'all' } }
          steps {
            catchError(buildResult: 'FAILURE', stageResult: 'FAILURE') {
              sh '''
                cd acc-frontend
                mkdir -p reports
                pnpm install --no-frozen-lockfile
                pnpm run build 2>&1 | tee reports/frontend-build.log
                pnpm run test:ci
                cd ..
                node testing/reporters/format-acc-report.js frontend
              '''
            }
          }
        }
      }
    }

    stage('Layer 2: Cross-Boundary Contract Gate') {
      when {
        expression { return env.RUN_LAYER2 == 'true' }
      }
      steps {
        script {
          def exitCode = sh(script: 'node testing/contracts/validate-contracts.js', returnStatus: true)
          if (exitCode != 0) {
            if (params.STRICT_LAYER2_GATE) {
              error("Layer 2 Cross-Boundary Contract Gate failed (exit=${exitCode}). Review testing/contracts/reports/contracts-verification-report.md.")
            } else {
              unstable("Layer 2 reported contract failures (exit=${exitCode}) with STRICT_LAYER2_GATE=false.")
            }
          }
        }
      }
    }

    stage('Layer 3: E2E Synthetic Call-Centre Journey') {
      when {
        expression { return env.RUN_LAYER3 == 'true' }
      }
      steps {
        sh 'node testing/e2e-synthetic/synthetic-acc-journey.js'
      }
    }
  }

  post {
    always {
      junit allowEmptyResults: true,
            testResults: 'acc-backend/reports/junit.xml,acc-frontend/reports/junit.xml'

      publishHTML(target: [
        allowMissing: true,
        alwaysLinkToLastBuild: true,
        keepAll: true,
        reportDir: 'acc-backend/reports',
        reportFiles: 'acc-backend-verification-report.html',
        reportName: 'L1 ACC Backend Report'
      ])

      publishHTML(target: [
        allowMissing: true,
        alwaysLinkToLastBuild: true,
        keepAll: true,
        reportDir: 'acc-frontend/reports',
        reportFiles: 'acc-frontend-verification-report.html',
        reportName: 'L1 ACC Frontend Report'
      ])

      publishHTML(target: [
        allowMissing: true,
        alwaysLinkToLastBuild: true,
        keepAll: true,
        reportDir: 'testing/contracts/reports',
        reportFiles: 'contracts-verification-report.html',
        reportName: 'L2 Cross-Boundary Contracts Report'
      ])

      publishHTML(target: [
        allowMissing: true,
        alwaysLinkToLastBuild: true,
        keepAll: true,
        reportDir: 'testing/e2e-synthetic/reports',
        reportFiles: 'synthetic-journey-report.html',
        reportName: 'L3 E2E Synthetic Journey Report'
      ])

      archiveArtifacts allowEmptyArchive: true,
                       artifacts: 'acc-backend/reports/*.xml,acc-backend/reports/*.json,acc-backend/reports/*.md,acc-backend/reports/*.html,acc-backend/reports/*.log,acc-frontend/reports/*.xml,acc-frontend/reports/*.json,acc-frontend/reports/*.md,acc-frontend/reports/*.html,acc-frontend/reports/*.log,testing/contracts/reports/*.md,testing/contracts/reports/*.html,testing/contracts/reports/*.json,testing/e2e-synthetic/reports/*.md,testing/e2e-synthetic/reports/*.html,testing/e2e-synthetic/reports/*.json'
    }
  }
}
