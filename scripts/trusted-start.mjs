import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";
import { verifyFrontendIntegrity } from "../src/integrity/frontend-integrity.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const port = String(process.env.PORT || "3000");
const publicDir = path.join(projectRoot, "public");
const manifestPath = path.join(publicDir, "integrity-manifest.json");
const signaturePath = path.join(publicDir, "integrity-signature.json");
const publicKeyPath = path.join(projectRoot, "release/keys/integrity_public.pem");

const integrity = await verifyFrontendIntegrity({
  publicDir,
  manifestPath,
  signaturePath,
  publicKeyPath,
  strictFileSet: true
});

if (!integrity.ok) {
  console.error("[trusted-start] integrity check failed:");
  for (const err of integrity.errors) {
    console.error(`- ${err}`);
  }
  process.exit(1);
}

console.log(`[trusted-start] integrity ok, manifest version: ${integrity.manifestVersion || "unknown"}`);

const child = spawn(process.execPath, [path.join(projectRoot, "src/server.js")], {
  cwd: projectRoot,
  stdio: "inherit",
  env: {
    ...process.env,
    FRONTEND_INTEGRITY_ENFORCE: "true"
  }
});

openBrowser(`http://localhost:${port}`);

const shutdown = () => {
  if (!child.killed) {
    child.kill("SIGTERM");
  }
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
child.on("exit", (code) => {
  process.exit(code ?? 0);
});

function openBrowser(url) {
  if (process.platform === "win32") {
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    return;
  }
  spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
}
