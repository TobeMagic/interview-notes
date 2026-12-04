# Node 运行时

对标 JVM，加上和并发、流与多进程重叠的那一段。NestJS 框架细节单独放在下一篇。

每一节按四步法编排：**记忆锚点**（一句口诀）→ **痛点与直觉**（为什么这么设计 + 生活类比）→ **核心机制**（空间图 + 3 个核心组块）→ **考场口述**（30 秒第一人称串词）。

## 整体架构

### 1.🌟Node 的架构是怎样的？

**记忆锚点**：**V8 引擎跑 JS 管堆，libuv 事件环配底层线程池扛异步 I/O，中间靠 C++ 绑定层把两头接上（JS 单线程，底层其实多线程）**。

**痛点与直觉**：

早年大家以为 JS 只能跑在浏览器里按个按钮。Node 把 Google 浏览器里的 **V8 引擎**抠出来放到服务端，但光有 V8 压根读不了硬盘文件、也开不了 TCP 端口——于是又接上一位跨平台管家 **libuv**。整个结构就像一家**只有一个前台大厨（JS 主线程），后厨却带着一群切菜工（libuv 线程池）和电子接单器（epoll/kqueue）的餐厅**：前台 JS 永远单线程接单派活，脏活累活全甩给后厨和操作系统，做好了再通过事件环端回前台。

**核心机制**：

```
JS 业务代码 & Node 标准库 (fs / http / stream / crypto)
         │
   Node C++ Bindings (V8 API / N-API 桥梁)
         ├───────────────────────────┬──────────────────────────┐
         ▼                           ▼                          ▼
     V8 引擎                    libuv 跨平台层             第三方 C/C++ 库
 (执行 JS、JIT、GC)     ├── 网络 I/O：epoll/kqueue/IOCP    (OpenSSL / zlib / llhttp)
                        └── 文件/DNS/加密：默认 4 线程池
```

1. **JS 执行单线程 ≠ 整个 Node 单线程**：JS 代码只跑在单一主线程（Worker 除外），但底层的网络 I/O 直接交给 OS 内核多路复用器，而文件系统、DNS 查询（`dns.lookup`）和部分加密压缩任务丢进 libuv 后台线程池。
2. **libuv 线程池默认 4 条线程（可调 `UV_THREADPOOL_SIZE`）**：如果大量并发 `fs.readFile` 或 `crypto.pbkdf2` 把这 4 条线程占满，后续所有磁盘和 DNS 查表全得在池外排队！一般不超过物理核数（上限 1024）调大能缓解。
3. **Node 22/24 原生内嵌能力演进**：现在标准库自带 `fetch`（undici）、`node:test`、WebSocket 以及稳定内置 TypeScript 类型剥离（24.12+ 稳定），不再事事依赖外部重包。

**考场口述**：

「Node 运行时自上而下分为三层：**最上层是 Node 标准库和 JS 应用**，**中间是 C++ 绑定层**（V8 API 和 N-API），**最底层由 V8 引擎、libuv 以及 OpenSSL 等 C++ 库撑起**。V8 负责把 JS 编译成机器码执行和垃圾回收；libuv 负责提供跨平台的事件循环和异步 I/O——其中网络 I/O 直接走操作系统的 `epoll`/`kqueue` 等非阻塞多路复用，而文件 I/O、`dns.lookup` 和部分加密操作则丢进 libuv 默认 4 个线程的线程池（可通过 `UV_THREADPOOL_SIZE` 调整）。因此常说 Node 是 **JS 执行单线程，但底层 I/O 多线程异步回调**。」

### 2.V8 的垃圾回收是怎么工作的？

**记忆锚点**：**分代回收：新生代分两半区用 Scavenge 极速对倒（用空间换时间）；活过两次晋升老生代，走「并发标记 + 清除/整理」，大 Buffer 放堆外免累 GC**。

**痛点与直觉**：

服务端请求进来生成成千上万个短暂对象（`req`、JSON 解析小对象），用完 5 毫秒就全变成垃圾；同时配置表、路由树、全局连接池却会活好几天。如果每次回收都要把几 GB 堆内存全扫一遍，服务停顿直接飙几百毫秒！V8 按「**短命的多、长寿的少**」的弱分代假说切两半：**新生代**像临时垃圾筐几毫秒一倒，**老生代**则交给后台辅助线程并发慢慢扫、只偶做整理防碎片。

**核心机制**：

```
V8 堆内存（64 位默认上限 ~4GB，可用 --max-old-space-size 调）：
  ├── 新生代 (New Space，小，分 From / To 两个半区)：
  │     Scavenge 复制算法：把 From 里少数存活对象拷到 To 紧挨排好，再互换身份（熬过两轮晋升老生代）
  └── 老生代 (Old Space，大)：
        1. 并发标记（后台辅助线程与 JS 并行标，减少 STW）+ 三色标记增量片
        2. Mark-Sweep 标记清除（日常主用，快）+ Mark-Compact 标记整理（碎片太多时搬移凑整）
```

1. **为什么新生代和老生代要用不同算法**：新生代 90% 以上对象一出生就死了，只拷贝活着的几个走 **Scavenge（半区复制）** 极其快且零碎片（代价是一半空间闲着）；老生代里大部分对象都活着、体积又大，复制不动，只能走**标记-清除**并在内存不足或碎片严重时触发**标记-整理**。
2. **Orinoco 并发与增量优化减停顿**：现代 V8 把标记和大部分清扫搬到了辅助线程与主线程并跑（并发标记），只在起止切换和栈扫描短暂 STW，防止长卡顿打断事件循环。
3. **两处线上 OOM / 卡顿定位要点**：单条超大对象（超过半区容限）直接进老生代；Buffer 数据分配在 V8 堆外（`external`）；排查卡顿开启 `--trace-gc` 或配合 `heapdump` 看老生代空间是否贴顶触发反复全量 GC。

**考场口述**：

「V8 采用基于弱分代假说的**分代垃圾回收**，把堆分成**新生代**和**老生代**。新生代存放生命周期短的对象，空间较小、分成 From 和 To 两个半区，采用 **Scavenge 复制算法**——每次把少数存活对象紧凑复制到另一个半区并互换角色，速度快且无碎片，熬过两次回收或空间占比超阈值就晋升老生代。老生代存放长寿和大对象，采用**标记-清除**与**标记-整理**，并借助 Orinoco 的**增量标记和辅助线程并发标记**大幅缩短主线程 STW 停顿。另外 64 位下老生代默认上限约 4GB（通过 `--max-old-space-size` 调整），而 `Buffer` 分配在 V8 堆外不占这个额度。」

