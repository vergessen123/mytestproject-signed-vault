# MyTestProject Vault

一个“签名即权限”的加密文件保险库。  
进入站点要签名，查看/下载/删除也要签名；文件在浏览器先加密再上传，服务端只保存密文。

这个项目的目标很明确：把访问权限、解密权限、操作审计，全部绑定到钱包签名上。

## 它能做什么
- 钱包签名登录（MetaMask / EVM 钱包）
- 上传、查看、下载、删除全流程签名校验
- 文件浏览器端 AES-256-GCM 加密，服务端仅存密文
- 20MB 单文件限制
- 操作哈希可链上锚定，`tx.data` 写入英文动作与文件标识
- 前端完整性固化（manifest + 签名 + 启动前验签）
- 英文 / 简体中文界面切换（默认英文）
- 站内反馈表单（邮箱地址不暴露在前端）

## 安全模型（简版）
- 文件内容和元数据都在客户端加密后再上传。
- 服务端不持有明文文件内容、明文文件名。
- 解密密钥由本地签名派生，不上传服务端。
- 没有有效签名派生密钥，任何人（包括站点拥有者）都无法看到明文。
- 敏感操作需要“签名 + 上链锚定”双确认。

## 技术栈
- 前端：原生 JS + `ethers` + `marked`
- 后端：Node.js + Express + `ethers` + JWT
- 上传处理：`multer`
- 反馈邮件：`nodemailer`
- 完整性验证：Ed25519 签名 + 文件哈希清单

## 快速开始

### 1. 安装依赖
```bash
npm install
```

### 2. 初始化前端完整性密钥（首次）
```bash
npm run integrity:keygen
```

### 3. 构建并签名前端（发布前）
```bash
npm run release:prepare
```
这一步会：
1. 生成 `public/app.bundle.js`
2. 生成 `public/integrity-manifest.json`
3. 生成 `public/integrity-signature.json`

### 4. 启动服务
普通启动：
```bash
npm run start
```

推荐启动（会先验签）：
```bash
npm run start:trusted
```

## 环境变量
可参考 `.env.example`。

核心项：
- `PORT`
- `JWT_SECRET`
- `MAX_FILE_SIZE_MB`
- `TRUSTED_ORIGINS`
- `BASE_RPC_URL`
- `BASE_CHAIN_ID`
- `BASE_CHAIN_NAME`
- `BASE_EXPLORER_TX_PREFIX`

反馈邮件（服务端配置，不会暴露给前端）：
- `FEEDBACK_EMAIL_TO`
- `FEEDBACK_SMTP_HOST`
- `FEEDBACK_SMTP_PORT`
- `FEEDBACK_SMTP_SECURE`
- `FEEDBACK_SMTP_USER`
- `FEEDBACK_SMTP_PASS`
- `FEEDBACK_FROM`

## 关于链支持
- 当前前端默认引导到 Base 主网进行锚定（开箱即用）。
- 后端锚定逻辑基于 EVM JSON-RPC，可按配置适配其他 EVM 兼容链。
- 如果要做完整多链切换（前端可选链 + 动态 explorer），建议作为下一阶段改造。

## 目录说明
- `src/client/app.js`：前端核心逻辑（签名、加密、上传、下载、i18n）
- `src/server.js`：后端 API 与链上锚定校验
- `src/integrity/frontend-integrity.mjs`：前端完整性验签工具
- `scripts/`：构建、清单、签名、受信启动脚本
- `public/`：静态资源与打包产物
- `data/`：文件密文、索引与日志（本地持久化）

## 生产建议
- 把前端签名私钥离线保管，发布机只负责签名，不承载业务服务。
- 只允许可信域名访问（`TRUSTED_ORIGINS`）。
- 给反馈接口加速率限制与风控策略。
- 定期轮换 SMTP、API Token 等敏感凭据。

## License
MIT
