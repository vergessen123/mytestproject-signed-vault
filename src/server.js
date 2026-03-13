import cors from "cors";
import crypto from "crypto";
import "dotenv/config";
import express from "express";
import fs from "fs";
import fsp from "fs/promises";
import jwt from "jsonwebtoken";
import multer from "multer";
import nodemailer from "nodemailer";
import path from "path";
import { fileURLToPath } from "url";
import { JsonRpcProvider, getAddress, keccak256, toUtf8Bytes, verifyMessage } from "ethers";
import { verifyFrontendIntegrity } from "./integrity/frontend-integrity.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const dataRoot = path.join(projectRoot, "data");
const filesRoot = path.join(dataRoot, "files");
const metaFile = path.join(dataRoot, "files-index.json");
const operationLogFile = path.join(dataRoot, "operations-log.json");
const feedbackLogFile = path.join(dataRoot, "feedback-log.json");
const publicRoot = path.join(projectRoot, "public");

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET || "replace-me-in-production";
const TOKEN_EXPIRES_IN = process.env.TOKEN_EXPIRES_IN || "8h";
const CHALLENGE_TTL_MS = Number(process.env.CHALLENGE_TTL_MS || 5 * 60 * 1000);
const OP_CHALLENGE_TTL_MS = Number(process.env.OP_CHALLENGE_TTL_MS || 3 * 60 * 1000);
const OP_AUTH_TTL_MS = Number(process.env.OP_AUTH_TTL_MS || 10 * 60 * 1000);
const MAX_FILE_SIZE_MB = Number(process.env.MAX_FILE_SIZE_MB || 20);
const MAX_PLAINTEXT_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_CIPHERTEXT_BYTES = MAX_PLAINTEXT_BYTES + 64 * 1024;
const TRUSTED_ORIGINS = (process.env.TRUSTED_ORIGINS || "")
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean);
const ALLOWED_WALLETS = (process.env.ALLOWED_WALLETS || "")
  .split(",")
  .map((v) => v.trim().toLowerCase())
  .filter(Boolean);

const BASE_RPC_URL = process.env.BASE_RPC_URL || "https://mainnet.base.org";
const BASE_CHAIN_ID = Number(process.env.BASE_CHAIN_ID || 8453);
const BASE_CHAIN_NAME = process.env.BASE_CHAIN_NAME || "Base";
const BASE_EXPLORER_TX_PREFIX = process.env.BASE_EXPLORER_TX_PREFIX || "https://basescan.org/tx/";
const FEEDBACK_EMAIL_TO = process.env.FEEDBACK_EMAIL_TO || "tangjieyue8@gmail.com";
const FEEDBACK_SMTP_HOST = process.env.FEEDBACK_SMTP_HOST || "";
const FEEDBACK_SMTP_PORT = Number(process.env.FEEDBACK_SMTP_PORT || 587);
const FEEDBACK_SMTP_SECURE = String(process.env.FEEDBACK_SMTP_SECURE || "false").toLowerCase() === "true";
const FEEDBACK_SMTP_USER = process.env.FEEDBACK_SMTP_USER || "";
const FEEDBACK_SMTP_PASS = process.env.FEEDBACK_SMTP_PASS || "";
const FEEDBACK_FROM = process.env.FEEDBACK_FROM || FEEDBACK_SMTP_USER || "no-reply@vault.local";
const OPERATION_VERSION = "vault-op-v2";
const FRONTEND_INTEGRITY_ENFORCE = String(process.env.FRONTEND_INTEGRITY_ENFORCE || "false").toLowerCase() === "true";
const FRONTEND_INTEGRITY_STRICT = String(process.env.FRONTEND_INTEGRITY_STRICT || "true").toLowerCase() !== "false";
const FRONTEND_MANIFEST_PATH = resolveProjectPath(
  process.env.FRONTEND_MANIFEST_PATH,
  path.join(publicRoot, "integrity-manifest.json")
);
const FRONTEND_SIGNATURE_PATH = resolveProjectPath(
  process.env.FRONTEND_SIGNATURE_PATH,
  path.join(publicRoot, "integrity-signature.json")
);
const FRONTEND_PUBLIC_KEY_PATH = resolveProjectPath(
  process.env.FRONTEND_PUBLIC_KEY_PATH,
  path.join(projectRoot, "release/keys/integrity_public.pem")
);