## 事件循环

### 3.🌟Node 的事件循环有哪几个阶段？

**记忆锚点**：**记住六站顺时针流水线：「定时 → 待定系统回调 → 内部准备 → Poll 蹲守 I/O → Check 跑 `setImmediate` → Close 关句柄」；每个回调完就清一轮微任务**。

**痛点与直觉**：

浏览器只要顾着页面点击、定时器和画面渲染，宏/微两队列就够转；Node 作为服务端需要精准协调到期的定时器、积压的 TCP 异常回调、网卡大流量进出以及关闭句柄收尾。libuv 于是画了一条固定次序的**六站式大环线**，每次都在最重要的第 4 站 `poll` 处停下来等新网络请求，算好什么时候该出发去下一站。

**核心机制**：

```
  ┌──────────────────────────────────────────────────────────────────┐
  ▼                                                                  │
[1. timers]  执行到期的 setTimeout / setInterval                     │
  │                                                                  │
[2. pending] 上一轮延后的系统级 I/O 错误回调                         │
  │                                                                  │
[3. idle/prepare] libuv 内部保留                                     │
  │                                                                  │
[4. poll]    执行 I/O 回调；队列空了若无 setImmediate/到期定时器则阻塞等新 I/O │
  │                                                                  │
[5. check]   专门跑 setImmediate 回调                                │
  │                                                                  │
[6. close]   socket.on('close') 销毁回调 ────────────────────────────┘
注：Node 11+ 起，每跑完「一个」宏任务回调就立刻清空微任务（nextTick 优先于 Promise）！
```

1. **核心停留站是 `poll`（第 4 站）**：Node 绝大多数时间都在 `poll` 阶段处理进来的请求回调；只要发现有 `setImmediate` 排队或者某个定时器刚到点，`poll` 立刻结束阻塞往下走 `check` 再绕回 `timers`。
2. **经典面试输出题：`setTimeout(fn, 0)` vs `setImmediate` 谁先**：放在模块**最顶层**跑顺序不确定（取决于进循环之前到底消耗了不够 1ms 还是超过了 1ms，Node 里 `setTimeout(0)` 实际会设成 `1ms`）；但在 **`fs.readFile` 等 I/O 回调内部**，此时必定正处于 **`poll`** 阶段，下一站就是 **`check`**，所以 **`setImmediate` 永远百分之百先于 `setTimeout(0)`**！
3. **Node 11 之后的微任务清空分水岭**：Node 10 以前要等整个阶段全清空才清微任务；**Node 11 起对齐浏览器**，每个阶段内每执行完**单个回调**，立刻清空 `nextTick` 和 Promise 微任务，然后再跑同一个阶段的下一个回调。

**考场口述**：

「Node 的事件循环由 libuv 驱动，每一轮按固定顺序走过六个阶段：**timers**（执行到期 `setTimeout`/`setInterval`）、**pending callbacks**（延迟的系统 I/O 回调）、**idle/prepare**（内部使用）、**poll**（拉取和执行网络等 I/O 回调，也是主要的阻塞等待站）、**check**（执行 `setImmediate`）、以及 **close callbacks**（处理 `socket.on('close')` 等销毁事件）。Node 11 起，每执行完一个回调就会立刻清空微任务队列，顺序是 `process.nextTick` 先于 Promise。所以高频输出题里：`setTimeout(0)` 和 `setImmediate` 在顶层顺序不定，但在 **I/O 回调里面因为正处于 `poll` 阶段、下一站紧接 `check`，一定是 `setImmediate` 先执行**。」

**面经**：

- 字节 · 一面：任务循环在浏览器和 Node 有什么区别。https://www.nowcoder.com/discuss/868205678375010304

### 4.🌟`process.nextTick` 和 Promise 微任务谁先？

**记忆锚点**：**`process.nextTick` 是早年留下的 VIP 插队王——永远死压在 `Promise.then` 和 `queueMicrotask` 前头清空，无限递归能把全部 I/O 彻底饿死**。

**痛点与直觉**：

`process.nextTick` 名字长得像「下一轮（next tick）才执行」，其实恰恰相反：**它是在进入下一阶段之前、当前函数刚落地那一刻立刻插队执行**！当初 Node 还没原生 `Promise` 和 `queueMicrotask` 时，用它保证「让用户先有机会在构造函数返回后绑定 `.on('event')` 监听器，再去发事件」。后来有了 Promise 微任务，官方把 `nextTickQueue` 的位置硬排在了微任务队列更前面。

**核心机制**：

```js
Promise.resolve().then(() => console.log('2. promise'));
queueMicrotask(() => console.log('3. microtask'));
process.nextTick(() => console.log('1. nextTick'));
// 严格输出顺序：1. nextTick ──► 2. promise ──► 3. microtask
```

1. **两条独立的队列，清空顺序写死**：每次同步脚本或回调一落地，Node 先把 `nextTickQueue` 彻彻底底清零，**然后才**去清 `MicrotaskQueue`（Promise / `queueMicrotask`）。
2. **名字误导带来的饿死风险**：递归调用 `process.nextTick(loop)` 会让事件循环永远卡在「清 `nextTickQueue`」这一步原地打转，连 `timers` 和 `poll` 阶段一辈子进不去——所有网络请求和定时器全被活活饿死！
3. **官方现代建议**：想异步推迟但不用非抢在 Promise 前面用 `queueMicrotask()`；真要把控制权交出去给 I/O 喘息（即真正的「下一轮事件环」），用 `setImmediate()`！

**考场口述**：

「**`process.nextTick` 永远先于 Promise 微任务执行**。虽然它们都在当前同步代码或事件回调结束之后、进入事件循环下一阶段之前触发，但 Node 底层维护了两个独立队列：先彻底清空 `nextTickQueue`，再去清空 Promise 和 `queueMicrotask` 所在的微任务队列。因为 `nextTick` 优先级极高且不会让出事件循环，如果在代码里递归调用 `process.nextTick`，会把事件循环死锁在原地，直接饿死后续所有的网络 I/O 和定时器。官方现在的建议是：普通异步微任务用 `queueMicrotask` 或 `Promise`，真想让出给下一轮事件循环用 `setImmediate`。」

### 5.Node 和浏览器的事件循环有什么区别？

**记忆锚点**：**浏览器两层队列夹渲染（宏任务 → 清微任务 → 画一帧）；Node 六阶段流水线无渲染，多出 `setImmediate` 与插队大哥 `process.nextTick`**。

