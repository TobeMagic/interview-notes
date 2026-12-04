# 工程化

参考站没有独立工程化篇。这一篇把大厂前端面经高频的模块化、构建工具演化（Webpack / Vite / Rolldown）、分包缓存与包管理收在一起；微前端与 WebAssembly 不单开。

每一节按四步法编排：**记忆锚点**（一句口诀）→ **痛点与直觉**（为什么这么设计 + 生活类比）→ **核心机制**（空间图 + 3 个核心组块）→ **考场口述**（30 秒第一人称串词）。

## 模块化

### 1.🌟ESM 和 CommonJS 有什么区别？

**记忆锚点**：**ESM 是「静态分析 + 异步加载 + 活引用绑定」；CommonJS 是「运行时动态执行 + 同步读取 + 导出值的拷贝」**。

**痛点与直觉**：

早年 JS 连官方模块标准都没有，Node 用 CommonJS（`require` 就像运行到那一行才现场去硬盘把文件执行完拿回一份快照），而浏览器受制于网络加载绝不能同步卡住页面，后来才有了 ES Modules（`import`/`export`）。ESM 最核心的设计是一张**编译前就能看全的静态依赖地图**：打包器不用运行半行代码就知道你只从 `lodash-es` 里拿了一个 `debounce`，剩下几百个函数直接放心删掉；而且导入的还是实时联动的「活引用」。

**核心机制**：

```
ESM (import/export)                       CommonJS (require/module.exports)
  ├── 静态结构：编译前建好依赖图（可 Tree Shaking） ├── 动态执行：运行到 require() 才读（支持 if/拼接路径）
  ├── 活绑定 (Live Binding)：导出变量改了跟着变    ├── 值拷贝 (Snapshot)：原始类型导出后修改不联动
  ├── 支持顶层 await，异步加载                   ├── 同步阻塞加载（Node 22+ 支持 require 同步 ESM）
  └── 循环依赖：先建绑定槽，按引用后填            └── 循环依赖：先导出到一半的残缺对象
```

1. **活绑定（Live Binding）与值拷贝的经典输出题**：CJS 里 `count++` 之后，另一个文件早先 `const { count } = require('./a')` 拿到的仍然是 `0`；ESM 里 `export let count = 0` 自增后，所有 `import { count }` 读到的立刻跟着变成 `1`（且导入方只读不能反改）。
2. **`import` 必须写顶层，动态加载用 `import()`**：因为要静态扫描依赖图，语法禁止在 `if` 里写静态 `import`；条件按需加载用返回 Promise 的 `import('./mod')`。
3. **Node 互操作版本分界（Node 20.19 / 22.12 / 24 LTS）**：过去 CJS 绝不能直接 `require` 一个纯 ESM 包（报错 `ERR_REQUIRE_ESM`）；从 **Node 22.12+ / 20.19+ 与 Node 24 LTS** 起已原生无 flag 支持 `require(esm)`（前提是被加载的 ESM 没有顶层 `await` 且不构成跨模块系统循环依赖）。

**考场口述**：

「ESM 和 CommonJS 的核心差异在于**静态 vs 动态、异步 vs 同步、活绑定 vs 值拷贝**。CommonJS 是 Node 早期的模块标准，在运行时同步执行 `require`，导出的是值的浅拷贝快照，支持放在 `if` 或动态路径里，但也正因动态导致没法做精确的静态分析；ESM 是语言标准，依赖关系在**编译解析期静态确定**（所以 `import` 必须写顶层，按需要用 `import()`），导出的是一份**只读活绑定引用**，支持浏览器异步加载和顶层 `await`，更是 Tree Shaking 的前提。另外补充一个新变化：从 Node 22.12 和 24 LTS 起，CJS 已经可以原生 `require` 不含顶层 `await` 的 ESM 模块了。」

**面经**：

- 字节 · 一面：ESM 和 CommonJS 的区别。https://www.nowcoder.com/discuss/868205678375010304

### 2.`import` 和 `require` 在打包产物里有什么区别？

**记忆锚点**：**`import` 经静态拆解会被打包器提升、作用域内联并剪掉死代码；`require` 被当成动态运行时黑盒调用，保守起见整块保留**。

**痛点与直觉**：

在源代码中随便混写 `import` 和 `require`，打包出来的体积可能直接胖三圈。原因很简单：`import` 进打包器（Webpack / Rollup / Rolldown）眼里就像**透明玻璃盒**，谁被调用谁没被调用一眼清清楚楚，没用的代码直接在产物里连渣都不剩；而 `require(name)` 像一个**黑盒函数调用**，打包器不敢猜你代码跑到一半会不会用 `obj[dynKey]` 去读属性，只好把整个被引入模块原封不动全部打进产物里。

**核心机制**：

```
源码 import { add } from './math'  ──► 静态建图 + 作用域提升(Scope Hoisting) ──► 产物直接只剩 add()！
源码 const m = require('./math')   ──► 无法保证哪些属性未被动态取用 ──► 整个 math 模块进 __webpack_require__！
```

1. **产物运行机制差异**：ESM 在支持作用域提升（Scope Hoisting）的打包器下甚至能把多个模块直接拍平进同一个作用域消除函数包装开销；CJS 必须套进 `__webpack_require__` 运行时模块表里逐个执行缓存。
2. **动态路径 `require(dir + '/' + name)` 的上下文打包陷阱**：Webpack 遇到变量拼出来的 `require`，会把整个 `dir` 目录下所有文件全当作潜在依赖打进一个巨型 `ContextModule`，体积瞬间失控；ESM 的动态 `import()` 才会明确拆成独立异步 chunk。
3. **混用互操作坑（`__esModule` 与 `.default`）**：用 ESM 去 `import` 一个老 CJS 包时，打包器需要生成兼容层把 `module.exports` 包装挂到 `.default` 上，老手常在手写类库双格式兼容时踩进 `pkg.default.default` 的坑。

**考场口述**：

「`import` 和 `require` 在打包产物里的核心区别是**能不能被静态优化与拆包**。`import` 是静态声明，打包器在构建期就能理清精准的导入导出关系，不仅能把未用到的导出直接 Tree Shaking 删掉，还能做作用域提升把小模块合并拍平、把动态 `import()` 拆成按需异步 chunk。而 `require` 在打包器看来像普通运行时函数调用，尤其是碰到动态拼接路径或者把导出挂在一个对象上时，打包器为了安全只能把整个模块和关联目录打包保留进运行时包装函数里，导致产物体积膨胀、摇树失效。」

