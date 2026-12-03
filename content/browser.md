# 浏览器

对标 JVM 里「程序怎么跑」的那部分。TCP 握手细节在网络基础，这一篇只写前端会被追问的进程、渲染、缓存、安全、事件循环与性能指标。

每一节按四步法编排：**记忆锚点**（一句口诀）→ **痛点与直觉**（为什么这么设计 + 生活类比）→ **核心机制**（空间图 + 3 个核心组块）→ **考场口述**（30 秒第一人称串词）。

## 浏览器架构

### 1.🌟浏览器是多进程还是多线程的？

**记忆锚点**：**一个主进程管界面，一个网管跑网络，每个站点分一间独立牢房（渲染进程），房里主线程别被 JS 饿死**。

**痛点与直觉**：

早年浏览器是单进程：一个页面里的插件崩溃或脚本死循环，整个浏览器连同所有标签页一起闪退；更危险的是恶意页面还能从同一进程内存里偷读网银密码。现代浏览器像**带隔离间的写字楼**：前台大堂（浏览器主进程）、快递收发室（网络进程）、渲染车间（GPU 进程）各自独立，每个站点标签页住进带门禁的独立单间（渲染进程），一间着火不会烧到隔壁。

**核心机制**：

```
Browser 主进程（地址栏 / 书签 / 进程调度）
  ├── Network 进程（网络请求 / DNS / 缓存）
  ├── GPU 进程（合成 / 光栅化上屏）
  └── Renderer 渲染进程（按站点隔离，Site Isolation）
        ├── 主线程：JS、DOM、样式、布局、绘制
        ├── 合成线程：分层、分块
        ├── 光栅线程：位图化
        └── Web Worker：纯计算后台线程
```

1. **站点隔离防侧信道**：不同源的标签页强制拆到不同渲染进程，防止 Spectre 这类硬件旁路漏洞跨站读取内存；同一站点下的页面在内存紧张时可能合并进程。
2. **渲染进程内多线程分工**：JS 跑在主线程，但下载、光栅化、合成都在别的线程并行；只要主线程不堵，滚动动画甚至能由合成线程独立完成。
3. **收益与代价交换**：多进程换来崩溃隔离和安全沙箱，代价是每个进程都要起一份 V8 实例和基础内存，标签页开多了内存迅速膨胀。

**考场口述**：

「现代浏览器是**多进程加多线程**架构。顶层主要有浏览器主进程、网络进程、GPU 进程，以及按站点隔离的渲染进程，一个标签页崩了不会拖垮整个浏览器，也能防侧信道读取跨站内存。每个渲染进程内部再拆多线程：主线程负责 JS、DOM、样式、布局和绘制，合成线程和光栅线程负责把图层变成屏幕像素，Worker 线程跑纯计算。因为每个渲染进程都要起一套 V8，所以多进程是用更高的内存换稳定性与安全性。」

**面经**：

- 字节 · 剪映一面：浏览器的进程和线程。https://www.nowcoder.com/discuss/839496349576855552

### 2.为什么 JS 是单线程的？

**记忆锚点**：**双厨同炒一盘 DOM 会翻锅，所以主厨只留一个，洗菜跑腿外包给浏览器线程**。

**痛点与直觉**：

JS 诞生于网页脚本，核心活是增删改 DOM 节点。如果两条 JS 线程同时操作同一个按钮——线程 A 正往里改文案，线程 B 把节点删了——浏览器就得给整棵 DOM 树加满粗锁，死锁和竞态比比皆是。JS 的解法是**单主厨 + 外包团队**：切菜炒菜（JS 执行与改 DOM）永远一个人按顺序干，等外卖和烧水（定时器、网络请求）丢给浏览器别的线程，好了往取餐台（任务队列）一放即可。

**核心机制**：

```
JS 主线程（唯一能碰 DOM）
   ├── 发起 fetch / setTimeout ──► 浏览器网络 / 定时线程并行等待
   └── 事件循环取回调 ◄─────────── 完成后塞进微/宏任务队列
Web Worker（独立线程）：纯计算，无权碰 DOM / window，只能 postMessage 传消息
```

1. **单线程 ≠ 不能并发**：耗时 I/O 由浏览器底层多线程接管，JS 主线程只按事件循环依次处理回调，既不阻塞网络等待，又省掉 DOM 锁。
2. **CPU 密集计算会冻死页面**：JS 和渲染共用主线程，一段 200ms 的同步计算会直接挡住点击响应与下一帧绘制。
3. **Web Worker 用消息隔离换多核**：Worker 可以把大数据排序、加密、音视频解码搬到后台线程，但它拿不到 `document` 和 `window`，且小任务跨线程序列化通信反而更慢。

**考场口述**：

「JS 设计成单线程，核心原因是要操作 DOM。如果多线程并发修改同一个 DOM 节点，会带来复杂的锁同步和死锁问题，所以干脆规定只有一个主线程能碰 DOM。但这不代表不能并发：网络、定时器这些 I/O 交给浏览器其他线程去做，完成后把回调放回事件循环排队。至于计算密集任务会卡住页面，可以用 Web Worker 搬到后台线程，但 Worker 不能访问 DOM，只能通过消息通信，小任务搬过去反而会有序列化开销。」

**面经**：

- 字节 · 剪映一面：JS 为什么是单线程。https://www.nowcoder.com/discuss/839496349576855552

## 从输入 URL 到页面展示

### 3.🌟输入 URL 到页面展示，中间发生了什么？

**记忆锚点**：**外半程「找路拿货」（导航响应），内半程「五步上菜」（DOM → 样式 → 布局 → 绘制 → 合成）**。

**痛点与直觉**：

很多同学答这题一上来就背 DNS 根域名服务器、TCP 挥手，讲了三分钟还没看到一个像素，面试官直接打断。其实前端面试关注的是「浏览器拿到字节流之后怎么变成画面」。把整条路切成**取货**和**装盘**两段：前半段顺带点出缓存、DNS、TCP/TLS 和状态码；后半段稳稳走完解析、样式、布局、绘制、合成五步。

**核心机制**：

```
[取货] URL ──► 查缓存/SW ──► DNS + TCP/TLS ──► HTTP 响应 HTML 字节流
                                                       │
[装盘] ◄── 7.GPU 合成 ◄── 6.绘制列表 ◄── 5.布局树 ◄── 4.RenderTree(DOM+CSSOM)
```

1. **导航与响应（取货）**：先补全 URL 并查 HSTS 强制 HTTPS，检查 Service Worker 与 HTTP 缓存，未命中再走 DNS 解析与 TCP/TLS 建连；收到响应后看状态码和 `Content-Type`（例如 `attachment` 直接触发下载）。
2. **解析与树构建（备菜）**：HTML 边下载边分词成 DOM 树，遇到同步 `<script>` 立刻停下等执行；并行解析 CSS 产出 CSSOM，两者合并出只含可见元素的渲染树。
3. **布局、绘制与合成（上菜）**：布局算出几何位置；绘制记录画图指令列表；合成线程把图层分块交给光栅线程变成位图，最后由 GPU 合成上屏。瓶颈通常不在算法，而在网络 RTT 与主线程长任务。

**考场口述**：

「我分网络取货和浏览器渲染两段来答。前半段是输入 URL 后先查本地缓存，未命中就做 DNS 解析和 TCP/TLS 建连，发请求拿回 HTML 响应。后半段是前端重点，走五步流水线：先把 HTML 解析成 DOM 树、CSS 解析成 CSSOM，遇到同步 script 会停下等待；接着把 DOM 和 CSSOM 合并成只包含可见节点的渲染树；然后做布局计算每个盒子的坐标和尺寸；再生成绘制指令列表；最后合成线程把图层切块光栅化成位图，交给 GPU 合成上屏。」

**面经**：

- 牛客高频统计：「输入 URL 到页面展示」出现率约 8.85%，字节、百度高频。https://www.nowcoder.com/discuss/794499199579488256
- 字节 · 飞书一面：HTML 返回之后，到画出来经过什么（不要求先讲 DNS）。https://www.nowcoder.com/feed/main/detail/80e34a524e7e48fdae24556cd50dc3c3

### 4.🌟DOM 树和渲染树有什么区别？

**记忆锚点**：**DOM 树是「全员花名册」，渲染树是「带工装的上场名单」——隐身的不上场，伪元素补进场**。

**痛点与直觉**：

浏览器不会把 `<head>`、`<script>`、或者 `display: none` 的弹窗也拿去算坐标和上色。DOM 树只忠实记录 HTML 标签的层级结构，根本不管样式；渲染树是布局前的真实施工图，把隐身节点全踢掉，再给每个上场节点穿上计算好的最终样式（computed style），甚至把 CSS 造出来的 `::before` 伪元素也插进去。

**核心机制**：

```
DOM 树 (结构)             CSSOM (样式)
  ├── <head> ──────────►  × 不进渲染树
  ├── .hide (none) ────►  × 不进渲染树
  ├── .vis (hidden) ───►  ✓ 进渲染树（占坑但透明）
  └── div::before ─────►  ✓ 进渲染树（DOM 里没有）
```

1. **`display: none` 彻底出局，不占空间**：它在 DOM 里随时能被 JS 查到，但渲染树里压根没这号节点。
2. **`visibility: hidden` 留在场上占坑**：它依然进渲染树参与布局和留白，只是绘制阶段跳过涂色。
3. **并非一对一映射**：一个带 `::before` / `::after` 的 DOM 元素，在渲染树里会裂成多个带着计算样式的渲染节点；行内元素跨行折断时也会拆成多个盒子。

**考场口述**：

「DOM 树和渲染树的区别在于**包含范围**和**是否携带样式**。DOM 树是 HTML 文档解析出来的全量结构树，包括 `head`、`script` 和 `display: none` 的元素；而渲染树是 DOM 树和 CSSOM 合并出来的产物，只保留需要参与视觉渲染的节点，并且每个节点都附带计算后的样式。具体差异有两点最常考：`display: none` 在 DOM 树里但不在渲染树里；而 `visibility: hidden` 和伪元素 `::before` 在渲染树里，即使前者不可见也要占位。」

**面经**：

- 字节 · 一面：拿到渲染树之后的阶段。https://www.nowcoder.com/discuss/868205678375010304

### 5.🌟`async` 和 `defer` 的区别？

**记忆锚点**：**两者都后台偷跑下载；`async` 谁先到谁插队（乱序），`defer` 排好队等 HTML 读完再依次上**。

**痛点与直觉**：

普通 `<script>` 就像路上遇到施工牌：HTML 解析器必须原地停工，等 JS 下载完并执行完才继续往下读。如果把几十 KB 的第三方统计或业务脚本这么放，页面白屏直接拉长。加了 `async` 或 `defer`，相当于让快递员在后台并行送货，主线路继续砌 HTML 墙；区别只在**货到了什么时候拆箱**。

