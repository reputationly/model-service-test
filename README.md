# 模型测试

对任意模型 API 做一次有证据的体检：是否可用、TTFT、输出速度、缓存是否真的被读取，以及图片、音频、视频输入是否生效。在线版计划部署在 EdgeOne Makers，离线版可本地运行和打包。

这个项目不判断模型是否为某个厂商的模型，不做渠道指纹，也不生成综合总分。

## 当前状态

- 共享核心、四种协议适配器、离线服务和浏览器界面已经可以本地运行。
- EdgeOne 无状态控制函数、独立 Runner、new-api 一次性登录票据和邀请白名单已经实现。
- 在线版不使用 PostgreSQL、KV 或 Blob，也不保存服务端 Run；结果只保存在当前浏览器。
- 离线版可以打出当前平台单文件；在线部署尚未在真实 EdgeOne 免费套餐上验证。
- 管理员评审配置、语义评分和跨设备历史不在当前方案内。
- 尚未配置许可证。

完整设计见 [docs/design.md](docs/design.md)。

浏览器验证截图见 [docs/screenshots](docs/screenshots/README.md)。这些截图使用本地模拟模型服务，不是 EdgeOne 真实部署。

## 本地运行

需要 Node.js 20 或更高版本。

```bash
npm install
npm run start:offline
```

源码方式启动后会自动打开默认浏览器，地址默认是 <http://127.0.0.1:8787>；如果浏览器没有自动弹出，可手动打开终端显示的地址。Windows 与 macOS 的离线发布包会使用系统 WebView 打开独立窗口，不弹出命令行窗口，也不需要复制地址。数据默认保存在当前目录的 `data/`，不会保存用户 API Key。

Windows 离线包使用系统自带的 WebView2 控件；Windows 11 默认可用，部分 Windows 10 机器需要安装 Microsoft Edge WebView2 Runtime。页面右上角有“退出离线版”按钮，也可以直接关闭窗口。

可用环境变量：

| 变量 | 默认 | 用途 |
|---|---|---|
| `MST_PORT` | `8787` | 本地服务端口，只监听 `127.0.0.1` |
| `MST_DATA_DIR` | `data/` | 测试记录目录 |
| `MST_NO_OPEN` | 未设置 | 设为 `1` 时启动不自动打开浏览器 |
| `MST_TIMEOUT_MS` | `110000` | 单次上游请求的超时，上限 120 秒 |
| `MST_WEB_DIR` | 自动寻找 | 前端静态文件目录 |

离线版允许请求本机、内网和公网地址。在线版的 Runner 必须使用公网目标策略。

## 测试

```bash
npm test
```

测试覆盖四种协议的流式响应、TTFT/TPOT、缓存 usage 字段、随机素材与判定、SSRF 地址校验、超时、离线 HTTP API 和完整测试运行。也可以用构建后的程序配一个本地模拟模型服务做端到端验证。

## EdgeOne 在线版

`npm run build:edgeone` 生成控制端和 Runner 两个 EdgeOne Cloud Functions 入口。部署、邀请名单、环境变量和没验证的事项见 [docs/deployment.md](docs/deployment.md)。

控制项目只持有 SSO、会话和 Runner 服务密钥；Runner 不持有 SSO、会话、new-api 令牌或任何数据库密钥。浏览器持有 Run 状态，控制函数每次从 `id + seed` 重建步骤计划后只执行下一步，没有服务端历史。默认只允许 new-api 管理员，通过 `MST_ALLOWED_USER_IDS` 添加邀请名单。

在线版页头、登录页、邀请提示和开始测试页都有“下载离线版”入口。默认指向本仓库最新 GitHub Release，可用 EdgeOne 控制项目的 `MST_OFFLINE_DOWNLOAD_URL` 改成镜像或固定版本；设为 `off` 可隐藏。页面通过 `/api/config` 的 `offlineDownloadUrl` 读取，改后刷新站点即可。