**面经**：

- 字节 · 一面（2025-10-09）：`import` 和 `require` 的区别。https://www.kuazhi.com/post/716286102.html

### 3.什么是 tree shaking，为什么它会失效？

**记忆锚点**：**摇树靠「静态 ESM 分析 + 无副作用声明（`sideEffects`）」；失效四大黑手：用了 CJS、乱写 `export default { ... }`、Babel 提前转了 ES5、或者全局副作用没标清**。

**痛点与直觉**：

为了用组件库里的一个 `<Button>` 或日期库里的一个 `format()`，结果把整套 500KB 的大库全部打进首页 JS——这就是没摇动树。Tree Shaking 就像摇晃一棵大树，把枯死的树叶（未被引用的 dead code）震掉。但前提是这棵树得是 ESM（树枝长死了静态看得见），而且你得通过 `sideEffects` 告诉园丁：「哪几片叶子虽然没被别人引用，但摘了整栋房子会塌（比如全局 CSS 和 Polyfill）」。

**核心机制**：

```
Tree Shaking 成立两步走：
  1. 静态标记 (Mark)：必须是 ESM（import/export），找出哪些导出从未被任何入口引用
  2. 消除死代码 (Sweep)：压缩器 (Terser/esbuild/Oxc) 确认无副作用（sideEffects: false 或 /*#__PURE__*/）后删除

常见失效黑手：
  × 引入了 CommonJS 包 (lodash vs lodash-es)         × Babel 配置 modules: 'commonjs' 提前毁了 ESM
  × export default { a, b } 整对象导出（当动态对象） × import './style.css' 忘了写进 sideEffects 白名单被误删！
```

1. **正确配置 `package.json` 的 `sideEffects` 白名单**：写成 `"sideEffects": false` 等于发誓全包无副作用（引入 `import './global.css'` 或 `import './polyfill'` 没拿到导出变量时**会被整行直接删掉！**）；正确做法是 `"sideEffects": ["*.css", "./src/polyfill.js"]`。
2. **第三方库一定要装 `-es` 具名版本 + 防止顶层副作用函数调用**：用 `lodash-es` 加具名导入 `import { debounce } from 'lodash-es'`，不要 `import _ from 'lodash'`；写工具库时在顶层工厂函数调用前加上 `/*#__PURE__*/`，告诉打包器若返回值没人用可直接整句删掉（如 Babel 编译出来的类声明都会自动插 `/*#__PURE__*/`）。
3. **检查 Babel / TS 编译链别偷偷降级成 CJS**：`tsconfig.json` 里 `"module": "esnext"`、Babel `@babel/preset-env` 配 `"modules": false`，保证到打包器手里时依然是纯正 ESM。

**考场口述**：

「Tree Shaking 是在打包阶段自动剔除未被引用死代码的优化，核心依赖 **ESM 的静态导入导出分析** 和 **副作用消除**。常见失效原因有四个：第一，引入了 **CommonJS 格式**的依赖（例如用了 `lodash` 而不是 `lodash-es`），或者 Babel 提前把 ESM 转成了 CJS；第二，用了 `export default { a, b }` 把所有方法塞在一个默认导出对象里，打包器没法确定哪些属性没被用到；第三，代码在模块顶层改了全局变量或原型的函数调用产生隐式副作用，打包器不敢删；第四，**`package.json` 里的 `sideEffects` 没配好**——如果直接配成 `false` 却忘了把 `*.css` 放进例外列表，甚至会把样式文件误删掉。」

**面经**：

- 27 届前端高频汇总：Tree Shaking 原理与 `sideEffects` 失效排查。https://www.nowcoder.com/discuss/889546972099584000

## 构建工具

### 4.🌟Webpack 和 Vite 有什么区别？

**记忆锚点**：**Webpack 开发时「先全量打包再亮灯」（越做越慢）；Vite 开发时「不打包直接让浏览器原生 ESM 按需拉取，用 esbuild/Rolldown 预构建依赖」（秒启动）；生产构建 Vite 7 用 Rollup，Vite 8 已统一换 Rust 写的 Rolldown**。

**痛点与直觉**：

几千个文件的中大型后台项目，用 Webpack 敲下 `npm run dev` 后足够你去冲一杯咖啡——因为它必须顺着入口从头把全项目所有路由和几千个文件全解析、转译、拼成大内存 bundle，才肯启动本地开发服务器；改一行代码 HMR 也要重新串起一串构建链路。**Vite** 直接抓住了现代浏览器原生支持 `<script type="module">` 的红利：**开发服务器 1 秒内直接起来！** 浏览器当前打开登录页只请求了 15 个模块，Vite 就现场只编译这 15 个文件；其余 3000 个页面文件连看都不看。

**核心机制**：

```
Webpack 开发期：Entry ──► 递归解析全量模块转译打包 ──► 全部内存就绪才起服务（慢启动，热更新随体积变慢）
Vite 开发期   ：直接秒起 Server! ──► 浏览器发原生 ESM 请求哪个 .ts/.vue ──► 按需即时转译 1 个返回!
               └── node_modules (含 CJS 与几百碎文件) 预先合包转成 ESM 缓存（Vite 7 前用 esbuild，Vite 8 用 Rolldown）

生产打包演进  ：Vite 6/7 生产用 Rollup（Vite 7 起要求 Node 20.19+/22.12+ 纯 ESM）
               Vite 8 正式切换 Rust 编写的 Rolldown + Oxc 统一开发预构建与生产打包！
```

1. **为什么开发和生产早期要用两套引擎（esbuild + Rollup）**：Vite 7 及以前开发预构建用 Go 写的 esbuild（快十倍，把碎小或 CJS 依赖如 `lodash-es` 几百个文件合包成单文件防浏览器同时发几百请求卡死）；但早期 esbuild 在精细分包、CSS 处理与插件生态上不如 Rollup，所以生产默认用 Rollup。到 **Vite 8** 已经落地用 Rust 写的 **Rolldown**（兼容 Rollup 插件接口的高性能打包器）统一开发和生产，彻底消除双引擎差异。
2. **Vite 也有自己的短板（别只吹速度）**：首次冷开一个没缓存的大路由页面时，浏览器并行发出上百个原生 ESM 小请求会比单个 bundle 略微花哨（Waterfall）；极老浏览器兼容性以及冷门老 CJS 依赖的预构建兼容，有时仍要靠配置插件兜底；而大型超重定制化存量仓库也有转用基于 Rust 的 **Rspack** 平替 Webpack 的路线。
3. **Vite 的 HMR 为什么恒定快**：改了一个文件，Vite 只精准使该模块到最近边界（如 React Refresh / Vue SFC）失效并通过 WebSocket 通知浏览器重新加个 `?t=timestamp` 拉这一个模块，不随项目总文件数变慢。