**核心机制**：

```
普通 script ：HTML 解析 ──[停! 下载]──[停! 执行]──► 继续解析
async       ：HTML 解析 ══════════════[停! 谁先下完谁立刻执行]══► 继续
defer       ：HTML 解析 ═══════════════════════════════► 解析完 ─► 按序执行 ─► DOMContentLoaded
```

1. **下载都不阻塞 HTML 解析**：两者都会让浏览器立即并行拉取脚本文件，差距只在执行时机与顺序。
2. **`async` 下完即抢跑，适合独立脚本**：网络谁先回来谁立刻打断解析执行，不保证标签书写顺序，也不能保证 DOM 已经完整；适合埋点、广告统计这类独立包。
3. **`defer` 等 DOM 齐了按序跑，适合业务代码**：规范保证在 HTML 解析完成后、`DOMContentLoaded` 触发前严格按出现顺序执行，且只对外部脚本有效（`type="module"` 默认就带 `defer` 语义）。

**考场口述**：

「`async` 和 `defer` 都能让脚本在后台**并行下载、不阻塞 HTML 解析**，核心区别在**执行时机和顺序保证**。`async` 是下载完立刻打断解析并执行，谁先下完谁先跑，不保证顺序，适合埋点这类互不依赖的脚本；`defer` 会等到整份 HTML 解析完成后、在 `DOMContentLoaded` 触发之前，严格按脚本在文档中的顺序依次执行，适合依赖 DOM 或彼此有顺序的业务代码。另外带 `defer` 的脚本执行时 DOM 已经就绪，不需要再包一层 `DOMContentLoaded` 监听。」

**面经**：

- 影石 · 一面：遇到 `script` 会怎样；`async` 和 `defer` 的区别。https://www.nowcoder.com/discuss/792836776233562112

### 6.为什么 CSS 会阻塞渲染，JS 会阻塞解析？

**记忆锚点**：**CSS 不挡拆 HTML，只挡上屏（怕闪烁）和挡后面的 JS（怕读错样式）；JS 敢用 `document.write` 改图纸，解析器只能原地等**。

**痛点与直觉**：

如果没有样式就先把裸 HTML 画上屏，下一秒 CSS 下载完页面又突然变形闪烁（FOUC），还白白重排两次——所以渲染树必须等 CSSOM 齐备。JS 更狠，它不仅可能现场 `document.write` 往文档流里插新标签，还经常调 `getComputedStyle` 查当前元素有多高，所以**JS 既要挡住后面的 HTML 解析，又要反过来等前面的 CSS 下载完**。

**核心机制**：

```
HTML 解析器 ──► 遇到 <link rel="stylesheet"> ──► 继续解析 DOM（不阻塞 DOM）
                                                └── 阻塞 RenderTree 渲染 & 阻塞后续同步 JS
            ──► 遇到 <script> ──► 立刻停下来等前面 CSS 齐了，执行 JS，再继续解析 HTML
```

1. **CSS 不阻塞 DOM 解析，但阻塞渲染与后续 JS**：浏览器能边下 CSS 边建 DOM 树；但渲染树必须等 CSSOM 就绪，且后面的同步 JS 怕读到过时样式也必须等它。
2. **JS 直接阻塞 HTML 解析**：脚本可能通过修改 DOM 或写文档流推翻后面的解析结果，解析器只能等（浏览器会启用预加载扫描器提前偷偷下载后面的资源）。
3. **间接拖慢 `DOMContentLoaded`**：CSS 虽然不直接堵 DOM，但只要它后面跟着同步 `<script>`，就会间接卡住整份 HTML 的解析收尾。所以标准写法是 `<link>` 放头部、`script` 放底部或加 `defer`。

**考场口述**：

「CSS 和 JS 的阻塞对象不同。CSS 阻塞**渲染**但不直接阻塞 DOM 解析，因为没有 CSSOM 就没法合并出渲染树，先画出来只会闪烁重排。JS 则直接阻塞 **HTML 解析**，因为脚本随时可能改动 DOM 结构。而且两者会互相卡脖子：因为 JS 经常要读取元素的计算样式，所以 `<script>` 遇到前面还没下完的 CSS 时，必须先等 CSS 下载解析完才能执行，这也会间接推迟 `DOMContentLoaded`。工程上通常把 CSS 放 `<head>`、JS 用 `defer`。」

## 渲染流水线

### 7.🌟重排和重绘有什么区别？

**记忆锚点**：**重排是「动筋骨」（算坐标尺寸），重绘是「换衣服」（涂颜色阴影）；动筋骨必换衣服，换衣服不动筋骨**。

**痛点与直觉**：

修改一个列表项的宽度，后面所有兄弟元素的位置都得重新挤一遍——这就是**重排（回流）**，计算量从一棵子树波及全局；如果只是把文字从黑色改成红色，位置大小一分没变，只需要拿新颜料重新涂一遍——这就是**重绘**。每帧只有 16.6ms（60Hz），在循环里反复改几何属性再读尺寸，会把主线程直接算死。

**核心机制**：

```
流水线：JS ──► Style ──► Layout(重排) ──► Paint(重绘) ──► Composite(合成)
  改 width / top / font-size / 读 offsetTop  ──► 走完 Layout → Paint → Composite
  改 color / background / visibility          ──► 跳过 Layout，走 Paint → Composite
  改 transform / opacity                      ──► 跳过 Layout & Paint，只走 Composite
```

1. **几何变化触发重排，外观变化只触发重绘**：增删 DOM、改宽高边距、`display`、字体大小或窗口缩放必然重排；改颜色、背景、`visibility` 只重绘。重排必定导致重绘。
2. **读写批处理能躲开多次重排**：浏览器会把连续的样式写入攒进队列，等一帧结束统一算一次布局；一旦中间读取 `offsetTop`、`getBoundingClientRect` 这类布局属性，就会打破批处理当场触发强制布局。
3. **避重排的三把斧**：样式集中用 `class` 一次性切；批量 DOM 用 `DocumentFragment` 或脱离文档流操作；动画只动 `transform` 和 `opacity`，直接绕过布局与绘制。

**考场口述**：

「重排也叫回流，是指元素的几何尺寸或位置发生变化，浏览器必须重新计算布局树；重绘是指几何信息没变，只是颜色、背景、可见性这类外观变了，只需要重新涂色。所以**重排必然引起重绘，重绘不一定重排**。优化重排的核心是三点：第一，避免在循环里读写交替，把几何读取和样式写入拆开批处理；第二，批量插入节点用 `DocumentFragment` 或切换 `class`；第三，动画尽量只改 `transform` 和 `opacity`，跳过布局和绘制直接进合成。」

**面经**：

- 字节 · 剪映一面：重排和重绘的区别。https://www.nowcoder.com/discuss/839496349576855552

### 8.🌟什么是分层和合成？为什么 `transform` 快？

**记忆锚点**：**页面拆成几张透明赛璐珞片（图层），`transform` 只在 GPU 里平移贴片，主线程一笔不用重算重画**。

**痛点与直觉**：

传统动画画在整块黑板上，小人向右走一厘米，得把整块黑板擦掉重新画。分层合成就像**动画片的多层透明胶片**：背景一层、会动的小人单独抽成一张透明片，每张片提前光栅化成 GPU 纹理；下一帧小人向右移，`transform` 只需要告诉 GPU「把 3 号胶片向右挪 5 像素」，不碰布局树也不重新上色，甚至主线程卡住了动画还能丝滑动。

**核心机制**：

```
主线程 (JS / Style / Layout / Paint)
            │  生成图层与绘制列表（改 transform 不再重走这里）
            ▼
合成线程 (切分图块 Tile) ──► 光栅线程 (变位图纹理) ──► GPU 合成上屏
```

1. **走上合成快车道的两大属性**：`transform` 和 `opacity`（配合独立合成层），变更时只更新合成矩阵或透明度，主线程零参与。`left` / `top` 每次改动都要回主线程重新走完 Layout + Paint。
2. **触发独立合成层的常见条件**：3D `transform`、正在跑 `transform`/`opacity` 动画、`will-change`、`<video>` / `<canvas>`、`position: fixed`、部分 `filter` 或层叠覆盖。
3. **层爆炸反噬显存**：每个合成层都要占一份 GPU 纹理显存，盲目给大量元素挂 `will-change: transform` 会吃光显存导致页面崩溃。标准做法是动画前加上、结束后立刻撤掉。

**考场口述**：

「浏览器在绘制之后会把页面拆成多个独立图层，分别光栅化成位图交给 GPU 合成上屏。`transform` 和 `opacity` 之所以快，是因为它们被提升成独立合成层后，改变位移或透明度**不需要重排也不需要重绘**，直接由合成线程和 GPU 调整图层矩阵即可，连主线程 JS 卡顿都不太影响它；而 `left`、`top` 属于布局属性，每帧都要触发主线程重排。不过图层并不是越多越好，每个图层都占 GPU 显存，所以 `will-change` 不能常驻，只在动画前按需开启。」

### 9.什么是强制同步布局（layout thrashing）？

**记忆锚点**：**刚改完样式又伸手问坐标，逼得浏览器把「攒着一起算」的批处理当场打断，循环一百次就重排一百次**。

**痛点与直觉**：

正常一帧里，浏览器很聪明：先把你这一轮十句 `el.style.width = ...` 全攒在账本里，等 JS 跑完统一算一次布局。但如果你改完一句立刻读取 `el.offsetHeight`，浏览器为了给你返回最新、没撒谎的数值，不得不当场停下手里的活，立刻把刚才那笔账算一遍布局。放进 `for` 循环，就是著名的「布局抖动」。

**核心机制**：

```js
// 抖动：写 ──► 强迫立即 Layout ──► 写 ──► 强迫立即 Layout（循环 N 次）
for (const el of items) el.style.width = el.offsetWidth + 10 + 'px';

// 修复：先读齐 ──► 后统一写（整批只触发 1 次 Layout）
const widths = items.map((el) => el.offsetWidth);
items.forEach((el, i) => (el.style.width = widths[i] + 10 + 'px'));
```

1. **会引爆同步布局的读属性清单**：`offsetTop/Width/Height`、`scrollTop/Width`、`clientTop/Width`、`getComputedStyle()`、`getBoundingClientRect()`。
2. **一读写分离就能治好**：把「测尺寸」阶段和「改样式」阶段拆成两个循环，或用 `requestAnimationFrame` 把写操作延后到下一帧读完之后。
3. **DevTools 排查一眼认出**：在 Performance 面板录制交互，如果帧里出现一串带红色警告三角的紫色 `Layout` 小碎块（Recalculate Style / Layout 反复交替），就是它。