const baseProvider = BASE_RPC_URL ? new JsonRpcProvider(BASE_RPC_URL, BASE_CHAIN_ID) : null;
const loginChallengeStore = new Map();
const operationChallengeStore = new Map();
const operationAuthStore = new Map();
const feedbackTransporter = buildFeedbackTransporter();

await ensureStorage();
const frontendIntegrity = await verifyFrontendIntegrity({
  publicDir: publicRoot,
  manifestPath: FRONTEND_MANIFEST_PATH,
  signaturePath: FRONTEND_SIGNATURE_PATH,
  publicKeyPath: FRONTEND_PUBLIC_KEY_PATH,
  strictFileSet: FRONTEND_INTEGRITY_STRICT
});
if (!frontendIntegrity.ok) {
  const reason = frontendIntegrity.errors.join(" | ");
  if (FRONTEND_INTEGRITY_ENFORCE) {
    throw new Error(`Frontend integrity check failed: ${reason}`);
  }
  console.warn(`[integrity:warn] ${reason}`);
}

const app = express();
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || TRUSTED_ORIGINS.length === 0 || TRUSTED_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error("Origin not allowed"));
    },
    credentials: true
  })
);
app.use(express.json({ limit: "2mb" }));
app.use(express.static(publicRoot));

const storage = multer.diskStorage({
  destination: async (_req, _file, cb) => cb(null, filesRoot),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).slice(0, 20) || ".bin";
    cb(null, `${Date.now()}-${crypto.randomUUID()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_CIPHERTEXT_BYTES }
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    now: new Date().toISOString(),
    maxFileSizeMb: MAX_FILE_SIZE_MB,
    frontendIntegrity: {
      ok: frontendIntegrity.ok,
      enforce: FRONTEND_INTEGRITY_ENFORCE,
      version: frontendIntegrity.manifestVersion || ""
    }
  });
});

app.get("/api/integrity", (_req, res) => {
  res.json({
    ok: frontendIntegrity.ok,
    enforce: FRONTEND_INTEGRITY_ENFORCE,
    strictFileSet: FRONTEND_INTEGRITY_STRICT,
    manifestVersion: frontendIntegrity.manifestVersion || "",
    manifestSha256: frontendIntegrity.manifestSha256 || "",
    errors: frontendIntegrity.errors || []
  });
});

app.get("/api/auth/challenge", (req, res) => {
  const addressRaw = req.query.address;
  if (typeof addressRaw !== "string") {
    return res.status(400).json({ error: "address is required" });
  }

  let address;
  try {
    address = getAddress(addressRaw);
  } catch {
    return res.status(400).json({ error: "invalid address" });
  }

  if (ALLOWED_WALLETS.length > 0 && !ALLOWED_WALLETS.includes(address.toLowerCase())) {
    return res.status(403).json({ error: "wallet is not in allow-list" });
  }

  const challengeId = crypto.randomUUID();
  const nonce = crypto.randomBytes(12).toString("hex");
  const issuedAt = new Date().toISOString();
  const domain = req.headers.host || "localhost";
  const message = [
    "Vault Access Verification",
    "",
    `Domain: ${domain}`,
    `Wallet: ${address}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    "",
    "Sign this message to unlock your private vault."
  ].join("\n");

  loginChallengeStore.set(challengeId, {
    address: address.toLowerCase(),
    message,
    expiresAt: Date.now() + CHALLENGE_TTL_MS
  });

  return res.json({ challengeId, message, expiresInMs: CHALLENGE_TTL_MS });
});

