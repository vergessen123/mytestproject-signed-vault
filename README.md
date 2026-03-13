# MyTestProject Vault

当前版本已加入前端完整性固化机制：
- 版本哈希清单（`integrity-manifest.json`）
- Ed25519 签名发布（`integrity-signature.json`）
- 受信本地启动（启动前验签 + 验文件哈希）

同时保留：
- 20MB 限制
- 文件端到端加密（服务端只存密文）
- 上传/查看/下载/删除操作签名 + Base 链锚定
- 交易 `input data` 使用英文可读载荷（示例：`DELETE CONTRACT_PDF|FILE_ID:...`）

## 一次性初始化

```bash
npm install
npm run integrity:keygen
```

## 每次发布（固化流程）

```bash
npm run release:prepare
```

这会执行：
1. 前端本地打包（`public/app.bundle.js`）
2. 生成哈希清单（`public/integrity-manifest.json`）
3. 使用私钥签名清单（`public/integrity-signature.json`）

## 普通启动

```bash
npm run start
```

## 受信本地启动（推荐）

```bash
npm run start:trusted
```

`start:trusted` 会在启动前自动验证：
- 清单签名是否有效
- 清单哈希是否与实际文件一致
- `public/` 是否出现清单外文件（严格模式）

## 关键路径

- 前端源码：`src/client/app.js`
- 后端服务：`src/server.js`
- 完整性工具：`src/integrity/frontend-integrity.mjs`
- 构建与签名脚本：`scripts/`
- 公钥：`release/keys/integrity_public.pem`
- 私钥：`release/keys/integrity_private.pem`（仅本机，勿外传）

## 注意

- 生产环境建议把私钥离线保管，发布机只做签名，不承载服务。
- `FRONTEND_INTEGRITY_ENFORCE=true` 时，验签失败会阻止服务启动。
