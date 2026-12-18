# 测试截图

这些截图来自 2026-12-18 在开发机上对方案 A 当前代码的实际浏览器验证：

- 后端连的是本地启动的模拟 OpenAI 兼容模型服务，地址是 `127.0.0.1`；
- 在线画面由本机代理静态页面和无状态在线控制函数得到，会话使用测试用签名令牌，邀请名单里包含测试用户 42；
- 不是 EdgeOne 真实部署截图，也不代表真实供应商模型的结果；
- 本地浏览器历史包含测试结果，但不包含 API Key；截图里没有真实 API Key。

文件：

- `offline-config.png`：离线版开始测试页面
- `offline-report.png`：离线版测试报告（文字接口、图片支持、音频支持、视频不适用、缓存观测到命中）
- `offline-history.png`：离线版历史
- `online-login.png`：在线版未登录时的登录引导
- `online-invite-denied.png`：已登录但不在邀请名单时的提示
- `online-report.png`：在线版完成测试后的报告
- `online-history.png`：在线版的浏览器本地历史
- `online-resume.png`：刷新后从浏览器本地半成品继续测试的提示

在线版页头和侧栏的“下载离线版”按钮读取 `offlineDownloadUrl`（来自 EdgeOne 环境变量 `MST_OFFLINE_DOWNLOAD_URL`）；截图使用默认地址，即项目最新 GitHub Release。