**考场口述**：

「强制同步布局是指在同一个任务里**样式写入和几何读取交替出现**，打断了浏览器的批量布局优化。正常情况浏览器会把连续的样式修改攒到帧尾统一算一次布局；但如果在修改样式后紧接着读 `offsetWidth`、`getBoundingClientRect` 或 `getComputedStyle`，为了保证返回值准确，浏览器会被迫立刻执行一次同步布局。如果写进循环里就是布局抖动。排查看 Performance 面板里密集带警告的紫色 Layout 块，解法就是把所有读操作集中到前面，所有写操作集中到后面。」

### 10.什么是关键渲染路径，怎么优化？

**记忆锚点**：**砍掉首屏必须等的资源数、压小字节数、缩短关键往返轮次，让第一屏以最短路径落进像素**。

**痛点与直觉**：

用户点开网页时，很多脚本（埋点、弹窗编辑器、第二屏折叠面板）首屏根本用不上，但只要它们堵在 `<head>` 里，首屏文字就得陪着一起干等白屏。关键渲染路径（CRP）就像**急诊手术通道**：只有首屏第一眼要见到的 HTML、关键 CSS、核心 JS 和主图才进绿色通道，其余非急诊全部靠边让行。

**核心机制**：

```
关键资源（挡渲染的 CSS + 同步 JS）──► 越少、越小、往返 RTT 越短 ──► 首屏越快
  ├── 少等资源：首屏关键 CSS 内联，其余异步；JS 加 defer，路由按需 import()
  ├── 少跑往返：preload 提前拉关键字体/LCP 图；preconnect 提前建连 CDN
  └── 减字节数：压缩（Brotli/Gzip）、图片转 WebP/AVIF、字体子集化
```

1. **三大核心指标**：关键资源数量（有多少阻塞文件）、关键字节数（体积多大）、关键路径长度（需要几次网络往返 RTT，跨洋 RTT 往往比加 20KB 更致命）。
2. **`preload` 与 `prefetch` 分工明确**：`preload` 拉的是「当前页马上要用」的高优资源（如首屏大图、核心字体，用不着会报警告）；`prefetch` 是浏览器空闲时悄悄预先拉「下一页可能要跳」的资源。
3. **HTML 和 CSS 是通道守门员**：避免在 CSS 里写 `@import`（把并行下载变成串行瀑布），首屏骨架样式内联进 HTML，其余样式和业务 JS 全部靠后或异步。

**考场口述**：

「关键渲染路径就是浏览器从拿到 HTML 到把首屏关键内容画出来所必须经过的最短资源与计算链路。优化绕着三个变量走：**减少关键资源个数、减小关键字节数、减少网络往返次数**。工程上具体的手段是：把首屏关键 CSS 内联或拆分，非首屏 JS 加上 `defer` 或路由懒加载，去掉阻塞渲染的 `@import`；字体加上 `font-display: swap`，首屏核心大图和字体用 `preload` 提前拉、用 `preconnect` 提前建连，下一页资源用 `prefetch` 空闲预加载。」

**面经**：

- 影石 · 一面：白屏哪些环节能优化。https://www.nowcoder.com/discuss/792836776233562112

## 缓存

### 11.🌟强缓存和协商缓存有什么区别？

**记忆锚点**：**强缓存连门都不敲直接拿（看 `Cache-Control`）；协商缓存要敲门问一声「改了吗」，没改就给 304 空手回**。

**痛点与直觉**：

每次打开网页都重新下载 2MB 的 JS，流量和首屏速度都扛不住。浏览器给了两级门禁：第一级是**强缓存**，只要没过期，浏览器根本不往服务器发请求，直接从内存或硬盘掏出来用（状态码显示 200 `from memory/disk cache`）；过期了再进第二级**协商缓存**，发请求带上旧文件的指纹（`ETag`）或修改时间问一句，服务器核对没变就回一个极轻的 `304 Not Modified`。

**核心机制**：

```
发请求 ──► 命中强缓存？(Cache-Control: max-age)
             ├── 是 ──► 直接读本地 200 (不发网络请求)
             └── 否 ──► 带 If-None-Match (ETag) / If-Modified-Since 发请求
                          ├── 未变 ──► 304 复用本地正文
                          └── 已变 ──► 200 返回新资源 + 新缓存头
```

1. **优先级与精度对比**：`Cache-Control`（相对秒数）优先级高于 `Expires`（受本地系统时间偏差影响）；协商缓存里 `ETag`（内容哈希指纹，精确到字节变化）优先级高于 `Last-Modified`（只精确到秒，且文件内容未变仅重新生成也会变）。
2. **`no-cache` 和 `no-store` 名字最坑人**：`no-cache` **不是不缓存**，而是「允许存本地，但每次用之前必须发请求跟服务器协商一次」；`no-store` 才是彻底不准落盘不准缓存（网银、隐私接口才用）。
3. **记忆口诀看请求数**：强缓存不发 HTTP 请求（本地 200）；协商缓存必发一次 HTTP 请求（命中返回 304 只传响应头不传 body）。

**考场口述**：

「强缓存和协商缓存的区别在于**有没有向服务器发起验证请求**。强缓存靠 `Cache-Control`（如 `max-age=31536000`）和早期的 `Expires` 控制，只要在有效期内，浏览器直接读内存或磁盘缓存，不发请求；过期或失效后走协商缓存，浏览器带上 `If-None-Match`（对应 `ETag`）或 `If-Modified-Since` 去问服务器，资源没变就返回 304 继续复用本地文件。这里特别容易记反的是 `no-cache` 和 `no-store`：`no-cache` 是每次都走协商缓存，真正完全不存本地的是 `no-store`。」

**面经**：

- 八股精 Web 前端：列举缓存头（腾讯等）。https://www.nowcoder.com/discuss/794499199579488256
- 字节 · 剪映一面：强缓存和协商缓存的区别。https://www.nowcoder.com/discuss/839496349576855552

### 12.🌟HTML 应该怎么设置缓存？

**记忆锚点**：**HTML 当门牌不能锁死（`no-cache` 走协商）；JS/CSS 名字带指纹（hash），放心锁死一年（`immutable`）**。

**痛点与直觉**：

如果把 `index.html` 也设了 `max-age=1年` 的强缓存，你今晚修完线上白屏发版，老用户浏览器一年之内根本不问服务器，永远停在旧 JS 上！正确策略是把入口 HTML 和静态资源拆成两套命运：HTML 文件名不会变，必须每次走协商；JS/CSS/图片只要内容一改，打包器就给它换一个新文件名，因此旧名字可以放心死锁一年。

**核心机制**：

```
index.html     ──► Cache-Control: no-cache (每次回源校验 ETag，没发版只回 304)
                   └── 内指 app.a1b2c3.js ──► 发版后变成 app.f9e8d7.js
app.a1b2c3.js  ──► Cache-Control: max-age=31536000, immutable (一年免问)
```

1. **HTML 走 `no-cache`**：每次打开都轻问一下服务器 `ETag`，平时只走 304 几乎零流量；一旦发版 HTML 变了，立刻拿到指向新 JS 哈希的新入口。
2. **哈希静态资源走长强缓存**：文件名带着内容指纹，`immutable` 甚至能阻止用户在普通刷新时重复发验证请求，实现秒开。
3. **小心 Service Worker 把缓存接管死**：Service Worker 站在 HTTP 缓存更外层，如果它的缓存清单把旧 `index.html` 或旧资源死握在 Cache API 里，即使配好 HTTP 头用户还是会卡在旧版本，必须配合 `skipWaiting` 或清理策略。

**考场口述**：

「标准做法是**入口 HTML 走协商缓存，带内容哈希的静态资源走长强缓存**。具体给 `index.html` 配 `Cache-Control: no-cache`（或 `max-age=0, must-revalidate`），确保用户每次打开都会用 `ETag` 确认有没有发版，没发版走 304 也不贵；而 JS、CSS 和图片文件名带构建内容哈希，直接配 `max-age=31536000, immutable` 锁死一年。这样发版后只要 HTML 更新了新文件名，客户端就能无缝切到新资源，彻底避开覆盖旧文件导致的缓存错乱。」

**面经**：

- 字节 · 一面（2025-10-09）：资源更新问题，如何让用户加载到新的 JS 资源。https://www.kuazhi.com/post/716286102.html

### 13.浏览器有哪些存储，怎么选？

**记忆锚点**：**带凭证跟着请求跑用 Cookie（4KB）；小键值持久化用 localStorage；关标签就清用 sessionStorage；大结构异步用 IndexedDB**。

**痛点与直觉**：

不少新手顺手把 3MB 的列表缓存塞进 `localStorage` 或 `Cookie`，结果要么每次发请求都背着沉重的 Cookie 拖慢网络，要么在主线程同步读写 `localStorage` 把页面卡住。四种存储各有各的仓库门禁：谁自动随请求发出、谁会堵主线程、谁能按索引异步查大表，选型一眼就能定死。

**核心机制**：

```
Cookie          4KB       同源请求自动携带    可设过期 & HttpOnly    存会话凭证
localStorage    5–10MB    不随请求发，同步    永久（同源共享）       存轻量设置/草稿
sessionStorage  5–10MB    不随请求发，同步    关标签页销毁（独立）   存单页向导/防刷新态
IndexedDB       数百MB+   不随请求发，异步    永久（支持事务索引）   存离线大表/消息库
```

1. **Cookie 天生给服务端看**：同源请求会自动拼进请求头，所以容量被死锁在 4KB；登录凭证必须加 `HttpOnly`（防 XSS 脚本读）+ `Secure` + `SameSite`。
2. **Web Storage（local/session）是同步且只能存字符串**：读写大 JSON 既要做 `JSON.parse/stringify` 又会阻塞主线程；此外 `sessionStorage` 在同域新开标签页时彼此隔离，不会串状态。
3. **离线大库用 IndexedDB，SW 资源缓存用 Cache API**：两者都是异步非阻塞 API，不卡主线程；注意无痕模式或存储配额满时写入会抛异常，业务代码要套 `try/catch`。

**考场口述**：

「我按**体积、随不随请求发、同步还是异步**三个维度选型。需要在服务端鉴权的身份凭证放 **Cookie**，上限 4KB、同源请求自动携带，敏感票据要配 `HttpOnly`；轻量的主题偏好或草稿放 **localStorage**，5 到 10MB、永久有效，但它是同步字符串 API，不能塞大对象卡主线程；仅限当前标签页的临时向导状态放 **sessionStorage**，关页即毁；需要存大量结构化离线数据、并且要求不阻塞主线程的，用异步带索引事务的 **IndexedDB**。」

