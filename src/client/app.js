import { BrowserProvider, formatEther } from "ethers";
import { marked } from "marked";

const connectBtn = document.getElementById("connectBtn");
const refreshBtn = document.getElementById("refreshBtn");
const refreshLogsBtn = document.getElementById("refreshLogsBtn");
const unlockKeyBtn = document.getElementById("unlockKeyBtn");
const logoutBtn = document.getElementById("logoutBtn");
const uploadForm = document.getElementById("uploadForm");
const walletText = document.getElementById("walletText");
const filesContainer = document.getElementById("filesContainer");
const opsContainer = document.getElementById("opsContainer");
const chainHint = document.getElementById("chainHint");
const langSelect = document.getElementById("langSelect");
const toast = document.getElementById("toast");
const authPanel = document.getElementById("authPanel");
const vaultPanel = document.getElementById("vaultPanel");
const manifesto = document.getElementById("manifesto");
const noteInput = document.getElementById("noteInput");
const feedbackForm = document.getElementById("feedbackForm");
const feedbackInput = document.getElementById("feedbackInput");
const feedbackContact = document.getElementById("feedbackContact");

const TOKEN_KEY = "mytestproject_vault_token";
const WALLET_KEY = "mytestproject_wallet";
const LANG_KEY = "mytestproject_lang";
const BASE_CHAIN_HEX = "0x2105";
const BASE_RPC = "https://mainnet.base.org";
const MAX_FILE_SIZE = 20 * 1024 * 1024;