**考场口述**：

「Webpack 和 Vite 最根本的区别在**开发期的模块加载模型**。Webpack 是先扫描全项目构建完整依赖图、全部编译打包进内存后才启动开发服务器，所以项目一大启动和热更新就慢。Vite 开发期直接利用浏览器原生 ESM 能力，服务秒级启动，浏览器访问当前路由请求哪个模块，Vite 才按需编译返回那一个模块；对于 `node_modules` 里碎文件多和 CJS 格式的依赖，预先合成少量 ESM 缓存。生产构建上，Vite 7 之前是开发靠 esbuild 预构建、生产靠 Rollup 精细打包；从 **Vite 8** 开始已经统一切换成了 Rust 编写的 **Rolldown** 来兼顾速度与生态。当然 Vite 也有初次打开未缓存路由时浏览器请求瀑布偏多的短板，存量大型 Webpack 项目有时也会选 Rspack 平替。」

**面经**：

- 字节 · 一面：Webpack 和 Vite 有什么区别；Vite 打包用什么。https://www.nowcoder.com/discuss/868205678375010304
- 27 届前端高频汇总：Webpack 与 Vite 为工程化高频第一题。https://www.nowcoder.com/discuss/889546972099584000

### 5.🌟Webpack 的构建流程是怎样的？

**记忆锚点**：**两条核心概念分界：「Loader 翻译单个文件源码，Plugin 监听整个生命钩子干全局杂活」；流程串成四段：初始化 → 递归编译出图 → 生成 Chunk → 写盘 Emit**。

**痛点与直觉**：

Webpack 本身其实只认识 JS 和 JSON，连 `.css`、`.ts`、图片全都是外行。为了把全栈各式文件揉进统一依赖图，Webpack 设了两套完全不同维度的扩展：**Loader 像流水线上的翻译工人**，进门是 `.scss` 或 `.ts`，经过一串「从右往左」嵌套调用的 Loader 链吐回标准 JS 字符串；**Plugin 像厂区广播站钩子**，在构建开始、资源生成完、写硬盘前（`emit`）广播事件，负责压缩、分包、往 HTML 自动塞 `<script>` 标签这类跨越单文件边界的工程活。

**核心机制**：

```
1. 初始化：合并 CLI + config 参数，创建 Compiler 实例，挂载所有 Plugin 监听 Tapable 钩子
2. 编译 (Make)：从 entry 出发 ──► 匹配 Loader 链(从右往左执行!) ──► 转成 JS 后 Acorn 解析 AST 搜集依赖递归下去
3. 封包 (Seal)：把模块按入口/动态 import() 分组装成 Chunk ──► splitChunks 优化拆分 ──► 模板包裹 __webpack_require__
4. 输出 (Emit)：emit 钩子给 Plugin 做最后加工（HtmlWebpackPlugin/压缩）──► 写入 dist 目录
```

1. **为什么 Loader 链必须「从右往左 / 从下往上」执行**：因为 Loader 本质是函数嵌套组合：`styleLoader(cssLoader(sassLoader(scssSource)))`——最右边的 `sass-loader` 最先啃原始 `.scss` 变成 CSS，`css-loader` 接手解析 `@import`/`url()`，最后 `style-loader` 把 CSS 变成运行时插 `<style>` 的 JS 代码。
2. **Compiler 与 Compilation 面试加分区分**：`Compiler` 代表从启动到关闭的整个 Webpack 全局大管家（全局唯一，包含配置与生命周期）；`Compilation` 代表**单次具体构建产物流程**（Watch 模式下每改一次文件都会新建一个 `Compilation` 实例）。
3. **常见提速直觉对应步骤**：第 2 步耗时在 Loader 解析 AST，提速靠 `thread-loader` / `swc-loader` / `esbuild-loader` 替掉慢 `babel-loader`，并配 `cache: { type: 'filesystem' }` 持久化硬盘缓存。

**考场口述**：

「Webpack 构建流程本质是个基于 Tapable 事件流的四阶段管道：**初始化阶段**合并参数并注册所有 Plugin；**编译阶段**从入口出发，对每个模块先按**从右往左**的顺序执行匹配的 Loader 链翻译成标准 JS，再解析 AST 递归收集依赖建起模块依赖图；**生成阶段**按入口和动态导入切分出 Chunk 并套入分包优化策略；最后在 **Emit 阶段**触发插件钩子完成 HTML 注入、压缩并写入磁盘。其中 **Loader 是单文件源码翻译器**，而 **Plugin 通过监听全周期生命周期钩子**完成分包、生成资源、压缩等跨文件工作。」

**面经**：

- 腾讯 · 微信基础部一面：Webpack 构建与分包、减体积。https://www.nowcoder.com/discuss/865669284599513088

### 6.🌟Webpack 的分包怎么做？

**记忆锚点**：**按「变更频率」拆（运行时单独抽 `runtimeChunk`、三方依赖进 `vendor`、复用两遍以上进 `common`、路由用动态 `import()` 懒拆）**。

**痛点与直觉**：

把业务代码、`react` 全家桶、图表库 `echarts` 全打成一份 3MB 的 `main.js`：一则用户打开登录页时把后台管理页的 `echarts` 也一起拖下来导致首屏慢爆；二则哪怕你只改了一行按钮文案发版，整个 3MB 文件的哈希全变，老用户缓存全部作废重下一遍。分包就是把「万年不变的底层框架」「各页面共用工具」「非首屏弹窗大库」各自拆出来。

**核心机制**：

```js
optimization: {
  runtimeChunk: 'single', // 1. 把 Webpack 运行时清单单独抽走，防只改业务却牵连 vendor 改哈希！
  splitChunks: {
    chunks: 'all',        // 2. 同时对同步和异步 import() 生效（默认只管 async！）
    cacheGroups: {
      vendors: { test: /[\\/]node_modules[\\/]/, name: 'vendors', priority: 10 },
      common:  { minChunks: 2, name: 'common', priority: 5, reuseExistingChunk: true },
    },
  },
}
```