app.post("/api/auth/verify", (req, res) => {
  const { challengeId, signature, address } = req.body || {};
  if (!challengeId || !signature || !address) {
    return res.status(400).json({ error: "challengeId, signature, address are required" });
  }

  const challenge = loginChallengeStore.get(challengeId);
  if (!challenge) {
    return res.status(400).json({ error: "challenge not found" });
  }

  loginChallengeStore.delete(challengeId);
  if (Date.now() > challenge.expiresAt) {
    return res.status(400).json({ error: "challenge expired" });
  }

  let checksumAddress;
  try {
    checksumAddress = getAddress(address).toLowerCase();
  } catch {
    return res.status(400).json({ error: "invalid address" });
  }

  if (checksumAddress !== challenge.address) {
    return res.status(400).json({ error: "address mismatch" });
  }

  let recoveredAddress;
  try {
    recoveredAddress = verifyMessage(challenge.message, signature).toLowerCase();
  } catch {
    return res.status(400).json({ error: "signature verification failed" });
  }

  if (recoveredAddress !== challenge.address) {
    return res.status(401).json({ error: "signature is not signed by this wallet" });
  }

  const token = jwt.sign({ wallet: challenge.address }, JWT_SECRET, { expiresIn: TOKEN_EXPIRES_IN });
  return res.json({ token, wallet: challenge.address });
});

app.get("/api/files", authMiddleware, async (req, res) => {
  const records = await readMeta();
  const mine = records
    .filter((f) => f.owner === req.auth.wallet && f.encrypted === true)
    .sort((a, b) => (a.uploadedAt < b.uploadedAt ? 1 : -1));
  res.json({ files: mine });
});

app.post("/api/files/upload", authMiddleware, upload.single("file"), async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "file is required" });
  }

  const encrypted = String(req.body.encrypted || "").toLowerCase() === "true";
  const encVersion = typeof req.body.encVersion === "string" ? req.body.encVersion : "";
  const fileIv = typeof req.body.fileIv === "string" ? req.body.fileIv : "";
  const metaIv = typeof req.body.metaIv === "string" ? req.body.metaIv : "";
  const metaCipher = typeof req.body.metaCipher === "string" ? req.body.metaCipher : "";
  const plaintextSize = Number(req.body.plaintextSize || 0);

  if (!encrypted || !encVersion || !fileIv || !metaIv || !metaCipher) {
    return res.status(400).json({ error: "encrypted upload is required" });
  }
  if (plaintextSize <= 0 || plaintextSize > MAX_PLAINTEXT_BYTES) {
    return res.status(400).json({ error: `plaintext file size must be <= ${MAX_FILE_SIZE_MB}MB` });
  }
  if (req.file.size > MAX_CIPHERTEXT_BYTES) {
    return res.status(400).json({ error: `cipher file size exceeds ${MAX_FILE_SIZE_MB}MB limit` });
  }
  if (!isLikelyBase64(fileIv) || !isLikelyBase64(metaIv) || !isLikelyBase64(metaCipher)) {
    return res.status(400).json({ error: "invalid encryption payload format" });
  }

  const id = crypto.randomUUID();
  const fullPath = path.join(filesRoot, req.file.filename);
  const sha256 = await hashFile(fullPath);
  const uploadedAt = new Date().toISOString();

  const uploadOperationHash = buildOperationHash({
    wallet: req.auth.wallet,
    action: "upload",
    fileId: id,
    fileHash: sha256,
    issuedAt: uploadedAt,
    nonce: crypto.randomBytes(8).toString("hex")
  });

  const record = {
    id,
    owner: req.auth.wallet,
    savedName: req.file.filename,
    cipherSize: req.file.size,
    plaintextSizeHint: plaintextSize,
    sha256,
    uploadedAt,
    encrypted: true,
    enc: {
      version: encVersion,
      fileIv,
      metaIv,
      metaCipher
    },
    uploadOperationHash
  };

  const records = await readMeta();
  records.push(record);
  await writeMeta(records);

  await appendOperationLog({
    wallet: req.auth.wallet,
    action: "upload",
    fileId: record.id,
    fileHash: record.sha256,
    operationHash: record.uploadOperationHash,
    status: "logged_local",
    note: "Encrypted file stored as ciphertext only."
  });

  return res.status(201).json({ file: record });
});