const I18N = {
  en: {
    brandHint: "Professional encrypted file workspace",
    mainTitle: "Signature-Gated Encrypted Vault",
    authTitle: "Access Authorization",
    authDesc:
      "Entering this vault requires wallet signature. Download and delete require a separate signature and on-chain anchor.",
    connectBtn: "Connect MetaMask and Sign In",
    filesTitle: "Files",
    unlockKeyBtn: "Unlock Decryption Key",
    refreshBtn: "Refresh Files",
    uploadHint: "Upload text, image, PDF, and common file formats.",
    notePlaceholder: "Notes support Markdown, e.g. ## Agreement\\n- Version v2",
    uploadBtn: "Upload File",
    opsTitle: "On-Chain Activity",
    refreshLogsBtn: "Refresh Logs",
    logoutBtn: "Log out",
    walletNotConnected: "Wallet not connected",
    walletPrefix: "Wallet",
    chainHint:
      "Upload/view/download/delete all require signature and on-chain anchoring. Tx data stores English action + file name.",
    noFiles: "No files yet.",
    metadataLockedHint: 'Metadata is encrypted. Click "Unlock key" to read filename/notes.',
    cipherSize: "Cipher size",
    plainSizeHint: "Plain size hint",
    cipherSha256: "Cipher SHA256",
    uploadedAt: "Uploaded",
    retryUploadAnchor: "Retry upload anchor",
    signView: "Sign+view",
    signDownloadDecrypt: "Sign+download+decrypt",
    signDelete: "Sign+delete",
    noLogs: "No logs yet.",
    action: "action",
    fileId: "fileId",
    operationHash: "operationHash",
    txData: "txData",
    txHash: "txHash",
    time: "time",
    communityTitle: "Community & Feedback",
    communityHint: "Follow project updates or send private feedback directly to the owner.",
    xLinkLabel: "X @Vergessen888",
    githubLinkLabel: "GitHub @vergessen123",
    feedbackPlaceholder: "Share feature requests, bug reports, or security feedback...",
    feedbackContactPlaceholder: "Optional contact (Telegram / X / email)",
    feedbackSubmitBtn: "Send Feedback",
    feedbackRequired: "Please enter your feedback",
    feedbackSent: "Feedback sent successfully",
    feedbackFailed: "Failed to send feedback",
    manifestoMarkdown: `
## Security Model
- Files are encrypted in-browser with AES-256-GCM before upload
- Server stores ciphertext only (no plaintext file content or plaintext filename)
- Decryption key is derived locally from wallet signature
- Files already stored in this vault remain encrypted at rest
- Without a valid signature-derived key, nobody (including the site owner) can view plaintext
- Download/Delete still require operation signature + on-chain anchor
- On-chain tx data uses English payload: ACTION + FILE + FILE_ID + OP_HASH
`
  },
  "zh-CN": {
    brandHint: "专业的加密文件工作区",
    mainTitle: "签名授权访问的加密文件库",
    authTitle: "访问授权",
    authDesc: "进入此保险库需要钱包签名。下载和删除会再次触发独立签名，并在链上完成操作锚定。",
    connectBtn: "连接 MetaMask 并签名进入",
    filesTitle: "文件区",
    unlockKeyBtn: "解锁解密密钥",
    refreshBtn: "刷新文件",
    uploadHint: "支持上传文本、图片、PDF 和常见文件类型。",
    notePlaceholder: "备注支持 Markdown，例如：## 合同\\n- 版本 v2",
    uploadBtn: "上传文件",
    opsTitle: "链上操作记录",
    refreshLogsBtn: "刷新日志",
    logoutBtn: "退出",
    walletNotConnected: "未连接钱包",
    walletPrefix: "钱包",
    chainHint: "上传/查看/下载/删除都需要签名并上链锚定，交易 data 记录英文动作和文件名。",
    noFiles: "暂无文件。",
    metadataLockedHint: '元数据已加密。点击“解锁解密密钥”后可查看文件名和备注。',
    cipherSize: "密文大小",
    plainSizeHint: "明文大小提示",
    cipherSha256: "密文 SHA256",
    uploadedAt: "上传时间",
    retryUploadAnchor: "重试上传锚定",
    signView: "签名查看",
    signDownloadDecrypt: "签名下载并解密",
    signDelete: "签名删除",
    noLogs: "暂无日志。",
    action: "操作",
    fileId: "文件 ID",
    operationHash: "操作哈希",
    txData: "交易 data",
    txHash: "交易哈希",
    time: "时间",
    communityTitle: "社区与反馈",
    communityHint: "你可以关注项目动态，也可以直接发送私密反馈给站点拥有者。",
    xLinkLabel: "X @Vergessen888",
    githubLinkLabel: "GitHub @vergessen123",
    feedbackPlaceholder: "欢迎提交功能建议、问题反馈或安全意见...",
    feedbackContactPlaceholder: "可选联系方式（Telegram / X / 邮箱）",
    feedbackSubmitBtn: "发送反馈",
    feedbackRequired: "请先输入反馈内容",
    feedbackSent: "反馈发送成功",
    feedbackFailed: "反馈发送失败",
    manifestoMarkdown: `
## 安全模型
- 文件在浏览器端先使用 AES-256-GCM 加密，再上传
- 服务端仅保存密文（不保存明文文件内容和明文文件名）
- 解密密钥在本地由钱包签名派生，不上传服务器
- 已存放在网站中的资料也始终是密文形态
- 没有有效签名派生密钥，任何人（包括网站拥有者）都无法查看明文
- 下载/删除仍需独立签名并完成链上锚定
- 链上交易 data 采用英文负载：ACTION + FILE + FILE_ID + OP_HASH
`
  }
};

const state = {
  token: localStorage.getItem(TOKEN_KEY) || "",
  wallet: localStorage.getItem(WALLET_KEY) || "",
  lang: getInitialLang(),
  vaultKey: null,
  files: [],
  viewNameById: {}
};

applyLanguage(state.lang);
toggleUI(Boolean(state.token));
if (state.token) {
  Promise.all([loadFiles(), loadLogs()]).catch(() => logout());
}

langSelect?.addEventListener("change", (event) => {
  applyLanguage(event.target.value, { reloadData: true });
});
connectBtn?.addEventListener("click", connectAndSign);
refreshBtn?.addEventListener("click", () => loadFiles());
refreshLogsBtn?.addEventListener("click", () => loadLogs());
unlockKeyBtn?.addEventListener("click", async () => {
  try {
    await unlockVaultKey(true);
    showToast("Vault key unlocked");
    await loadFiles();
  } catch (error) {
    showToast(error.message || "Unlock failed");
  }
});
logoutBtn?.addEventListener("click", logout);
uploadForm?.addEventListener("submit", uploadFile);
feedbackForm?.addEventListener("submit", submitFeedback);