**痛点与直觉**：

学完浏览器宏微任务之后直接拿去套 Node 面试题，90% 的输出题都会卡在 `setImmediate` 和 `process.nextTick` 上。因为两者的工程使命压根不一样：浏览器围着 **60Hz 画面渲染与交互不卡顿** 转；Node 跑在没屏幕的服务器上，核心是把 **网络收发、定时器与文件关闭分阶段井然有序处理完**。

**核心机制**：

```
维度              浏览器                           Node.js (11+)
队列模型          宏任务队列 + 微任务队列          libuv 六阶段 (timers -> poll -> check -> close...)
微任务清空时机    每个宏任务之后                   每个阶段内每个回调执行之后
VIP / 独有 API    无 nextTick，有 rAF 渲染帧       有 process.nextTick（优先于 Promise）、setImmediate
渲染机会          宏微之间判断是否刷 1 帧画面       无屏幕、无渲染帧
```

1. **调度粒子和延迟细节不同**：浏览器没有 `setImmediate`（替代做 0ms 宏任务用 `MessageChannel`），且多层 `setTimeout(0)` 被强制钳到 `4ms`；Node 的 `setTimeout(0)` 实际会对齐成 `1ms`，并在 `check` 阶段配有专门跑的 `setImmediate`。
2. **清空微任务的颗粒度（Node 11 已拉齐）**：过去 Node 10 在同一个阶段连着跑完 10 个 `setTimeout` 回调才统一清一次微任务；Node 11 之后改成了跟浏览器一样「每跑完 1 个回调就清空微任务」。
3. **跨端兼容心智**：不要在 Node 代码里依赖 `requestAnimationFrame`，也不要把浏览器端以为能写 `setImmediate` 的代码往前端照搬。

**考场口述**：

「浏览器和 Node 事件循环的差别主要体现在**阶段结构、微任务细节和独有任务**三块。结构上，浏览器是简单的宏任务队列配合微任务队列，中间还要穿插判断 `requestAnimationFrame` 和屏幕帧渲染；而 Node 没有渲染阶段，由 libuv 按 `timers`、`pending`、`poll`、`check`、`close` 六个阶段循环推进。Node 11 之后虽然也改成每执行完单个回调就清空微任务，但 Node 多出了在 `check` 阶段执行的 `setImmediate`，以及优先级压在 Promise 微任务前面的 `process.nextTick`。另外浏览器的 `setTimeout` 嵌套深了有 4ms 最小延迟钳制，Node 则是 1ms。」

**面经**：

- 字节 · 一面：任务循环在浏览器和 Node 有什么区别。https://www.nowcoder.com/discuss/868205678375010304

## 模块系统

### 6.CommonJS 的模块查找和缓存是怎样的？

**记忆锚点**：**先找内置核心 → 再逐级向上翻 `node_modules` → 找到文件包进 5 参沙箱函数执行完，把 `module.exports` 按绝对真实路径挂进 `require.cache` 永不再重跑**。

**痛点与直觉**：

50 个业务文件里每个都写了一行 `const config = require('./config')`，难道 Node 要读 50 遍硬盘、执行 50 遍文件？当然不是！第一次 `require` 找到文件并包上隔离沙箱跑完之后，结果直接按解析出来的**绝对文件路径**挂进 `require.cache` 字典。下回谁再 `require` 直接把同一份对象拿走——这顺便也解释了为什么遇到循环依赖时，A 还没执行到导出就先 `require(B)`，B 只能拿到 A 写到一半的半成品对象。

**核心机制**：

```
require(id) 查找链：
  内置核心模块 (node:fs) ──► 若路径以 ./ / ../ 开头找文件 (.js/.json/.node) 或目录(package.json main/index.js)
                         ──► 否则从当前目录逐层向上找 node_modules 直到根目录

执行与缓存：
  (function(exports, require, module, __filename, __dirname) { /* 源码 */ })
  ──► 首次执行前就先把未完成的 module 记入 require.cache[resolvedPath]！（防止循环依赖死锁）
```

1. **为什么循环依赖不会无限死循环、但拿到的可能是空对象 `{}`**：`a.js` 执行到一半刚把空 `exports` 登记进缓存就去 `require('./b')`；`b.js` 顺手再 `require('./a')` 时直接命中缓存拿走了那个还没赋值完的残缺 `{}`——千万留意 `exports = ...` 换了新引用会让别人拿到的旧引用失效，务必用 `module.exports.xxx = ...` 或重构消除环。
2. **模块作用域隔离的秘密**：你在文件顶层写 `const a = 1` 不会污染全局变量，因为 Node 把整个文件内容硬包进了一个带 5 个参数的匿名函数里执行。
3. **缓存以「解析后真实路径」为 Key**：大小写不敏感系统或软链接路径不一致时，可能意外被缓存两份生成两个单例！热更新或单测清理缓存用 `delete require.cache[require.resolve('./mod')]`。

**考场口述**：

「CommonJS 加载模块走『查找 → 编译包装 → 执行缓存』三步。查找时如果以路径开头，按 `.js`、`.json`、`.node` 或目录的 `package.json` `main`/`index.js` 试探；否则当成核心模块或顺着目录树逐级向上找 `node_modules`。找到后 Node 会把代码包进带 `(exports, require, module, __filename, __dirname)` 五个参数的函数里隔离执行，并且在**开始执行前就先按解析后的绝对路径把模块对象放进 `require.cache`**，所以后续导入直接复用单例，遇到循环依赖也不会死循环，只是另一方可能先读到还没赋值完整的 `exports`。」

### 7.ESM 和 CJS 在 Node 里怎么互操作？

**记忆锚点**：**Node 22.12+ / 24 LTS 起两者已打通双向互通：ESM 可 `import` CJS，CJS 也可无 flag 直接 `require(esm)`（只要那个 ESM 里没用顶层 `await`）；外加 Node 24.12 起原生支持跑可擦除语法的 `.ts` 文件**。

**痛点与直觉**：

前几年写 Node 最崩溃的就是包生态撕裂：好多新库（如 `chalk` v5、`vite` 7）宣布只发 ESM，如果你的老服务还是 CJS，`require('chalk')` 直接甩你脸上一句 `ERR_REQUIRE_ESM`，逼得你只能到处套笨重的异步 `await import(...)` 甚至整个项目重写。现在从 **Node 20.19+ / 22.12+ 和 Node 24 LTS** 开始，官方终于把 `require(esm)` 默认打开了！