1. **三条拆包铁律**：`chunks: 'all'` 覆盖同步与异步导入；**按变化频率拆**——底层基础库（react/vue）几乎半年不动、`node_modules` 次之、业务代码天天改，分开后改业务绝不破坏三方库缓存；重量级大库（图表/PDF/富文本）与非首屏路由一律靠动态 `import()` 拆异步 chunk。
2. **记住 `runtimeChunk: 'single'` 的救命作用**：Webpack 的运行期清单表里记录着所有 chunk 的映射关系和哈希，如果不把它单独抽成小文件，每次改一个异步子页面，主入口里的映射表跟着变，连带触发主包哈希变动使缓存大面积失效。
3. **拆太碎也有代价**：HTTP/1.1 连接并发受限时会堵；即使在 HTTP/2 下多路复用便宜，拆出上百个几 KB 的碎包也会损失 Gzip/Brotli 跨文件词典压缩率、增加脚本解析调度开销，一般控制在几十 KB 以上的合理粒度（Vite/Rollup 下通过 `manualChunks` 同理）。

**考场口述**：

「做分包的核心原则是**按变更频率拆缓存、按使用时机拆首屏**。工程上主要三招：第一，路由和弹框里的重组件（比如编辑器、ECharts）一律用动态 `import()` 做异步懒加载拆包；第二，通过 `splitChunks`（设置 `chunks: 'all'`）把 `node_modules` 第三方依赖和被多模块复用的公共代码分别抽成 `vendors` 和 `common`，一般还会把极稳定且大的基础框架（如 React 全家桶）再独立分组避免三方包升级连带重下；第三，开启 `runtimeChunk: 'single'` 隔离模块映射表。如果还要继续压缩产物体积，就是用 bundle analyzer 抓大包、换更轻的替代库（如 `dayjs` 换 `moment`）、开启压缩与 Tree Shaking。」

**面经**：

- 腾讯 · 微信基础部一面：Webpack 怎么分包、怎么减体积、体积分析与规范。https://www.nowcoder.com/discuss/865669284599513088

### 7.HMR 是怎么工作的？

**记忆锚点**：**监听文件改了 → 编译成局部热补丁 → WebSocket 推通知给页面 → 浏览器拉新模块沿依赖链找 `accept` 边界无缝替换（保留 React/Vue 状态）；找不到才整页刷新**。

**痛点与直觉**：

你正调试一个弹窗里的第 4 步表单，填了十几项数据后发现按钮字体小了 2px。改完 CSS 一保存，如果页面整页 `F5` 硬刷新，那 4 步表单状态全没了，得重新填一遍！HMR（模块热替换）就像**汽车行驶中热更换轮胎**：本地开发服务器盯紧硬盘，一改代码只把变动的那一小块通过 WebSocket 发给页面，页面局部把旧模块拔掉插上新版，其余所有组件内存状态完好无损。

**核心机制**：

```
保存文件 ──► chokidar 监听改动 ──► 仅重编译该模块生成补丁 (manifest + chunk)
                                            │ (WebSocket 推送新 hash)
                                            ▼
浏览器 HMR Runtime ──► 拉取新模块 ──► 沿父级依赖链冒泡找注册了 module.hot.accept() 的模块！
                                         ├── 找到：局部回调替换新模块（React Refresh 保留 Hook 状态）
                                         └── 冒到顶都没人认：降级整页 location.reload()！
```

1. **Webpack HMR 与 Vite HMR 速度分叉点**：两者原理骨架一致，但 Webpack 改一个模块要把所在的 bundle Chunk 局部重拼、随着依赖树变深还是慢；Vite 直接以单个原生 ESM 模块为边界，只让改动的那个模块到最近接收边界失效，浏览器重新发起一次 `?t=` 单独请求替换，项目十万行照样 50ms 内热更新。
2. **React 怎么做到换了组件代码还不丢 `useState`**：靠 `react-refresh` 编译期插入登记点，替换组件函数后仅触发一次轻量重新执行并尽量保留 Fiber 链表上的 `memoizedState` 槽位（前提是组件不要写匿名默认导出或混导出普通工具常量）。
3. **HMR 两个常见坑**：全局事件监听器或 `setInterval` 没在 `hot.dispose` 里销毁，热更新五次就跑起五个重复定时器；或者改了状态初始值 (`useState(0 -> 10)`) 却还保留着老内存值让人误以为热更新失效，遇到诡异现象手工刷新一遍即可验证。

**考场口述**：

「HMR 模块热替换的工作流是：开发服务器通过文件监听器检测到代码修改后，只重新编译受影响的模块，并通过 **WebSocket** 把更新后的模块标识推送到浏览器；浏览器端的 HMR Runtime 收到消息后拉取新模块，并沿着引用链向上冒泡寻找注册了 **`hot.accept`** 接收边界的模块进行局部替换——如果直到入口都没模块接住，就会自动降级为整页刷新。在 React 中通过 `react-refresh` 保留 Fiber 上的 Hook 状态不变；而 Vite 相比 Webpack 热更更快，是因为它直接按原生 ESM 单文件精确失效边界，不用重新打包 Chunk。」

## 产物优化

### 8.🌟代码分割有哪些方式？

**记忆锚点**：**三条路由分割线：「什么时候用再拉」（路由/弹窗动态 `import()`）、「谁公用谁分离」（`splitChunks` / `manualChunks`）、「下一秒大概率用到先提前预取」（`modulepreload` / `prefetch`）**。

**痛点与直觉**：

按「文件放在哪个文件夹」分包是最糟糕的切法——用户打开首页只看了「商品列表」，却被迫把「订单详情」「设置页」「管理员后台」全部打包塞进一个 JS 里。代码分割的唯一标准是**加载时机**：首屏不用到的绝不放进首发包，高频复用的稳态依赖独立拆开保长期缓存。

**核心机制**：

```
1. 动态导入 import('./Heavy')   ──► 路由懒加载（React.lazy / Vue 异步组件）、点击才弹出的重型弹窗/图表
2. 公共依赖分割 (splitChunks / manualChunks) ──► 拆分框架、UI 组件库与公共工具（长缓存复用）
3. 资源预加载提示：<link rel="modulepreload"> (立刻并发拉当前页依赖 ESM 树，免深层链瀑布)
                   <link rel="prefetch">      (空闲预拉下一页大概率要跳转的异步 chunk)
```

