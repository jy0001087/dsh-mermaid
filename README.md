# dsh-mermaid

DeepSeek Harness Web profile 插件：对话流中的图表代码块自动渲染为内联 SVG。

## 引擎

| 代码块 | 引擎 | 来源 |
|---|---|---|
| ` ```d2 ` | **D2 v0.6.6**（Go WASM，主引擎） | 自托管：host 路由 `/dsh-renderer/d2.wasm.br`（6.6MB brotli，浏览器自动解压），运行时零 CDN 依赖 |
| ` ```mermaid ` | mermaid@11（兼容保留） | jsdelivr，unpkg 兜底 |

D2 引擎基于 [uses-ink/d2wasm](https://github.com/uses-ink/d2wasm)（d2js 绑定），
Go 1.22.5 工具链对应的 wasm_exec.js 随包分发。暗色模式使用 D2 内置
DarkFlagshipTerrastruct 主题。

## 功能

- 消息生成完毕后自动渲染（流式期间不动，天然防抖）
- 明暗主题自动适配：切换主题后全部重渲
- 点击图表切回源码，再点切回图
- 渲染失败保留源码并显示错误行

## 原理

纯客户端 DOM 后处理（与 dsh-synapse 同款加载模式）：MutationObserver 监听对话区，
按 `.md-code-block` 容器 + 横幅文字识别代码块（CSS module 类名被 hash，
不能靠类名）。首次渲染 d2 块时惰性启动 WASM 引擎（约 1~2s/张，含预热）。
host 半区经 webServer 注册静态路由伺服引擎文件。

## 安装（web profile）

1. `profiles/web/package.json`：

```json
"dependencies": { "dsh-mermaid": "github:jy0001087/dsh-mermaid" },
"dsh": { "profile": { "bundles": ["dsh-mermaid"] } }
```

2. `profiles/web/pnpm-workspace.yaml` 的 allowBuilds 加对应 tarball SHA 白名单。
3. `pnpm install` 后重启 DSH。

## 开发

```
node test/boot.mjs   # Node 冒烟测试：启动 wasm 并渲染样例（需先下载 d2.wasm 到仓库根）
```

## License

MIT（vendor/wasm_exec.js 为 Go 项目 BSD 授权文件）