**核心机制**：

```
格式判定：.mjs 强制 ESM │ .cjs 强制 CJS │ .js/.ts 看最近 package.json 的 "type": "module"

互操作方向：
  1. ESM import CJS：把 module.exports 当 default（具名导入靠 cjs-module-lexer 静态猜，猜不出走 default.foo）
  2. CJS require(esm)：Node 20.19+/22.12+/24+ 原生支持！（限制：ESM 不能含顶层 await，且不能跨系统环引用）
  3. ESM 里想用老 require：import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
★ TypeScript 原生运行：Node 24.12+ 类型剥离已稳定（默认可 node app.ts，忽略 tsconfig 且仅支持可擦除语法！）
```

1. **`import { foo } from 'cjs-pkg'` 为什么偶尔报错找不到命名导出**：Node 加载 CJS 之前会用 `cjs-module-lexer` 静态扫一遍 `exports.foo = ...`；一旦对方用的是动态计算导出（`Object.assign(module.exports, ...)`），静态扫不出来就只能改写成 `import pkg from 'cjs-pkg'; const { foo } = pkg`。
2. **`require(esm)` 踩不到的两条红线**：因为 `require` 是同步返回，如果那个 ESM 文件（或它的依赖链）顶层用了 `await`，必抛 `ERR_REQUIRE_ASYNC_MODULE`；另外不能跨 CJS↔ESM 边界互导构成循环依赖（报 `ERR_REQUIRE_CYCLE_MODULE`）。
3. **顺便知道 Node 24 原生跑 TypeScript 的边界**：从 Node 22.18/23.6 默认开启、**Node 24.12 稳定**的内置 TypeScript 类型剥离，直接用 Wasm 解析器把类型擦成空格执行 `node index.ts`；但**不读 `tsconfig.json`**（不支持 `paths` 别名），也不编译 `enum`、参数属性等非可擦除语法。

**考场口述**：

「Node 通过 `.mjs`/`.cjs` 后缀或最近 `package.json` 的 `type` 字段判定模块格式。互操作上：ESM 可以直接 `import` CJS，拿到 `module.exports` 作为 `default`，具名导出则靠静态词法解析支持（解析不出的动态导出改从 `default` 上解构）；而反过来从 **Node 20.19、22.12 以及 Node 24 LTS** 起，CJS 已经无需实验开关即可直接 `require(esm)`，只要被引入的 ESM 没有顶层 `await` 且不构成跨模块系统循环依赖，旧项目也可以通过 `createRequire` 在 ESM 里拿 `require`。另外 **Node 24.12+** 还稳定支持直接运行只含可擦除语法的 `.ts` 文件。」

## 内存与 Buffer

### 8.🌟Buffer 是什么，和普通数组有什么区别？

**记忆锚点**：**`Buffer` 是 Node 操作二进制字节流的定长容器（`Uint8Array` 子类），内存直接批在「V8 堆外」不受 V8 4GB 堆限制，小块（≤4KB）从 8KB 共享池切，别乱用 `allocUnsafe`**。

**痛点与直觉**：

JS 原生字符串全是 UTF-16 文本，以前根本拿不了网卡里流进来的原始二进制字节包（图片、加密签名、Protobuf）。如果把 2GB 视频切片硬塞进 JS 普通数组或 V8 堆里，V8 的 GC 每次扫描几百万个格子能直接把服务拖卡死。`Buffer` 相当于 Node 跳过 V8 堆、直接向操作系统批出来的一块**堆外连续裸字节数组**，V8 只握一个轻量小壳指针指向它。

**核心机制**：

```
V8 堆内存 (受 --max-old-space-size ~4GB 限制)      V8 堆外原生内存 (External Memory，Buffer 真正存放处!)
  └── Buffer 实例对象壳 (轻，被 GC 追踪) ──────────► 连续裸字节块 (Uint8Array 视图)
                                                       ├── ≤ 4KB：从 Node 预批的 8KB Pool 池子里切片（极快）
                                                       └── > 4KB：独立直接向操作系统分配 Backing Store
```

1. **三兄弟创建 API 的生死差别**：`Buffer.alloc(len)` 会把所有字节填 `0` 清干净（安全但多一步清零）；`Buffer.allocUnsafe(len)` **不清零！直接切老池子里残留字节**（极快但万一漏写出去会直接把别人上个请求留在内存里的密钥密码泄露出去！）；`Buffer.from(str|arr)` 按输入内容拷贝一份。
2. **共享 8KB 池导致的内存滞留细节**：小于 4KB（`Buffer.poolSize / 2`）的 `allocUnsafe` 会从当前那块 8KB 共享大块切一截给你；只要你的业务长期只拽着一个切出来的 10 字节小切片不放，整块 8KB 池页都暂时回收不了（大块 `ArrayBuffer` 同理）。
3. **`Buffer` 与 `Uint8Array` 的现代关系**：`Buffer` 本质上继承自标准 ES `Uint8Array`，只是挂了 `toString('base64')`、`readInt32BE` 等服务端编解码实用方法；注意 `buf.slice()` / `subarray()` 和原 Buffer 共享同一块底层内存，修改会联动。

**考场口述**：

「`Buffer` 是 Node 里专门处理二进制字节流的固定长度容器，它是 `Uint8Array` 的子类，和普通 JS 数组最大的区别在于**内存分配在 V8 堆之外（External Memory）**，从而避开了 V8 堆的 ~4GB 容量上限，也不会让大量大块二进制数据拖慢 V8 GC 扫描。小于 4KB 的 `Buffer` 默认从内部 8KB 内存池切片以减少系统调用，大于 4KB 直接独立分配。创建时最需要注意的是 `Buffer.alloc` 会填零初始化比较安全，而 **`Buffer.allocUnsafe` 不会清零旧内存**，直接发给外部可能会泄露残留的隐私数据，必须在写入覆盖满或确认安全时再用。」

### 9.什么是流（Stream），有哪几种？

**记忆锚点**：**像水龙头接水管一样「来一桶（默认 16KB）处理一桶」，不用把整座水库（2GB 文件）全抽进内存；分读、写、双工、转换四类，串管一定要用 `stream.pipeline` 别裸用 `pipe`**。

**痛点与直觉**：

用户要下载服务器上一个 3GB 的日志压缩包，如果傻写 `const data = fs.readFileSync('3g.log'); res.end(data);`，来两个并发请求就把 4GB 内存机器直接 OOM 打死！**流**（Stream）把大文件或网络响应拆成一块块（Chunk）流动：从磁盘读 64KB 进来，压缩完立刻吐进网络 socket，接着再读下一块，整条管道全程只占用几百 KB 内存！