**面经**：

- 八股精 Web 前端：Cookie、LocalStorage、SessionStorage 的区别。https://www.nowcoder.com/discuss/794499199579488256
- 字节 · 剪映一面：Cookie 和 Session；Cookie 怎么种下。https://www.nowcoder.com/discuss/839496349576855552

## 跨域与安全

### 14.🌟什么是同源策略？

**记忆锚点**：**协议 + 域名 + 端口全一样才算自家人；同源策略拦的是「偷看响应和 DOM」，不是拦「往外发请求」**。

**痛点与直觉**：

假设你刚登了网银没关标签页，顺手点进了一个恶意小游戏页面。如果没有同源策略，小游戏里的 JS 就能用 `fetch` 偷偷拉你的网银余额接口，或者通过隐藏 `iframe` 读取网银 DOM 里的账号。所以浏览器立下铁律：只要**协议、主机名、端口**有任何一个字对不上，脚本就绝对不准读取对方的响应内容、Cookie 或 DOM。

**核心机制**：

```
比三要素：https://a.example.com:443
  ├── http://a.example.com      ✗ 协议不同
  ├── https://b.example.com     ✗ 子域名不同
  └── https://a.example.com:8080 ✗ 端口不同（80/443 为各自默认端口）

拦截：XHR/fetch 读响应、跨源 iframe 读 DOM、读跨源 Cookie / Storage
放行：<img>、<script>、<link>、<form> 提交（所以请求其实发出去了！）
```

1. **三要素严格比对**：协议、`host`、端口完全一致才同源。`a.example.com` 与 `example.com`、甚至与 `b.example.com` 都是跨源；`http` 默认 80 与省略端口算同源。
2. **拦「读」不拦「发」**：跨域请求大多数时候真的发到了后端，只是响应回来后被浏览器安检扣下、不交给 JS，并在控制台报跨域错误。
3. **开发代理为什么能绕过**：本地 devServer 和页面同源，浏览器放行；请求转到 Node 代理服务器后，**服务器与服务器之间没有浏览器，也就不存在同源策略**。

**考场口述**：

「同源策略是浏览器最底层的安全隔离，要求**协议、域名、端口三者完全一致**才算同源，哪怕子域名不同或 http 与 https 不同都不算。它主要限制脚本跨源去**读**三样东西：Ajax 响应数据、Cookie/LocalStorage 存储、以及跨源 iframe 的 DOM。但它并不阻止 `<img>`、`<script>`、`<form>` 往外发请求，很多 Ajax 跨源其实也是**发到服务端了，只是浏览器扣下响应不给 JS**。本地开发配代理能绕过，是因为浏览器的对手变成了同源的 devServer，而后端服务之间转发没有同源策略。」

**面经**：

- 八股精 Web 前端：给出四种 URL 判断哪些跨域（出现率约 7.22%）。https://www.nowcoder.com/discuss/794499199579488256
- 字节 · 剪映一面：什么是同源策略，怎么跨域，为什么开发时代理可以绕过。https://www.nowcoder.com/discuss/839496349576855552

### 15.🌟CORS 是怎么工作的？

**记忆锚点**：**简单请求直接发、看回执放行；带自定义头或 PUT/DELETE 的复杂请求，先派 `OPTIONS` 探路**。

**痛点与直觉**：

前后端分离之后，前端跑在 `app.com`，接口在 `api.com`，同源策略会把合法接口也一刀切死。CORS（跨源资源共享）相当于让服务器在响应头上贴一张**通行许可证**：浏览器发出请求前带上一个 `Origin` 表明自己是谁，服务器回 `Access-Control-Allow-Origin` 说「我认这个来客」，浏览器才把数据放行给 JS。如果是带 `DELETE` 这种危险动作，浏览器怕请求先执行了再拦截响应已经晚了，就先发一趟空包 `OPTIONS` 问好不好进。

**核心机制**：

```
简单请求（GET/HEAD/POST + 仅限基础头 + Content-Type 仅 form/text）
  ──► 直接发请求带 Origin ──► 校验 Access-Control-Allow-Origin ──► 放行/拦截响应

非简单请求（如 application/json、带 Authorization 头、PUT/DELETE）
  ──► 1. 先发 OPTIONS 预检（带 Origin / Method / Headers）
  ──► 2. 服务端允许 + Access-Control-Max-Age 缓存预检结果
  ──► 3. 再发真正请求
```

1. **带 JSON 或 Token 必触发预检**：只要用了 `Content-Type: application/json` 或自定义头（如 `Authorization`），浏览器就会先发 `OPTIONS` 探路，用 `Access-Control-Max-Age` 能缓存这次预检减少往返。
2. **携带 Cookie（`credentials: 'include'`）的铁规**：服务端 `Allow-Origin` **绝对不能写 `*`**，必须精确回传请求里的具体源，同时加上 `Access-Control-Allow-Credentials: true`。
3. **跨源失败不等于后端没收到**：简单请求如果服务端没配 CORS，浏览器是在收到响应之后才拒收——后端数据库很可能已经被改了，所以 CORS 解决的是授权跨源读取，**不能拿来防 CSRF**。

**考场口述**：

「CORS 是靠服务器返回的 `Access-Control-Allow-*` 响应头，告诉浏览器允许哪个源跨站读取响应。请求分成两类：GET/POST 配普通表单头的**简单请求**直接发过去，浏览器看响应头决定给不给 JS；像带 `application/json` 或 `Authorization` 自定义头的**非简单请求**，浏览器会先发一个 `OPTIONS` 预检请求探路，确认方法、头和源都允许后才发真请求，生产上通常会配 `Access-Control-Max-Age` 缓存预检。另外注意一点：前端需要带 Cookie 跨源时，`Allow-Origin` 不能配成通配符 `*`，必须回具体域名。」

**面经**：

- 影石 · 一面：跨域的表现，发出去没有响应还是没发；判断依据；OPTIONS 预检。https://www.nowcoder.com/discuss/792836776233562112
- 字节 · 剪映一面：为什么开发时代理可以绕过跨域。https://www.nowcoder.com/discuss/839496349576855552

### 16.🌟XSS 有哪几种，怎么防？

**记忆锚点**：**存储入库害全员，反射挂链接骗点击，DOM 自家 JS 挖坑；防住靠「输出转义 + 禁脚本兜底（CSP）+ Cookie 上锁（HttpOnly）」**。

**痛点与直觉**：

浏览器分不清一段 `<script>` 是你写的正经代码，还是评论区里黑客塞进来的留言。只要把用户输入原封不动当成 HTML 拼进去，黑客就能在你的域名下跑任何 JS，直接读走登录凭证或冒充用户操作。XSS 就像**收了未经拆包安检的邮件，直接当圣旨念出来执行**。

**核心机制**：

```
存储型：恶意脚本存进 DB ──► 所有打开页面的用户中招（危害最大）
反射型：恶意脚本藏在 URL 参数 ──► 服务端直接拼进 HTML 回吐 ──► 诱导点击中招
DOM 型：不经过服务端，前端 JS 自己把 location/输入塞进 innerHTML / eval

三层防线：1.输出按上下文转义 / textContent   2.HttpOnly 锁 Cookie   3.CSP 禁 inline 脚本
```

1. **三型分清「脚本藏在哪、谁拼进去的」**：存储型躺在数据库；反射型跟着 URL 进服务端再回吐；DOM 型全程只在浏览器 JS（比如 `el.innerHTML = urlParam`）把坏数据当代码跑。
2. **第一防线是输出编码与安全 API**：HTML 正文转义 `< > & "`，或者用 React/Vue 默认文本绑定及 `textContent` 代替 `innerHTML`（切记 `<img src=x onerror=...>` 不写 `<script>` 一样能跑脚本）；必须渲染富文本时用 DOMPurify 白名单清洗。
3. **纵深兜底防偷盗**：敏感会话 Cookie 全部加 `HttpOnly` 让 JS 读不到，再用严格 CSP 禁止未授权内联脚本和未知域名外连，就算前门被穿也能保住 Cookie 不丢。

**考场口述**：

「XSS 是跨站脚本攻击，本质是浏览器把用户输入当成了可执行代码。分三种：**存储型**是脚本存进数据库，所有访问者都中招；**反射型**是脚本藏在 URL 里，经服务端拼进页面返回，需要诱导点击；**DOM 型**完全发生在前端，JS 直接把不可信数据塞进 `innerHTML` 或 `eval`。防御我按三层做：第一层输入输出治理，用 `textContent` 或框架默认插值替代 `innerHTML`，富文本过白名单清洗；第二层关键 Cookie 加 `HttpOnly` 防止被脚本偷走；第三层配严格 CSP 限制脚本来源和内联执行。」

**面经**：

- 字节 · 前端一面（75 分钟）：XSS 与 CSRF 原理及防御。https://www.nowcoder.com/discuss/799382455135293440

### 17.🌟CSRF 是什么，怎么防？

**记忆锚点**：**XSS 是在你地盘跑代码偷钥匙；CSRF 是黑客在你登录期间，从外站拿个假表单利用「浏览器自动带 Cookie」借刀杀人**。

**痛点与直觉**：

只要你登录过 `bank.com`，浏览器就会乖乖记住 `bank.com` 的会话 Cookie。这时你点进黑客页面，里面藏着一个自动提交到 `bank.com/transfer` 的表单——浏览器一看目的地是 `bank.com`，不管这请求从哪发起的，照样顺手把 Cookie 贴上去！黑客连你的密码和 Cookie 都不需要看见，就已经完成了转账。

**核心机制**：

```
前提：用户已登录 target.com（本地存着会话 Cookie）
攻击：evil.com 发起跨站请求 ──► 浏览器自动附上 target.com Cookie ──► 服务端误以为本人操作

三件套防御：1. Cookie SameSite=Lax/Strict   2. 请求带随机 CSRF Token   3. 校验 Origin / 敏感二次验证
```

1. **`SameSite` 是现代浏览器第一道闸**：现代浏览器默认 `SameSite=Lax`——跨站 `POST` 表单、跨站异步请求都不会自动带上 Cookie；只有跨站顶层链接跳过去的 `GET` 才带，所以**绝对不要让 GET 接口产生修改/删除副作用**。
2. **CSRF Token 打破「只凭自动 Cookie」的盲信**：服务端下发与当前会话绑定、外站跨源读不到的随机 Token（前端放在 Header 或表单字段），提交时核对。或者改用存在内存/非自动发送、放在 `Authorization: Bearer` 头里的 Token 鉴权。
3. **别指望 CORS 防住 CSRF**：简单表单提交和 `fetch` 跨站照样能发到后端执行写操作，CORS 拦的是读取响应，拦不住跨站写请求；服务端要同时校验 `Origin` / `Referer`（敏感操作再加短信/密码二次确认）。