app.post("/api/ops/prepare", authMiddleware, async (req, res) => {
  const { action, fileId, clientFileName } = req.body || {};
  const normalizedAction = normalizeAction(action);
  if (!normalizedAction) {
    return res.status(400).json({ error: "unsupported action" });
  }
  if (!fileId || typeof fileId !== "string") {
    return res.status(400).json({ error: "fileId is required" });
  }

  const file = await getOwnedFile(fileId, req.auth.wallet);
  if (!file) {
    return res.status(404).json({ error: "file not found" });
  }
  const safeClientFileName = sanitizeClientFileName(clientFileName);

  const opChallengeId = crypto.randomUUID();
  const nonce = crypto.randomBytes(12).toString("hex");
  const issuedAt = new Date().toISOString();
  const domain = req.headers.host || "localhost";
  const wallet = req.auth.wallet;

  const message = [
    "Vault Sensitive Operation Authorization",
    "",
    `Domain: ${domain}`,
    `Wallet: ${wallet}`,
    `Action: ${normalizedAction}`,
    `File ID: ${file.id}`,
    `File Hash: ${file.sha256}`,
    `Client File Label: ${safeClientFileName}`,
    `Nonce: ${nonce}`,
    `Issued At: ${issuedAt}`,
    "",
    "Sign to authorize this operation and continue chain anchor."
  ].join("\n");

  operationChallengeStore.set(opChallengeId, {
    wallet,
    action: normalizedAction,
    fileId,
    fileHash: file.sha256,
    clientFileName: safeClientFileName,
    nonce,
    issuedAt,
    message,
    expiresAt: Date.now() + OP_CHALLENGE_TTL_MS
  });

  return res.json({
    opChallengeId,
    action: normalizedAction,
    message,
    expiresInMs: OP_CHALLENGE_TTL_MS,
    chain: { name: BASE_CHAIN_NAME, chainId: BASE_CHAIN_ID, rpcConfigured: Boolean(baseProvider) }
  });
});

app.post("/api/ops/verify-sign", authMiddleware, async (req, res) => {
  const { opChallengeId, signature } = req.body || {};
  if (!opChallengeId || !signature) {
    return res.status(400).json({ error: "opChallengeId and signature are required" });
  }

  const challenge = operationChallengeStore.get(opChallengeId);
  if (!challenge) {
    return res.status(400).json({ error: "operation challenge not found" });
  }

  operationChallengeStore.delete(opChallengeId);
  if (Date.now() > challenge.expiresAt) {
    return res.status(400).json({ error: "operation challenge expired" });
  }
  if (challenge.wallet !== req.auth.wallet) {
    return res.status(403).json({ error: "wallet mismatch" });
  }

  let recovered;
  try {
    recovered = verifyMessage(challenge.message, signature).toLowerCase();
  } catch {
    return res.status(400).json({ error: "signature verification failed" });
  }
  if (recovered !== req.auth.wallet) {
    return res.status(401).json({ error: "signature wallet mismatch" });
  }

  const operationId = crypto.randomUUID();
  const operationHash = buildOperationHash({
    wallet: challenge.wallet,
    action: challenge.action,
    fileId: challenge.fileId,
    fileHash: challenge.fileHash,
    fileLabel: challenge.clientFileName,
    issuedAt: challenge.issuedAt,
    nonce: challenge.nonce
  });
  const txDataText = buildTxAnchorData({
    action: challenge.action,
    fileId: challenge.fileId,
    fileLabel: challenge.clientFileName,
    operationHash,
    issuedAt: challenge.issuedAt
  });
  const txDataHex = `0x${Buffer.from(txDataText, "utf8").toString("hex")}`;

  operationAuthStore.set(operationId, {
    operationId,
    wallet: challenge.wallet,
    action: challenge.action,
    fileId: challenge.fileId,
    fileHash: challenge.fileHash,
    operationHash,
    txDataText,
    txDataHex,
    anchored: false,
    used: false,
    expiresAt: Date.now() + OP_AUTH_TTL_MS
  });

  await appendOperationLog({
    wallet: challenge.wallet,
    action: challenge.action,
    fileId: challenge.fileId,
    fileHash: challenge.fileHash,
    operationHash,
    txDataText,
    status: "signed"
  });

  return res.json({
    operationId,
    action: challenge.action,
    fileId: challenge.fileId,
    operationHash,
    txDataText,
    txDataHex,
    expiresInMs: OP_AUTH_TTL_MS,
    chain: { name: BASE_CHAIN_NAME, chainId: BASE_CHAIN_ID }
  });
});