**核心机制**：

```
四大抽象类：
  ├── Readable  数据源：fs.createReadStream / req (http.IncomingMessage)
  ├── Writable  目的地：fs.createWriteStream / res (http.ServerResponse)
  ├── Duplex    独立双向：net.Socket / WebSocket (读通道与写通道互不干扰)
  └── Transform 过水加工：zlib.createGzip / crypto cipher (边读入边变换再吐出)

安全接管：await pipeline(readStream, gzipStream, writeStream)  // 自动处理背压 + 任一出错全链销毁关句柄！
```

1. **为什么现代代码严禁裸用 `a.pipe(b)`，必须换 `stream.pipeline`**：`a.pipe(b)` 遇到中间某个流报错（比如读文件权限错或磁盘损坏）时，**不会自动关闭和销毁另外两端流，文件描述符 fd 直接泄漏**，而且异常极容易变成未捕获崩溃！`stream/promises` 里的 `pipeline(src, tx, dst)` 既帮你自动控背压，又在任意环节出错或中断时自动清理全链并把错误收进一个 `try/catch`。
2. **两种读取流模式与对象流**：Readable 默认停在 `paused` 模式按需拉取，挂上 `data` 监听或调 `pipe` 切换到 `flowing` 流动模式；此外除了处理 Buffer/string，设 `{ objectMode: true }` 后还能像管道一样流式传递 JS 对象（比如按行解析的日志记录）。
3. **现代 Node 已支持用 `for await (const chunk of readable)` 优雅消费**：写异步逻辑不必再手拼 `on('data') / on('end') / on('error')` 回调地狱。

**考场口述**：

「流（Stream）是 Node 处理连续数据分块的抽象，核心价值是**不用把整个文件或大响应一次性加载进内存，一边读一边处理一边发，把内存占用压在恒定几十 KB 到几 MB**。主要有四种：**`Readable` 可读流、 `Writable` 可写流、`Duplex` 双向双工流（如 `net.Socket`）、以及 `Transform` 边读边转换流（如 gzip 压缩）**。工程里连接多个流时，不要裸用老的 `.pipe()`，因为它不会在下游或源流报错时自动销毁其它流，极易泄漏文件句柄；标准做法是用 **`stream/promises` 的 `pipeline`**，统一接管背压传递、错误捕获和全链条资源回收。」

### 10.🌟什么是背压，怎么处理？

**记忆锚点**：**下游写盘/发网速慢、上游读盘吐太快，中间缓冲水箱要溢出了——`writable.write()` 返回 `false` 喊停，上游停读等下游消化完发出 `drain` 信号再继续**。

**痛点与直觉**：

你从本地 NVMe 固态硬盘（每秒 3GB）读取一个 10GB 大文件，然后往一条只有每秒 5MB 带宽的公网慢连接里写。如果不加控制，上游只管疯狂吐数据放进内存，下游慢吞吞消化不完，几秒钟内存缓冲就能涨到几个 GB 直接把进程爆杀！**背压**（Backpressure）就是水箱溢流阀机制：水箱满了（超过 `highWaterMark`，字节流默认 `16KB`）立刻亮红灯，上游暂停抽水，等水箱排空了再开闸继续。

**核心机制**：

```
高速 Readable (读本地文件 3GB/s) ──chunk──► Writable 内部缓冲 (默认 highWaterMark = 16KB) ──► 慢网络 (5MB/s)
                                                   │
  if (!writable.write(chunk))  ◄─── 缓冲满亮红灯返回 false！
     ──► 上游立刻 pause() 暂停读，等 writable 触发 'drain' 事件后 resume() 再喂下一块！
```

1. **看懂 `writable.write(chunk)` 的返回值含义**：返回 `true` 代表缓冲池还装得下继续喂；**返回 `false` 代表已经触及 `highWaterMark` 水位线**（注意本次写入其实已经收进缓冲了，只是警告你下一块先别再硬塞！），必须等 `'drain'` 事件后再接着写。
2. **`highWaterMark` 只是水箱预警线，不是硬截断墙**：流默认字节流 `16KB`（`fs.createReadStream` 默认 `64KB`）、对象流 `16` 个对象；如果上游根本不理会 `false` 死命 `write()`，Node 还是会照单全收不断撑大内存直到 OOM。
3. **平时别自己手写 `pause/drain`，直接用 `pipeline` 或 `for await`**: `pipeline` 内置完整的背压与流控；如果是自己封装的生成器往 `Writable` 里倒数据，手写判断 `if (!w.write(c)) await once(w, 'drain')` 最稳妥。

**考场口述**：

「背压是指数据链路中**上游生产速度远超下游消费速度**时，下游向上游传递的『减速信号』，防止未处理完的数据无限积压在内存缓冲区导致 OOM。在 Node 的流体系里，可写流内部有由 `highWaterMark`（字节流默认 16KB）控制的缓冲区：当调用 **`writable.write(chunk)` 返回 `false`** 时，说明缓冲区已触及水位线，上游应该立即暂停读取，直到可写流消费完并触发 **`drain` 事件**后再恢复写入。日常开发中直接使用 **`stream.pipeline`** 就能自动处理好整条链路的背压传递。」

## 并发与多进程

### 11.🌟`cluster`、`worker_threads`、`child_process` 有什么区别？

**记忆锚点**：**利用多核扛 HTTP QPS 选 `cluster`（多进程共享端口）；跑单机纯 CPU 重计算免序列化传大内存选 `worker_threads`（多线程共享 `SharedArrayBuffer`）；拉起外部命令或隔离跑 Python/FFmpeg 用 `child_process`**。

**痛点与直觉**：

单进程 Node 最多只吃一颗 CPU 核，面对 8 核服务器剩下 7 颗核全在旁边看戏。怎么把多核吃满？按场景切三把刀：如果想开 8 个一模一样的 HTTP 网关共抢一个 80 端口扛流量，开 8 个独立进程最隔离防崩（`cluster`）；如果只需要做图像处理、加解密，不希望开进程吃几百 MB 内存还要走 IPC 慢吞吞传大数组，在进程里拉多线程共享内存（`worker_threads`）；如果要调用系统 `ffmpeg` 转码或跑第三方孤立脚本，开子进程（`child_process`）。

**核心机制**：