1. **动态导入 `import()` 是最立竿见影的武器**：无论是 Webpack（支持 `/* webpackChunkName: "chart" */` 给拆出的文件起名字）还是 Vite/Rollup，只要代码里出现 `import(...)`，打包器必将其独立拆成异步 Chunk，连同它独占的依赖一起带走。
2. **多入口公共抽离与长效分包**：对体积巨大又不常改动的依赖（如 `react`/`react-dom`、`antd`）单独配置在 `manualChunks` 或 `cacheGroups` 锁死，业务每发一版不影响用户命中这部分强缓存。
3. **预取（`prefetch`）配在交互悬停比无脑全页挂更省流量**：给高概率跳转的目标挂 `prefetch` 会利用浏览器空闲带宽预先拉取，但在移动端流量场景过多预取会白烧带宽，常做成鼠标 `onMouseEnter` 悬停菜单栏时才触发 `import('./Target')` 预加载。

**考场口述**：

「前端代码分割围绕『**什么时候用到、更新频率一不一样**』来做，主要有三种方式。第一是**按需动态导入 `import()`**，典型用在路由懒加载和点击后才渲染的重型弹窗、富文本、图表库上，打包器会自动切出异步 chunk，大幅瘦身首屏 JS。第二是**手动与自动分包**，通过 Webpack 的 `splitChunks` 或 Vite/Rolldown 的 `manualChunks`，把 `node_modules` 核心框架与多处共用的工具抽成独立缓存 chunk。第三是配合 **`modulepreload` 与 `prefetch`**：前者消除深层 ESM 依赖瀑布，后者在浏览器空闲时预拉下一个高概率页面的 chunk（也可以改成鼠标悬停菜单时触发预加载，避免白费流量）。」

### 9.🌟缓存哈希是怎么生成的？

**记忆锚点**：**`[hash]` 一变全变（早淘汰），`[chunkhash]` 同块捆死（JS 改了 CSS 跟着废），`[contenthash]` 各管各的内容（配合 `deterministic` 模块 ID + `runtimeChunk` 稳如泰山）**。

**痛点与直觉**：

你在上一篇浏览器缓存学过「静态资源加内容哈希 + `max-age=1年` 强缓存」。结果一发版发现一个诡异问题：明明这次只改了业务逻辑里的 `order.js`，怎么连带 `vendors.js` 和 `app.css` 的文件名哈希全都跟着变了？！老用户被迫把几兆从来没改动过的样式和 React 框架全重下了一遍。破局关键全在选对 `[contenthash]` 并隔离掉两颗「连坐炸弹」。

**核心机制**：

```
[hash]        ：整个构建共用同一个哈希 ──► 改 1 个字节全站文件哈希一起变（废弃）
[chunkhash]   ：同属一个 Chunk 的共用哈希 ──► 只改 JS 也会牵连同 Chunk 抽出来的 CSS 一起失效！
[contenthash] ：只按单个输出文件自身字节内容算哈希 ──► JS 改了 CSS 文件名纹丝不动！

防止无辜牵连的两把锁：
  1. optimization.moduleIds: 'deterministic'  （确定性短哈希模块 ID，删减新加模块不导致其余数字 ID 整体顺移）
  2. optimization.runtimeChunk: 'single'      （把容易变的异步 chunk 映射表从主入口/vendor 里剥离出去）
```

1. **必须全线使用 `[contenthash]`**：CSS 通过 `MiniCssExtractPlugin` 抽出来后，只看 CSS 文本自己有没有变，不被同入口的 JS 修改牵连。
2. **为什么「只加了一个新文件，整个 `vendor` 哈希全变」**：Webpack 早期默认用自增数字（`0, 1, 2...`）给模块编 ID，在中间插了一个新 import 后，后面的模块 ID 集体 `+1`，连带写入产物代码的数字 ID 变了导致整包内容哈希突变！Webpack 5 默认及显式配置 `moduleIds: 'deterministic'` + `chunkIds: 'deterministic'` 按模块路径哈希生成短稳定 ID，彻底根治。
3. **抽离 `runtimeChunk` 防止索引表波及业务入口**：每增删一个异步路由，映射全站异步文件哈希的 manifest 必变，把它单独抽成只有 2KB 的 `runtime.xxx.js` 甚至直接内联进 `index.html`，剩下的大型 chunk 哈希就彻底稳如磐石。

**考场口述**：

「缓存哈希有三个级别：**`[hash]`** 是整次构建共享，任意文件变了全站失效，基本不用；**`[chunkhash]`** 按同一个 Chunk 计算，改了 JS 会连带抽出的 CSS 一起失效；最精确的是 **`[contenthash]`**，完全由输出文件自身内容决定，JS 变了 CSS 哈希不变。实战中即便用了 `[contenthash]`，还常出现『只改业务代码、`vendors` 哈希却也变了』的问题，根因通常是模块 ID 顺移和运行时映射表混在一起——解法是开启 **`moduleIds: 'deterministic'`** 固定模块 ID，并配置 **`runtimeChunk: 'single'`** 把会随着异步 chunk 变更的运行时清单抽离出去。」

### 10.怎么分析产物体积？

**记忆锚点**：**先用 Treemap 可视化工具（`webpack-bundle-analyzer` / `rollup-plugin-visualizer`）把「谁占体积最大、是谁间接引进来的」一眼照透，再按「删重库 → 换轻库 → 懒拆包 → 压格式」依次动刀**。

**痛点与直觉**：

包膨胀到 4MB 却靠人眼翻 `package.json` 猜原因，往往猜一天全错——可能罪魁祸首根本不是你写的业务代码，而是某个小组件库暗中顺带拖进了一整套 300KB 的 `moment` 多国语言包或者全量 `antd` 图标！用体积分析图把最终产物切开成按字节比例排列的色块矩形，体积巨兽和它的引用链三秒原形毕露。

**核心机制**：

```
分析工具：
  ├── Webpack ：webpack-bundle-analyzer（生成交互式矩形树图）+ stats.json 看引用链 Why included
  └── Vite    ：rollup-plugin-visualizer（重点看 gzip / brotli 后实际传输尺寸！）

减重四步梯次（性价比由高到低）：
  1. 看清「为什么被打进来」（是不是重复打包了两个版本 / 拉了全量图标或 locale？）
  2. 换小巧 / ESM 替代品（dayjs 替 moment、lodash-es 具名引入、去掉多余语言包）
  3. 非首屏巨兽改动态 import() 懒加载拆出去
  4. 开启 Brotli/Gzip 传输压缩与图片转 WebP/AVIF、字体子集化
```

