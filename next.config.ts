import type { NextConfig } from "next";

// Block hosted nonproduction builds/startup while resource isolation is unresolved.
const { assertIntegrationReleaseGate } = require("./scripts/integration-release-gate.cjs");
assertIntegrationReleaseGate();

const config: NextConfig = {};
export default config;