```
                 cluster                    worker_threads              child_process
隔离单位         多进程（底层基于 child_process） 单进程内多线程（各自独立V8）  独立子进程
内存与通信       内存隔离，靠 IPC 序列化传消息   可共享 SharedArrayBuffer + Atomics  内存隔离，IPC / stdio 管道
端口监听         支持多 Worker 共享同一端口      通常不干这事（共享同一进程） 不可直接像 cluster 统一分发
核心场景         多核横向扩展 Web 服务 & 容错    纯 CPU 密集计算、共享大数组   执行外部 CLI 工具 / Python / Shell
```

1. **`cluster` 怎么做到多个进程不报 `EADDRINUSE` 共享监听同一 80/443 端口**：主进程（Master）统一监听端口或管理句柄，Worker 进程调 `listen()` 时其实只向主进程要代理——在 **Linux / macOS 默认采用 Round-Robin 轮询策略**：主进程负责 `accept()` 拿到新 socket 连接后，通过进程间 IPC 把底层文件描述符轮流派发给各个 Worker，均匀分摊负载（Windows 则走共享句柄）。
2. **`worker_threads` 的线程里也有独立 V8 堆和事件循环**：虽然线程之间共享同一个 OS 进程、启动更轻且能直接传递 `Transferable` `ArrayBuffer` 或共享 `SharedArrayBuffer`，但不能像 Go 那样随心共享普通 JS 对象，跨线程依然要消息传递。
3. **生产线上扩多实例的真实替代**：K8s 容器部署下通常一个 Pod 跑单核单进程 Node、靠 K8s 水平起多个 Pod 比内置 `cluster` 更符合云原生隔离监控（单机裸机或 PM2 场景下依然依赖 `cluster` 模式）。

**考场口述**：

「这三个模块分别应对不同的多核利用场景。**`cluster`** 用来在单机上启动多个 Node 进程横向扩展 HTTP 服务，多个 Worker 能**共享监听同一个端口**（Linux 下默认由主进程 `accept` 后按轮询通过 IPC 把连接派发给各 Worker），一个进程崩了还能由主进程拉起，隔离性最好；**`worker_threads`** 是在同一个进程内创建多个工作线程，各自带独立 V8 实例与事件循环，适合加解密、计算等 **CPU 密集型任务**，优势是能通过 `SharedArrayBuffer` 共享内存或零拷贝转移 `ArrayBuffer`；**`child_process`** 则专门用来派生独立的外部子进程去执行 Shell、FFmpeg 或 Python 等非 Node 程序。」

**面经**：

- 字节 · 一面：Node 的 `cluster` 怎么开启，为什么一个端口能被多个进程监听。https://jiangjingmin.github.io/posts/experience/collect.html

### 12.`worker_threads` 怎么用？

**记忆锚点**：**主线程用 `new Worker(file, { workerData })` 派工、走 `postMessage` 收发（大二进制记得塞进 `transferList` 零拷贝过户）；高频任务务必挂线程池（如 `piscina`）别每次现建现拆**。

**痛点与直觉**：

很多同学听说 `worker_threads` 能治 CPU 阻塞，直接在每次 HTTP 请求进来时 `new Worker('./calc.js')` 现起一个线程。实测一看反而慢得更离谱！因为起一条 Worker 线程要重新拉起一套完整的 V8 隔离环境、初始化标准库、加载并编译一边 JS 模块，光启动就要 **30–50ms + 几十 MB 内存**——必须像数据库连接池一样养着固定线程池复用。

**核心机制**：

```js
// main.js：主线程派发（大数组走第二个参数 transferList 零拷贝转移所有权！）
const { Worker } = require('node:worker_threads');
const w = new Worker('./worker.js', { workerData: { buf }, transferList: [buf.buffer] });
w.on('message', (res) => console.log(res));

// worker.js：子线程计算后回传
const { parentPort, workerData } = require('node:worker_threads');
parentPort.postMessage(heavyWork(workerData));
```

1. **避开「每次建线程」的启动税**：单次起 Worker 耗时几十毫秒且每个线程独立重新 `require` 模块叠加内存，真实生产一定使用固定大小的 Worker 池（如社区成熟库 **`piscina`**，按核数常驻、内置任务队列和取消控制）。
2. **`postMessage` 默认拷贝，大二进制走 `transferList` 或 `SharedArrayBuffer`**：如果传几十 MB 视频帧不带 `transferList`，结构化克隆照样把主线程卡半天；放进 `transferList` 后底层内存所有权直接过户给 Worker（原线程这边立刻变成长度 0 不可用）。
3. **Worker 是真能跑 `require` 与绝大多数 Node API，但记得兜住异常和退出**：`worker.terminate()` 会粗暴立即中止线程，平时应发退出消息让线程清理完自行退出；主线程别忘了监听 `w.on('error')` 防子线程未捕获异常直接把主进程带崩。

**考场口述**：

「`worker_threads` 靠主线程实例化 `new Worker` 并通过 `workerData` 传参或 `postMessage` 发消息，子线程从 `parentPort` 接收并回传结果。实际落地有三个关键细节：第一，**绝不能每次请求现建现毁 Worker**，因为每个 Worker 都要初始化独立 V8 实例与模块加载，启动耗时几十毫秒，必须用像 `piscina` 这样的线程池常驻复用；第二，传大块二进制 `ArrayBuffer` 时要把缓冲区放进 `transferList` 做所有权零拷贝转移，避免默认结构化克隆卡住主线程；第三，注意监听 `error` 事件并妥善退出。」

### 13.Node 适合 CPU 密集任务吗？

**记忆锚点**：**主线程绝对不适合——一段 100ms 的重计算能把同一时刻排队的上万个并发 HTTP 请求全部冻死；真要在 Node 做得进 `worker_threads` 池，超重计算干脆拆给 Go/Rust 微服务**。

**痛点与直觉**：

在 Java 或 Go 这种多线程/多协程并发环境下，一条请求在做高耗 CPU 加密，别的核照样并发跑其他人的请求；到了 Node 单主线程事件循环上，只要有一个接口里跑了 200ms 的同步大数组排序、复杂灾难正则回溯（ReDoS）或者同步压缩，同一时刻挂在 `poll` 上的所有其他用户请求连个「你好」都吐不出来，整台实例健康检查直接超时！

**核心机制**：

