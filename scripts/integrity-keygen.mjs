import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const keyDir = path.join(projectRoot, "release/keys");
const privateKeyPath = path.join(keyDir, "integrity_private.pem");
const publicKeyPath = path.join(keyDir, "integrity_public.pem");
const force = process.argv.includes("--force");

await fs.mkdir(keyDir, { recursive: true });

if (!force) {
  const hasPrivate = await exists(privateKeyPath);
  const hasPublic = await exists(publicKeyPath);
  if (hasPrivate || hasPublic) {
    console.log("[integrity:keygen] key files already exist. Use --force to regenerate.");
    process.exit(0);
  }
}

const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
await fs.writeFile(
  privateKeyPath,
  privateKey.export({ type: "pkcs8", format: "pem" }),
  "utf8"
);
await fs.writeFile(
  publicKeyPath,
  publicKey.export({ type: "spki", format: "pem" }),
  "utf8"
);

console.log(`[integrity:keygen] private key: ${privateKeyPath}`);
console.log(`[integrity:keygen] public key: ${publicKeyPath}`);

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}