1. **不仅要看块多大，更要看 `parsed` 和 `gzip` 后的真实传输大小**：很多库源码注释和类型多、原体积看着吓人但压缩比极高；有的内联 Base64 图片或 Wasm 文件压不动，看 `gzipSize` 才贴近真实网络下载耗时。
2. **最常见抓出来的四大体积幽灵**：重复打包同一包的不同大版本（如锁版本问题同时进了两套 `lodash`）；带全量世界时区语言包的 `moment.js`；非 ESM 无法摇树的组件全量导入；以及把 `devDependencies` 或 Mock 数据不小心打进了生产包。
3. **把体积门禁写进 CI（Performance Budget）**：在 CI 跑构建后比对产物 gzip 增量，超过预算上限（比如主包增加 > 30KB）直接亮警告，防止后来人随手 `import` 一个重库悄悄毁掉优化成果。

**考场口述**：

「分析产物体积我一般分两步走。第一步是用可视化插件照出真实构成：Webpack 用 `webpack-bundle-analyzer`（配合 `stats.json` 追溯模块是怎么被间接引用的），Vite 用 `rollup-plugin-visualizer`，重点对比 **parsed 体积和 gzip/brotli 传输体积**。第二步根据热力图从大块头依次治理：先清掉重复打包的多版本依赖和全量语言包（比如 `moment` 换成 `dayjs`、全量图标改成按需引入、CJS `lodash` 换成 `lodash-es`）；再把首屏用不到的图表、编辑器等大模块通过动态 `import()` 拆成异步 chunk；最后在 CI 里加产物预算告警守住体积上限。」

**面经**：

- 腾讯 · 微信基础部一面：体积分析工具与产物体积优化实战。https://www.nowcoder.com/discuss/865669284599513088

## 工程约束

### 11.ESLint 和 Prettier 有什么区别？

**记忆锚点**：**ESLint 当「安检员」抓语法隐患和逻辑坑（如漏 Hook 依赖、未用变量）；Prettier 当「排版印刷机」只管换行空格单双引号；两者用 `eslint-config-prettier` 井水不犯河水**。

**痛点与直觉**：

很多项目把格式规范和代码规则全硬塞进 ESLint，结果一条分号或缩进在 ESLint 里报红、保存时 Prettier 又自动改成另一种格式，两家编辑器插件现场打架闪来闪去！把分工划死：**格式排版全权交 Prettier 强覆盖，逻辑质量与框架规则归 ESLint 管**（现代 Rust 工具如 Biome / Oxlint 也在把这两者统一提速）。

**核心机制**：

```
源码 ──► Prettier（纯 AST 重新打印：缩进、引号、换行、尾逗号，不管逻辑对错）
     ──► ESLint  （语义与最佳实践：unused-vars、react-hooks/exhaustive-deps、no-floating-promises）
防冲突：ESLint 规则集尾部挂载 eslint-config-prettier，关掉 ESLint 自身所有排版格式规则！
```

1. **职责边界清晰**：ESLint 负责帮你提前避开运行时 bug（漏写 `useEffect` 依赖、忘记 `await` Promise、危险的 `any`）；Prettier 无视代码逻辑对错，只按 `printWidth` 等极少配置暴力重排出团队零争议的统一格式。
2. **现代配置迁移方向**：ESLint v9 起全面主推扁平配置 **`eslint.config.js`（Flat Config）** 取代旧 `.eslintrc.*`，配合 `typescript-eslint` 和 React Compiler 赋能的新 `eslint-plugin-react-hooks` 规则更清晰。
3. **怎么防止绕过检查提交脏代码**：本地通过 `husky` + `lint-staged` 在 `git commit` 时只对暂存区改过的文件秒跑一遍 Prettier + ESLint，再在 CI 跑全量检查兜底（防 `--no-verify` 强行跳过）。

**考场口述**：

「ESLint 和 Prettier 的定位完全不同：**ESLint 是代码质量与静态规则检查器**，关注潜在逻辑 bug、未声明变量、TS 类型陷阱以及 Hooks 依赖完整性；**Prettier 是纯粹的代码格式化工具**，不管语义好坏，只统一缩进、引号、换行和尾逗号。工程里不要用 ESLint 兼职管排版，而是在 ESLint 配置末尾加上 `eslint-config-prettier` 关闭所有与 Prettier 冲突的格式规则，再配合 `husky` 和 `lint-staged` 在提交前增量跑一遍检查、CI 里跑全量兜底。」

### 12.monorepo 有哪些方案？

**记忆锚点**：**小中型前端首选 `pnpm workspace`（轻量硬链接省空间 + 严防幽灵依赖）；需要跨包缓存与任务编排上 `Turborepo`；超大型多语言多端仓库用 `Nx`**。

**痛点与直觉**：

公司里有 PC 后台、H5 移动端、基础 UI 组件库、公共请求 SDK 四五个仓库（Multirepo）。每次改一个公共请求头字段，你得先去 SDK 仓库改完发一个 npm 包，再切回四个业务仓库逐个升级版本号、联调、提五个 PR！放进同一个 **Monorepo（单代码库多子包）**，改完共享包本地实时热更新直接联调、一次 PR 一起过 CI；但挑战随之而来：10 个子包每次提交都全量构建一遍太慢，得靠**任务图 + 构建缓存**。

**核心机制**：

```
Monorepo = 工作区依赖管理 + 增量任务调度与缓存
  ├── pnpm workspace      ：解决跨包本地 workspace:* 互调与严格依赖隔离（基础必选）
  ├── Turborepo           ：加在 pnpm 上面，按输入文件哈希缓存 build/test，算只受改动的下游包！
  └── Nx / Rush           ：带代码生成、影响图分析、分布式远程缓存的全家桶方案
```

1. **为什么光有 `pnpm workspace` 不够，常加 `Turborepo`**：`pnpm` 主要把包安装和本地互连解决了，但 `pnpm -r build` 没有输入输出内容哈希缓存——如果 20 个包里你只改了 App A，Turborepo 算完输入哈希发现公共包与 App B 全没动，直接毫秒级 **`FULL TURBO` 命中缓存回放**，还支持远程团队共享缓存！
2. **精准增量命令防 CI 爆炸**：通过 `pnpm --filter ...[origin/main]` 或 `turbo run build --filter=...[HEAD^1]`，只构建与测试**本次改动直接涉及的包及其下游消费方**。
3. **Monorepo 不是免费的午餐**：如果权限边界和代码 Owner 没划清，容易所有业务相互跨目录乱 `import` 内部私有实现、最后退化成一坨巨石，必须配合包导出字段 `exports` 和 ESLint 边界约束规则治理。

