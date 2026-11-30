# SheetSense Playground

基于 **Vite + TypeScript + React + Rust WebAssembly** 构建的 [SheetSense](https://github.com/oslo254804746/sheetsense) 在线交互式表格差异比对示例页。

所有表格解析（`.xlsx` / `.xlsm` / `.xls` / `.xlsb` / `.ods` / `.csv` / `.tsv`）与四阶段行列联合对齐均在浏览器本地 **Web Worker + WebAssembly** 线性内存中执行，**零服务端依赖、敏感数据不离开本地**。

## 功能亮点

- **全格式本地流式解析**：直接复用 `sheetsense` (`default-features = false, features = ["serde"]`) 的 `calamine` 与 `encoding_rs` 能力，原生支持多 Sheet Excel 工作簿与 UTF-8 / UTF-16 / GB18030 编码 CSV/TSV。
- **多工作表智能配对**：展示同名工作表锁定、跨表名重命名自动识别（内容重合度 `> 0.5`）、工作表顺序移动以及单边增删工作簿。
- **三视图无缝切换**：
  - **合并差异视图（Unified）**：吸顶多行冻结表头（原生支持 Luban `##var` / `##type` / `##desc`）、`!` 列结构变更行、1-based Excel 物理行列坐标、字符级 `<del>` / `<ins>` 高亮及可交互折叠块展开。
  - **双栏并排视图（Side-by-Side）**：左右双向像素级同步滚动，直观对照基准表与目标表的物理坐标、跨区移动行标记（`⇄ L8→R2`）及增删槽位。
  - **SDK 标准输出预览**：实时查看、一键复制或导出 `GFM Markdown`、`Daff 1.4.2 Highlighter CSV`、`独立 HTML5 报告` 与 `StructuredDiff JSON`。
- **毫秒级参数调优**：工作簿/表格解析结果缓存在 WASM 会话内存中，切换移动展示策略（`FollowTarget` / `SplitDeleteInsert`）、点选主键列 `-k`、忽略列 `-I` 或调节浮点容差 `ε` 仅需数毫秒。

## 目录结构

```text
sheetsense-demo/
├── crates/
│   └── sheetsense-wasm/      # 内部 WASM 绑定 crate (publish = false) 与示例文件生成器
├── public/
│   └── samples/              # 预置多 Sheet Excel (.xlsx) 与 CSV 体验样例
├── src/
│   ├── components/           # 工作台交互组件（上传区、参数抽屉、合并视图、双栏视图、源码预览）
│   ├── presets/              # 内置一键体验样例元数据
│   ├── types/                # 前后端对齐的 TypeScript 类型定义
│   └── worker/               # 独立 Web Worker 封装，主线程零卡顿
└── .github/workflows/
    └── deploy-pages.yml      # GitHub Pages 自动化构建与部署流水线
```

## 本地开发

环境要求：
- **Rust 1.89+**（含 `wasm32-unknown-unknown` target：`rustup target add wasm32-unknown-unknown`）
- **wasm-pack**（`curl -fsSL https://drager.github.io/wasm-pack/installer/init.sh | sh`）
- **Node.js 22+**

```bash
# 1. 安装前端依赖
npm install

# 2. 编译 Rust WASM 绑定至 src/wasm-pkg
npm run build:wasm

# 3. 启动本地开发服务器
npm run dev

# 4. 构建生产静态产物（自动执行 build:wasm + tsc + vite build）
npm run build
```

如需重新生成 `public/samples/` 下的内置示例 `.xlsx` 与 `.csv` 文件：

```bash
npm run gen:samples
```

## 部署至 GitHub Pages

1. 在 GitHub 仓库进入 **Settings → Pages**，将 **Build and deployment → Source** 设置为 **GitHub Actions**。
2. 推送至 `main` 分支后，[`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) 将自动编译 Rust WASM 与前端静态站点并发布至 `https://<owner>.github.io/sheetsense-demo/`。

## License

MIT License