```
同步重计算堵主线程 ──► EventLoopLag 飙升 ──► 全部并发 I/O 请求连坐超时假死！
治理分级：
  1. 轻中量计算 / 短暂拆分   ──► 切分异步片或放进 worker_threads 线程池 (piscina)
  2. 同步 API 误用导致卡死   ──► 禁止在请求路径用 fs.*Sync / crypto.*Sync / JSON.parse 巨包
  3. 持久高吞吐纯算 / 音视频 ──► 拆给 Go / Rust / C++ Addon 服务，Node 专心做 BFF I/O 胶水
```

1. **认清 Node 的真正甜区是「I/O 密集型」**：当大量请求 95% 时间都在等下游 RPC、Redis、DB 返回时，单核事件循环几乎不花 CPU 就能轻松扛住几万连接并发；一旦反过来变成计算密集，模型立刻从优势变成软肋。
2. **线上最常隐蔽卡死主线程的四颗雷**：超大 JSON 体同步 `JSON.parse`/`stringify`、写烂了的指数级正则回溯（ReDoS）、在接口里调用 `*Sync` 同步文件加密方法、以及大循环。
3. **怎么科学度量到底是不是卡在 CPU 上**：盯住监控里的 `monitorEventLoopDelay` p99 和进程单核 CPU 是否长期打满 100%（多进程外看单核），如果 QPS 不高延迟却飙天，十有八九主线程被同步 CPU 活卡住了。

**考场口述**：

「**Node 主线程非常不适合直接跑 CPU 密集型任务**。因为 JS 业务代码跑在单一主线程的事件循环上，一旦有个请求在做大循环、同步加密、巨型 `JSON.parse` 或触发了正则回溯，整个主线程被占住几十上百毫秒，期间所有其他用户的并发 I/O 请求都会被冻结排队、导致 Event Loop 延迟飙升甚至健康检查失败。应对上通常分三档：轻量的避免使用 `*Sync` 同步 API；中等的计算放进 **`worker_threads` 线程池**剥离主线程；真正持续高算力的图像处理、编解码则用 **Go/Rust 独立微服务或 C++ N-API 插件**承接，让 Node 专注做 I/O 聚合与 BFF 网关。」

## 排查与运维

### 14.🌟怎么排查 Node 内存泄漏？

**记忆锚点**：**先盯 RSS / `heapUsed` 曲线：触发全量 GC 后水位线依然逐轮爬坡不回落才算真泄漏；抓间隔两次 `.heapsnapshot` 堆快照做 Comparison diff，抓出增幅最大的对象与引用链**。

**痛点与直觉**：

服务内存从 200MB 涨到 800MB 先别慌着喊内存泄漏——可能只是最近流量涨高、还没触发下一次老生代全量 GC。真正的泄漏是「**每次做完 GC 后，活下来的堆基线（`heapUsed`）依然像楼梯一样稳步往上爬**」，直到逼近 4GB 瞬间 OOM 重启。这时候把进程拖进 Chrome DevTools 连抓三张隔了几分钟的堆快照做对比，泄洪口一清二楚。

**核心机制**：

```
排查三步闭环：
  1. 判真假：用 process.memoryUsage()（分清 V8 堆 heapUsed vs 堆外 external/Buffer vs 总物理 rss）
             手动跑或观察几次 GC 后，低谷水位仍持续上升 ──► 确认泄漏！
  2. 抓现场：Node --inspect 或发信号 / v8.writeHeapSnapshot() 隔 5 分钟各拍 1 份快照
  3. 对 Diff：Chrome DevTools Memory 选「Comparison」对比两份快照，按 Size Delta 排序点开 Retainers 保留树！

五大常见元凶：全局变量/模块缓存无上限 Map、未解绑 EventEmitter 监听器、未清理定时器、闭包拽着大 Buffer、流没用 pipeline 关掉
```

1. **一定要分清 `heapUsed`、`external` 和 `rss`**：`heapUsed` 涨是 V8 里 JS 对象泄漏；如果 `heapUsed` 稳如直线、只有 `rss` 和 `external` / `arrayBuffers` 疯狂飙升，那是 **`Buffer`、流或 C++ 插件堆外内存泄漏**（用堆快照抓不到的，得查流关闭和原生对象！）——面试点出这一点很专业。
2. **线上防「打快照卡死进程」**：`writeHeapSnapshot` 生成快照时会短暂触发全量 GC 并冻结进程几秒，千万不要直接对正在抗全量线上流量的孤立单实例盲抓，先从负载均衡把这台摘流（或挑一台灰度副本）再抓！
3. **经典暗坑：EventEmitter 超 11 个监听器告警 (`MaxListenersExceededWarning`)**：每次请求往一个全局单例 Emitter 挂 `.on('data', ...)` 却忘了在结束时 `.off(...)`，不仅本身占内存，还会靠监听器闭包把每次请求的 `req`/`res` 整套上下文全吊在堆里死不释放！

**考场口述**：

「排查 Node 内存泄漏我分三步走。第一步先通过 `process.memoryUsage()` 确认到底有没有真泄漏，并且要区分是 **`heapUsed`（V8 堆内对象）** 还是 **`external` / `rss`（Buffer 或 C++ 堆外内存）** 在涨——看多次完整 GC 之后的最低基线是否持续单调爬升。第二步把怀疑泄漏的实例先从负载均衡摘流，间隔一段时间连拍两份 **`v8.writeHeapSnapshot()` 堆快照**。第三步拉到 Chrome DevTools 的 Memory 面板做 **Comparison 对比模式**，按新增占用量排序顺着 Retainers 引用树就能找到是谁没释放。常见根因就是无淘汰策略的全局 Map 缓存、挂在单例上的未清理定时器与事件监听器（连带闭包拽住整个请求对象）。」

### 15.怎么监控事件循环延迟？

**记忆锚点**：**用 `perf_hooks.monitorEventLoopDelay` 持续采样看 P99 延迟（别看平均值！）；一旦 p99 超 50–100ms 报警，用 CPU Profile 火焰图或 `--cpu-prof` 抓卡住主线程的黑手**。

**痛点与直觉**：

监控大盘显示服务平均响应耗时才 12ms 一切绿灯，但客服天天接到用户投诉「时不时点一下卡顿两秒钟」！因为 99% 的正常小请求把那 1% 卡在同步 JSON 或正则回溯上的慢请求在平均值里彻底稀释掉了。**事件循环延迟**（Event Loop Lag）测的是「定时器预定醒来时间」和「主线程真正腾出手跑它的时间」之间的差——它像主线程心电图，瞬间反映有没有长任务堵住大门。

**核心机制**：

