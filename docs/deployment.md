# EdgeOne 在线部署说明（方案 A：无数据库邀请制）

在线版现在不依赖 EdgeOne PostgreSQL、KV 或 Blob，也不在服务端保存 Run。浏览器持有本次测试的计划、步骤结果和报告，并在本机浏览器历史中保存最近 20 条。服务端只做三件事：

- new-api 登录票据校验和测试站会话；
- 每一轮的单步模型请求（交给隔离 Runner）；
- 重新生成测试计划，校验并执行浏览器提交的下一步。

## 1. 两个 EdgeOne 项目

Runner 和控制项目分开；Runner 不持有 SSO、会话、new-api 或数据库密钥。免费版可以创建多个项目。

### 页面 + 无状态控制函数

- 根目录：仓库根目录。
- 静态输出目录：`dist/web`。
- Cloud Functions 目录：仓库根的 `cloud-functions/`（已随仓库打包）。
- 环境变量：按根目录 [`.env.example`](../.env.example) 填写。
- 提供：`/api/config`、`/api/auth/*`、`/api/test/start`、`/api/test/step`、`/api/test/cancel`。
- 不提供 `/api/runs` 历史接口，也不提供管理员评审配置接口。
- 不连接 PostgreSQL/KV/Blob。

### Runner

- 根目录：`deploy/edgeone-runner`。
- 环境变量见 [`deploy/edgeone-runner/.env.example`](../deploy/edgeone-runner/.env.example)。
- 将 Runner 的完整函数地址填到控制项目的 `MST_RUNNER_URL`，例如 `https://<runner-domain>/api/runner`。
- 只验证短时 Runner 服务令牌，执行一个固定步骤；不保存状态、不持有 new-api 或会话密钥。

Runner 默认只访问公网、只允许 443/8443/8080/8000 端口，拒绝私网、回环、云元数据、DNS 重绑定和内网跳转，不跟随重定向。

## 2. 必需环境变量

生成随机值：

```bash
openssl rand -hex 32   # MST_SSO_SECRET、MST_SESSION_SECRET、MST_RUNNER_SECRET 各生成一个
```

| 变量 | new-api | 控制项目 | Runner 项目 |
|---|---|---|---|
| `MST_TEST_SITE_URL` | 是 | 否 | 否 |
| `MST_SSO_SECRET` | 是 | 是 | 否 |
| `MST_SESSION_SECRET` | 否 | 是 | 否 |
| `MST_NEW_API_URL` | 否 | 是 | 否 |
| `MST_RUNNER_SECRET` | 否 | 是 | 是 |
| `MST_RUNNER_URL` | 否 | 是 | 否 |
| `MST_PUBLIC_ORIGIN` | 否 | 建议 | 否 |
| `MST_ALLOWED_USER_IDS` | 否 | 可填 | 否 |
| `MST_ALLOW_ALL_USERS` | 否 | 可填 | 否 |
| `MST_OFFLINE_DOWNLOAD_URL` | 否 | 可填 | 否 |

`MST_TEST_SITE_URL` 是控制项目的页面根地址，例如 `https://modeltest.example.com`；`MST_NEW_API_URL` 是 new-api 根地址，例如 `https://api.example.com`。

`MST_PUBLIC_ORIGIN` 填控制站的正式 HTTPS 地址，例如 `https://testmaas.ovaijisuan.com`。EdgeOne 自定义域名转发时可能改写 `request.url` 的内部主机名；写请求的同源校验会接受浏览器的 `Sec-Fetch-Site: same-origin`、代理的 Host / X-Forwarded-Host，或这个显式配置的地址。建议明确填写。

### 离线版下载按钮

控制项目的页面、登录页、邀请提示和开始测试页都会显示“下载离线版”按钮。链接来自 `/api/config` 的 `offlineDownloadUrl`，每次请求都会读取 EdgeOne 控制项目的 `MST_OFFLINE_DOWNLOAD_URL`：

