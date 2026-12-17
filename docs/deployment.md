# EdgeOne 在线部署说明

这份说明对应 EdgeOne Makers 免费套餐。免费版没有 SLA，配额耗尽时函数会暂停；公开使用前请先确认这些限制。当前的在线实现使用 PostgreSQL 存储运行状态和免费版的 Cloud Functions，Blob 暂未进入核心链路。

## 1. 前置条件

1. 工作空间已开通免费版 PostgreSQL。申请入口在 `存储 → PostgreSQL`。
2. 在 SQL 编辑器执行 [`sql/001_init.sql`](../sql/001_init.sql)，创建运行记录表、加密配置表和 `mst_create_run` 配额函数。
3. KV 不是必需项。已经申请的 KV 可留作后续边缘缓存，不影响本版本。

## 2. 两个 EdgeOne 项目

Runner 必须没有数据库、SSO、会话和评审密钥。不要把它与控制函数放在同一个环境变量集合里。免费版允许创建多个项目。

### 控制项目和页面

- 根目录：仓库根目录。
- 构建命令：`npm run build`。
- 静态输出目录：`dist/web`（构建时由 `web/` 复制）。
- Cloud Functions 目录：仓库根的 `cloud-functions/`（已经随仓库提供打包后的函数）。
- 环境变量：按根目录 [`.env.example`](../.env.example) 填写。

控制项目提供：

- 静态页面；
- `/api/config`、`/api/auth/*`；
- `/api/runs*`、`/api/admin/capabilities*`。

它不会访问用户填写的模型地址。

### Runner 项目

- 根目录：`deploy/edgeone-runner`。
- 只需要 `cloud-functions/` 和 `edgeone.json`。
- 环境变量：按 [`deploy/edgeone-runner/.env.example`](../deploy/edgeone-runner/.env.example) 填写。
- 不绑定 PostgreSQL，不设置 `MST_SSO_SECRET`、`MST_SESSION_SECRET`、`MST_CONFIG_KEY` 或 new-api 令牌。
- 将 Runner 的完整函数地址填到控制项目的 `MST_RUNNER_URL`，例如 `https://<runner-domain>/api/runner`。

Runner 唯一接受短时签名服务令牌保护的 POST；令牌绑定请求体的 SHA-256，篡改 URL、模型或请求体会返回 401。它默认只访问公网，只允许 443、8443、8080、8000 端口，拒绝私网、回环、云元数据、DNS 重绑定和内网跳转，不跟随重定向，也不读取环境代理。

## 3. 必需配置

生成随机值：

```bash
openssl rand -base64 32   # MST_CONFIG_KEY
openssl rand -hex 32      # MST_SSO_SECRET / MST_SESSION_SECRET / MST_RUNNER_SECRET
```

同一个变量在两处出现的值必须一致：

| 变量 | new-api | 控制项目 | Runner 项目 |
|---|---|---|---|
| `MST_TEST_SITE_URL` | 是 | 否 | 否 |
| `MST_SSO_SECRET` | 是 | 是 | 否 |
| `MST_SESSION_SECRET` | 否 | 是 | 否 |
| `MST_NEW_API_URL` | 否 | 是 | 否 |
| `MST_RUNNER_SECRET` | 否 | 是 | 是 |
| `MST_RUNNER_URL` | 否 | 是 | 否 |
| `MST_PG_URL` / `MST_PG_SECRET_KEY` | 否 | 是 | 否 |
| `MST_CONFIG_KEY` | 否 | 是 | 否 |

`MST_TEST_SITE_URL` 填控制项目的前端根地址，例如 `https://modeltest.example.com`。`MST_NEW_API_URL` 填 new-api 的根地址，例如 `https://api.example.com`。`MST_PG_URL` 和私钥也可以使用绑定 PostgreSQL 后由平台注入的 `MY_PG_URL` / `MY_PG_SECRET_KEY`。

## 4. new-api 接入

1. 在 new-api 进程环境里设置：
   - `MST_TEST_SITE_URL`
   - `MST_SSO_SECRET`（与控制项目相同）
2. 部署包含以下改动的 new-api：
   - 顶部导航“模型服务测试”开关；
   - `GET /api/model-test/start`，校验当前 new-api 登录态后签发 120 秒的有效身份票据并跳转到测试站；
   - 测试站 `/api/auth/callback` 校验签名后建立自己的 HttpOnly 会话。
3. 管理员在「系统设置 → 运营设置 → 顶栏管理」打开“模型服务测试”。入口只对已登录且有效的 new-api 用户显示。管理员可在同一处关闭入口。

票据通过 `aud=model-service-test` 限定用途；测试站不会得到 new-api 的登录 Cookie 或长期令牌。测试站关闭或停用用户后，已有会话最长保留 8 小时。

## 5. 管理员评审配置

管理员在测试站顶部进入「评测模型」：

- 可填写评审服务协议、地址、模型、API Key、超时、最大输出和启用状态；
- API Key 用 `MST_CONFIG_KEY` 的 AES-256-GCM 密文保存；
- 列表只返回 `••••xxxx` 形式的尾号；
- 移除 `MST_CONFIG_KEY` 后不能新增或更新 Key，但已有列表仍可读。

这保护数据库、备份、日志和导出文件中的 Key；拥有 EdgeOne 项目控制台或部署权限的人仍可能读取环境变量并解密。需要防平台管理员时使用独立 KMS，当前免费套餐不默认提供。

## 6. 限制与会再次核实的项目

- 免费版 Cloud Functions 单次最多 120 秒；Runner 默认 100 秒，留出控制函数外层开销。两者都配置了 `maxDuration: 120`。
- 免费版请求和响应体上限 6MB。在线执行步骤只把指标摘要返回前端，不把上游流原样转发；缓存题面较大时仍需在部署前确认可接受。
- PostgreSQL 免费版 100MB、7 天无请求自动暂停。运行记录和配置都用它，长期运行要增加清理策略。
- 免费版日志只保留 24 小时；需要保留的审计摘要要异步写入自己的表，本版暂未实现独立审计表。
- 每日次数、活跃任务数和每个用户同时 1 个任务已经由 `mst_create_run` 在同一事务中检查。**尚未实现**每用户函数秒数、每步并发/幂等抢占退出和 EdgeOne WAF 的单独规则配置；在公开订阅量增大前必须补上，不能把当前默认值当成完整防滥用。
- **尚未在真实 EdgeOne 免费套餐上部署验证**。本机测试验证了核心、离线版、内存版在线流程、Runner 边界和 PostgreSQL 迁移中的建表与活跃任务配额；数据库 Data API 的真实连通、函数平台行为、免费套餐配额和实际域名仍需在审核通过后逐项确认。
- **评审模型配置已经可以加密保存和管理，但还没有接上在线测试场景的语义评分执行**。基础测试目前不依赖模型评审。
