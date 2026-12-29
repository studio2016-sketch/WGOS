// Hosted staging is permitted only for the pinned isolated project and verified route.
// Does not inspect or print secrets, and does not approve a production release.
function assertIntegrationReleaseGate(env = process.env) {
  const modes = [env.VERCEL_ENV, env.VERCEL_TARGET_ENV].filter(Boolean);
  const explicit = env.WGOS_ENVIRONMENT;
  const hosted = env.VERCEL === '1' || modes.length > 0;
  const blocked = (explicit && explicit !== 'production' && explicit !== 'local') ||
    (hosted && (modes.length === 0 || modes.some(mode => mode !== 'production') || (explicit && explicit !== 'production')));
  const {certifyHostedStaging}=require('./hosted-staging-certification.cjs');
  const policy=require('../config/genesis-staging-route.json');
  if(blocked||env.VERCEL_PROJECT_ID===policy.projectId){
    const {referencedApplicationEnvKeys}=require('./staging-source-env-scan.cjs');
    const result=certifyHostedStaging(env,referencedApplicationEnvKeys());
    if(!result.eligible){
      if(result.diagnostic)console.warn("WGOS_STAGING_CONFIGURATION_DIAGNOSTIC",JSON.stringify(result.diagnostic));
      throw Error('WGOS_INTEGRATION_DEPLOYMENT_BLOCKED: '+result.reason);
    }
  }
}
module.exports = { assertIntegrationReleaseGate };
if (require.main === module) assertIntegrationReleaseGate();
