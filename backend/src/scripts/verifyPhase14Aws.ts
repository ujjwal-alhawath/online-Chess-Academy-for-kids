import fs from 'fs';
import path from 'path';

let passed = 0;
let failed = 0;

function check(label: string, cond: boolean, detail?: string) {
  if (cond) {
    console.log(`  ✓ PASS: ${label}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    failed++;
  }
}

function readRepoFile(repoRoot: string, relPath: string): string {
  const full = path.join(repoRoot, relPath);
  return fs.existsSync(full) ? fs.readFileSync(full, 'utf-8') : '';
}

function runAwsReadinessVerification() {
  console.log('\n=== CHESS HERO: PHASE 14.1 AWS PRODUCTION PREPARATION VERIFICATION ===\n');

  const repoRoot = path.resolve(process.cwd(), '..');

  const bootstrapYaml = readRepoFile(repoRoot, 'infrastructure/aws/bootstrap-ci-oidc.yaml');
  const prodStackYaml = readRepoFile(repoRoot, 'infrastructure/aws/production-stack.yaml');
  const infraReadme = readRepoFile(repoRoot, 'infrastructure/aws/README.md');
  const amplifyYml = readRepoFile(repoRoot, 'frontend/amplify.yml');
  const awsDeployWorkflow = readRepoFile(repoRoot, '.github/workflows/aws-deploy.yml');
  const ciWorkflow = readRepoFile(repoRoot, '.github/workflows/ci.yml');
  const awsGuide = readRepoFile(repoRoot, 'docs/AWS_DEPLOYMENT_GUIDE.md');
  const serverTs = readRepoFile(repoRoot, 'backend/src/server.ts');
  const mlPredTs = readRepoFile(repoRoot, 'backend/src/services/mlPrediction.service.ts');
  const feEnvExample = readRepoFile(repoRoot, 'frontend/.env.example');
  const rootEnvExample = readRepoFile(repoRoot, '.env.example');

  // 1. Single IaC System (CloudFormation) + OIDC & ECR Bootstrap
  check(
    'Single CloudFormation IaC directory exists with OIDC federation (zero static AWS keys) & ECR scan-on-push',
    bootstrapYaml.includes('AWS::IAM::OIDCProvider') &&
      bootstrapYaml.includes('token.actions.githubusercontent.com') &&
      bootstrapYaml.includes('ScanOnPush: true') &&
      bootstrapYaml.includes('Default: chess-hero') &&
      (bootstrapYaml.includes('${ProjectName}-backend') || bootstrapYaml.includes('chess-hero-backend')) &&
      (bootstrapYaml.includes('${ProjectName}-ml') || bootstrapYaml.includes('chess-hero-ml')) &&
      infraReadme.includes('CloudFormation')
  );

  // 2. VPC Network Separation & Private ML Isolation
  check(
    'Production stack puts ECS & Private ML in Private Subnets with AssignPublicIp: DISABLED & strict SGs',
    prodStackYaml.includes('PrivateSubnetA') &&
      prodStackYaml.includes('PrivateSubnetB') &&
      prodStackYaml.includes('AssignPublicIp: DISABLED') &&
      prodStackYaml.includes('SourceSecurityGroupId: !Ref AlbSecurityGroup') &&
      prodStackYaml.includes('SourceSecurityGroupId: !Ref BackendSecurityGroup') &&
      !prodStackYaml.includes('PortName: ml-http\n          TargetGroupArn')
  );

  // 3. Socket.IO Single Instance + ALB Persistent WebSocket Settings + Graceful SIGTERM
  check(
    'ALB & ECS enforce HTTPS/WSS idle_timeout=300s, single backend instance (no split-brain) & io.close SIGTERM drain',
    prodStackYaml.includes('idle_timeout.timeout_seconds') &&
      prodStackYaml.includes('Value: "300"') &&
      prodStackYaml.includes('StatusCode: HTTP_301') &&
      prodStackYaml.includes('DesiredCount: 1') &&
      prodStackYaml.includes('MinimumHealthyPercent: 0') &&
      prodStackYaml.includes('HealthCheckPath: /api/health/ready') &&
      serverTs.includes('io.close(')
  );

  // 4. AWS Secrets Manager, Private ML Service Connect & CloudWatch Alarms
  check(
    'Secrets stored via Secrets Manager, ML reachable via internal Service Connect & 7 CloudWatch alarms defined',
    prodStackYaml.includes('AWS::SecretsManager::Secret') &&
      prodStackYaml.includes('ValueFrom: !Sub "${ChessHeroAppSecrets}:MONGODB_URI::"') &&
      prodStackYaml.includes('DnsName: chess-hero-ml') &&
      prodStackYaml.includes('BackendUnhealthyAlarm') &&
      prodStackYaml.includes('BackendHigh5xxAlarm') &&
      prodStackYaml.includes('BackendCpuHighAlarm') &&
      prodStackYaml.includes('BackendMemoryHighAlarm') &&
      prodStackYaml.includes('MongoConnectivityAlarm') &&
      prodStackYaml.includes('MlSidecarUnavailableAlarm') &&
      prodStackYaml.includes('BackendRepeatedRestartsAlarm') &&
      mlPredTs.includes("eventType: 'ML_SIDECAR_UNAVAILABLE'")
  );

  // 5. Amplify Frontend Build, Protected Manual AWS CD Workflow & No Committed Real Secrets
  const hasRealAwsSecret =
    /AKIA[0-9A-Z]{16}/.test(bootstrapYaml + prodStackYaml + awsDeployWorkflow + rootEnvExample + feEnvExample) ||
    prodStackYaml.includes('dev_jwt_secret') ||
    prodStackYaml.includes('mongodb+srv://chessuser');

  check(
    'Amplify config, manual OIDC aws-deploy.yml workflow & sanitized env templates contain zero real credentials',
    amplifyYml.includes('appRoot: frontend') &&
      awsDeployWorkflow.includes('workflow_dispatch') &&
      awsDeployWorkflow.includes('id-token: write') &&
      awsDeployWorkflow.includes('configure-aws-credentials@v4') &&
      awsDeployWorkflow.includes('amazon-ecr-login@v2') &&
      ciWorkflow.includes('p14_1:verify') &&
      !feEnvExample.includes('JWT_SECRET') &&
      !feEnvExample.includes('MONGODB_URI') &&
      !hasRealAwsSecret
  );

  // 6. AWS Cost Estimation & Documentation Completeness
  check(
    'AWS deployment guide covers Dev/Launch/Growing cost estimates, Route 53/ACM HTTPS/WSS & Atlas setup',
    awsGuide.includes('Small Public Launch') &&
      awsGuide.includes('Growing Academy') &&
      awsGuide.includes('Route 53') &&
      awsGuide.includes('chess_academy_prod') &&
      awsGuide.includes('p14:smoke-remote')
  );

  console.log('\n==============================================================');
  console.log(`PHASE 14.1 AWS PREPARATION RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('==============================================================\n');

  if (failed > 0) {
    process.exit(1);
  }
}

runAwsReadinessVerification();
