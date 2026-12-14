// Temporary integration hold: no hosted nonproduction runtime until isolation is certified.
// Does not inspect or print secrets, and does not approve a production release.
function assertIntegrationReleaseGate(env = process.env) {
  const modes = [env.VERCEL_ENV, env.VERCEL_TARGET_ENV].filter(Boolean);
  const explicit = env.WGOS_ENVIRONMENT;
  const hosted = env.VERCEL === '1' || modes.length > 0;
  const blocked = (explicit && explicit !== 'production' && explicit !== 'local') ||
    (hosted && (modes.length === 0 || modes.some(mode => mode !== 'production') || (explicit && explicit !== 'production')));
  if (blocked) throw Error('WGOS_INTEGRATION_DEPLOYMENT_BLOCKED: nonproduction isolation not certified');
}
module.exports = { assertIntegrationReleaseGate };
if (require.main === module) assertIntegrationReleaseGate();
