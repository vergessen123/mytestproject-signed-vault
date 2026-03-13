# Project Memory (2026-03-13)

## 1) Product Snapshot
- Project: `mytestproject` (signature-gated encrypted vault).
- Core idea: wallet signature controls access and sensitive operations; files are encrypted client-side and stored as ciphertext.
- Main domain in use: `https://ver.codes`.
- Runtime model: Node.js + Express backend, static frontend bundle, local data storage in `data/`.

## 2) Architecture (Current)
- Frontend:
  - Source: `src/client/app.js`
  - Build output: `public/app.bundle.js`
  - UI entry: `public/index.html`
  - Style: `public/style.css`
  - Supports Markdown notes, file upload/view/download/delete with operation signing.
- Backend:
  - Entry: `src/server.js`
  - Auth: wallet challenge + signature verification + JWT session.
  - File path: `data/files/`
  - Metadata: `data/files-index.json`
  - Operation logs: `data/operations-log.json`
  - Feedback logs: `data/feedback-log.json`
- Integrity hardening:
  - `public/integrity-manifest.json`
  - `public/integrity-signature.json`
  - Trusted start script validates frontend before server start.

## 3) Security/Logic Model
- Encryption:
  - Files are encrypted in browser (AES-256-GCM) before upload.
  - Server stores ciphertext only.
  - Decryption key is derived locally from wallet signature (not sent to server).
- Operation control:
  - Upload/view/download/delete use operation authorization flow.
  - Operation hash + readable action/file payload are written into tx `data`.
- Chain anchor:
  - Current implementation is Base-focused in code path (`BASE_*` env and `ensureBaseNetwork` frontend flow).
  - EVM multi-chain support request exists but full refactor is still pending.

## 4) Major Changes Completed This Round
- GitHub:
  - Repo created and pushed: `https://github.com/vergessen123/mytestproject-signed-vault`
- VPS deploy:
  - Deployed to 11GB HK VPS.
  - Service managed by `systemd` (`mytestproject`), kept running continuously.
- Domain + HTTPS:
  - `ver.codes` configured to point to VPS.
  - Apache reverse proxy + Let's Encrypt certificate deployed.
  - HTTP -> HTTPS redirect active.
- Cloudflare:
  - Zone created and settings prepared by API (`SSL strict`, HTTPS rewrite, TLS settings, etc.).
  - NS propagation had mixed/transition states during session; must re-verify final active state next time.
- Frontend UX:
  - Added language switch: English + Simplified Chinese.
  - Default language is English.
  - Security manifesto updated with clearer professional wording.
  - Added explicit statement that stored website files remain encrypted and cannot be viewed without valid signature-derived key.
- Community/feedback area:
  - Removed top hint text: `Notion-like private document safe`.
  - Added bottom links:
    - X: `https://x.com/Vergessen888`
    - GitHub: `https://github.com/vergessen123`
  - Added feedback form (email address hidden from frontend).
- Feedback backend:
  - Added `POST /api/feedback` endpoint.
  - Stores feedback locally and relays via SMTP when configured.
  - Added `nodemailer` dependency and related env config.
  - Verified response with SMTP enabled: `{"ok":true,"emailed":true}`.

## 5) Current Important Files Touched
- `src/client/app.js`
- `public/index.html`
- `public/style.css`
- `src/server.js`
- `.env.example`
- `package.json`
- `package-lock.json`
- `public/app.bundle.js`
- `public/app.bundle.js.map`
- `public/integrity-manifest.json`
- `public/integrity-signature.json`

## 6) Deployment & Operations Notes
- App directory on VPS: `/opt/mytestproject`
- Service:
  - `systemctl status mytestproject`
  - `systemctl restart mytestproject`
- Health:
  - `curl http://127.0.0.1:3000/api/health`
- Public check:
  - `curl -I https://ver.codes`

## 7) Known Gaps / Next Optimization Targets
- EVM multi-chain:
  - Backend and frontend still include Base-specific naming and switch logic.
  - Need generalized chain config (per env or per user-selected chain).
- i18n depth:
  - Core UI is bilingual; some runtime toasts/errors are still English-only.
- Feedback delivery hardening:
  - Add rate limiting, anti-abuse controls, and optional captcha.
  - Add structured alerting for SMTP failure.
- Cloudflare finalization:
  - Re-check zone activation and effective edge headers after NS propagation fully settles.

## 8) Security Hygiene (Must-Do)
- Sensitive credentials were shared during operations and should be rotated:
  - Cloudflare API token.
  - Gmail app password used for SMTP.
- Keep production secrets only in server `.env`, never in frontend or Git repo.

## 9) Fast Resume Checklist (Next Session)
1. `cd mytestproject`
2. `git status --short` (review uncommitted changes)
3. Verify service: `systemctl status mytestproject` (VPS)
4. Verify domain/CDN path:
   - DNS NS/A checks
   - `curl -I https://ver.codes` headers
5. Decide next code target:
   - prioritize EVM multi-chain refactor (recommended)
   - then i18n completion + feedback abuse controls

