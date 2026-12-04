# 八股志 · Interview Notes

前端、Node、Go、PostgreSQL、MongoDB 的开源八股文笔记。

在线访问：**https://tobemagic.github.io/interview-notes/**

## 这是什么

市面上讲 Java 的八股文已经足够多，前端、Node、Go 和数据库这一侧却散落在面经帖、博客和口口相传里。本仓库全部 14 篇均按大脑记忆规律（精细编码 + 双重编码 + 3±1 组块 + 主动提取）统一编排，每一节都能顺着痛点看懂、上场直接用第一人称口述出来。

三条基本原则：

1. **合并**：同一场面试会连着追问的，合成一节讲完。例如 Vue 和 React 的区别只写在 React 篇里，不单开 Vue 篇。
2. **拆分**：换了机制才另开一节，不把 InnoDB 间隙锁、CMS、双亲委派这类 Java 题硬翻过来。
3. **时效**：网上答案大面积过时的地方，明确标出版本分界：
   - TypeScript 7.0 起编译器为 Go 一比一移植原生端口
   - React Compiler 1.0（2025-10）正式稳定，支持编译期自动记忆化
   - Vite 7 纯 ESM（Node 20.19+/22.12+ 原生 `require(esm)`），Vite 8 默认切至 Rust 写的 Rolldown
   - React Native 0.82（2025-10）起只支持新架构，0.84（2026-02）起默认启用 Hermes V1
   - Node.js 24.12+ 稳定内置 TypeScript 类型剥离，`require(esm)` 默认启用
   - NestJS 11 默认集成 Express v5（命名通配符 `*splat` 与 `simple` query parser）
   - Go 1.24 起内置 `map` 改为 Swiss Table、`sync.Map` 改为并发 `HashTrieMap`；Go 1.25 容器感知 `GOMAXPROCS` 与 `sync.WaitGroup.Go`；Go 1.26 默认启用 Green Tea GC
   - PostgreSQL 18 引入异步 I/O（AIO）与多列 B-tree Skip Scan
   - MongoDB 8.0 WiredTiger 默认 B+ 树，分片新增 `unshardCollection`、`moveCollection` 与 `Config Shard`

面经只保留**公司、轮次、原题一句、链接**，不搬他人答案正文；关键结论标注官方文档出处。

## 篇目（共 14 篇，已全部按四步法完稿）

| # | 模块 | 文件 | 对标 | 状态 |
|---|---|---|---|---|
| 01 | TypeScript | `content/typescript.md` | Java SE + 集合 | 四步法完稿（11 章 44 节） |
| 02 | 浏览器 | `content/browser.md` | JVM 的运行模型 | 四步法完稿（9 章 32 节） |
| 03 | React | `content/react.md` | Spring 的渲染模型 | 四步法完稿（6 章 24 节） |
| 04 | 工程化 | `content/tooling.md` | 源站无对标篇 | 四步法完稿（4 章 15 节） |
| 05 | React Native | `content/react-native.md` | Spring 的端上版本 | 四步法完稿（5 章 16 节） |
| 06 | Node 运行时 | `content/node-runtime.md` | JVM + 并发 | 四步法完稿（6 章 16 节） |
| 07 | NestJS | `content/nestjs.md` | Spring | 四步法完稿（4 章 15 节） |
| 08 | Go 语言 | `content/go-language.md` | Java SE + 集合 | 四步法完稿（10 章 32 节） |
| 09 | Go 运行时 | `content/go-runtime.md` | JVM | 四步法完稿（4 章 17 节） |
| 10 | Go 并发 | `content/go-concurrency.md` | Java 并发 | 四步法完稿（5 章 21 节） |
| 11 | gRPC | `content/grpc.md` | 微服务远程调用 | 四步法完稿（5 章 15 节） |
| 12 | Go 框架与字节栈 | `content/go-frameworks.md` | Spring Boot / Netty / MyBatis | 四步法完稿（4 章 14 节） |
| 13 | PostgreSQL | `content/postgresql.md` | MySQL 的章节，机制换掉 | 四步法完稿（5 章 11 节） |
| 14 | MongoDB | `content/mongodb.md` | 同一骨架，删掉纯 SQL 题 | 四步法完稿（4 章 12 节） |

## 写作方法规范（所有 AI 与贡献者必须遵守）

每一篇、每一节必须严格遵循**认知记忆四步法**，禁止使用旧版「一句话 / 展开 / 追问」杂物间体。详细 AI 约束见 [AGENTS.md](AGENTS.md)。

### 单节固定结构

```markdown
### 1.🌟小节标题

**记忆锚点**：**6–15 字带画面的核心口诀**——补充点明边界或因果。

**痛点与直觉**：

先用 2–3 句话讲清「如果不这么设计会死在哪」，再给一个生活或物理类比（禁止一上来堆术语定义）。

**核心机制**：

\`\`\`
紧凑空间结构图 / 状态流转图 / 版本对照图
\`\`\`

1. **4–8 字粗体短语锚点**：一句话讲清机制或因果，严禁在编号里堆 5 条以上长句。
2. **4–8 字粗体短语锚点**：……
3. **4–8 字粗体短语锚点**：……（严格控制在 3 个组块，最多不超过 4 个）

**考场口述**：

「80–140 字第一人称口语化串词：先一句定性 → 拆出核心两三点 → 最后亮出版本分界或避坑边界。」

**面经**：

- 公司 · 轮次：原题一句。https://...
```

写作细则：

1. **标题标星**：高频考题在 `###` 标题编号后加 `🌟`（侧边目录自动渲染为 ★），禁止使用感叹号。
2. **面经真实性**：有已核对的公开原题才写 `**面经**`；没查到的直接省略该块，不要写「暂无」占位，更严禁编造公司。
3. **Markdown 解析避坑**：粗体不要把中文引号或中文括号包在 `**` 里面再紧贴汉字（如 `**「词」**`、`！**流（Stream）**把` 都会因 CommonMark 边界判定露出原始星号），必须写成「**词**」和 `**流**（Stream）把`。
4. **章名与附录**：`##` 是章，`###` 是编号小节；文末保留 `## 面经汇总索引`、`## 依据`（如有版本争议）和 `## 这一篇没写的东西`。

## 站内批注与 GitHub Issues 联动

站点页面支持在阅读时**直接划选一段文字或长按（520ms）段落/代码块**，添加批注并提交为本仓库 GitHub Issue：

- 点击顶栏「**登录批注**」配置一个仅勾选本仓库 `Issues: Read and write` 的 GitHub Token（只保存在浏览器 `localStorage`），即可在站内免跳转直接创建 Issue、查看本篇未关闭批注高亮回显，并支持一键「标记已解决」关闭 Issue。
- 未配置 Token 时，提交批注会自动打开预填好上下文定位和摘录的 GitHub `issues/new` 页面。

## 本地开发与发布

```bash
npm install
npm run check      # 构建并打印每篇章节/节数/原题统计
npm run build      # 生成静态站点到 dist/
```

推到 `main` 分支后由 `.github/workflows/deploy.yml` 自动构建发布到 GitHub Pages。如遇本地直连 `github.com:443` 超时，可使用 API 兜底脚本推送：

```bash
node scripts/api-push.mjs --message "feat: 更新内容"
```

## License

内容与代码均以 [MIT](LICENSE) 发布。
