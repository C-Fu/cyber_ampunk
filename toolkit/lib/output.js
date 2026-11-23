// Structured JSON output helpers — the CLI's stdout contract (CLI-08):
// exactly one JSON object per invocation; all logging goes to stderr.
function emitResult(payload, pretty) {
  const json = JSON.stringify(payload, null, pretty ? 2 : 0);
  process.stdout.write(json + '\n');
  process.exit(payload.ok ? 0 : 1);
}

function log(...args) {
  // Progress/diagnostic output — stderr only, never stdout (stdout purity).
  console.error(...args);
}

module.exports = { emitResult, log };