function getInitialLang() {
  const saved = localStorage.getItem(LANG_KEY);
  if (saved === "zh-CN") return "zh-CN";
  return "en";
}

function t(key) {
  const table = I18N[state.lang] || I18N.en;
  return table[key] ?? I18N.en[key] ?? key;
}

function setTextById(id, value) {
  const element = document.getElementById(id);
  if (element) {
    element.textContent = value;
  }
}

function applyLanguage(lang, options = {}) {
  state.lang = lang === "zh-CN" ? "zh-CN" : "en";
  localStorage.setItem(LANG_KEY, state.lang);
  document.documentElement.lang = state.lang;
  if (langSelect) {
    langSelect.value = state.lang;
  }

  setTextById("brandHint", t("brandHint"));
  setTextById("mainTitle", t("mainTitle"));
  setTextById("authTitle", t("authTitle"));
  setTextById("authDesc", t("authDesc"));
  setTextById("filesTitle", t("filesTitle"));
  setTextById("opsTitle", t("opsTitle"));
  if (connectBtn) connectBtn.textContent = t("connectBtn");
  if (unlockKeyBtn) unlockKeyBtn.textContent = t("unlockKeyBtn");
  if (refreshBtn) refreshBtn.textContent = t("refreshBtn");
  if (refreshLogsBtn) refreshLogsBtn.textContent = t("refreshLogsBtn");
  if (logoutBtn) logoutBtn.textContent = t("logoutBtn");
  if (noteInput) noteInput.placeholder = t("notePlaceholder");
  setTextById("uploadHint", t("uploadHint"));
  setTextById("uploadBtn", t("uploadBtn"));
  setTextById("communityTitle", t("communityTitle"));
  setTextById("communityHint", t("communityHint"));
  setTextById("xLinkLabel", t("xLinkLabel"));
  setTextById("githubLinkLabel", t("githubLinkLabel"));
  setTextById("feedbackSubmitBtn", t("feedbackSubmitBtn"));
  manifesto.innerHTML = marked.parse(t("manifestoMarkdown"));
  if (feedbackInput) feedbackInput.placeholder = t("feedbackPlaceholder");
  if (feedbackContact) feedbackContact.placeholder = t("feedbackContactPlaceholder");

  toggleUI(Boolean(state.token));
  if (chainHint) {
    chainHint.textContent = t("chainHint");
  }

  if (options.reloadData && state.token) {
    Promise.all([loadFiles(), loadLogs()]).catch(() => null);
  }
}

async function submitFeedback(event) {
  event.preventDefault();
  const content = String(feedbackInput?.value || "").trim();
  const contact = String(feedbackContact?.value || "").trim();
  if (!content) {
    showToast(t("feedbackRequired"));
    return;
  }

  try {
    const resp = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, contact })
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || t("feedbackFailed"));
    }
    feedbackForm?.reset();
    showToast(t("feedbackSent"));
  } catch (error) {
    showToast(error.message || t("feedbackFailed"));
  }
}

async function connectAndSign() {
  if (!window.ethereum) {
    showToast("Please install MetaMask");
    return;
  }

  try {
    const signer = await getSigner();
    const address = await signer.getAddress();
    const challengeResp = await fetch(`/api/auth/challenge?address=${encodeURIComponent(address)}`);
    const challengeData = await challengeResp.json();
    if (!challengeResp.ok) {
      throw new Error(challengeData.error || "Failed to get login challenge");
    }

    const signature = await signer.signMessage(challengeData.message);
    const verifyResp = await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        challengeId: challengeData.challengeId,
        signature,
        address
      })
    });
    const verifyData = await verifyResp.json();
    if (!verifyResp.ok) {
      throw new Error(verifyData.error || "Login signature verification failed");
    }

    state.token = verifyData.token;
    state.wallet = verifyData.wallet;
    state.vaultKey = null;
    localStorage.setItem(TOKEN_KEY, state.token);
    localStorage.setItem(WALLET_KEY, state.wallet);
    toggleUI(true);
    showToast("Login success");
    await Promise.all([loadFiles(), loadLogs()]);
  } catch (error) {
    showToast(error.message || "Login failed");
  }
}