app.post("/api/ops/anchor", authMiddleware, async (req, res) => {
  const { operationId, txHash } = req.body || {};
  if (!operationId || !txHash) {
    return res.status(400).json({ error: "operationId and txHash are required" });
  }

  const op = operationAuthStore.get(operationId);
  if (!op) {
    return res.status(404).json({ error: "operation not found" });
  }
  if (op.wallet !== req.auth.wallet) {
    return res.status(403).json({ error: "wallet mismatch" });
  }
  if (Date.now() > op.expiresAt) {
    operationAuthStore.delete(operationId);
    return res.status(400).json({ error: "operation authorization expired" });
  }

  const verifyResult = await verifyBaseAnchorTransaction({
    txHash,
    expectedFrom: req.auth.wallet,
    expectedData: op.txDataHex
  });

  if (verifyResult.pending) {
    return res.status(202).json({
      anchored: false,
      pending: true,
      message: "Transaction not confirmed yet, retry in a few seconds."
    });
  }
  if (!verifyResult.ok) {
    return res.status(400).json({ error: verifyResult.error || "anchor verification failed" });
  }

  op.anchored = true;
  op.anchorTxHash = txHash;
  op.anchorBlockNumber = verifyResult.blockNumber;
  op.anchoredAt = new Date().toISOString();

  await appendOperationLog({
    wallet: op.wallet,
    action: op.action,
    fileId: op.fileId,
    fileHash: op.fileHash,
    operationHash: op.operationHash,
    txDataText: op.txDataText,
    txHash,
    blockNumber: verifyResult.blockNumber,
    status: "anchored"
  });

  if (op.action === "upload") {
    op.used = true;
    op.usedAt = new Date().toISOString();
    await appendOperationLog({
      wallet: op.wallet,
      action: op.action,
      fileId: op.fileId,
      fileHash: op.fileHash,
      operationHash: op.operationHash,
      txDataText: op.txDataText,
      txHash,
      blockNumber: verifyResult.blockNumber,
      status: "executed"
    });
  }

  return res.json({
    anchored: true,
    operationId,
    txHash,
    blockNumber: verifyResult.blockNumber,
    explorerUrl: `${BASE_EXPLORER_TX_PREFIX}${txHash}`
  });
});

app.get("/api/ops/logs", authMiddleware, async (req, res) => {
  const logs = await readOperationLog();
  const mine = logs
    .filter((item) => item.wallet === req.auth.wallet)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, 200);
  res.json({ logs: mine });
});