**考场口述**：

「CSRF 是跨站请求伪造，利用的是**浏览器发请求会自动携带目标域名 Cookie**的特性：用户登录 A 站后访问恶意 B 站，B 站借隐藏表单或图片标签向 A 站发起转账这类请求，A 站收到合法 Cookie 就直接执行了。防御主要靠三点：第一是 Cookie 设 `SameSite=Lax` 或 `Strict`，拦截跨站 POST 自动带 Cookie，并且保证 GET 接口没有写副作用；第二是加 **CSRF Token**，或者改用放在自定义 `Authorization` 头里的 Token 鉴权，外站伪造不了自定义头；第三是服务端校验 `Origin` 头，高危操作加上二次验证。」

**面经**：

- 字节 · 前端一面（75 分钟）：XSS 与 CSRF 原理及防御。https://www.nowcoder.com/discuss/799382455135293440

### 18.CSP 怎么配？

**记忆锚点**：**给页面立一份白名单军令：只许加载哪几个域的脚本、禁掉内联偷渡，违规了先上 `Report-Only` 试跑**。

**痛点与直觉**：

就算全站都小心地转义，第三方 SDK、老页面拼接还是可能一不小心漏进一条 XSS 注入。CSP（内容安全策略）是在 HTTP 响应头上焊死一道保险丝：哪怕黑客真的在 DOM 里塞进去一段 `<script src="https://evil.com/steal.js">` 或内联 `<script>alert(1)</script>`，浏览器核对白名单发现不在名单里，当场拒绝执行并往监控接口打报警。

**核心机制**：

```http
Content-Security-Policy:
  default-src 'self';
  script-src 'self' 'nonce-rAnd0m123';
  style-src 'self' 'unsafe-inline';
  img-src 'self' data: https:;
  report-to csp-endpoint
```

1. **指令按资源类型细粒度卡死**：`default-src 'self'` 先把所有类型兜底锁回同源，再单独放开 `img-src`、`connect-src`（限制 `fetch` 外连防偷数据）和 `script-src`。
2. **禁止 `'unsafe-inline'`，内联脚手架走 `nonce` 或 `hash`**：如果写上 `'unsafe-inline'`，那任何注入的内联 `<script>` 都会被放行，CSP 等于白配；服务端每次请求生成随机 `nonce` 贴进响应头和合法 `<script nonce="...">` 上最稳。
3. **上线前先走 `Content-Security-Policy-Report-Only`**：直接拦可能把线上正常的埋点、客服脚本一起封杀，先开只报告不拦截的观察模式收集几天报错，确认干净再切换正式拦截。

**考场口述**：

「CSP 是通过 HTTP 响应头 `Content-Security-Policy` 给浏览器下发的一份资源加载和执行白名单，用来作为 XSS 的纵深防御。配置上通常先用 `default-src 'self'` 兜底锁到同源，再单独配置 `script-src`、`img-src`、`connect-src` 等细项。关键原则是**不要在 `script-src` 里放 `'unsafe-inline'`**，合法的内联脚本改用每次请求随机生成的 `nonce` 或脚本内容的 `hash` 放行。上线流程通常是先挂 `Report-Only` 观察模式收集违规上报，确认不影响正常业务后再切到拦截模式。」

## 事件循环

### 19.🌟事件循环是怎么工作的？

**记忆锚点**：**跑完一整块同步或一个宏任务，先把微任务口袋抖得一干二净，看一眼要不要渲染帧，再去拿下一个宏任务**。

**痛点与直觉**：

JS 只有一个主线程，所有定时回调、点击事件、`fetch` 回来都要排队。如果所有回调都扔进同一个队尾排队，那刚才发起的 `Promise.then` 哪怕已经算完了，也得排在 10 个已经排队的点击和定时器后面等半天。浏览器于是拆出**高优先级的微任务插队口袋**和**普通宏任务主队列**：每次主线一空，必须先把插队口袋彻底清空，甚至微任务里再生出的微任务也要当场做完，才肯进下一个宏任务。

**核心机制**：

```
┌──► 取 1 个宏任务执行（初始是整段 <script>，后续是 setTimeout / I/O / UI事件）
│        │
│        ▼
│    同步代码跑完 ──► 彻底清空所有微任务队列（Promise.then / await 后续 / queueMicrotask / MutationObserver）
│                         │  （期间新产生的微任务也在本轮一并清完）
│                         ▼
└─── 判断是否到帧点 ──► 若渲染：rAF ──► 样式/布局/绘制/合成
```

1. **分清宏任务与微任务阵营**：宏任务包括整体 `<script>`、`setTimeout`/`setInterval`、UI 事件、I/O、`MessageChannel`；微任务包括 `Promise.then/catch/finally`、`await` 后半段、`queueMicrotask`、`MutationObserver`。
2. **输出题唯一铁律**：遇到 `new Promise(fn)` 里面的函数体是**同步立刻执行**的，只有 `.then` 回调和 `await` 后面的代码才进微任务队列；每轮宏任务结束必须把微任务队清零，再取下一个宏任务。
3. **微任务插队能饿死渲染**：`requestAnimationFrame` 在微任务清空之后、绘制之前运行；嵌套 5 层以上的 `setTimeout(fn, 0)` 在规范上有至少 **4ms** 最小延迟，所以不能拿来做精准动画或零延迟切片。

**考场口述**：

「浏览器的事件循环按『一个宏任务 + 清空所有微任务』的节拍往复执行。开始时先把整段 script 当成第一个宏任务跑完，随后把微任务队列里的 `Promise.then`、`await` 后续代码和 `queueMicrotask` 全部清空——注意清空过程中新产生的微任务也会在本轮一起清完；微任务清干净后，如果刚好赶上刷新周期，浏览器就执行 `requestAnimationFrame` 并做渲染上屏；之后再去取下一个宏任务，像 `setTimeout` 或交互回调。因此做事件循环输出题时，只要抓住 `Promise` 构造器是同步、`then` 是微任务、`setTimeout` 是宏任务这三条就不会算错。」

**面经**：

- 27 届前端高频汇总：事件循环输出题出现 6 次以上（字节 TikTok、百度、小红书、番茄、快手）。https://www.nowcoder.com/discuss/889546972099584000
- 影石 · 一面：怎么用事件循环把大量计算拆开；`requestAnimationFrame` 在循环中的位置。https://www.nowcoder.com/discuss/792836776233562112

### 20.🌟浏览器和 Node 的事件循环有什么区别？

**记忆锚点**：**浏览器只有两层（宏 + 微 + 帧）；Node 基于 libuv 分六阶段，多出一位 VIP 大哥 `process.nextTick` 插在所有微任务前头**。

**痛点与直觉**：

浏览器主要围着页面点击和 60Hz 刷新帧转，所以分「宏任务 / 微任务 / 渲染帧」就够了；Node 干的是服务端高并发文件与网络 I/O，底层靠 libuv 的多阶段事件环。更重要的是：虽然 Node 11 之后把微任务清空时机对齐到了浏览器（每个回调完都清），但多出来的 `process.nextTick` 优先级死死压在普通 Promise 微任务上面。

**核心机制**：

```
浏览器：1 个宏任务 ──► 清空微任务 ──► (帧渲染) ──► 下 1 个宏任务

Node (libuv 六阶段，无渲染)：
  timers (setTimeout) ─► pending ─► idle/prepare ─► poll (I/O) ─► check (setImmediate) ─► close
  注：Node 11+ 每个回调后都会清空微任务，且顺序恒为：nextTick 队列 ──► Promise 微任务队列
```

1. **阶段模型与渲染差异**：浏览器没有显式的六阶段，但有渲染机会；Node 没有渲染帧，把到期定时器（`timers`）、网络文件 I/O（`poll`）和 `setImmediate`（`check`）拆进明确阶段。
2. **Node 里多了两个高频 API**：`process.nextTick` 不属于标准微任务，但每次同步/回调结束后都**先清完 `nextTick` 再清 `Promise.then`**；`setTimeout(fn, 0)`（实际约 1ms）与 `setImmediate` 在主模块先后不定，但在 I/O 回调内部永远是 `setImmediate` 先跑（因为 I/O 在 poll 阶段，下一站就是 check）。
3. **React 为什么挑 `MessageChannel` 而不用 `setTimeout` 做切片**：浏览器没有 `setImmediate`，而嵌套超过 5 层的 `setTimeout(0)` 会被强行钳制到 4ms，浪费每帧 16ms 里的四分之一时间；`MessageChannel` 是真正的 0ms 宏任务。

**考场口述**：

「浏览器和 Node 事件循环的差异主要有三点。第一是结构不同，浏览器是宏任务队列加微任务队列再配合渲染帧，而 Node 基于 libuv 分为 timers、poll、check 等六个阶段且没有渲染。第二是微任务细节，Node 11 之后虽然也对齐成每次回调后都清空微任务，但 Node 多了一个 `process.nextTick`，它的队列永远优先于 Promise 微任务执行。第三是调度 API，Node 有 `setImmediate`，在 I/O 回调里必定比 `setTimeout(0)` 先跑；浏览器没有它，所以 React 调度器用的是没有 4ms 延迟限制的 `MessageChannel`。」

**面经**：

- 字节 · 一面：任务循环在浏览器和 Node 有什么区别。https://www.nowcoder.com/discuss/868205678375010304

### 21.微任务会阻塞渲染吗？

**记忆锚点**：**渲染夹在两个宏任务之间；微任务口袋只要一直往里续命不清空，画面就永远卡在上一帧**。

**痛点与直觉**：

很多人误以为 `Promise.resolve().then(...)` 是「异步不卡页面」。其实浏览器要等**微任务队列彻底清零**才肯交出控制权去渲染下一帧。要是你在 `.then` 里又递归发一个 `.then`，主线程虽然没走 `while(true)`，但微任务口袋永远掏不空，浏览器根本进不了布局和绘制，页面直接冻死，连滚动和按钮点击都排不上队。

**核心机制**：

```
同步 / 宏任务 ──► 微任务 1 ─► 生出微任务 2 ─► 生出微任务 3 ─► ... (没完没了)
                                                                 │
                                           [渲染 & 下一个宏任务 永远轮不到！]
```