async function uploadFile(event) {
  event.preventDefault();
  const fileInput = document.getElementById("fileInput");
  const file = fileInput?.files?.[0];
  if (!file) {
    showToast("Please select a file");
    return;
  }
  if (file.size > MAX_FILE_SIZE) {
    showToast("File is larger than 20MB");
    return;
  }

  try {
    const encrypted = await encryptFilePayload(file, noteInput.value || "");
    const form = new FormData();
    form.append("file", encrypted.cipherBlob, "vault-cipher.bin");
    form.append("encrypted", "true");
    form.append("encVersion", "vault-e2ee-v1");
    form.append("fileIv", encrypted.fileIvB64);
    form.append("metaIv", encrypted.metaIvB64);
    form.append("metaCipher", encrypted.metaCipherB64);
    form.append("plaintextSize", String(file.size));

    const resp = await fetch("/api/files/upload", {
      method: "POST",
      headers: { Authorization: `Bearer ${state.token}` },
      body: form
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error(data.error || "Upload failed");
    }

    const uploadedId = data?.file?.id;
    uploadForm.reset();
    await loadFiles();

    if (uploadedId) {
      const fileLabel = sanitizeClientLabel(file.name || `file_${uploadedId.slice(0, 8)}`);
      const anchored = await withSensitiveAuthorization("upload", uploadedId, fileLabel, async () => {});
      if (!anchored) {
        showToast("Upload saved. Chain record pending, click Anchor upload to retry.");
      } else {
        showToast("Upload recorded on-chain");
      }
    } else {
      showToast("Encrypted upload success");
    }
    await loadLogs();
  } catch (error) {
    showToast(error.message || "Upload failed");
  }
}

async function loadFiles() {
  const resp = await authedFetch("/api/files");
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || "Failed to load files");
  }

  state.files = data.files || [];
  const viewFiles = await buildViewFiles(state.files);
  state.viewNameById = Object.fromEntries(viewFiles.map((item) => [item.id, item.displayName]));
  renderFiles(viewFiles);
}

async function buildViewFiles(files) {
  const out = [];
  for (const item of files) {
    const view = {
      ...item,
      displayName: `Encrypted file ${item.id.slice(0, 8)}`,
      displayMime: "encrypted/octet-stream",
      displayNote: "",
      canDecryptMeta: false
    };
    if (state.vaultKey) {
      try {
        const meta = await decryptMeta(item);
        view.displayName = meta.name || view.displayName;
        view.displayMime = meta.mime || view.displayMime;
        view.displayNote = meta.note || "";
        view.canDecryptMeta = true;
      } catch {
        view.displayNote = "";
      }
    }
    out.push(view);
  }
  return out;
}