- 不设置：默认指向 `https://github.com/reputationly/model-service-test/releases/latest`，始终是当前最新 Release；
- 设置成任意 HTTP(S) URL：按钮指向该地址，可以换成自己的镜像或固定版本；
- 设置成 `off` 或空字符串：隐藏按钮；非 HTTP(S) 地址也会隐藏。

修改这个变量后刷新站点或按 EdgeOne 要求重新部署项目，不需要改代码。按钮新窗口打开，不占用当前测试页。

这个按钮只属于在线版；离线包的 `/api/config` 不包含 `offlineDownloadUrl`，页面也不会渲染下载入口。

### 邀请名单

默认只有 new-api 管理员（role ≥ 10）能使用在线测试。给其他用户开放：

- 在 `MST_ALLOWED_USER_IDS` 填 new-api 用户编号，逗号分隔，例如 `12,34`；
- 或设置 `MST_ALLOW_ALL_USERS=1`，对全部有效登录用户开放。

邀请名单是环境变量，不在数据库中。修改后重新部署控制项目即可生效；已有测试站会话会按包内 8 小时有效期保留。没有服务端每日次数、并发数或函数秒数配额，这是方案 A 接受的取舍。

## 3. new-api 接入

1. new-api 环境里设置 `MST_TEST_SITE_URL` 和 `MST_SSO_SECRET`（与控制项目相同）。
2. 部署已包含「模型测试」入口的 new-api 版本。顶栏入口进入 new-api 内部路由 `/model-test`，测试站显示在该页面的 iframe 中，不再新开页签。iframe 以 `GET /api/model-test/start?embed=1` 用当前 new-api 登录态签发 120 秒身份票据，测试站 `/api/auth/callback` 建立 HttpOnly 会话后回到嵌入视图（`/?embed=1#/new`）。
3. 测试站 `/api/auth/callback` 校验签名后建立 HttpOnly 会话。测试站不会得到 new-api 的登录 Cookie 或长期令牌。嵌入页面不显示独立站点的“退出/管理员”标识；每次进入都按当前 new-api 账号重新建立测试会话，切换账号会重新加载 iframe，历史记录按用户编号隔离。
4. 管理员在「系统设置 → 运营设置 → 顶栏管理」开启「模型测试」。旧配置缺省时开关为关闭，管理员开启后才显示给登录用户。

## 4. 浏览器本地数据

- 最近 20 条 Run 和报告保存在当前浏览器的 `localStorage`，按 new-api 用户编号隔离；换设备、换浏览器或清除站点数据就看不到。
- 刷新或重新打开记录时，继续未完成测试需要重新输入 API Key。
- API Key 只在提交步骤时进入内存并发送给控制函数与 Runner，不写入本地历史、导出或服务端记录。
- 测试报告是自助参考，不作为计费或平台权威结论。浏览器提交的历史步骤结果会被保留并重算报告，但服务端重新生成的步骤题目不会采用浏览器改过的版本。
- 浏览器每次只提交当前 Run 和下一步所需的 API Key，服务端用 `id + seed` 重建题目，避免把任意 prompt 交给 Runner。

## 5. 限制与未验证项

- **不提供严格账号配额。** 邀请制、new-api 登录和手动配置的 EdgeOne WAF 限流是当前防线；免费版函数额度用完会限制服务。在开放给全部用户前应配置 WAF/预算监控并接受可能被刷的风险。
- 免费版 Cloud Functions 单次最多 120 秒；Runner 默认 100 秒。两个项目都有 `maxDuration: 120`。
- 免费版请求/响应体上限 6MB；控制函数自己限制浏览器请求体为 1MB。普通测试状态远小于该限制。
- 页面/控制函数仍依赖 EdgeOne Makers 免费版；如果以后改为收费，静态页面可以迁走。Runner 是无状态服务，也最容易迁移；核心测试引擎不依赖 EdgeOne。
- **尚未在真实 EdgeOne 免费套餐上部署验证。** 已验证本地完整流程、无状态跨函数实例继续运行、邀请名单和 Runner 隔离；真实域名、EdgeOne 函数行为和平台配额仍需部署后确认。
- 管理员模型评审、语义评分、跨设备历史、服务端审计和 KV/Blob 均不在方案 A 中。