1. **会阻塞，而且比大数组更隐蔽**：长 `await` 循环如果 `await` 的是一个立刻 resolve 的 Promise，每次恢复都是往当前轮的微任务口袋塞一条，并不会自动让出渲染帧。
2. **微任务 ≠ 让出主线程**：真正能把控制权还给浏览器做渲染与输入响应的，只有跨到下一个宏任务（`setTimeout(0)`、`MessageChannel` 或 `scheduler.yield()`）。
3. **死递归直接卡死标签页**：`function loop() { Promise.resolve().then(loop) }` 不会爆栈，但会把主线程死死锁在微任务清空阶段。

**考场口述**：

「**微任务绝对会阻塞渲染**。因为浏览器的渲染步骤安排在『当前宏任务结束、并且微任务队列彻底清空』之后。如果微任务执行过程中又不断创建新的微任务——比如用 `Promise.resolve().then` 递归或者在循环里不断 `await` 已兑现的 Promise——微任务队列就一直无法归零，控制权就一直交不到渲染阶段，用户点击和页面绘制都会卡死。想要真正让出主线程给渲染和输入，必须通过 `setTimeout`、`MessageChannel` 或 `scheduler.yield` 切到下一个宏任务。」

### 22.怎么把长任务拆开？

**记忆锚点**：**给循环设个 5ms 计时器，一到点就用 `MessageChannel` / `setTimeout` 交出接力棒，让浏览器喘口气画一帧**。

**痛点与直觉**：

如果页面启动时要一口气处理 5 万条表格数据（耗时 400ms），用户在这 400ms 内点任何按钮都毫无反应。哪怕你把数据拆成 100 批、每批用 `Promise.then` 接力，前文刚讲过这还是在同一个宏任务周期里死磕。正确做法叫**时间切片（Time Slicing）**：干满 5ms 就停表，把剩下没干完的打包放进下一个宏任务，中间先让浏览器响应点击、画一帧画面。

**核心机制**：

```js
// 预算 5ms，超了就让出主线程给渲染与用户输入
async function runChunked(items, fn, budget = 5) {
  let start = performance.now();
  for (const item of items) {
    fn(item);
    if (performance.now() - start > budget) {
      await new Promise((r) => setTimeout(r, 0)); // 或 scheduler.yield() / MessageChannel
      start = performance.now();
    }
  }
}
```

1. **切片让出的几种通道**：现代优先 `scheduler.yield()` / `scheduler.postTask`（支持插回高优队列且按优先级排队）；通用跨浏览器用 `MessageChannel`（0ms 延迟）或 `setTimeout(0)`（简单但带 4ms 下限）；低优清理日志用 `requestIdleCallback`（仅在帧末空闲跑）。
2. **切片不减总耗时，只救响应延迟**：400ms 的活拆成 80 个 5ms 块，总 CPU 时间其实还略多一点，但它把 400ms 的单次卡死拆成了无感穿插，救回了用户的输入响应（INP）和帧率。
3. **纯计算干脆进 Web Worker**：如果任务不需要读写 DOM（如大文件加密、大 JSON 解析、CSV 导出），直接丢给 Worker 才是最彻底的解法，主线程一毫秒都不沾。

**考场口述**：

「拆长任务的思路是**时间切片**，在循环里用 `performance.now()` 盯住时间预算，比如每跑满 5 毫秒就主动让出一次主线程，把剩下的迭代放到下一个宏任务里，让浏览器有机会响应点击和渲染一帧。让出手段常用 `MessageChannel` 或现代浏览器的 `scheduler.yield()`，简单场景用 `setTimeout(0)`（会有 4ms 延迟下限），非紧急背景任务用 `requestIdleCallback`。还要补一句：切片只是摊薄卡顿、救交互响应，总计算时间没少；如果是纯计算且不需要碰 DOM，直接搬进 Web Worker 才最彻底。」

**面经**：

- 影石 · 一面：怎么用事件循环把大量计算拆开。https://www.nowcoder.com/discuss/792836776233562112

## 网络与传输

### 23.🌟HTTP 缓存之外，前端还能怎么减少请求？

**记忆锚点**：**小文件打折内联、不急的等露脸再拉（懒加载）、必用的提前抢跑（预加载）、走 HTTP/2 别盲目合巨包**。

**痛点与直觉**：

每次发 HTTP 请求都要付出域名解析、排队、网络往返 RTT 的成本。早期 HTTP/1.1 同一域名下浏览器最多开 6 个并发连接，大家恨不得把几十个小图标和所有 JS 全拧成一个大包。到 HTTP/2 以后，一条 TCP 连接上能多路复用并发几十个流，策略反过来变成了：**砍掉不必要的首发请求，高频变的和低频变的拆开保缓存**。

**核心机制**：

```
减请求数 & 减关键链等待：
  1. 往后推（懒加载）：路由 import()、图片 loading="lazy"、IntersectionObserver 进视口再拉
  2. 往前抢（预连接/预加载）：preconnect 提前握手，preload 提前拉首屏字体与大图
  3. 合理合与拆（HTTP/2）：极小图标用 SVG Sprite / 内联，业务大包按变更频率拆 chunk 别合成巨石
```

1. **懒加载把非首屏推后**：路由按需动态 `import()`、首屏以下图片加原生 `loading="lazy"`、长列表或瀑布流用 `IntersectionObserver` 监听曝光，把首发请求量砍到只剩第一屏。
2. **微资源内联 + 预加载省 RTT**：首屏关键小样式和几百字节图标可以直接内联省掉往返；字体和首屏背景图躲在 CSS 深处，用 `<link rel="preload">` 和 `preconnect` 让浏览器尽早并行拉取，别等 CSS 解析完才发现要下载。
3. **HTTP/2 多路复用下不再盲目大合并**：多路复用让单连接并发请求很便宜，把不常变的 `vendor` 和天天变的业务代码死捆成一个大 bundle，反而导致每次发版全量失效；另外 HTTP/2 的队头阻塞降到了 TCP 丢包层，彻底解决要靠基于 QUIC 的 HTTP/3。

**考场口述**：

「在 HTTP 缓存之外，减少请求和首屏网络延迟主要从三个方向走。第一是**延后加载**，通过路由级动态 `import()`、图片 `loading="lazy"` 或 `IntersectionObserver`，只发首屏必需的请求。第二是**合并与内联**，极小的图标用 SVG 雪碧图或内联减少零碎往返，高频交互加防抖节流避免重复发请求。第三是**提前抢跑**，用 `preconnect` 提前建连、用 `preload` 提前拉隐藏在 CSS 里的字体和首屏图。另外在 HTTP/2 多路复用普及后，没必要再把所有 JS 拧成一个巨包，按更新频率拆包反而能保住长期缓存。」

**面经**：

- 字节 · 前端一面（75 分钟）：HTTP 版本演变与队头阻塞。https://www.nowcoder.com/discuss/799382455135293440

### 24.🌟SSE 和 WebSocket 怎么选？

**记忆锚点**：**只推不聊走 SSE（走标准 HTTP、天然过网关、断了自重连）；边说边听双向怼走 WebSocket（单独 Upgrade 建全双工）**。

**痛点与直觉**：

大模型打字机流式回复火了之后，很多人第一反应是上 WebSocket。其实在需要向 AI 发一条 Prompt、接着服务端源源不断往回吐字的场景里，建立全双工长连接还要搞心跳保活、Nginx 配 Upgrade、后端维护连接状态，纯属杀鸡用牛刀。SSE 就是一条**普通的单向长 HTTP 响应**，服务器分块往里写 `data: ...`，客户端边读流边吐字。

**核心机制**：

```
SSE（单向：Server ──► Client）         WebSocket（双向全双工：Client ◄──► Server）
  协议：普通 HTTP (text/event-stream)     协议：HTTP Upgrade 切 ws:// 独立二进制帧
  优点：过网关/鉴权简单、原生断线重连     优点：双工低延迟、可传二进制
  大模型实战：常用 fetch + ReadableStream（支持 POST + 自定义 Authorization 头）
```

1. **方向和协议决定选型**：只要是「服务端单向推送文本流」（AI 对话、站内通知、日志监控、行情单向推），首选 SSE；真正需要客户端高频发包+服务端高频推包（多人协作文档、即时聊天、联机游戏）且可能传二进制，才用 WebSocket。
2. **大模型为什么常用 `fetch` 读流代替原生 `EventSource`**：浏览器自带 `new EventSource(url)` 只支持 `GET` 请求，而且没法在请求头里塞 `Authorization` 和长长的对话上下文 JSON，所以实战里普遍用 `fetch` 发 `POST`，再从 `response.body.getReader()` 手动解析 `data:` 分块。
3. **SSE 落地两个坑：网关缓冲与半截 Markdown**：Nginx 默认可能攒够几 KB 才往外吐导致界面假死，响应头要加 `X-Accel-Buffering: no` 和 `Cache-Control: no-transform`；流式吐到一半的 `**加粗` 未闭合语法，需要增量容错解析或块级稳定渲染。

**考场口述**：

「选 SSE 还是 WebSocket 主要看**通信方向和基础设施成本**。只需要服务端单向推送文本流——比如现在最常见的大模型打字机输出、站内通知和实时日志——首选 **SSE**，因为它本质就是标准 HTTP 响应，鉴权、负载均衡和 Nginx 代理都能直接复用，而且 `EventSource` 原生支持断线重连；但实战里大模型对话往往要用 `POST` 传长上下文和 `Authorization` 头，所以会用 `fetch` 配合 `ReadableStream` 手动解析 SSE 帧，同时注意给网关关掉响应缓冲。只有像协同编辑、实时聊天、游戏这种需要高并发双向实时或二进制传输的场景，才用 **WebSocket**。」

**面经**：

- 腾讯 · 前端：为什么对话用 SSE 不用 WebSocket。https://www.nowcoder.com/discuss/889546972099584000
- 字节 · 前端一面：SSE 吐出半截 Markdown 怎么办。https://www.nowcoder.com/discuss/889546972099584000
- 哈啰 · 前端：断线重连、心跳、取消之后怎么降级。https://www.nowcoder.com/discuss/889546972099584000

### 25.`fetch` 和 XHR 有什么区别？

**记忆锚点**：**`fetch` 看着像现代化 `Promise`，但踩坑有三怪：404/500 不进 `catch`、默认不带跨源 Cookie、取消靠 `AbortController`**。

**痛点与直觉**：

习惯了 `axios`（底层封装自 XHR）的人第一次裸写 `fetch`，最容易栽在错误处理上：后端返回 `500` 或 `401`，`await fetch(...)` 居然正常往下走没进 `catch`！因为 `fetch` 对「成功」的定义是**网络包收到了回复**，至于里面写的是 200 还是 500，它认为请求本身完成了，必须你自己手动检查 `res.ok`。

**核心机制**：