function renderFiles(files) {
  if (!files.length) {
    filesContainer.innerHTML = `<article class="file-item"><p class="file-meta">${escapeHtml(t("noFiles"))}</p></article>`;
    return;
  }

  filesContainer.innerHTML = files
    .map((item) => {
      const noteHtml = item.displayNote
        ? `<div class="note markdown">${marked.parse(escapeHtml(item.displayNote))}</div>`
        : "";
      const lockHint = item.canDecryptMeta
        ? ""
        : `<p class="file-meta">${escapeHtml(t("metadataLockedHint"))}</p>`;
      return `
        <article class="file-item">
          <p class="file-title">${escapeHtml(item.displayName)}</p>
          <p class="file-meta">${escapeHtml(t("cipherSize"))}: ${bytesToSize(item.cipherSize)} · ${escapeHtml(item.displayMime)}</p>
          <p class="file-meta">${escapeHtml(t("plainSizeHint"))}: ${bytesToSize(item.plaintextSizeHint || 0)}</p>
          <p class="file-meta">${escapeHtml(t("cipherSha256"))}: ${escapeHtml(item.sha256 || "-")}</p>
          <p class="file-meta">${escapeHtml(t("uploadedAt"))}: ${new Date(item.uploadedAt).toLocaleString()}</p>
          ${lockHint}
          ${noteHtml}
          <div class="file-actions">
            <button class="btn btn-subtle" data-action="anchor-upload" data-id="${item.id}">${escapeHtml(
              t("retryUploadAnchor")
            )}</button>
            <button class="btn btn-subtle" data-action="view" data-id="${item.id}">${escapeHtml(t("signView"))}</button>
            <button class="btn btn-subtle" data-action="download" data-id="${item.id}">${escapeHtml(
              t("signDownloadDecrypt")
            )}</button>
            <button class="btn btn-danger" data-action="delete" data-id="${item.id}">${escapeHtml(t("signDelete"))}</button>
          </div>
        </article>
      `;
    })
    .join("");

  filesContainer.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.id;
      const action = btn.dataset.action;
      const target = state.files.find((f) => f.id === id);
      if (!target) return;
      const fileLabel = await resolveFileLabelForChain(target, id);

      if (action === "view") {
        await withSensitiveAuthorization("view", id, fileLabel, (operationId) => viewAndDecrypt(target, operationId));
      }
      if (action === "download") {
        await withSensitiveAuthorization("download", id, fileLabel, (operationId) =>
          downloadAndDecrypt(target, operationId)
        );
      }
      if (action === "delete") {
        await withSensitiveAuthorization("delete", id, fileLabel, (operationId) => deleteFile(id, operationId));
      }
      if (action === "anchor-upload") {
        await withSensitiveAuthorization("upload", id, fileLabel, async () => {
          showToast("Upload anchor success");
        });
      }
    });
  });
}

async function withSensitiveAuthorization(action, fileId, clientFileName, executor) {
  try {
    const signer = await getSigner();
    const wallet = (await signer.getAddress()).toLowerCase();
    if (wallet !== state.wallet) {
      throw new Error("Current wallet does not match login wallet");
    }

    const prepareData = await prepareOperation(action, fileId, clientFileName);

    await ensureBaseNetwork();
    const opSignature = await signer.signMessage(prepareData.message);
    const verifyResp = await authedFetch("/api/ops/verify-sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        opChallengeId: prepareData.opChallengeId,
        signature: opSignature
      })
    });
    const verifyData = await verifyResp.json();
    if (!verifyResp.ok) {
      throw new Error(verifyData.error || "Operation signature verification failed");
    }
    if (!verifyData.txDataHex) {
      throw new Error("Server did not return tx data");
    }

    const tx = await signer.sendTransaction({
      to: wallet,
      data: verifyData.txDataHex,
      value: 0n
    });
    const receipt = await tx.wait(1);
    const gasEth = formatEther((receipt.gasUsed || 0n) * (receipt.gasPrice || tx.gasPrice || 0n));

    const anchorResp = await authedFetch("/api/ops/anchor", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        operationId: verifyData.operationId,
        txHash: tx.hash
      })
    });
    const anchorData = await anchorResp.json();
    if (!anchorResp.ok) {
      throw new Error(anchorData.error || "Chain anchor verification failed");
    }

    await executor(verifyData.operationId);
    await loadLogs();
    showToast(`Anchor success, gas ~${Number(gasEth).toFixed(6)} ETH`);
    return true;
  } catch (error) {
    showToast(error.message || "Sensitive operation failed");
    return false;
  }
}

async function prepareOperation(action, fileId, clientFileName) {
  const first = await authedFetch("/api/ops/prepare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, fileId, clientFileName })
  });
  const firstData = await first.json();
  if (first.ok) return firstData;

  const canFallback =
    action === "view" && typeof firstData?.error === "string" && firstData.error.toLowerCase().includes("unsupported");
  if (!canFallback) {
    throw new Error(firstData.error || "Prepare operation failed");
  }

  const fallback = await authedFetch("/api/ops/prepare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "download", fileId, clientFileName })
  });
  const fallbackData = await fallback.json();
  if (!fallback.ok) {
    throw new Error(fallbackData.error || "Prepare operation failed");
  }
  return fallbackData;
}

