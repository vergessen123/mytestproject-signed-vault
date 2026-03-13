import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { generateFrontendManifest } from "../src/integrity/frontend-integrity.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const publicDir = path.join(projectRoot, "public");
const manifestPath = path.join(publicDir, "integrity-manifest.json");
const signaturePath = path.join(publicDir, "integrity-signature.json");

const manifest = await generateFrontendManifest({
  publicDir,
  excludeFiles: [path.basename(manifestPath), path.basename(signaturePath)]
});

manifest.version =
  process.env.RELEASE_VERSION ||
  new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");

await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
console.log(`[integrity:manifest] written ${manifestPath}`);