app.post("/api/feedback", async (req, res) => {
  const contentRaw = typeof req.body?.content === "string" ? req.body.content : "";
  const contactRaw = typeof req.body?.contact === "string" ? req.body.contact : "";
  const content = contentRaw.trim();
  const contact = contactRaw.trim();

  if (!content) {
    return res.status(400).json({ error: "feedback content is required" });
  }
  if (content.length > 4000) {
    return res.status(400).json({ error: "feedback content exceeds 4000 characters" });
  }
  if (contact.length > 200) {
    return res.status(400).json({ error: "contact exceeds 200 characters" });
  }

  const entry = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    contact,
    content,
    ip: req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "",
    userAgent: req.headers["user-agent"] || ""
  };

  await appendFeedbackLog(entry);

  if (!feedbackTransporter) {
    return res.status(202).json({
      ok: true,
      emailed: false,
      message: "feedback received locally; SMTP relay is not configured"
    });
  }

  try {
    const subject = `[Vault Feedback] ${new Date().toISOString()}`;
    const text = [
      "New feedback received:",
      "",
      `Time: ${entry.createdAt}`,
      `IP: ${entry.ip}`,
      `Contact: ${entry.contact || "(none)"}`,
      "",
      "Content:",
      entry.content
    ].join("\n");

    await feedbackTransporter.sendMail({
      from: FEEDBACK_FROM,
      to: FEEDBACK_EMAIL_TO,
      subject,
      text
    });

    return res.status(201).json({ ok: true, emailed: true });
  } catch (error) {
    await appendFeedbackLog({
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      type: "email_error",
      error: error.message || String(error)
    });
    return res.status(502).json({ error: "feedback accepted but email delivery failed" });
  }
});

app.get("/api/files/:id/download", authMiddleware, async (req, res) => {
  const record = await getOwnedFile(req.params.id, req.auth.wallet);
  if (!record) {
    return res.status(404).json({ error: "file not found" });
  }

  const opCheck = await consumeOperationAuthorization({
    operationId: String(req.headers["x-operation-id"] || ""),
    action: "download",
    fileId: record.id,
    wallet: req.auth.wallet
  });
  if (!opCheck.ok) {
    return res.status(opCheck.status).json({ error: opCheck.error });
  }

  const fullPath = path.join(filesRoot, record.savedName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: "file content missing" });
  }

  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${record.id}.vaultbin"`);
  return res.sendFile(fullPath);
});

app.get("/api/files/:id/content", authMiddleware, async (req, res) => {
  const record = await getOwnedFile(req.params.id, req.auth.wallet);
  if (!record) {
    return res.status(404).json({ error: "file not found" });
  }

  const opCheck = await consumeOperationAuthorization({
    operationId: String(req.headers["x-operation-id"] || ""),
    action: "view",
    fileId: record.id,
    wallet: req.auth.wallet
  });
  if (!opCheck.ok) {
    return res.status(opCheck.status).json({ error: opCheck.error });
  }

  const fullPath = path.join(filesRoot, record.savedName);
  if (!fs.existsSync(fullPath)) {
    return res.status(404).json({ error: "file content missing" });
  }

  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Disposition", "inline");
  return res.sendFile(fullPath);
});

app.delete("/api/files/:id", authMiddleware, async (req, res) => {
  const records = await readMeta();
  const idx = records.findIndex((f) => f.id === req.params.id && f.owner === req.auth.wallet && f.encrypted);
  if (idx === -1) {
    return res.status(404).json({ error: "file not found" });
  }

  const opCheck = await consumeOperationAuthorization({
    operationId: String(req.headers["x-operation-id"] || ""),
    action: "delete",
    fileId: req.params.id,
    wallet: req.auth.wallet
  });
  if (!opCheck.ok) {
    return res.status(opCheck.status).json({ error: opCheck.error });
  }

  const [record] = records.splice(idx, 1);
  const fullPath = path.join(filesRoot, record.savedName);
  if (fs.existsSync(fullPath)) {
    await fsp.unlink(fullPath);
  }
  await writeMeta(records);
  return res.json({ deleted: true });
});