```js
const ac = new AbortController();
const res = await fetch(url, { credentials: 'include', signal: ac.signal });
if (!res.ok) throw new Error(`HTTP ${res.status}`); // 4xx/5xx 不会自动 reject！
// 取消请求：ac.abort() ──► 抛出 AbortError
```

1. **三处与直觉相反的默认行为**：HTTP 404/500 只让 `res.ok === false`，只有断网或被拦截才 reject；跨源默认不带 Cookie，必须显式设 `credentials: 'include'`（同源现在默认 `same-origin`）。
2. **取消与超时的标准写法**：靠 `AbortController` 传 `signal`，调 `ac.abort()`（或 `AbortSignal.timeout(ms)`）立刻中止请求并释放流，捕获时注意识别 `err.name === 'AbortError'`。
3. **流式读取胜过 XHR，上传进度不如 XHR**：`fetch` 的 `res.body` 原生是 `ReadableStream`（SSE 流式和断点下载极其顺手），但它至今没有像 XHR `xhr.upload.onprogress` 那样简单直接的原生上传进度回调。

**考场口述**：

「`fetch` 是基于 Promise 和 Stream 的现代网络 API，和老的 XHR 相比写法更干净、而且原生支持 `ReadableStream` 流式读取，但有三个很容易踩的细节差异。第一，**`fetch` 对 HTTP 404/500 不会自动 reject**，只在断网或跨域拦截时报错，业务里必须手动检查 `res.ok`。第二，带跨源 Cookie 需要显式配 `credentials: 'include'`。第三，取消请求和超时靠 `AbortController` 的 `signal`，而不像 XHR 用 `xhr.abort()`；另外做大文件上传进度条时，XHR 的 `upload.onprogress` 依然比 `fetch` 方便。」

**面经**：

- 27 届前端高频汇总：`fetch` 和 XHR 的差别。https://www.nowcoder.com/discuss/889546972099584000

## 性能指标

### 26.🌟Core Web Vitals 是哪三个指标？

**记忆锚点**：**三大体检表：LCP 看主内容多快亮出来（≤2.5s）、INP 看点击卡不卡顿（≤200ms）、CLS 看页面跳不跳屏（≤0.1）**。

**痛点与直觉**：

以前优化性能只看一个 `onload` 时间，结果经常出现：`onload` 很短但首屏大图还没出来（用户盯着白屏），或者刚想点按钮页面突然插进一条广告把按钮顶下去（用户点错了）。Google 推出的 Core Web Vitals（核心网页指标）把用户体验切成了用户最痛的三个瞬间：**加载够不够快、点击跟不跟手、画面稳不稳当**。

**核心机制**：

```
LCP（最大内容绘制，≤ 2.5s）  ──► 衡量加载：首屏最大图片 / 大标题何时画完
INP（交互到下一次绘制，≤ 200ms）──► 衡量响应：取代旧 FID，覆盖整页每次点击输入延迟
CLS（累积布局偏移，≤ 0.1）   ──► 衡量稳定：非用户触发的页面元素乱跳幅度总和
```

1. **LCP 抓首屏主内容**：盯的是视口内面积最大的图片、视频封面或大块文本块；慢的原因按「TTFB 慢 → 大图/字体下载慢 → CSS/JS 阻塞 → 主线程长任务」逐段排查。
2. **INP 已经取代 FID**：FID 只测第一次点击的输入排队时间，很多页面后面点起来卡成 PPT 它也显示绿色；INP 衡量页面生命周期内几乎所有点击/按键从触发到下一帧实际画出来的延迟。
3. **CLS 只惩罚「意外跳动」**：图片没写 `width/height` 宽高比、异步横幅硬插到顶部、网络字体替换导致文字折行，都会把下方内容往下顶，拉爆 CLS（用户自己点展开触发的不算）。

**考场口述**：

「Core Web Vitals 有三个核心指标。第一是 **LCP（最大内容绘制）**，看首屏主图或大标题什么时候可见，及格线在 2.5 秒内；第二是 **INP（交互到下一次绘制）**，它已经取代了原来的 FID，衡量整个生命周期里用户点击到页面实际更新画面的响应速度，要求 200 毫秒内；第三是 **CLS（累积布局偏移）**，衡量页面元素意外跳动的幅度，要求小于 0.1。排查时 LCP 慢看 TTFB 和关键资源，INP 高砍主线程长任务，CLS 高就给图片视频预留宽高比、避免头部异步插广告。」

**面经**：

- 字节 · 前端一面（75 分钟）：用约 20 分钟深挖性能——从 Core Web Vitals 指标到阶段拆解，再到具体优化手段。https://www.nowcoder.com/discuss/799382455135293440

### 27.什么是长任务，怎么发现？

**记忆锚点**：**主线程连续干活超过 50ms 就是长任务；一超时用户点击就排队干瞪眼，直接拉高 INP**。

**痛点与直觉**：

一帧只有 16.6ms，而且用户的点击、滚动回调只能等当前正在跑的那一段 JS 彻底执行完才能插进来。一旦主线程上出现一个耗时 250ms 的大循环或大组件挂载，用户在第 10ms 点下的按钮就得干等 240ms 才响应，加上框架更新和渲染轻松突破 200ms 红线——这就是为什么很多页面加载完看着很美，一点击却感觉黏手。

**核心机制**：

```js
// 线上采集长任务（> 50ms 的主线程连续执行块）
new PerformanceObserver((list) => {
  for (const e of list.getEntries()) {
    console.log('longtask:', e.duration, e.attribution);
  }
}).observe({ entryTypes: ['longtask'] });
```

1. **为什么红线定在 50ms**：人眼对 100ms 内的交互反馈觉得「即时」，留给框架处理和渲染约 50ms，如果单个前置任务占用超过 50ms，交互总延迟就会越过 100ms。
2. **线下找长任务看黄色 `Long Task` 三角**：DevTools Performance 录制后，Main 轨道上右上角带红色小三角、标着 `Task` 且横条超过 50ms 的就是它，往下看火焰图就能抓到罪魁函数。
3. **线上抓长任务靠 `PerformanceObserver`**：用 `longtask`（以及更细的 LoAF 长动画帧 API）采集时长与归因来源上报警报平台，然后用时间切片、懒执行或 Worker 拆掉它。

**考场口述**：

「在浏览器主线程上连续运行**超过 50 毫秒**的任务就叫长任务。因为它霸占主线程期间，用户点击和屏幕渲染都没法插队，所以长任务是拉高 INP 交互延迟和造成页面卡顿的直接元凶。线下定位开 DevTools 的 Performance 面板，找 Main 轨道上右上角带红角标的超 50ms Task，点开火焰图就能看到具体调用栈；线上监控用 `PerformanceObserver` 监听 `longtask` 条目收集 duration 和归因信息。治理方式就是前面说的时间切片、非首屏延后初始化，或者纯计算移进 Web Worker。」

### 28.白屏时间长，先优化哪个环节？

**记忆锚点**：**先拿 Waterfall（瀑布图）切一刀：TTFB 慢找后端 CDN，下载久压资源，空等久砍主线程阻塞**。

**痛点与直觉**：

遇到白屏慢，千万别一上来就盲目上 SSR 或拆包。如果 HTML 文档本身在服务端卡了 1.8 秒才吐出第一个字节（TTFB），你把前端包压缩到 10KB 也依然白屏 1.8 秒；反过来如果 HTML 50ms 就到了，但里面塞了 3MB 同步 JS 跑了 2 秒，那去给后端加 CDN 也是白费劲。拆解耗时先分清钱到底花在哪一段。

**核心机制**：

```
导航开始 ──[1. TTFB 等首字节]──► 拿到 HTML ──[2. 拉关键 CSS/JS/图]──► [3. 主线程执行/水合] ──► FCP/LCP
               │                                │                             │
         后端慢 / 没走 CDN              体积大 / 串行瀑布 / @import      长任务 / 水合太重
```

1. **先用 Network + Performance 分段度量**：拿 FP（首次绘制）、FCP（首次内容绘制）和 LCP 对照 Network 瀑布图，一眼分清时间耗在「等后端（TTFB）」「下资源」「还是跑 JS」。
2. **TTFB 慢先治服务端与建连**：加静态页面 CDN 边缘缓存、接口并发不要串行、开启 HTTP/2 或 HTTP/3、服务端流式输出 HTML（先吐 `<head>` 让浏览器提前拉 CSS/JS）。
3. **下载与执行慢砍体积、延非首屏**：内联关键 CSS、JS 拆包加 `defer`、首屏大图预加载并压成 WebP/AVIF、首屏无需交互的大模块做路由懒加载或渐进水合。

**考场口述**：

「白屏优化必须**先看瀑布图定位瓶颈在哪一段，再动手**。我会把链路拆成三段看：第一段看 **TTFB**，如果等待首字节就超过大半秒，优先查后端慢接口、SSR 阻塞或静态页没上 CDN；第二段看**关键资源下载**，重点解决同步脚本阻塞、CSS `@import` 串行加载、字体和首屏大图过大，手段是关键 CSS 内联、图片压缩与 `preload`；第三段看**主线程执行**，砍掉首屏不必要的重型库和长任务，上路由懒加载与流式 SSR，减少水合卡顿。度量一般用 FCP 和 LCP。」

**面经**：

- 影石 · 一面：白屏哪些环节能优化。https://www.nowcoder.com/discuss/792836776233562112

## 其他常考点

### 29.`DOMContentLoaded` 和 `load` 有什么区别？

**记忆锚点**：**`DOMContentLoaded` 是「图纸拼完、defer 脚本跑完」就鸣枪；`load` 要死等最后一张大图、字体、iframe 全下完**。

**痛点与直觉**：

页面里经常挂着几张底部的轮播大图或统计 iframe。如果初始化菜单栏绑定点击事件也写在 `window.onload` 里，用户一进来狂点菜单半天没反应，直到 4 秒后最底下一张大图下完才突然能点！分清这两个时间点，才能既早早绑上交互，又不被还没加载完的图片宽高坑到。

**核心机制**：

```
document.readyState：
  loading (解析 HTML)
     ──► interactive (HTML 读完 + defer 脚本跑完) ──► 触发 DOMContentLoaded
     ──► complete (图片/样式表/iframe 全下完)     ──► 触发 window.load
```

1. **`DOMContentLoaded` 等的是 DOM 与脚本**：HTML 解析完成且所有 `defer` 脚本执行完毕就触发，不必等图片和外部样式表下载（但若有同步脚本卡在 CSS 后面，会被 CSS 间接拖延）。
2. **`load` 等的是整页外部资源**：所有 `<img>`、CSS、字体、子 `iframe` 全下载并执行完才触发。
3. **两处场景不能混用**：绑交互、初始化非图片依赖组件放在 `DOMContentLoaded`（甚至模块脚本自带 `defer` 直接写顶层就行）；统计整页资源加载耗时或读未设宽高的图片真实像素，才放到 `load`。

