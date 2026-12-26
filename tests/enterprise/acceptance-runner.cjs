const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: delay } = require("node:timers/promises");

async function run(suite, port) {
  const server = spawn(process.execPath, ["tests/enterprise/local-server.cjs", port, suite], { stdio: "inherit" });
  const stopped = once(server, "exit");
  try {
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw Error("Fixture server failed");
      const response = await fetch("http://127.0.0.1:" + port + "/api/enterprise", {
        signal: AbortSignal.timeout(3000)
      }).catch(() => null);
      if (response?.status === 403 && (await response.json()).error === "ACTIVE_OWNER_REQUIRED") {
        const test = spawn(process.execPath, ["tests/enterprise/" + suite + "-acceptance.cjs", port], { stdio: "inherit" });
        const [code] = await once(test, "exit");
        if (code !== 0) throw Error(suite + " acceptance failed");
        return;
      }
      await delay(200);
    }
    throw Error("Timed out waiting for fixture server");
  } finally {
    server.kill("SIGTERM");
    await stopped;
  }
}
run("http", "3491").then(() => run("browser", "3492")).then(() => run("portfolio", "3493")).then(() => run("genesis", "3494")).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