app.use((_req, res) => {
  res.sendFile(path.join(publicRoot, "index.html"));
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  const message = err.message || "Unexpected error";
  res.status(status).json({ error: message });
});

app.listen(PORT, () => {
  console.log(`[vault] running at http://localhost:${PORT}`);
});

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization || "";
  const [scheme, token] = auth.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "missing bearer token" });
  }

  try {
    req.auth = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: "invalid token" });
  }
}

function buildOperationHash({ wallet, action, fileId, fileHash, fileLabel, issuedAt, nonce }) {
  const payload = [
    OPERATION_VERSION,
    `wallet:${wallet}`,
    `action:${action}`,
    `fileId:${fileId}`,
    `fileHash:${fileHash}`,
    `fileLabel:${fileLabel || ""}`,
    `issuedAt:${issuedAt}`,
    `nonce:${nonce}`
  ].join("\n");
  return keccak256(toUtf8Bytes(payload));
}

async function verifyBaseAnchorTransaction({ txHash, expectedFrom, expectedData }) {
  if (!baseProvider) {
    return { ok: false, error: "BASE_RPC_URL is not configured" };
  }
  if (!/^0x([A-Fa-f0-9]{64})$/.test(txHash)) {
    return { ok: false, error: "invalid txHash format" };
  }

  try {
    const tx = await baseProvider.getTransaction(txHash);
    if (!tx) return { pending: true };

    const from = String(tx.from || "").toLowerCase();
    if (from !== expectedFrom.toLowerCase()) {
      return { ok: false, error: "tx sender does not match wallet" };
    }

    const txData = String(tx.data || "0x").toLowerCase();
    if (txData !== expectedData.toLowerCase()) {
      return { ok: false, error: "tx data does not match operation hash" };
    }

    const receipt = await baseProvider.getTransactionReceipt(txHash);
    if (!receipt) return { pending: true };
    if (receipt.status !== 1) {
      return { ok: false, error: "anchor transaction failed on-chain" };
    }

    return { ok: true, blockNumber: receipt.blockNumber };
  } catch (error) {
    return { ok: false, error: `anchor verification error: ${error.message}` };
  }
}

async function consumeOperationAuthorization({ operationId, action, fileId, wallet }) {
  if (!operationId) {
    return { ok: false, status: 401, error: "x-operation-id header is required" };
  }
  const op = operationAuthStore.get(operationId);
  if (!op) {
    return { ok: false, status: 401, error: "operation authorization not found" };
  }
  if (Date.now() > op.expiresAt) {
    operationAuthStore.delete(operationId);
    return { ok: false, status: 401, error: "operation authorization expired" };
  }
  if (op.used) {
    return { ok: false, status: 401, error: "operation authorization already used" };
  }
  if (op.wallet !== wallet || op.action !== action || op.fileId !== fileId) {
    return { ok: false, status: 403, error: "operation authorization mismatch" };
  }
  if (!op.anchored) {
    return { ok: false, status: 401, error: "operation is not anchored on Base yet" };
  }

  op.used = true;
  op.usedAt = new Date().toISOString();

  await appendOperationLog({
    wallet: op.wallet,
    action: op.action,
    fileId: op.fileId,
    fileHash: op.fileHash,
    operationHash: op.operationHash,
    txDataText: op.txDataText,
    txHash: op.anchorTxHash || "",
    blockNumber: op.anchorBlockNumber,
    status: "executed"
  });

  return { ok: true };
}

async function ensureStorage() {
  await fsp.mkdir(filesRoot, { recursive: true });
  if (!fs.existsSync(metaFile)) {
    await fsp.writeFile(metaFile, "[]", "utf8");
  }
  if (!fs.existsSync(operationLogFile)) {
    await fsp.writeFile(operationLogFile, "[]", "utf8");
  }
  if (!fs.existsSync(feedbackLogFile)) {
    await fsp.writeFile(feedbackLogFile, "[]", "utf8");
  }
}

