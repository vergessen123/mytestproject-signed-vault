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
const toast = document.getElementById("toast");
const authPanel = document.getElementById("authPanel");
const vaultPanel = document.getElementById("vaultPanel");
const manifesto = document.getElementById("manifesto");
const noteInput = document.getElementById("noteInput");

const TOKEN_KEY = "mytestproject_vault_token";
const WALLET_KEY = "mytestproject_wallet";
const BASE_CHAIN_HEX = "0x2105";
const BASE_RPC = "https://mainnet.base.org";
const MAX_FILE_SIZE = 20 * 1024 * 1024;

manifesto.innerHTML = marked.parse(`
## Security Model
- Files are encrypted in-browser with AES-256-GCM before upload
- Server stores ciphertext only (no plaintext file content or plaintext filename)
- Decryption key is derived locally from wallet signature
- Download/Delete still require operation signature + Base anchor
- On-chain tx data uses English payload: ACTION + FILE + FILE_ID + OP_HASH
`);

const state = {
  token: localStorage.getItem(TOKEN_KEY) || "",
  wallet: localStorage.getItem(WALLET_KEY) || "",
  vaultKey: null,
  files: [],
  viewNameById: {}
};

toggleUI(Boolean(state.token));
if (state.token) {
  Promise.all([loadFiles(), loadLogs()]).catch(() => logout());
}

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
    filesContainer.innerHTML = `<article class="file-item"><p class="file-meta">No files yet.</p></article>`;
    return;
  }

  filesContainer.innerHTML = files
    .map((item) => {
      const noteHtml = item.displayNote
        ? `<div class="note markdown">${marked.parse(escapeHtml(item.displayNote))}</div>`
        : "";
      const lockHint = item.canDecryptMeta
        ? ""
        : `<p class="file-meta">Metadata is encrypted. Click "Unlock key" to read filename/notes.</p>`;
      return `
        <article class="file-item">
          <p class="file-title">${escapeHtml(item.displayName)}</p>
          <p class="file-meta">Cipher size: ${bytesToSize(item.cipherSize)} · ${escapeHtml(item.displayMime)}</p>
          <p class="file-meta">Plain size hint: ${bytesToSize(item.plaintextSizeHint || 0)}</p>
          <p class="file-meta">Cipher SHA256: ${escapeHtml(item.sha256 || "-")}</p>
          <p class="file-meta">Uploaded: ${new Date(item.uploadedAt).toLocaleString()}</p>
          ${lockHint}
          ${noteHtml}
          <div class="file-actions">
            <button class="btn btn-subtle" data-action="anchor-upload" data-id="${item.id}">Retry upload anchor</button>
            <button class="btn btn-subtle" data-action="view" data-id="${item.id}">Sign+view</button>
            <button class="btn btn-subtle" data-action="download" data-id="${item.id}">Sign+download+decrypt</button>
            <button class="btn btn-danger" data-action="delete" data-id="${item.id}">Sign+delete</button>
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
  chainHint.textContent =
    "Upload/view/download/delete are all signed and anchored. Tx data contains English action + file name.";
  renderLogs(data.logs || []);
}

function renderLogs(logs) {
  if (!logs.length) {
    opsContainer.innerHTML = `<article class="ops-item"><p>No logs yet.</p></article>`;
    return;
  }
  opsContainer.innerHTML = logs
    .map((log) => {
      const txPart = log.txHash
        ? `<p>txHash: <a href="https://basescan.org/tx/${escapeHtml(log.txHash)}" target="_blank" rel="noreferrer noopener">${escapeHtml(log.txHash)}</a></p>`
        : "";
      const txDataPart = log.txDataText ? `<p>txData: ${escapeHtml(log.txDataText)}</p>` : "";
      return `
        <article class="ops-item">
          <span class="ops-status">${escapeHtml(log.status || "unknown")}</span>
          <p>action: ${escapeHtml(log.action || "-")}</p>
          <p>fileId: ${escapeHtml(log.fileId || "-")}</p>
          <p>operationHash: ${escapeHtml(log.operationHash || "-")}</p>
          ${txDataPart}
          ${txPart}
          <p>time: ${new Date(log.createdAt).toLocaleString()}</p>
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
    walletText.textContent = `Wallet ${shortAddress(state.wallet)}`;
  } else {
    walletText.textContent = "Wallet not connected";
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