```js
import { monitorEventLoopDelay } from 'node:perf_hooks';
const h = monitorEventLoopDelay({ resolution: 20 });
h.enable();
setInterval(() => {
  const p99Ms = h.percentile(99) / 1e6; // 纳秒转毫秒，盯 P95 / P99，不看均值！
  h.reset();
}, 5000);
```

1. **必须看 P99 / Max，绝不看平均延迟**：平均值会被几万次毫秒级空闲轮询拉低到 `0.5ms` 掩盖一切问题；健康服务 P99 一般在 `10–30ms` 以内，超过 `50–100ms` 就要警惕主线程出现了同步阻塞，超过 `1s` 服务已经处于假死排队边缘。
2. **一抓到 Lag 飙升立刻怎么查**：开 `--cpu-prof`（或 `node:inspector` 动态开几秒 CPU Profiler）抓一段延迟峰值期间的火焰图，重点盯住：同步文件/加密 `*Sync`、巨型 JSON 编解码、灾难性正则回溯、或密集加解密大循环。
3. **配合 `ELU`（Event Loop Utilization）看负载饱和度**：`perf_hooks.performance.eventLoopUtilization()` 直接告诉你主线程「实际干活时间 / 总时间」比例，比传统 OS CPU 利用率更精准反映单核事件循环到底快满没满（接近 0.8–0.9 时哪怕还没报高延迟也快扛不住了）。

**考场口述**：

「监控 Node 事件循环延迟直接用内置 `node:perf_hooks` 里的 **`monitorEventLoopDelay`**，它会定期测量事件循环每轮调度的实际延时直方图。关键指标一定要盯 **P99 和最大值**，不能看平均值——因为平均值会被大量空闲轮询稀释。通常 P99 持续超过 50–100 毫秒就说明主线程存在长阻塞了，同时还可以看 **`eventLoopUtilization`（ELU）** 判断事件循环是否快饱和。一旦报警就拉一段动态 CPU Profile 火焰图，重点排查同步 I/O、大对象 `JSON.parse`、复杂正则回溯或重同步计算。」

### 16.Node 服务怎么做优雅退出？

**记忆锚点**：**K8s 摘流等几秒（`preStop`）→ 收到 `SIGTERM` 后停接新连接（`server.close`）+ 关空闲 Keep-Alive + 跑完在途请求再关 DB/MQ 连接，最后挂个带 `.unref()` 的超时强杀兜底**。

**痛点与直觉**：

滚动发版新版本时直接暴力 `kill`，正在处理转账或写库的请求连接当场被掐断报 `502 Bad Gateway`；但如果你只写了句 `process.on('SIGTERM', () => server.close(...))`，上生产还是会遇到两个诡异事故：① K8s 刚刚摘流有几秒网络延迟，新请求还在往刚关门的进程里冲；② 浏览器或网关挂着 **HTTP Keep-Alive 长连接**，虽然没发新请求但连接本身还连着，`server.close()` 会一直干等到几分钟超时被 K8s `SIGKILL` 强杀！

**核心机制**：

```js
let shuttingDown = false;
process.on('SIGTERM', () => {
  if (shuttingDown) return;
  shuttingDown = true;
  // 1. 停止接收新连接 + Node 18.2+ 自动帮收尾空闲连接；极端情况调 server.closeIdleConnections()
  server.close(async () => {
    await Promise.allSettled([db.close(), mq.close()]); // 2. 所有在途 HTTP 全回完再断库和队列！
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 25_000).unref();    // 3. .unref() 确保正常走完时定时器不拦着退出！
});
```

1. **三段先后顺序千万不能反**：① 收到信号先让健康检查接口（`/healthz`）返回 `503` + K8s `preStop` sleep 几秒，确保网关/SLB 彻底不再导流过来；② 调 `server.close()` 拒新连接、等正在处理的 HTTP 请求回包（配合 Node 18.2+ 自带的 `server.closeIdleConnections()` 立刻砍掉只挂着没活干的 Keep-Alive 空闲连接，防止死等）；③ 在 `server.close` 的回调里（保证在途请求全算完了！）再关闭数据库连接池、Redis 和 MQ 消费者——要是先关了数据库，在途请求写一半全报错！
2. **健康检查或中间件拒收未切断尾巴流量**：一旦进入 `shuttingDown`，在新的 Keep-Alive 请求头上加 `Connection: close` 通知网关立刻放手。
3. **超时强制兜底定时器一定要挂 `.unref()`**：否则即便 `server.close` 在 100ms 内就圆满完成了，只要那个 25 秒的 `setTimeout` 还挂在 libuv 定时器表里，进程就会白白多呆 25 秒才退出（或直接显式 `clearTimeout` + `process.exit(0)`）。

**考场口述**：

「Node 优雅退出核心守住『**先摘流、再关入口、最后关下游**』三个步骤。在 K8s 里配合 `preStop` 延迟几秒且把就绪探针切失败，避免新流量继续打入；进程收到 `SIGTERM` 后立刻调用 **`server.close()`** 停止接收新连接并处理完所有在途请求（对只占着茅坑的 Keep-Alive 空闲连接可以用 `server.closeIdleConnections()` 清掉）；**等到 `server.close` 回调触发——确认全部在途请求都已经安全回包之后，再去关闭数据库连接池和 MQ 消费者**，否则在途写请求会失败。最后一定要设一个挂了 **`.unref()`** 的兜底超时定时器，防长流永远卡死退出。」

## 面经汇总索引

| 公司 / 轮次 | 原题 | 对应节 |
| --- | --- | --- |
| 字节 · 一面 | 任务循环在浏览器和 Node 有什么区别 | 3、5 |
| 字节 · 一面 | Node 的 `cluster` 怎么开启、一个端口为什么能被多个进程监听 | 11 |

来源：字节一面 https://www.nowcoder.com/discuss/868205678375010304 ；前端面试档案馆 https://jiangjingmin.github.io/posts/experience/collect.html

## 依据

- Node.js ESM 与 `require(esm)` 官方文档（Node 20.19+ / 22.12+ / 24 LTS）：https://nodejs.org/dist/latest-v24.x/docs/api/esm.html
- Node.js 内置 TypeScript 类型剥离官方文档（24.12+ 稳定）：https://nodejs.org/api/typescript.html

## 这一篇没写的东西

- **NestJS 框架、DI 与 BFF 架构**：单独成篇在下一篇。
- **HTTP 客户端库与第三方加密框架具体 API**：属于应用生态层。
- **Linux 进程与信号底层细节**：只在 `cluster` 与优雅退出两节交界点明原理。
