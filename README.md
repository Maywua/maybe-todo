# Maybe Todo

一个有自己情绪的代办~

## 技术栈

| 层 | 选型 |
| --- | --- |
| UI | React 19 + TypeScript |
| 构建 | Vite 8 |
| 样式 | Tailwind CSS v4 |
| 桌面壳 | Tauri 2（Rust） |
| 存储 | Rust + serde_json 本地文件（接口已隔离，后续可替换 SQLite） |

## 数据位置

- 桌面端（正常安装）：`%APPDATA%\com.maybetodo.app\maybe-todo.json`
- 开发脚本（本机受限环境）：`.appdata\maybe-todo.json`（通过 `MAYBE_TODO_DATA_DIR`）
- WebView 配置目录：默认 `%LOCALAPPDATA%\com.maybetodo.app\webview`；开发脚本用 `.webview-data`。

存储写入方式：先写 `maybe-todo.json.tmp`，把旧文件备份为 `.bak`，再替换目标文件；读取到更高版本号时拒绝加载，不覆盖原文件。

## 开发

```bash
npm install

# 纯浏览器预览（localStorage 降级）
npm run dev            # http://localhost:1420

# 桌面窗口（普通机器）
npm run desktop

# 本机推荐：处理 WebView2 / 沙箱数据目录问题，数据写入工作区
npm run desktop:local

# 生产构建
npm run build
npm run bundle

# Rust 测试（JSON 存取往返、排序）
cargo test --manifest-path src-tauri/Cargo.toml
```