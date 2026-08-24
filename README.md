# dsh-mermaid

DeepSeek Harness Web profile 插件：对话流中的 ` ```mermaid ` 代码块自动渲染为内联 SVG 图表。

## 功能

- 消息生成完毕后自动把 mermaid 代码块替换为 SVG 图表（流式期间不动，天然防抖）
- 明暗主题自动适配：渲染时探测页面主题，切换主题后全部重渲
- 点击图表切回源码，再点切回图
- 渲染失败保留源码并显示错误行
- 零远程服务：mermaid@11 从 jsdelivr 懒加载（unpkg 兜底），之后走浏览器缓存

## 原理

纯客户端 DOM 后处理（与 dsh-synapse 同款加载模式）：MutationObserver 监听对话区，
按 `.md-code-block` 容器 + 横幅文字 "mermaid" 识别代码块（CSS module 类名被 hash，
不能靠类名），用 mermaid.render 出 SVG 后插入容器并隐藏源码 `<pre>`。

## 安装（web profile）

1. `profiles/web/package.json`：

```json
"dependencies": { "dsh-mermaid": "github:jy0001087/dsh-mermaid" },
"dsh": { "profile": { "bundles": ["dsh-mermaid"] } }
```

2. `pnpm install` 后重启 DSH。包内自带 cordis.patch.yml（insert 行），无需手改组合文件。

## License

MIT