async function readMeta() {
  const text = await fsp.readFile(metaFile, "utf8");
  try {
    const arr = JSON.parse(text);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function writeMeta(records) {
  await fsp.writeFile(metaFile, JSON.stringify(records, null, 2), "utf8");
}

async function readOperationLog() {
  const text = await fsp.readFile(operationLogFile, "utf8");
  try {
    const arr = JSON.parse(text);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

async function appendOperationLog(log) {
  const logs = await readOperationLog();
  logs.push({ id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...log });
  await fsp.writeFile(operationLogFile, JSON.stringify(logs, null, 2), "utf8");
}

function buildFeedbackTransporter() {
  if (!FEEDBACK_SMTP_HOST || !FEEDBACK_SMTP_USER || !FEEDBACK_SMTP_PASS) {
    return null;
  }
  return nodemailer.createTransport({
    host: FEEDBACK_SMTP_HOST,
    port: FEEDBACK_SMTP_PORT,
    secure: FEEDBACK_SMTP_SECURE,
    auth: {
      user: FEEDBACK_SMTP_USER,
      pass: FEEDBACK_SMTP_PASS
    }
  });
}

async function appendFeedbackLog(entry) {
  let logs = [];
  try {
    const text = await fsp.readFile(feedbackLogFile, "utf8");
    const parsed = JSON.parse(text);
    logs = Array.isArray(parsed) ? parsed : [];
  } catch {
    logs = [];
  }
  logs.push(entry);
  await fsp.writeFile(feedbackLogFile, JSON.stringify(logs, null, 2), "utf8");
}

async function getOwnedFile(id, wallet) {
  const records = await readMeta();
  return records.find((f) => f.id === id && f.owner === wallet && f.encrypted === true) || null;
}

async function hashFile(fullPath) {
  const buffer = await fsp.readFile(fullPath);
  const digest = crypto.createHash("sha256").update(buffer).digest("hex");
  return `0x${digest}`;
}

function isLikelyBase64(value) {
  return typeof value === "string" && value.length > 0 && /^[A-Za-z0-9+/=]+$/.test(value);
}

function sanitizeClientFileName(value) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return "unnamed_file";
  }
  const asciiOnly = value
    .trim()
    .replace(/[^\x20-\x7E]/g, "_")
    .replace(/[|]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 48);
  return asciiOnly.length > 0 ? asciiOnly : "unnamed_file";
}

function buildTxAnchorData({ action, fileId, fileLabel, operationHash, issuedAt }) {
  const actionName = String(action || "").toUpperCase();
  const safeFileLabel = sanitizeClientFileName(fileLabel).toUpperCase();
  return [
    `${actionName} ${safeFileLabel}`,
    `FILE_ID:${fileId}`,
    `OP_HASH:${operationHash}`,
    `TS:${issuedAt}`
  ].join("|");
}

function normalizeAction(action) {
  const raw = String(action || "").trim().toLowerCase();
  if (raw === "upload") return "upload";
  if (raw === "view" || raw === "preview" || raw === "open" || raw === "read") return "view";
  if (raw === "download") return "download";
  if (raw === "delete" || raw === "remove") return "delete";
  return "";
}

function resolveProjectPath(inputPath, fallbackPath) {
  if (!inputPath) return fallbackPath;
  return path.isAbsolute(inputPath) ? inputPath : path.resolve(projectRoot, inputPath);
}

setInterval(() => {
  const now = Date.now();
  for (const [key, value] of loginChallengeStore.entries()) {
    if (value.expiresAt < now) loginChallengeStore.delete(key);
  }
  for (const [key, value] of operationChallengeStore.entries()) {
    if (value.expiresAt < now) operationChallengeStore.delete(key);
  }
  for (const [key, value] of operationAuthStore.entries()) {
    if (value.expiresAt < now) operationAuthStore.delete(key);
  }
}, 30_000);
