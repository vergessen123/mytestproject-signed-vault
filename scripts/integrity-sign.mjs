import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { sha256Hex, signManifest } from "../src/integrity/frontend-integrity.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const publicDir = path.join(projectRoot, "public");

const manifestPath = path.join(publicDir, "integrity-manifest.json");
const signaturePath = path.join(publicDir, "integrity-signature.json");
const privateKeyPath =
  process.env.FRONTEND_PRIVATE_KEY_PATH || path.join(projectRoot, "release/keys/integrity_private.pem");
const publicKeyPath =
  process.env.FRONTEND_PUBLIC_KEY_PATH || path.join(projectRoot, "release/keys/integrity_public.pem");

const [manifestText, privateKeyPem, publicKeyPem] = await Promise.all([
  fs.readFile(manifestPath, "utf8"),
  fs.readFile(privateKeyPath, "utf8"),
  fs.readFile(publicKeyPath, "utf8")
]);

const manifest = JSON.parse(manifestText);
const signature = signManifest({ manifest, privateKeyPem });
signature.publicKeyFingerprint = sha256Hex(Buffer.from(publicKeyPem, "utf8")).slice(0, 16);

await fs.writeFile(signaturePath, JSON.stringify(signature, null, 2), "utf8");
console.log(`[integrity:sign] written ${signaturePath}`);