**考场口述**：

「Monorepo 用来解决多项目间共享基础库发包联调繁琐、配置和规范不统一的问题。主流方案按轻重程度分三档：**`pnpm workspace`** 解决本地多包管理、`workspace:*` 协议互连和严格依赖隔离，轻量团队起步够用；包多了构建变慢就叠一层 **`Turborepo`**，靠内容哈希缓存构建结果和拓扑并行调度，还能配远程缓存跳过未改动包；超大规模工程需要强边界插件和生成器时会选 **`Nx`**。核心工程技巧是在 CI 里用 `--filter` 按 Git diff 影响范围做增量构建和测试。」

**面经**：

- 字节 · 飞书一面：简历里的 monorepo 是什么；除了 pnpm workspace 还有什么方案。https://www.nowcoder.com/feed/main/detail/80e34a524e7e48fdae24556cd50dc3c3

### 13.包管理器 npm、yarn、pnpm 有什么区别？

**记忆锚点**：**npm/yarn Classic 把依赖拍扁提进顶层 `node_modules`（酿成「幽灵依赖」和反复拷多份）；pnpm 靠「全局 Store 硬链接 + 非扁平符号链接」，既省 70% 硬盘又从根上消灭幽灵依赖**。

**痛点与直觉**：

电脑上十个项目都装了同一个版本的 `react` 和 `typescript`，用 npm 时硬盘里老老实实复制 10 份一模一样的文件；更坑的是为了减少嵌套目录太深，npm 和 yarn v1 把子包依赖的 `dayjs` 也顺手拍扁提到了你根目录的 `node_modules/` 下——于是你在代码里没写进 `package.json` 居然也能直接 `import dayjs`！哪天那个上游库升级换掉了 `dayjs`，你的线上构建瞬间原地爆炸。

**核心机制**：

```
npm / yarn v1（扁平化提升 Hoisting）：
  node_modules/
    ├── my-used-dep
    └── secret-sub-dep  ◄── 没写在 package.json 里也能被 import（幽灵依赖隐患！）

pnpm（内容寻址全局仓 + 软硬链接隔离）：
  ~/.pnpm-store/v3/files/... （全机只存 1 份真实文件！）
  node_modules/
    ├── my-used-dep ──(symlink 软链)──► .pnpm/my-used-dep@1.0/node_modules/
    │                                     ├── my-used-dep (hardlink 硬链指向全局仓)
    │                                     └── secret-sub-dep (隐藏在这层，外面根本 import 不到！)
```

1. **硬链接（省空间提速度）+ 符号链接（严密隔离）**：全球唯一按文件内容哈希存在 `~/.pnpm-store`，新建项目装过的包只是秒级建个硬链接指向同一份磁盘 inode；而项目顶层 `node_modules` 只放你自己 `package.json` 显式写过的包，彻底杜绝「幽灵依赖（Phantom Dependencies）」。
2. **「分身依赖（Doppelgangers）」也顺手治了**：两个依赖要求同一个包的不同版本且参数互不兼容时，pnpm 能在 `.pnpm/` 下精准并排挂各自匹配版本并保住单态性，不像扁平化提升只许顶层占一个坑，剩下的全被迫在深层多拷几份。
3. **什么时候还可能碰到坑**：极个别写死顺着目录向上硬翻顶层 `node_modules` 的上古坏库在 pnpm 严格隔离下会报找不到包（此时临时靠 `public-hoist-pattern` 或 `shamefully-hoist` 兼容，或换新库）。

**考场口述**：

「npm、yarn v1 和 pnpm 的核心分水岭在于 **`node_modules` 的组织结构**。npm v3+ 和 yarn v1 采用扁平化提升（hoisting）把深层子依赖全部提到项目根目录，虽然减少了路径嵌套和重复，但留下了两大顽疾：每个项目都要独立拷贝一份占磁盘，且代码能偷偷引入 `package.json` 里根本没声明过的『**幽灵依赖**』，上游一升级就崩。而 **pnpm 采用内容寻址的全局 Store 配合硬链接和符号链接**：同一版本的包文件在全盘只存一份，直接通过硬链接零拷贝复用到各个项目；项目顶层 `node_modules` 里只放显式声明的包，子依赖全部藏在 `.pnpm` 内部的软链树下，速度更快、省磁盘，并且从机制上消灭了幽灵依赖。」

**面经**：

- 27 届前端高频汇总：单独对比过 pnpm 与 npm 的核心差别。https://www.nowcoder.com/discuss/889546972099584000

### 14.环境变量怎么管理？

**记忆锚点**：**打包进前端产物的环境变量本质是「编译期纯文本静态替换」——打完包就全公开躺进 JS 字符串里，敏感密钥绝不能进前端 `.env`（只能进服务端或网关代理）**。

**痛点与直觉**：

很多同学在前端项目 `.env` 里写了一行 `VITE_OPENAI_KEY=sk-xxxx`，以为环境变量就像后端服务器一样藏在安全区。其实浏览器根本没有 `process.env` 和 `.env` 文件！Vite 和 Webpack 只是在 `npm run build` 那一刻做了一次**纯字符串查找替换**，把代码里的 `import.meta.env.VITE_OPENAI_KEY` 直接硬贴成明文 `"sk-xxxx"` 印进公网任何人都能右键打开看的 `.js` 文件里！

**核心机制**：

```
编译期静态替换：
  Vite    ：只注入以 VITE_ 开头的变量 ──► 源码 import.meta.env.VITE_API ──► 产物直接变成 "https://api..."
  Webpack ：DefinePlugin 白名单替换  ──► 源码 process.env.REACT_APP_API ──► 产物变成 "https://api..."

注意两坑：
  1. 动态写法 process.env[key] 不会触发静态替换，上线报 process is not defined！
  2. 需要「打一份包部署测试/预发/生产多套环境」时，不能靠构建时写死，改用后端注入 window.__ENV__ 或运行时拉配置！
```