async function downloadAndDecrypt(fileRecord, operationId) {
  const resp = await authedFetch(`/api/files/${fileRecord.id}/download`, {
    headers: { "x-operation-id": operationId }
  });
  if (!resp.ok) {
    const data = await resp.json();
    throw new Error(data.error || "Download failed");
  }

  const key = await unlockVaultKey(false);
  const meta = await decryptMeta(fileRecord);
  const cipherBuffer = await resp.arrayBuffer();
  const fileIv = base64ToBytes(fileRecord.enc.fileIv);
  const plainBuffer = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fileIv }, key, cipherBuffer);

  const mime = meta.mime || "application/octet-stream";
  const fileName = meta.name || `${fileRecord.id}.bin`;
  const blob = new Blob([plainBuffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function viewAndDecrypt(fileRecord, operationId) {
  const resp = await authedFetch(`/api/files/${fileRecord.id}/content`, {
    headers: { "x-operation-id": operationId }
  });
  if (!resp.ok) {
    const data = await resp.json();
    throw new Error(data.error || "View failed");
  }

  const key = await unlockVaultKey(false);
  const meta = await decryptMeta(fileRecord);
  const cipherBuffer = await resp.arrayBuffer();
  const fileIv = base64ToBytes(fileRecord.enc.fileIv);
  const plainBuffer = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fileIv }, key, cipherBuffer);
  const blob = new Blob([plainBuffer], { type: meta.mime || "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank", "noopener,noreferrer");
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function deleteFile(fileId, operationId) {
  const resp = await authedFetch(`/api/files/${fileId}`, {
    method: "DELETE",
    headers: { "x-operation-id": operationId }
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || "Delete failed");
  }
  await loadFiles();
  showToast("Delete success");
}

async function loadLogs() {
  const resp = await authedFetch("/api/ops/logs");
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || "Failed to load logs");
  }
  chainHint.textContent = t("chainHint");
  renderLogs(data.logs || []);
}

function renderLogs(logs) {
  if (!logs.length) {
    opsContainer.innerHTML = `<article class="ops-item"><p>${escapeHtml(t("noLogs"))}</p></article>`;
    return;
  }
  opsContainer.innerHTML = logs
    .map((log) => {
      const txPart = log.txHash
        ? `<p>${escapeHtml(t("txHash"))}: <a href="https://basescan.org/tx/${escapeHtml(log.txHash)}" target="_blank" rel="noreferrer noopener">${escapeHtml(log.txHash)}</a></p>`
        : "";
      const txDataPart = log.txDataText ? `<p>${escapeHtml(t("txData"))}: ${escapeHtml(log.txDataText)}</p>` : "";
      return `
        <article class="ops-item">
          <span class="ops-status">${escapeHtml(log.status || "unknown")}</span>
          <p>${escapeHtml(t("action"))}: ${escapeHtml(log.action || "-")}</p>
          <p>${escapeHtml(t("fileId"))}: ${escapeHtml(log.fileId || "-")}</p>
          <p>${escapeHtml(t("operationHash"))}: ${escapeHtml(log.operationHash || "-")}</p>
          ${txDataPart}
          ${txPart}
          <p>${escapeHtml(t("time"))}: ${new Date(log.createdAt).toLocaleString()}</p>
        </article>
      `;
    })
    .join("");
}

async function resolveFileLabelForChain(fileRecord, fileId) {
  const fallback = sanitizeClientLabel(state.viewNameById[fileId] || `file_${fileId.slice(0, 8)}`);
  try {
    await unlockVaultKey(false);
    const meta = await decryptMeta(fileRecord);
    const fileName = typeof meta?.name === "string" ? meta.name : "";
    return sanitizeClientLabel(fileName || fallback);
  } catch {
    return fallback;
  }
}