**考场口述**：

「`DOMContentLoaded` 在 HTML 解析完成、DOM 树建好并且 `defer` 脚本执行完后就触发，不会等图片和 iframe；而 `load` 必须等页面所有关联资源——包括样式表、图片、字体和 iframe——全部下载完成才触发。中间对应 `document.readyState` 从 `loading`、`interactive` 到 `complete` 的变化。所以平时初始化交互逻辑走 `DOMContentLoaded` 就够了，如果在它里面去读一张没写尺寸的图片高度可能拿到 0；而做整页资源统计上报才会用 `load`。」

### 30.`requestAnimationFrame` 和 `setTimeout` 做动画有什么区别？

**记忆锚点**：**`rAF` 踩着屏幕刷新率每帧画一笔（省电不丢帧）；`setTimeout` 闭着眼睛敲闹钟（频率错位必抖动）**。

**痛点与直觉**：

显示器每秒刷新 60 次（每 16.6ms 一帧）或者 120 次。用 `setTimeout(step, 16)` 做位移动画就像**闭眼敲节拍器**：它的时间不准、还会受主线程任务排期推迟，有时一帧里跑了两次回调却只画了一张（白算），有时刚好错过刷新点等下一帧再画（掉帧卡顿）；更糟的是切到后台标签页时它还在偷跑耗电。

**核心机制**：

```
帧 N: 宏任务 ─► 微任务 ─► [rAF 回调正好站在渲染前!] ─► Layout/Paint/Composite ─► 屏幕刷新
setTimeout: 宏任务队尾排队（4ms 下限 + 偏移），可能一帧跑 0 次或 2 次，后台仍触发
```

1. **与屏幕刷新率天然对齐**：`requestAnimationFrame` 由浏览器在每次重绘前统一调用，60Hz 屏约 16.6ms 一次、120Hz 屏约 8.3ms 一次，回调里改样式当帧立刻生效，绝不会一帧算两遍或漏帧抖动。
2. **后台标签页自动暂停省电**：页面切到不可见或最小化时，rAF 自动停止回调；`setTimeout` 在后台只是被降频到约 1 秒一次，依然还在跑。
3. **别在 rAF 里塞重计算**：rAF 直接站在这一帧渲染门前，如果回调里算太久（超过帧预算），就会直接拖丢这一帧。做纯计算仍要丢给 Worker 或拆片。

**考场口述**：

「用 `requestAnimationFrame` 做动画核心赢在**与浏览器刷新节奏同步**。它每次都在这一帧正式渲染前触发，跟着显示器刷新率走（比如 60Hz 就是约 16.6ms 一次，高刷屏更快），改样式当帧生效，不会出现掉帧或一帧执行两次的抖动，而且切到后台标签页时会自动暂停省电。而 `setTimeout` 只保证不早于指定时间进宏任务队列，不跟渲染帧对齐，还会被其他任务和 4ms 最小延迟拖偏。不过 rAF 运行在主线程渲染前，里面不能写重计算，否则照样掉帧。」

**面经**：

- 影石 · 一面：`requestAnimationFrame` 在事件循环中的位置。https://www.nowcoder.com/discuss/792836776233562112

### 31.什么是 Service Worker，能做什么？

**记忆锚点**：**装在浏览器和网络之间的本地小代理（独立线程、必须 HTTPS），离线缓存、拦截请求全归它管，但更新最容易卡死在 waiting**。

**痛点与直觉**：

一进地铁断网，普通网页直接显示小恐龙；即使有 HTTP 缓存，一旦刷新或者请求带动态路径，没网照样打不开。Service Worker 相当于在你的浏览器里驻扎了一位**24 小时值班的本地网关**：页面发的每一个 `fetch` 请求都先经过它，有网时怎么走缓存、断网时拿 Cache API 里的离线壳子顶上，全由脚本控制。

**核心机制**：

```
页面 fetch ──► Service Worker (独立线程，无 DOM，走 Cache API / IndexedDB)
                 ├── 命中离线缓存 ──► 直接返还页面
                 └── 未命中       ──► 放行到真实网络
生命周期：注册(register) ──► 安装(install) ──► waiting ──► 激活(activate) ──► 拦截(fetch)
```

1. **安全与运行边界**：只允许跑在 HTTPS（或本地 `localhost`），一旦被 HTTP 劫持就能长期控制整个站点的请求，后果极其严重；它脱离页面存活，不能碰 DOM，也不能用同步的 `localStorage`。
2. **站得比 HTTP 缓存更高**：SW 拦截下请求后，HTTP 缓存头对它完全不自动生效，缓存淘汰策略得自己拿 Cache API 写。
3. **经典事故「用户永远卡在旧版本」**：新 SW 下载安装完后默认会停在 `waiting` 状态，必须等所有打开着老页面的标签页全部关掉才肯接管；如果想立即生效，需要 `self.skipWaiting()` 配合 `clients.claim()`，同时小心新老资源哈希错位。

**考场口述**：

「Service Worker 是浏览器里独立于页面主线程的后台代理脚本，必须跑在 HTTPS 下。它最大的能力是**拦截作用域内的 `fetch` 请求**，配合 Cache API 和 IndexedDB 实现离线访问、自定义缓存策略（比如静态资源缓存优先、接口网络优先），还能做消息推送和后台同步。因为脱离页面运行，它不能操作 DOM，也不能用同步的 `localStorage`。工程里最常踩的坑是更新卡在 `waiting` 状态导致用户一直在老版本，通常要结合 `skipWaiting` 和版本清单清理旧缓存来解决。」

### 32.Web Worker 有哪些限制？

**记忆锚点**：**不能碰 DOM、不能看 `window`、不能用 `localStorage`；发数据靠拷贝或转移所有权，真共享得开跨源隔离上 `SharedArrayBuffer`**。

**痛点与直觉**：

既然单线程怕计算卡页面，为什么不干脆全丢给 Worker？因为 Worker 被关在严密的隔离间里：主线程要它干活，只能把数据打包成快递（`postMessage` 结构化克隆）寄过去，算完再寄回来。如果数据本身有 50MB 而你没用零拷贝转移，光来回复印数据就能把主线程卡半秒。

**核心机制**：

```
主线程 ── postMessage(data, [transferable]) ──► Web Worker (独立全局域 self)
  能用：fetch / WebSocket / IndexedDB / crypto / performance / ES Module (type:'module')
  禁用：DOM / window / document / localStorage / alert
  共享内存：SharedArrayBuffer + Atomics（必须服务端配 COOP + COEP 跨源隔离头）
```

1. **三大禁区**：没有 `document`、`window` 和同步的 `localStorage`；主线程 DOM 更新只能由 Worker 把算好的结果发回去再由主线程画。
2. **通信默认拷贝，大对象要用 `Transferable`**：`postMessage(obj)` 走结构化克隆会深拷一份；传 `ArrayBuffer` 等可转移对象时把它的引用放进第二个数组参数，所有权直接**零拷贝过户**给对方（原线程这边立刻清空不可再用）。
3. **真正多核共享靠 `SharedArrayBuffer`**：需要服务器同时返回 `Cross-Origin-Opener-Policy: same-origin` 和 `Cross-Origin-Embedder-Policy: require-corp` 响应头才能解锁，再配 `Atomics` 做原子同步，常用于音视频编解码与 WASM 多线程。

**考场口述**：

「Web Worker 在独立线程运行，最核心的限制是**不能操作 DOM、不能访问 `window` 和 `document`，也不能用同步的 `localStorage`**，但可以用 `fetch`、`IndexedDB`、`WebSocket` 和 `crypto` 等异步能力。主线程和 Worker 靠 `postMessage` 通信，默认走结构化克隆会拷贝数据；如果传大二进制 `ArrayBuffer`，可以把引用放进第二个 `Transferable` 参数列表里零拷贝转移所有权。如果确实需要多线程读写同一块共享内存，必须配置 COOP 和 COEP 响应头开启跨源隔离，才能用 `SharedArrayBuffer` 配合 `Atomics`。」

## 面经汇总索引

| 公司 / 轮次 | 原题 | 对应节 |
| --- | --- | --- |
| 字节 · 剪映一面 | 浏览器的进程和线程、JS 为什么单线程 | 1、2 |
| 字节 · 飞书一面 | HTML 返回之后到画出来经过什么 | 3 |
| 字节 · 一面 | 拿到渲染树之后的阶段 | 4 |
| 影石 · 一面 | `async` 和 `defer`、白屏优化 | 5、10、28 |
| 字节 · 剪映一面 | 重排和重绘、强缓存和协商缓存 | 7、11 |
| 字节 · 一面（2025-10-09） | 如何让用户加载新的 JS | 12 |
| 字节 · 剪映一面 | Cookie 和 Session、Cookie 怎么种下 | 13 |
| 字节 · 剪映一面 | 同源策略、代理绕过跨域 | 14、15 |
| 影石 · 一面 | 跨域的表现、OPTIONS 预检 | 15 |
| 字节 · 一面（75 分钟） | CSRF、XSS、HTTP 版本队头阻塞 | 16、17、23 |
| 字节 · 一面 | 浏览器与 Node 事件循环的区别 | 20 |
| 影石 · 一面 | 事件循环拆计算、rAF 位置 | 19、22、30 |
| 腾讯 / 字节 / 哈啰 | 对话用 SSE 不用 WebSocket、半截 Markdown、重连降级 | 24 |
| 字节 · 一面（75 分钟） | Core Web Vitals 指标到阶段优化 | 26 |

来源：27 届前端高频汇总 https://www.nowcoder.com/discuss/889546972099584000 ；八股精 Web 前端 https://www.nowcoder.com/discuss/794499199579488256 ；字节一面 https://www.nowcoder.com/discuss/868205678375010304 ；剪映一面 https://www.nowcoder.com/discuss/839496349576855552 ；影石一面 https://www.nowcoder.com/discuss/792836776233562112 ；字节 75 分钟 https://www.nowcoder.com/discuss/799382455135293440 ；字节一面 2025-10-09 https://www.kuazhi.com/post/716286102.html

## 这一篇没写的东西

- **TCP / TLS 握手的细节**：网络基础篇，这里只点到建连是 RTT 成本。
- **HTTP 各版本的具体协议差异**：只在第 23 节提到 HTTP/2 多路复用与队头阻塞。
- **React 的重渲染和虚拟列表**：React 篇，这里只讲浏览器侧渲染流水线。
- **具体的构建拆包与哈希配置**：工程化篇，这里只讲浏览器如何缓存带哈希的资源。
