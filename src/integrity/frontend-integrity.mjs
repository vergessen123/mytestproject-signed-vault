import crypto from "crypto";
import fs from "fs/promises";
import path from "path";

export async function generateFrontendManifest({ publicDir, excludeFiles = [] }) {
  const excludes = new Set(excludeFiles.map((v) => normalizePath(v)));
  const files = await listFiles(publicDir);
  const entries = [];

  for (const relative of files) {
    const normalized = normalizePath(relative);
    if (excludes.has(normalized)) {
      continue;
    }
    const absolute = path.join(publicDir, relative);
    const buffer = await fs.readFile(absolute);
    entries.push({
      path: normalized,
      bytes: buffer.byteLength,
      sha256: sha256Hex(buffer)
    });
  }

  entries.sort((a, b) => (a.path < b.path ? -1 : 1));
  return {
    schema: "vault-frontend-integrity-v1",
    generatedAt: new Date().toISOString(),
    fileCount: entries.length,
    files: entries
  };
}

export function canonicalJSONString(value) {
  return JSON.stringify(sortDeep(value));
}

export function signManifest({ manifest, privateKeyPem }) {
  const canonical = canonicalJSONString(manifest);
  const signature = crypto.sign(null, Buffer.from(canonical, "utf8"), privateKeyPem);
  return {
    schema: "vault-frontend-signature-v1",
    algorithm: "ed25519",
    signedAt: new Date().toISOString(),
    manifestSha256: sha256Hex(Buffer.from(canonical, "utf8")),
    signatureBase64: signature.toString("base64")
  };
}

export async function verifyFrontendIntegrity({
  publicDir,
  manifestPath,
  signaturePath,
  publicKeyPath,
  strictFileSet = true
}) {
  const errors = [];
  const result = {
    ok: false,
    checkedAt: new Date().toISOString(),
    errors
  };

  try {
    const [manifestText, signatureText, publicKeyPem] = await Promise.all([
      fs.readFile(manifestPath, "utf8"),
      fs.readFile(signaturePath, "utf8"),
      fs.readFile(publicKeyPath, "utf8")
    ]);
    const manifest = JSON.parse(manifestText);
    const signature = JSON.parse(signatureText);
    const canonical = canonicalJSONString(manifest);
    const manifestSha256 = sha256Hex(Buffer.from(canonical, "utf8"));

    result.manifestVersion = manifest.version || "";
    result.manifestSha256 = manifestSha256;

    if (signature.manifestSha256 !== manifestSha256) {
      errors.push("Manifest hash mismatch with signature payload.");
    }

    const isSignatureValid = crypto.verify(
      null,
      Buffer.from(canonical, "utf8"),
      publicKeyPem,
      Buffer.from(String(signature.signatureBase64 || ""), "base64")
    );
    if (!isSignatureValid) {
      errors.push("Manifest signature verification failed.");
    }

    const manifestFiles = Array.isArray(manifest.files) ? manifest.files : [];
    const manifestPathSet = new Set(manifestFiles.map((entry) => normalizePath(entry.path)));

    for (const entry of manifestFiles) {
      const rel = normalizePath(entry.path);
      const absolute = path.join(publicDir, rel);
      try {
        const fileBuffer = await fs.readFile(absolute);
        const actualHash = sha256Hex(fileBuffer);
        if (actualHash !== entry.sha256) {
          errors.push(`Hash mismatch: ${rel}`);
        }
        if (Number(entry.bytes) !== fileBuffer.byteLength) {
          errors.push(`Byte size mismatch: ${rel}`);
        }
      } catch {
        errors.push(`Missing file: ${rel}`);
      }
    }

    if (strictFileSet) {
      const ignoreSet = new Set([
        normalizePath(path.relative(publicDir, manifestPath)),
        normalizePath(path.relative(publicDir, signaturePath))
      ]);
      const publicFiles = await listFiles(publicDir);
      for (const file of publicFiles.map((v) => normalizePath(v))) {
        if (ignoreSet.has(file)) continue;
        if (!manifestPathSet.has(file)) {
          errors.push(`Unexpected unmanaged file in public/: ${file}`);
        }
      }
    }
  } catch (error) {
    errors.push(`Integrity verification exception: ${error.message}`);
  }

  result.ok = errors.length === 0;
  return result;
}

export function sha256Hex(buffer) {
  return crypto.createHash("sha256").update(buffer).digest("hex");
}

async function listFiles(dir, base = dir, out = []) {
  const items = await fs.readdir(dir, { withFileTypes: true });
  for (const item of items) {
    const absolute = path.join(dir, item.name);
    if (item.isDirectory()) {
      await listFiles(absolute, base, out);
      continue;
    }
    if (item.isFile()) {
      out.push(path.relative(base, absolute));
    }
  }
  return out;
}

function normalizePath(value) {
  return String(value).replace(/\\/g, "/");
}

function sortDeep(value) {
  if (Array.isArray(value)) {
    return value.map((item) => sortDeep(item));
  }
  if (value && typeof value === "object") {
    const output = {};
    for (const key of Object.keys(value).sort()) {
      output[key] = sortDeep(value[key]);
    }
    return output;
  }
  return value;
}