async function encryptFilePayload(file, note) {
  const key = await unlockVaultKey(false);
  const fileIv = crypto.getRandomValues(new Uint8Array(12));
  const metaIv = crypto.getRandomValues(new Uint8Array(12));
  const fileBuffer = await file.arrayBuffer();
  const cipherBuffer = await crypto.subtle.encrypt({ name: "AES-GCM", iv: fileIv }, key, fileBuffer);

  const meta = {
    name: file.name,
    mime: file.type || "application/octet-stream",
    note: String(note || ""),
    createdAt: new Date().toISOString()
  };
  const metaPlain = new TextEncoder().encode(JSON.stringify(meta));
  const metaCipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: metaIv }, key, metaPlain);

  return {
    cipherBlob: new Blob([cipherBuffer], { type: "application/octet-stream" }),
    fileIvB64: bytesToBase64(new Uint8Array(fileIv)),
    metaIvB64: bytesToBase64(new Uint8Array(metaIv)),
    metaCipherB64: bytesToBase64(new Uint8Array(metaCipher))
  };
}

async function decryptMeta(fileRecord) {
  if (!fileRecord?.enc?.metaCipher || !fileRecord?.enc?.metaIv) {
    throw new Error("Encrypted metadata missing");
  }
  const key = await unlockVaultKey(false);
  const metaCipher = base64ToBytes(fileRecord.enc.metaCipher);
  const metaIv = base64ToBytes(fileRecord.enc.metaIv);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: metaIv }, key, metaCipher);
  return JSON.parse(new TextDecoder().decode(plain));
}

async function unlockVaultKey(forceResign) {
  if (state.vaultKey && !forceResign) {
    return state.vaultKey;
  }
  const signer = await getSigner();
  const wallet = (await signer.getAddress()).toLowerCase();
  if (wallet !== state.wallet) {
    throw new Error("Current wallet does not match login wallet");
  }

  const message = [
    "Vault Local Encryption Key",
    `Wallet: ${wallet}`,
    `Domain: ${window.location.host}`,
    "Version: e2ee-v1",
    "",
    "This signature stays local and derives your decryption key."
  ].join("\n");
  const signature = await signer.signMessage(message);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(signature));
  const key = await crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
  state.vaultKey = key;
  return key;
}

async function authedFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${state.token}`);
  const resp = await fetch(url, { ...options, headers });
  if (resp.status === 401) {
    logout();
    throw new Error("Session expired, please login again");
  }
  return resp;
}

async function getSigner() {
  if (!window.ethereum) {
    throw new Error("Please install MetaMask");
  }
  const provider = new BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  return provider.getSigner();
}

async function ensureBaseNetwork() {
  const chainId = await window.ethereum.request({ method: "eth_chainId" });
  if (String(chainId).toLowerCase() === BASE_CHAIN_HEX) {
    return;
  }
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: BASE_CHAIN_HEX }]
    });
  } catch (switchError) {
    if (switchError?.code !== 4902) {
      throw new Error("Please switch to Base network first");
    }
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId: BASE_CHAIN_HEX,
          chainName: "Base Mainnet",
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: [BASE_RPC],
          blockExplorerUrls: ["https://basescan.org"]
        }
      ]
    });
  }
}

function logout() {
  state.token = "";
  state.wallet = "";
  state.vaultKey = null;
  state.files = [];
  state.viewNameById = {};
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(WALLET_KEY);
  toggleUI(false);
  filesContainer.innerHTML = "";
  opsContainer.innerHTML = "";
  showToast("Logged out");
}

function toggleUI(authed) {
  authPanel.classList.toggle("hidden", authed);
  vaultPanel.classList.toggle("hidden", !authed);
  logoutBtn.classList.toggle("hidden", !authed);
  unlockKeyBtn.classList.toggle("hidden", !authed);
  if (authed && state.wallet) {
    walletText.textContent = `${t("walletPrefix")} ${shortAddress(state.wallet)}`;
  } else {
    walletText.textContent = t("walletNotConnected");
  }
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function bytesToBase64(bytes) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function bytesToSize(bytes) {
  if (!bytes && bytes !== 0) return "-";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${value.toFixed(value >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function shortAddress(addr) {
  if (!addr || addr.length < 10) return addr || "";
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeClientLabel(value) {
  const label = String(value || "unnamed_file")
    .replace(/[^\x20-\x7E]/g, "_")
    .replace(/[|]/g, "_")
    .replace(/\s+/g, "_")
    .slice(0, 48);
  return label.length > 0 ? label : "unnamed_file";
}