## 离线打包

```bash
npm run build:offline
```

脚本用 Bun 编译当前平台的单文件可执行程序，产物在 `release/model-service-test-<platform>-<arch>/`，包含可执行文件、前端、设计文档和离线说明。用户不需要安装 Node。

跨平台出包：

```bash
node scripts/package-offline.mjs --target=windows-x64
node scripts/package-offline.mjs --target=linux-x64
```

## 离线版 Release 流水线

`.github/workflows/release-offline.yml` 在推送 `v*` tag 时自动运行：

- macOS arm64：`model-service-test-macos-arm64.tar.gz`
- macOS x64：`model-service-test-macos-x64.tar.gz`
- Windows x64：`model-service-test-windows-x64.zip`

流水线会先跑 `npm test`，再分别用 Bun 编译上述目标，macOS 包在本机原生架构上做启动验证，Windows 包在 Windows runner 上做启动验证；Release 里还会上传 `SHA256SUMS.txt`。`workflow_dispatch` 只跑测试和构建，不创建 Release。

发布新版本时把 `package.json` 中的版本号、`src/offline/server.ts` 的 `APP_VERSION` 与 tag 对齐，例如 `v0.2.2`：

```bash
git tag v0.2.0
git push origin v0.2.0
```

目前生成的是**免安装压缩包**，不是 `.app`、`.msi` 或安装器；二进制未做代码签名。macOS 首次打开可能需要在 Finder 右键选择“打开”，Windows SmartScreen 需要选择“更多信息 → 仍要运行”。

## 目录

```
src/core/        测试规范、场景生成、指标、报告、地址和连接安全
src/protocols/   OpenAI Chat、Responses、Anthropic Messages、Gemini 原生适配
src/offline/     本地 HTTP 服务与文件存储
src/online/      EdgeOne 无状态控制函数、Runner、SSO 与会话
web/             共用的浏览器界面
assets/          已提交的视频测试素材
test/            自动化测试与本地模拟模型服务
docs/            方案设计
cloud-functions/ EdgeOne 控制函数打包产物
deploy/          Runner 项目的 EdgeOne 打包产物
```

## 测试范围和判定口径

- 每个测试步骤通常只发一个上游请求；单步内部约 110 秒截止，整套测试由多个步骤组成。
- 性能只从执行端向上游发包开始计时，包含连接和网络开销，不代表纯模型推理速度。
- TTFT 只认首个实际生成内容，不把空角色块当首 token；非流式请求不伪造 TTFT。
- 回答类步骤最多允许 1024 个输出 token，给推理模型的隐藏思考留出空间；否则思考会占满预算，导致有空回答但无法通过验证码检查。
- 缓存只根据接口返回的 usage 字段判定，不能把第二次变快当缓存命中。
- “支持”必须是请求被接受并且固定答案检查通过；答错、拒答或超时是“无法确认”，不是“不支持”。
- 协议没有标准输入格式时，模态标为不适用。普通 OpenAI Chat 不能假装测试视频理解。
- 用户 API Key 不落盘、不入浏览器历史；每个步骤只在内存中交给控制函数和 Runner。

## 安全说明

在线 Runner 必须和 new-api 的 CCE 内网、数据库、管理员配置分开。共享核心已经包含：只允许 HTTP(S)、无内嵌凭据、解析后检查公网地址、固定实际连接地址、不跟随重定向、超时与响应大小上限。生产部署还需要确认 EdgeOne 的运行环境没有可意外访问的 VPC 或元数据路径。

在线版没有严格账号配额：默认邀请名单只允许管理员，其他用户需要明确加入 `MST_ALLOWED_USER_IDS`；也可以设置 `MST_ALLOW_ALL_USERS=1` 开放给全部登录用户。开放前应配好 EdgeOne WAF/预算限制，并接受无法原子限制每用户次数。

离线版在用户自己的机器上运行，允许私网目标；这不是在线版的威胁模型。