1. **强制前缀白名单防误泄服务端密钥**：Vite 只暴露 `VITE_*`、Next.js 只暴露 `NEXT_PUBLIC_*`、CRA 时代是 `REACT_APP_*`；没有带公开前缀的数据库密码和私钥不会被前端打包器顺手打进客户端包。
2. **「构建一次、多环境部署（Build Once, Deploy Many）」破局法**：传统 `.env.production` 在打包期写死接口域名，导致测试环境、预发环境、生产环境得编三次镜像且哈希不一致。工业做法是只编出一份标准产物，在容器启动或 Nginx 吐 `index.html` 时通过 `<script>window.__APP_CONFIG__=...</script>` 或 `/config.json` 运行时注入差异地址。
3. **第三方秘钥走 BFF/边缘代理**：大模型 Key、支付私钥只能留在后端或网关里，前端只管拿登录态请求自家代理接口转发。

**考场口述**：

「前端环境变量和后端最大的区别是：**它根本不存在于浏览器运行时，本质只是打包器在编译期做的一层字符串静态替换**。Vite 会把带有 `VITE_` 前缀的字段替换成字面量字符串（Webpack 靠 `DefinePlugin`），所以一来动态取法如 `process.env[k]` 不会生效，二来**任何写进前端环境变量的值都会以明文躺进客户端 JS 里，绝不能放密钥**。另外为了满足『一次构建、多环境发布』，通常不在打包期把接口域名死写进 `.env`，而是在容器启动时通过 Nginx 注入 `window.__ENV__` 或拉取运行时配置文件。」

### 15.怎么做前端灰度发布？

**记忆锚点**：**把「老版本 HTML 入口和静态资源」按版本目录完全隔离并向后兼容接口，再在 CDN 网关层按用户 ID 哈希/白名单 Cookie 切流放量，出事一秒把网关路由切回旧版**。

**痛点与直觉**：

全量直接覆盖部署上线，一旦有个只影响 iOS 某机型的隐蔽白屏 bug，100% 用户同时崩溃，回滚重打包还得再等 10 分钟。灰度发布就像先让 **1% 的内部员工和种子用户** 坐上新版本车厢跑通数据监控，没问题再放大到 5% → 20% → 100%；这里前端最容易翻车的不是网关规则，而是**新旧版本资源缓存串门**和**新后端删了老前端还在用的字段**。

**核心机制**：

```
用户请求 ──► CDN / Nginx / BFF 网关（按 UserID 哈希取模 / 白名单 Cookie 判定命中灰度？）
               ├── 命中灰度 ──► 回吐 v2/index.html（内部引用 /assets/v2/app.xxx.js）
               └── 普通流量 ──► 回吐 v1/index.html（内部引用 /assets/v1/app.yyy.js）

三道保命纪律：
  1. 静态资源路径不互盖，旧版资源保留一段时间（防正在看旧页面的人点懒加载报 ChunkLoadError）
  2. HTML 入口不强缓存（no-cache），确保切流或紧急回滚切回 v1 时秒级生效
  3. 接口向后兼容 + 监控与 Sentry SourceMap 必须打上 release version 标签！
```

1. **避免老用户点路由懒加载白屏（`ChunkLoadError`）**：灰度甚至全量发版瞬间，一个用户五分钟前打开了旧版 `v1/index.html` 没关页面，他此刻点击跳转时去拉旧的 `v1/detail.abc.js`。如果部署脚本直接删光了老版本 CDN 资源，他当场报 404 白屏！**务必按发布版本保留前几版静态资源目录（只切 `index.html` 指向）**，并监听 `vite:preloadError` 兜底提示刷新。
2. **同一用户粘性（Sticky Session）不能跳来跳去**：分流按 UserID 一致性哈希或落灰度 Cookie 绑定，绝不能按随机概率每次刷新一会儿进新版一会儿跳回旧版。
3. **监控、错误上报与服务端接口同步配合**：Error/埋点上报必须带前端构建版本号才能比较 v1 vs v2 报错率；只要新旧前端并存，服务端 API 和缓存格式就**绝对不允许删除旧前端还在读的字段**。

**考场口述**：

「前端灰度发布的核心是『**入口分流 + 资源隔离 + 可秒级回滚**』。实现上通常在网关、Nginx 或边缘节点层面，根据用户 ID 哈希取模、设备或白名单 Cookie 判定流量归属，命中灰度的返回新版 `index.html`，其余仍返回旧版。落地有三个关键纪律必须守住：**第一是版本隔离与旧资源保留**，新旧版静态资源放在带哈希或版本号的路径下不能覆盖删除，否则刚打开旧页的用户点击懒加载异步 chunk 会报 404；**第二是入口 HTML 必须 `no-cache`**，保证切量或一键回滚能秒级生效；**第三是后端接口向后兼容、前端错误监控打上发布版本号**，才能对比灰度指标安全放量。」

## 面经汇总索引

| 公司 / 轮次 | 原题 | 对应节 |
| --- | --- | --- |
| 字节 · 一面 | Webpack 和 Vite 的区别、Vite 打包用什么、ESM 和 CJS 区别 | 1、4 |
| 字节 · 一面（2025-10-09） | `import` 和 `require` 的区别 | 2 |
| 腾讯 · 微信基础部一面 | Webpack 怎么分包、怎么减体积、体积分析与规范 | 5、6、10 |
| 字节 · 飞书一面 | 简历里的 monorepo 是什么、除了 pnpm workspace 还有什么方案 | 12 |
| 27 届前端高频汇总 | Webpack / Vite、Tree Shaking 与 `sideEffects`、pnpm vs npm | 3、4、13 |

来源：27 届前端高频汇总 https://www.nowcoder.com/discuss/889546972099584000 ；字节一面 https://www.nowcoder.com/discuss/868205678375010304 ；腾讯微信基础部一面 https://www.nowcoder.com/discuss/865669284599513088 ；字节飞书一面 https://www.nowcoder.com/feed/main/detail/80e34a524e7e48fdae24556cd50dc3c3 ；字节一面 2025-10-09 https://www.kuazhi.com/post/716286102.html

## 依据

- Vite 7.0（ESM-only + Node 20.19+/22.12+ `require(esm)`）与 Vite 8（Rolldown + Oxc 默认打包器）官方博客与迁移指南：https://vite.dev/blog/announcing-vite7 、https://vite.dev/guide/migration
- Node.js `require(esm)` 官方文档与限制说明：https://nodejs.org/dist/latest-v24.x/docs/api/esm.html

## 这一篇没写的东西

- **微前端（qiankun / Module Federation）**：面经里相对小众且争议多，不在核心基础范围。
- **WebAssembly 工具链**：不是前后端常规业务岗位必考点。
- **CI/CD 流水线脚本细节**：偏运维工程，面试点到增量 `--filter` 和产物预算即可。
