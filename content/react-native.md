# React Native

国内前端面试中 React Native 多数由简历项目切入追问。这一篇围绕「新旧架构彻底换代（0.82 移除旧架构 / 0.84 默认 Hermes V1）、样式与 Yoga 布局、长列表复用、启动图片优化、热更新与混合开发」五块编排。

每一节按四步法编排：**记忆锚点**（一句口诀）→ **痛点与直觉**（为什么这么设计 + 生活类比）→ **核心机制**（空间图 + 3 个核心组块）→ **考场口述**（30 秒第一人称串词）。

## 架构演进

### 1.🌟旧架构的 Bridge 是怎么工作的？

**记忆锚点**：**JS、Shadow、Native UI 三条线程隔离，中间只靠一座「异步批量寄 JSON 快递的独木桥」联系——跨桥必序列化、必异步、一堵就掉帧**。

**痛点与直觉**：

在旧版 RN 里，JS 代码和原生 Objective-C/Kotlin 代码就像住在护城河两岸的两家公司：JS 想让屏幕上的滚动列表往左挪 10 像素，或者想问问键盘现在多高，不能直接开口说话——必须先把指令**打包成一长串 JSON 文本，丢进桥队列里排队发快递**；原生线程忙完了再去收件箱拆包照办，有结果再打包 JSON 寄回来。所以快速连续滑动或输入框疯狂打字时，桥队列一旦堵车，立刻掉帧丢字。

**核心机制**：

```
JS 线程 (React 算新树) ──[异步 JSON 批量消息]──► Bridge 队列 ──► Shadow 线程 (Yoga 算布局) ──► 原生 UI 线程
  缺点：1. 无法同步调用（读不到实时尺寸）  2. 大列表/高频手势下 JSON 序列化爆掉  3. 队列一堵掉帧丢字
```

1. **三线程 + 异步批处理机制**：JS 线程跑业务和 React Diff，Shadow 线程跑 Yoga 算宽高坐标，原生主线程刷视图；为了不每改一个字就跨一次通信，JS 每帧会把变更攒成一个批量指令队列统一过桥。
2. **「异步 + 序列化」埋下三大天坑**：做不了像 Web `getBoundingClientRect()` 那样的同步测量；传大对象或频繁手势坐标（如每秒 60 次 `onScroll`）把 CPU 烧在 JSON 编解码上；队列塞车时出现受控 `<TextInput>` 打字闪烁回跳（JS 处理完发回原生的瞬间用户又打了下一字）。
3. **版本现状边界**：这套 Bridge 架构已被官方彻底淘汰，0.82 起旧架构代码正式下线（见第 16 节）。

**考场口述**：

「RN 旧架构下，JS 线程、负责 Yoga 布局计算的 Shadow 线程和原生 UI 主线程是相互隔离的，跨端通信全靠 **Bridge 异步消息队列**——所有调用和属性更新都要先序列化成 JSON 字符串丢进队列，对端再异步取出来反序列化执行。这带来三个致命痛点：第一，**不支持同步调用**，JS 没法当场同步拿到原生视图尺寸；第二，高频手势、滚动或大量数据时，**JSON 编解码开销很大**；第三，Bridge 拥塞会导致快速打字丢字、滚动白屏或掉帧。这也是官方花几年重造 JSI 新架构的根本原因。」

**面经**：

- 腾讯 · 微信基础部一面：追问简历里的 React 转 RN——两端适配、样式、打包与架构痛点。https://www.nowcoder.com/discuss/865669284599513088

### 2.🌟新架构的 JSI 是什么？

**记忆锚点**：**拆掉慢吞吞的 JSON 翻译桥，用 C++ 在 JS 引擎里直接挂一个 `HostObject` 内存指针——JS 调原生就像调普通 C++ 函数，同步免序列化**。

**痛点与直觉**：

为了治好 Bridge 寄 JSON 快递的毛病，Meta 发现问题根源在于「JS 引擎和原生代码互不认识对方的内存对象」。于是发明了 **JSI（JavaScript Interface）**：一套用标准 C++ 写的轻量引擎抽象层。不管底层挂的是 Hermes、V8 还是 JSC，C++ 原生对象（`HostObject`）都能直接暴露到 JS 全局作用域里——JS 调用原生方法不再发异步快递，而是**握住引用直接一步同步穿透进去调用**。

**核心机制**：

```
旧 Bridge：JS ──► JSON.stringify ──► 异步队列 ──► JSON.parse ──► 原生 (慢、异步、不可互持引用)
新 JSI   ：JS ◄══════ C++ HostObject 直接引用（零序列化，可同步调用，引擎可换 Hermes/JSC）══════► C++ / 原生
           └── TurboModules (按需懒加载原生接口) + Fabric (C++ 渲染管线) 全建在 JSI 之上！
```

1. **直接持引用 + 零 JSON 序列化 + 同步调用**：JS 拿到 `HostObject` 后直接调绑定好的 C++ 方法，数据直接在内存中走指针或轻量转换，不再经历把几兆数组拼成字符串再拆开的浪费；且像获取设备尺寸、读写同步存储（如 MMKV）立刻同步返回。
2. **解耦 JS 引擎绑定**：JSI 是层纯 C++ 抽象接口，这让 RN 可以脱离 iOS 系统自带的 JavaScriptCore，全面切换到自研高性能 **Hermes**，甚至方便第三方接 V8。
3. **Reanimated 高帧率动画背后的功臣**：正是有了 JSI，动画库才能把一段 JS 工作函数（Worklet）同步共享给 UI 线程里的独立 JS 运行时，做到 60/120fps 手势动画完全不经过 JS 线程卡顿。

**考场口述**：

「JSI 是 RN 新架构最底层的 **C++ 引擎抽象接口层**，它彻底取代了旧的异步 JSON Bridge。核心原理是让原生 C++ 对象作为 **`HostObject` 直接暴露给 JS 引擎引用**，JS 可以跳过 JSON 序列化和异步排队，像调用普通 JS 方法一样**同步、零序列化地直接调用 C++ 和原生能力**。此外 JSI 把 RN 和底层 JS 引擎解耦，所以才能顺畅切到 Hermes，同时也是新原生模块系统 TurboModules、新渲染器 Fabric 以及 UI 线程高帧率动画库 Reanimated 得以成立的技术基石。」

### 3.🌟Fabric 和 TurboModules 分别解决什么？

**记忆锚点**：**TurboModules 治启动慢与模块调用慢（懒加载 + Codegen 强类型走 JSI）；Fabric 治渲染和布局卡顿（C++ Shadow Tree + 同步布局 + 兼容 React 并发调度）**。

**痛点与直觉**：

旧 RN 每次 App 冷启动，哪怕用户首屏只看一个文字页面，原生侧也得把蓝牙、相机、定位、地图等 50 个原生模块在启动时**一股脑全初始化一遍**（冷启动直接慢半秒）；同时旧渲染器全是异步单线程，高优手势插不了队、测量完文字尺寸改高度还会闪一帧。新架构把这俩大动脉各自重做：**模块叫 TurboModules（按需用到再加载），渲染叫 Fabric（C++ 全接管同步并发）**。

**核心机制**：

```
旧版痛点                            新架构双引擎（全基于 JSI + Codegen 静态生成 C++ 接口）
NativeModules（启动全量初始化 + 过桥） ──► TurboModules（用时才懒加载 + JSI 直接调 + TS/Flow强类型校验）
UIManager（异步 Shadow 算布局不兼容并发）──► Fabric（C++ 跨线程建 ShadowTree + 同步测量 + 优先级渲染）
```

1. **TurboModules 把原生模块从「启动必装」变成「随用随装」**：原生端几十个模块在 App 启动时不再全量实例化，直到 JS 真正第一次 `TurboModuleRegistry.get('Camera')` 才初始化，显著削减冷启动时间；接口由 **Codegen** 从 JS/TS 类型文件自动生成 C++ 桥接代码，告别拼错参数名线上崩溃。
2. **Fabric 把布局树搬进 C++ 层统一管**：Shadow Tree 改用 C++ 不可变数据结构共享在跨线程间，不仅能直接支持 React 18/19 的 `startTransition` 与同步布局测量（解决测量完换行闪一帧的 `onLayout` 抖动），还允许把高优先级的原生手势交互同步插队渲染。
3. **版本分界（0.76 默认，0.82 移除旧架构）**：从 RN **0.76** 起新架构默认开启，到 **0.82（2025-10）** 彻底变成「纯新架构」，旧 `NativeModules`/`UIManager` 源码正在移除且无法再通过开关切回。

**考场口述**：

「TurboModules 和 Fabric 分别对应新架构下的**原生模块系统**和**UI 渲染引擎**，两者都直接跑在 JSI 之上，并依赖 Codegen 从 TypeScript 类型声明自动生成 C++ 桥接代码。**TurboModules** 解决了启动时把所有原生模块全量初始化导致冷启动慢的问题，改为**按需懒加载**并通过 JSI 实现高速同步调用；**Fabric** 则重写了整个渲染管线，把 Shadow Tree 统一放进 C++ 层，实现**同步布局测量**（消除测量后调整闪屏）并打通了 React 18/19 的并发优先级调度。而且从 RN **0.82** 起官方已只支持新架构。」

### 4.Hermes 是什么，为什么用它？

**记忆锚点**：**Meta 专为手机 App 做的 AOT 预编译引擎——把 JS 在打包时先编成字节码（`.hbc`），省掉手机启动时的解析编译时间、砍掉 JIT 内存，RN 0.84 起默认升级为 Hermes V1**。

**痛点与直觉**：

V8 和 JSC 是为浏览器和长时间跑的服务端设计的：带着庞大的 JIT 即时编译器，每次打开页面先把原始 JS 文本现场分词、解析 AST、编译字节码，再跑热循环优化——在桌面电脑上越跑越快，可到了手机 App 身上，用户刚点图标只想 **0.5 秒打开首页**，V8 光解析几兆 JS 文本和养着 JIT 引擎就吃光了启动时间和内存！**Hermes** 干脆**砍掉 JIT、把编译前置到打包机电脑上完成**，手机拿到直接按内存映射执行字节码。

**核心机制**：

```
JSC / V8（手机现场编译）：打包 JS 文本 ──► 手机启动时 Parse + 编译 + JIT（启动慢、吃内存）
Hermes（构建期 AOT 预编译）：打包机编成字节码 (.hbc) ──► 手机直接 mmap 执行，无 JIT 引擎体积！
★ 版本演进：0.70 起成为默认引擎 ──► 0.82 实验引入 Hermes V1 ──► 0.84 (2026-02) 默认升级 Hermes V1！
```

1. **三项直接收益（专为移动端冷启动调优）**：构建期直接产出字节码，免去客户端首次解析与编译（TTI 显著提速）；不需要加载 JIT 编译器，安装包和运行时内存占用（RSS）大幅降低；配合针对移动端优化的 Hades 并发垃圾回收器减少动画掉帧。
2. **用长跑重算性能换启动速度**：正因为刻意去掉了 JIT，如果要在 RN 里跑几秒钟的纯 JS 密码学、音视频数学运算，速度会弱于带 JIT 的 V8——这类重计算应该下沉写成 C++ JSI 原生模块或放到原生侧跑。
3. **最新演进（Hermes V1）**：RN **0.82** 开始灰度、**0.84（2026-02）** 起正式全量默认开启 **Hermes V1**（编译器与虚拟机升级，官方测试低端安卓 TTI 与包加载再提速数个百分点）。

**考场口述**：

「Hermes 是 Meta 专门为 React Native 打造的轻量 JS 引擎。与 V8 或 JSC 在手机运行时现解析 JS 并带 JIT 编译不同，Hermes 在**构建阶段就把 JS 提前编译成 `.hbc` 字节码**，App 启动时直接通过内存映射执行字节码，同时刻意砍掉了庞大的 JIT 编译器，换来**冷启动速度更快（TTI 降低）、内存占用更小和安装包体积更轻**。代价是纯 JS 密集长计算不如带 JIT 的引擎，但移动 App 主要是 UI 胶水逻辑，非常契合。Hermes 从 0.70 起成为默认引擎，**0.84 起已经默认升级为性能更好的 Hermes V1**。」

## 渲染与样式

### 5.RN 的样式和 CSS 有什么区别？

**记忆锚点**：**JS 对象驼峰写法，只有 Flexbox（且默认主轴是 `column` 竖排！）；无单位按 dp 算、无选择器、无继承层叠（`Text` 套 `Text` 除外）**。

**痛点与直觉**：

刚从 Web 转 RN 写页面时十个人里有九个第一天会懵：写了一个 `flex: 1` 加两个 `<View>`，怎么上下排着而不是横着排？写了 `border: '1px solid #ccc'` 怎么直接红屏报错？因为 RN 底层根本不是浏览器渲染引擎，没有 HTML/CSS 解析器，所有样式都要转交给原生控件的属性字典——只挑了最实用的 **Flexbox 子集** 并把单位统一抽象成密度无关像素 **dp**。

**核心机制**：

```
Web CSS                              React Native StyleSheet
  display: block/inline/grid/flex      只有 flex（默认！）和 none
  flexDirection 默认: row (横排)       flexDirection 默认: column (竖排！)
  单位: px / rem / vw / %              纯数字 = dp (密度无关像素)，或字符串百分比 '50%'
  级联继承: 父级 color/font 子全继承   不继承！（只有 <Text> 嵌套 <Text> 例外继承文字样式）
```

1. **记住三大反直觉默认行为**：① 主轴默认竖向 `column`；② 宽高字体全写无单位数字代表 `dp`（`1px` 细线要用 `StyleSheet.hairlineWidth` 获取物理一像素宽度）；③ `<View>` 上设的 `color` 和 `fontSize` **传不到里面的 `<Text>`**，文字样式必须老实写在 `<Text>` 身上。
2. **没有 `class`、伪类、媒体查询和简写**：不能写 `margin: '10px 20px'`，要写 `marginVertical` / `marginHorizontal`；没有 `:hover` 和 `@media`，响应式靠 `useWindowDimensions()` hook 动态算断点样式。
3. **`StyleSheet.create` 的工程价值**：写完的样式表会经过校验（编译或运行期抓错属性）并缓存引用稳定，避免每次渲染在内联 `style={{ ... }}` 重复新建对象引起子组件无效更新（社区也常配 NativeWind 转译 Tailwind 类名）。

**考场口述**：

「RN 用 JS 对象配合 `StyleSheet.create` 写样式，底层交给原生视图，和 Web CSS 有四点核心差异：第一，**布局只支持 Flexbox 子集**（不支持 Grid 或 `inline`），而且**默认 `flexDirection` 是竖向 `column`**，和 Web 的 `row` 相反；第二，**没有单位**，纯数字代表与屏幕密度无关的 `dp`（写 1 物理像素线用 `StyleSheet.hairlineWidth`）；第三，**没有层叠继承和选择器**，父级 `<View>` 的字体颜色不会继承给子 `<Text>`，只有 `<Text>` 套 `<Text>` 才会继承；第四，**不支持 CSS 媒体查询和伪类**，响应式适配要用 `useWindowDimensions()` 动态计算。」

**面经**：

- 腾讯 · 微信基础部一面：React 转 RN 时的样式与两端适配问题。https://www.nowcoder.com/discuss/865669284599513088

### 6.RN 的布局是怎么算的？

**记忆锚点**：**靠 Meta 用 C++ 写的跨端引擎 Yoga 计算 Flexbox 坐标宽高，算完把结果框（frame）赋给 iOS `UIView` 和 Android `View`；文本换行宽度还要现场回原生端测量**。

**痛点与直觉**：

iOS 有 AutoLayout，Android 有 ConstraintLayout / LinearLayout，两套布局体系和坐标系语法完全不搭边。RN 为了写一套代码两边长出分毫不差的卡片位置，把布局计算抽成了完全跨平台、用 C++ 实现的 **Yoga 引擎**——不管 iOS 还是安卓，统统先在 Yoga 里用统一规则算好每个盒子的 `(x, y, width, height)`，最后只把算死的四个数字交给两边原生视图摆放位置。

**核心机制**：

```
JSX 视图树 ──► C++ Shadow Tree (Yoga Flexbox 引擎计算 x/y/w/h)
                     │ (遇到 <Text> 节点！)
                     ▼ (回原生端调 CoreText / StaticLayout 测量文字折行真实高度)
               算完确定坐标 Frame ──► 批量应用给 iOS UIView / Android View
```

1. **Yoga 只算一套精简 Flexbox，不算网页全文流**：这样保证了两端像素位置完全一致，也避免了两边各自套不同引擎产生细微偏移；在新架构（Fabric）中，Shadow Tree 直接常驻 C++ 与 Yoga 紧耦合，算完无需再折腾线程序列化。
2. **最贵的一环藏在 `<Text>` 文本测量**：`<View>` 算尺寸纯在 C++ 里算完毫秒出结果；一旦遇到不固定宽高的 `<Text>`，Yoga 必须调起 iOS（CoreText）或 Android（StaticLayout）原生字体排版 API 算清折行后占几行几像素，所以长列表里超长复杂富文本极其耗费布局时间。
3. **`onLayout` 异步测量闪烁与 Fabric 同步破局**：旧架构里 `onLayout` 拿尺寸要在画完之后才回调给 JS，你根据尺寸再去 `setState` 挪气泡必然晚一帧闪烁；Fabric 新架构允许在提交前**同步读取布局信息**，把测尺寸闪烁消除了。

**考场口述**：

「RN 使用 C++ 编写的跨平台布局引擎 **Yoga** 来计算页面中所有元素的布局。它实现了 Flexbox 子集，把 JSX 树映射成 Shadow Tree 并计算出每个节点精确的 `(x, y, width, height)`，然后再把最终的 frame 坐标批量下发设置到 iOS 和 Android 的原生视图上，从而保证双端布局一致。布局里性能开销最大的是**动态 `<Text>` 测量**，因为文字折行依赖调各自系统的原生排版引擎。另外在旧架构里通过 `onLayout` 拿尺寸是异步的、容易闪一帧，而新架构 Fabric 直接在 C++ 层支持同步布局测量，缓解了闪烁。」

## 列表

### 7.🌟ScrollView、FlatList、FlashList 有什么区别？

**记忆锚点**：**`ScrollView` 全量傻挂（只适合十几项短页面）；`FlatList` 按窗口划区卸载重建（常规列表）；`FlashList` 像原生 `RecyclerView` 那样复用同一个 cell 节点改数据（超长高刷列表王牌）**。

**痛点与直觉**：

往 `<ScrollView>` 里循环渲染 5000 条商品卡片，RN 二话不说在后台同时造出 5000 个原生 `UIView`/`TextView` 节点——App 直接爆内存闪退。于是官方给了 **`FlatList`**：只渲染当前屏幕上下几屏窗口内的节点，滚出窗口外就销毁，滚进来就新建；但滑快了「销毁+新建原生视图」依然卡顿掉帧，于是 Shopify 做出 **`FlashList`**：屏幕里永远只养活那 12 个原生框子，滑走时把顶上的旧框子直接拖到底部换个新数据内容接着显示（细胞复用，零创建销毁开销）！

**核心机制**：

```
ScrollView ：[1][2][3] ... [10000]  ──► 一启动全量造出 10000 个原生节点，内存直接爆炸！
FlatList   ：    [销毁] │ [视口+上下windowSize] │ [销毁]   ──► 省内存，但狂滑时不断拆旧建新易白屏
FlashList  ：    └────► 复用移出的 View 实例，换掉绑定数据搬到底部 ────► 恒定少量节点 + 零重建！
```

1. **`ScrollView` 仅限确定数量很少的页面**：比如个人设置页、详情页整页滚动（几十个元素封顶），不要拿它套长列表。
2. **`FlatList` 基于 `VirtualizedList` 做虚拟窗口**：滚动出屏幕外的区域会缩成空白占位防止内存随数据增长；缺点是快滑时销毁又重建原生节点容易短暂白屏，需要靠下文几个核心属性调优。
3. **`FlashList` 靠原生回收池做视图复用**：它复用已经挂好的原生细胞只刷数据，在复杂卡片和超长列表上 FPS 碾压 `FlatList`；唯一使用约束是 **item 内部最好别在顶层挂无法随 props 刷新的内部独立 `useState`**（细胞复用给下一条数据时状态会串！），并要按类型设置 `getItemType` 与合理的 `estimatedItemSize`。

**考场口述**：

「这三个列表组件本质是渲染策略和内存开销的三代演进。**`ScrollView`** 会一次性把所有子节点全部渲染挂载成原生视图，只适合内容少、固定长度的页面，数据一多内存直接爆炸。**`FlatList`** 在此之上加了窗口虚拟化，只渲染可视区附近 `windowSize` 范围内的元素，滑出范围就卸载省内存，但快速滑动时频繁销毁和重建原生视图还是容易出现白屏掉帧。**`FlashList`**（Shopify 开源）则进一步对齐原生的 `RecyclerView` / `UICollectionView`，不再销毁重建视图，而是把滑出视口的 cell 放进回收池直接修改数据复用，复杂度恒定且帧率最高，不过要注意避免在复用 item 内部保存没随 id 重置的局部 state。」

### 8.🌟FlatList 有哪些关键属性？

**记忆锚点**：**必配双柱：`keyExtractor`（稳定唯一 key）+ `getItemLayout`（固定行高零测量直接秒定位）；调优三参数：`windowSize`、`initialNumToRender`、`maxToRenderPerBatch`；防抖触底：`onEndReached` 加锁**。

**痛点与直觉**：

很多人用了 `FlatList` 还是抱怨滑起来卡、调 `scrollToIndex(50)` 报错跳不准、一到底部发了三次下一页接口。全是因为直接裸用默认值！`FlatList` 默认把上下共 **21 屏**（`windowSize=21`）都挂在树上，而且不知道每一行有多高，必须等一个个异步测量完才算得清位置。

**核心机制**：

```tsx
<FlatList
  data={items}
  keyExtractor={(item) => item.id} // 1. 绝不用 index，防增删错位重渲染
  getItemLayout={(_, index) => ({  // 2. 固定高度必配！跳过测量，scrollToIndex 秒直达
    length: ITEM_H, offset: ITEM_H * index, index,
  })}
  windowSize={7}                   // 3. 默认 21 屏太大，砍到 5~9 屏省 2/3 内存
  initialNumToRender={10}          // 4. 首屏只要刚刚够铺满屏幕数即可
  maxToRenderPerBatch={8}          // 5. 每批渲染控制量，防单帧计算超时
  removeClippedSubviews={true}     // Android 视口外视图卸载（iOS 慎用防闪烁）
/>
```

1. **性能与精度核心：`keyExtractor` + `getItemLayout` + `React.memo`**：item 组件一定要套 `memo`（别传内联函数进 `renderItem`），配合唯一 ID 的 `keyExtractor` 防重绘；只要行高固定或可算，立刻配好 `getItemLayout` 省掉所有行高动态测量。
2. **窗口裁剪三参数控制渲染帧预算**：`windowSize` 默认 21（当前屏 + 上下各 10 屏）对复杂列表太大，降到 `5–7` 能立刻救内存；`initialNumToRender` 控制首帧要画几个（注意这部分不会被轻易卸载）；`maxToRenderPerBatch` 和 `updateCellsBatchingPeriod` 控制每次滚动分片补绘的节奏。
3. **触底加载 `onEndReached` 必防并发重复触发**：滑动过程多次进入 `onEndReachedThreshold` 阈值会连发请求，务必配合 `isLoadingMore` ref 锁或状态拦截，并防止初始化空列表还没拿到数据时误触第一波。

**考场口述**：

「优化 `FlatList` 我优先盯住这几组关键属性：第一是稳定与零测量——用 **`keyExtractor`** 给每项提供唯一 id，绝不用 index；行高固定时务必配置 **`getItemLayout`**，跳过所有测量开销并让 `scrollToIndex` 秒级精准定位。第二是窗口与批次控制——默认的 **`windowSize={21}`**（上下各 10 屏）对重型卡片内存压力太大，一般下调到 5 到 7；同时调小 **`initialNumToRender`** 和 **`maxToRenderPerBatch`** 缩短单帧耗时，Android 上再开启 `removeClippedSubviews`。第三是 **`onEndReached`** 触底加载必须加锁防连续滑触发重复请求，item 子组件配合 `memo` 避免父列表一刷新全量重绘。」

### 9.长列表卡顿怎么排查？

**记忆锚点**：**先开性能面板切一刀：JS FPS 掉（计算/Diff/连环 `setState`）还是 UI FPS 掉（层级太深/未裁大图/半透明阴影），再按线治病**。

**痛点与直觉**：

列表滑起来掉帧，很多人蒙头改 `windowSize`，改完照样卡得像放 PPT。卡顿可能在两条完全不同的线程上：**JS 线程**卡在每次滑动都重跑整个列表项渲染、做日期正则格式化、或者疯狂 `console.log`；**原生 UI 线程**卡在卡片里塞了 20 层嵌套透明圆角阴影、或者往小头像格子直接喂一张 4MB 原始高清图去光栅化。不开表测，开药全错。

**核心机制**：

```
打开 RN Perf Monitor (摇一摇 -> Show Perf Monitor)：
  ├── JS FPS 骤降 ──► 排查：renderItem 没 memo、传了新箭头函数、滚动回调频繁 setState、调试留了 console.log
  └── UI FPS 骤降 ──► 排查：视图嵌套过深、没按尺寸裁图片直接塞大图、复杂 shadow/透明度离屏渲染、切换 FlashList
```

1. **第一步永远是二分归因（JS vs UI 线程）**：DevTools Perf Monitor 里 `JS` 框和 `UI` 框分别报帧率；另外一定要切到 **Release 生产构建**真机测！Debug 模式下带着 DevTools 通信和大量开发期校验，再快的列表也显得卡（尤其是没删掉的 `console.log` 在真机调试下极其杀帧率）。
2. **JS 线程掉帧治法**：`renderItem` 子组件加 `memo` 并稳住回调引用；减少列表项内联重计算，放到服务端或前置映射阶段做完；非紧急任务别堵在滚动期间跑。
3. **UI 线程掉帧与组件升级治法**：扁平化不必要的嵌套 `<View>`，图片严格按尺寸缩略加载、阴影尽量在 Android 用 `elevation` 或静态切图替代实时计算；列表行超千行复杂卡片直接从 `FlatList` 迁移到 **`FlashList`**。

**考场口述**：

「排查长列表卡顿第一步一定是**切到 Release 打包并在真机打开 Perf Monitor 区分掉的是 JS 帧率还是 UI 帧率**（Debug 模式和残留的 `console.log` 会严重干扰判断）。如果是 **JS FPS 掉**，重点查 `renderItem` 有没有包 `memo`、有没有传内联对象或箭头函数引发全量重绘、以及滚动事件里有没有高频 `setState` 或重计算；如果是 **UI FPS 掉**，重点查卡片视图层级是不是过深、列表小图有没有加载未经裁剪的超大原图、以及是否有大量半透明圆角和阴影引发原生端反复离屏渲染。对常规长列表先配齐 `getItemLayout` 和压低 `windowSize`，复杂海量列表直接升级到复用视图的 `FlashList`。」

**面经**：

- 字节 · 剪映二面：组织树节点卡顿，做过哪些性能优化。https://www.nowcoder.com/discuss/839496349576855552

## 性能

### 10.🌟RN 启动慢怎么优化？

**记忆锚点**：**沿时间轴切三段：原生挂载模块（新架构 TurboModules 懒加载）→ 引擎解析 JS（Hermes 预编字节码 + 拆包懒加载）→ 首屏首帧交互（砍同步阻塞，非首屏延后初始化）**。

**痛点与直觉**：

用户点下桌面的 App 图标到看见首页能点击，经过了「原生系统起进程 + 初始化模块 → 读并跑通 JS Bundle → 首屏组件算布局画界面」三大关口。旧版经常一启动就把几十个原生 SDK 全唤醒、再一口气执行 5MB 全站 JS Bundle（顺带把个人中心、设置页、客服 SDK 全在 `index.js` 顶层先运行一遍），白屏直接等上 3 秒。

**核心机制**：

```
点图标 ──[1. 原生启动]──► [2. JS 引擎加载执行]──► [3. 首屏 React 渲染上屏 (TTI)]
           │                      │                         │
   TurboModules 懒加载     Hermes AOT 字节码 (.hbc)   首屏只留必需模块，其余 import() 懒加载
   非必用原生 SDK 延后     开 RAM Bundles / 拆包      移除顶层同步读存储 / 首屏后用 rAF 延后埋点
```

1. **原生与引擎底座优化**：启用新架构 **TurboModules** 让非首屏原生模块用到再初始化（0.82+ 已内置）；务必确保生产包开启 **Hermes（0.84+ 为 Hermes V1）**，用打包机预编好的 `.hbc` 字节码免除手机端现场 parse JS。
2. **JS Bundle 体积与执行时机瘦身**：把庞大的非首屏二级页面、图表和重三方库通过路由按需 `import()`（或配置 Metro inline requires 延迟 `require`——直到真正打开那个组件时才执行那个模块顶层代码！）；千万别在 `App.tsx` 顶层同步读写大量旧本地存储或做加解密。
3. **分阶段打点度量（不盲调）**：把启动拆成「原生 `Application.onCreate` → `AppRegistry.runApplication` → 首屏核心列表 `onLayout`」几段打点监控，清楚耗时卡在原生初始化还是 JS 跑太久。

**考场口述**：

「优化 RN 启动慢我按启动链路拆成三段治理。第一段是**原生阶段**，依靠新架构 **TurboModules 的懒加载**避免冷启动把所有原生模块全部实例化，非首屏的三方 SDK 延迟初始化；第二段是 **JS 加载阶段**，开启 **Hermes** 预编译字节码省去手机端解析 JS 的时间（0.84 起默认已是 Hermes V1），同时开启 Metro 的 `inlineRequires` 和路由级懒加载，不在启动时把全部二级页面代码提前执行；第三段是**首屏渲染阶段**，剔除启动路径上的同步重计算或大存储读取，把埋点、预热等工作延后到首屏上屏之后执行，并用分阶段打点盯住 TTI。」

### 11.图片怎么优化？

**记忆锚点**：**绝不把 4000×3000 的原图塞进小头像框里硬解码（一张能吃 48MB 内存！）；按实际像素加 DPR 裁剪、上 WebP/AVIF、配固定尺寸防 CLS、列表缓存用专用库**。

**痛点与直觉**：

很多 RN 列表滑动着突然闪退（尤其在低端安卓机上），内存日志却显示 JS 堆才用了 30MB——罪魁祸首几乎全是图片！因为一张文件体积只有 500KB 的 4000×3000 高清 JPEG 图，一旦解码展开成 RGBA 位图躺进原生内存，占用的空间是 `4000 × 3000 × 4 字节 = 48MB`！一个信息流加载 15 张没裁剪的原图，原生图形内存瞬间吃掉 700MB 直接被系统强杀。

**核心机制**：

```
图片体积坑：磁盘压缩 500KB JPEG (4000×3000) ──解码成 RGBA 位图──► 狂吃 48MB 原生内存！
优化四连击：
  1. CDN 按需裁剪 + 格式压缩：URL 带上 ?w=200&h=200&dpr=2&format=webp（缩到所需像素的精确大小！）
  2. 写死宽高占位 + 匹配 resizeMode：避免图片加载前后撑开高度引起列表抖动
  3. 列表缓存增强：原生 Image 缓存策略较弱，高频头像/瀑布流常用 expo-image (基于 SDWebImage/Glide)
  4. 小图标矢量雪碧：纯色小图标别全切 2x/3x PNG，统一用字体图标或 react-native-svg
```

1. **按容器实际显示大小 × 设备像素比（`PixelRatio.get()`）从 CDN 拉图**：一个 `60×60` dp 的头像在 3 倍屏上拉 `180×180` 像素就够到顶了，切忌直接把用户上传的几千万像素原图链接扔进列表 `<Image>`。
2. **用 `expo-image` 等底层接入原生缓存库的组件替代简陋缓存**：原生 `<Image>` 在 Android 磁盘缓存管理、GIF 内存控制和列表复用闪烁上偏弱，现代工程普遍换用封装了 iOS `SDWebImage` 和 Android `Glide` 的 `expo-image`（也支持模糊占位图 BlurHash 与预加载 `Image.prefetch`）。
3. **预设宽高 + 下采样**：图片在列表里一定提前给足明确宽高防止布局跳跃，必要时利用底层下采样避免解码中间大图内存峰值。

**考场口述**：

「RN 图片优化最核心的问题是**防止解码大图撑爆原生内存造成 OOM**——文件体积只有几百 KB 的 4K 高清图解码成 RGBA 位图后能占几十 MB 内存。所以首要措施是**按显示尺寸与 `PixelRatio` 从 CDN 拉取精确裁剪的 WebP/AVIF 图**，绝不让小框直接加载高清原图；其次是在渲染端给图片**写死宽高尺寸**防止列表布局抖动，小图标统一走 `react-native-svg` 或字体图标；最后是缓存控制，原生 `Image` 在长列表闪烁和磁盘缓存控制上比较弱，工程上一般直接用基于原生 SDWebImage/Glide 的 `expo-image` 并配合预加载与模糊占位图。」

### 12.怎么和原生通信？

**记忆锚点**：**RN 自身靠「TurboModules + JSI（C++ 直接互调）」或「原生事件发射器」和原生通信；别把它和 WebView 里 H5 用的 `JSBridge` 搞混**。

**痛点与直觉**：

面试时被问「RN 怎么和原生通信」，不少同学张嘴就背 H5 里的「拦截 `iframe` URL Scheme 或挂载 `window.postMessage` 叫 JSBridge」——面试官眉头当场就皱了！H5 跑在浏览器容器 WebView 里没有原生底层权限才需要那些 Hack；RN 本身就是原生应用直接嵌入了 JS 引擎，两者本来就在**同一个进程里直接对话**。

**核心机制**：

```
1. JS 主动调原生（新架构主流）：TurboModuleRegistry.get('MyMod') ──► 走 JSI 同步/Promise 调用 C++ / OC / Kotlin
2. 原生主动通知 JS（事件广播）：原生发 EventEmitter ──► JS 监听回调（适合蓝牙包、进度条等推送）
3. 极速高频数据流（免桥直通）：手写 C++ JSI HostObject（如 MMKV、Skia 绘图）
⚠️ 划清边界：JSBridge (URL Scheme / evaluateJavascript / MessageHandler) 是 WebView 里 H5 才用的概念！
```

1. **两条正向 + 反向通路**：JS 调原生靠 Codegen 生成强类型声明的 **TurboModules**（支持同步返回值、也支持返回 Promise）；原生主动向 JS 推事件靠模块内置的事件发射器（新架构支持强类型事件回调）或全局 `DeviceEventEmitter`。
2. **自定义原生 UI 组件（Fabric Component）怎么通信**：JS 传给原生控件的属性靠 Props 同步下发，原生控件（比如视频播放器进度、地图拖动）往回发通过直接事件回调（`onProgress`）回传给 JS。
3. **什么时候下沉到纯 C++ JSI**：写高频同步读取本地 KV 存储（MMKV）、加密库、游戏/音视频引擎时，直接用 C++ 写一个跨 iOS/Android 共享的 JSI `HostObject`，连 OC 和 Java 层封装都能绕开一跳。

**考场口述**：

「首先要先划清边界：**`JSBridge`（URL Scheme 拦截、`postMessage` 或注入全局对象）是 WebView 里 H5 和原生客户端通信的概念，RN 不是跑在 WebView 里的，两者在同一个 App 进程下运行**。RN 的原生通信现在走新架构：JS 调用原生使用 **TurboModules**，通过 Codegen 生成类型安全的接口直接走 **JSI** 进行同步或 Promise 异步调用，彻底摆脱了旧版 `NativeModules` 过 JSON 桥的开销；反过来原生向 JS 主动推送消息（比如蓝牙状态、定位变化）则通过模块事件发射器监听回调；对于特别高频的共享能力，还可以直接用 C++ 编写 JSI `HostObject` 跨双端复用。」

**面经**：

- 字节 · 前端一面（75 分钟）：追问跨端通信与 `JSBridge` 概念辨析。https://www.nowcoder.com/discuss/799382455135293440

### 13.热更新能做什么，不能做什么？

**记忆锚点**：**能换掉的是打进包里的「JS Bundle 和静态图片资源」；动了半行原生 Objective-C/Kotlin 代码、加了新原生库或改了权限清单就必须走应用商店发版**。

**痛点与直觉**：

App 刚提交苹果审核上线两小时，突然发现结算页有个金额算错一分钱的低级 JS bug！重新走苹果/各大安卓应用市场审核发版动辄等一两天，线上已经损失一万单。**热更新（OTA）** 把 JS Bundle 放在 CDN 上，App 打开悄悄核对版本拉新包下来下次启动生效——但千万别以为它能「免发版加个新的蓝牙刷卡原生模块」，JS 找不到原生底座当场崩溃！

**核心机制**：

```
热更新能改的：JS 业务代码、样式、JS 纯逻辑 bug、随 Bundle 打包的图片/文案
热更新绝不能改：新增/修改原生模块 (iOS/Android 代码)、原生第三方 SDK、Info.plist / AndroidManifest 权限

版本兼容生死线：Native Binary Version (如 2.1.0)  ◄──严格绑定──►  JS Bundle 范围
  （老版本的 2.0.0 壳子千万不能拉走依赖 2.1.0 新原生模块的 JS Bundle，否则当场闪退！）
```

1. **生态变更现状（CodePush 停服之后）**：微软 App Center 旗下的免费 **CodePush 服务已于 2024–2025 年间下线停服**；现在工程落地主要是 **Expo Updates（EAS Update / 自建更新协议后端）**，或采用开源自托管的 CodePush 兼容服务端。
2. **「版本强绑定」与「启动失败自动回滚」两条保命铁律**：下发更新必须校验当前原生 App 版本号匹配，防止老原生壳跑新代码调用不存在原生方法直接闪退；新包启动若在几秒内连续崩溃两次，启动器必须自动回滚指回上一个已验证健康的本地备份包。
3. **苹果商店合规红线**：App Store 审核条款允许用热更新做 bug 修复和微调，但**严禁通过远程下发 JS 彻底改变 App 核心功能、上线后才弹出隐藏的支付或违法模块**（属于绕过审核，随时被下架封号）。

**考场口述**：

「RN 热更新本质上是**远程替换 App 里的 JS Bundle 和关联静态资源**，不用重新打包二进制上架就能修复 JS 层 bug 或微调页面。但它的边界非常死：**只能改 JS 层，只要涉及新增或改动原生 C++/Swift/Kotlin 代码、更换原生 SDK、或者修改应用权限配置，就必须发版走商店审核**。工程落地要注意三点：第一，随着微软 App Center CodePush 停服，现在主要用 **Expo Updates** 或自建热更新服务；第二，热更新必须**严格匹配原生版本号**并配**崩溃自动回滚**和服务端一键熔断开关；第三，苹果 App Store 严禁利用热更新大幅改变应用核心功能规避审核。」

## 工程实践

### 14.导航方案怎么选？

**记忆锚点**：**常规跨端生态最稳选 `React Navigation`（JS 驱动极度灵活）；对百万级复杂页面转场动画跟手性要求苛刻且原生重度定制选 `React Native Navigation`；新项目走 Expo 生态用基于文件的 `Expo Router`**。

**痛点与直觉**：

RN 本身没有内置像 Web 那样的浏览器历史记录栈（`react-router` 不管用）。选路由库其实是在「**纯 JS 栈灵活好调试**」和「**底层直接调用系统原生控制器转场**」之间做权衡——以前纯 JS 写的滑入动画经常掉帧，现在 `React Navigation` 配合 `react-native-screens` 已经把大部分界面栈映射成了原生 `UIViewController` / `Fragment`。

**核心机制**：

```
React Navigation (@react-navigation/native-stack)
  └── 社区事实标准，配合 react-native-screens + Reanimated 在底层直接驱动原生视图栈转场！
Expo Router
  └── 构建在 React Navigation 之上，类似 Next.js App Router 的文件目录即路由 + 深度链接 (Deep Link) 自动生成
React Native Navigation (Wix)
  └── 纯原生驱动多 Root 栈（性能上限极高，但原生桥接配置复杂、升级生态兼容性较重）
```

1. **用 `React Navigation` 必选 `native-stack`，别再用老 JS `stack`**：老 `@react-navigation/stack` 全靠 JS 模拟手势滑入效果易掉帧；现代用的 `@react-navigation/native-stack` 底层通过 `react-native-screens` 直接调原生 `UINavigationController` / `Fragment`，既享受原生转场丝滑度，又保留全套 JS 导航 API。
2. **新开 Expo 工程直接上 `Expo Router`**：用文件系统自动映射路由，对外部 URL Deep Link（推送/微信点开直接进某详情页）和 Web 同构支持极其顺滑。
3. **混合 App 的路由权在原生手里**：如果是现有庞大原生 App 嵌入几个 RN 页（Brownfield），不要在 RN 里再叠一套复杂的跨页顶栏路由栈，每跳一个原生页或 RN 页统一交给原生中心路由跳转（见下节）。

**考场口述**：

「RN 导航方案主要分三类。绝大部分项目首选社区标准的 **`React Navigation`**，搭配 `native-stack`（底层靠 `react-native-screens` 调用原生导航控制器）既保证了转场动画跑在原生端流畅跟手，又拥有最好的社区兼容性；如果团队用 Expo 体系并想对齐 Next.js 文件目录路由和自动化 Deep Linking，就选构建在其上的 **`Expo Router`**；只有在大型重度原生定制 App 里需要多套独立原生根栈管理，才考虑配置更重的 **`React Native Navigation`**。」

### 15.RN 和原生混合开发怎么做？

**记忆锚点**：**原生容器里嵌一块 `ReactRootView` 跑 RN 页（Brownfield）；多页共享同一个 `ReactInstance` 避免每次重新起引擎，原生与 RN 之间按统一路由协议跳页、只靠原生管大栈**。

**痛点与直觉**：

大厂现有千万日活的原生 iOS/Android App 不可能推倒重写成纯 RN，更多是把首页频道、活动页或某个高频变动业务线用 RN 嵌进去（即 **Brownfield 棕地开发**）。最容易踩崩的坑是：每次跳去一个 RN 页面都重新新建一个 JS 引擎和完整桥接环境，结果打开页面慢 1 秒、连续点开 5 个 RN 页内存直接吃掉 500MB 崩掉，或者从 RN 页滑返回时原生导航手势直接打架卡死。

**核心机制**：

```
原生主 App（唯一原生导航大管家）
  ├── 原生页 A ──(原生路由 jump('/rn/detail?id=1'))──► 原生容器 VC/Activity
  │                                                         └── 挂载共享池里的 ReactRootView / Fabric Surface
  │                                                             传入 initialProperties: { id: 1 }
  └── 预热引擎：App 启动闲时提前初始化单个共享 ReactHost，跳页秒开！
```

1. **多页共享同一个 Runtime / `ReactHost`，绝不每页起一个引擎**：在 App 全局维护一个预加载并复用好的 RN 运行时实例（在闲时预先挂载初始化好公共基础包），每次新开页面只轻量化生成一个挂载对应根组件的 `RootView` / Surface 贴进去即可，大幅压低首开延迟与内存。
2. **拆包（基础包 + 业务包）实现秒加载**：把 `react`、`react-native`、通用 UI 库打成随包或公共基础 Bundle 在启动时先加载跑完；各业务频道只打自己的增量业务 Bundle，进哪个频道只按需读取几百 KB 业务代码运行。
3. **只留一套统一的原生导航栈**：从 RN 页跳另一个 RN 页如果允许直接和原生页交叉混跳（原生 → RN → 原生 → RN），千万别让 RN 自己管返回栈！所有页面跳转统一通过原生路由模块跳原生容器页，系统侧滑返回才不会彻底错乱。

**考场口述**：

「在存量原生 App 中嵌入 RN 页面（Brownfield 混合开发）有四个关键工程实践：第一是**共享与预热单一引擎**，App 启动闲时先初始化好一个全局共享的 RN Runtime，进入具体页面时只创建挂载根视图（如 `ReactRootView` / Fabric Surface），传入 `initialProperties` 参数，避免每次进页都重启引擎浪费时间和内存；第二是**拆分成公共基础包和业务分包**，基础库预加载，业务代码按需加载；第三是**收敛到唯一原生导航栈**，混合交叉跳转一律经由原生路由包装容器页切换，防止侧滑返回栈打架；第四是**原生侧与 RN 侧依赖版本号强对齐校验**。」

**面经**：

- 腾讯 · 微信基础部一面：追问简历里的 RN 混合开发、两端适配与拆包打包。https://www.nowcoder.com/discuss/865669284599513088

### 16.0.82 之后旧架构还能用吗？

**记忆锚点**：**不能！RN 0.82（2025-10）起成为「纯新架构」时代，即使配置 `newArchEnabled=false` 也会被彻底忽略；0.84 起更默认启用了 Hermes V1 并持续清理旧架构代码**。

**痛点与直觉**：

不少前年写就的八股面经还在教人背「RN 新架构还在灰度测试，遇到不兼容三方库把 `newArchEnabled=false` 关掉就行了」。如果在 2026 年面试里还这么背，直接露怯过时！官方在 0.76 把新架构设为默认，而从 **2025 年 10 月的 RN 0.82** 起直接把开关焊死：强制只跑新架构，你再把配置设成 false 也完全不起作用。

**核心机制**：

```
版本时间轴：
  ├── 0.76 (2024-10)：New Architecture 正式就绪并成为默认（仍可通过 flag 退回旧架构）
  ├── 0.81：最后一个允许切回 Legacy Architecture 的过渡收口版本
  ├── 0.82 (2025-10)：New Architecture Only！关闭开关无效，后续持续删除旧 Bridge 源码减包体积
  └── 0.84 (2026-02)：默认升级 Hermes V1 + iOS 预编译二进制，彻底迈入纯新架构时代
```

1. **三方库未适配怎么迁移（实操路线）**：如果要从老版本往 0.82+ 升，官方建议**先升到 0.81 停一站**——0.81 是最后一个带旧架构兼容告警、又能手动开关比对的版本；先把项目里用 `NativeModules` / 老 `UIManager` 的三方库换成支持 TurboModules / Fabric 的版本或写兼容层，跑通后再跨到 0.82+。
2. **老组件硬不兼容时的三条出路**：去官方目录查作者新版、用社区活跃平替库（如换 `expo-image` / `react-native-mmkv`），或者自己用原生补写几行 TurboModule/Fabric Wrapper 并通过 `patch-package` 临时托底。
3. **面试一句话收尾拉高格局**：清楚标出 **0.76 默认 → 0.81 最后旧架构门控 → 0.82 纯新架构 → 0.84 默认 Hermes V1**，证明你在跟进官方最新演进而不是背几年前的过时八股。

**考场口述**：

「不能，这是一道很明确的时效分界题。RN 在 0.76 时把新架构设为默认但当时还允许开关退回；而从 **2025 年 10 月的 RN 0.82 起，官方进入『纯新架构』时代**，即便强行在 Android/iOS 配置 `newArchEnabled=false` 也会被直接忽略，同时逐步删除旧 Bridge 代码来给应用瘦身，**0.84 又进一步把 Hermes V1 设为默认**。所以老项目迁移现在要先升到 0.81 完成三方库的新架构（TurboModules / Fabric）适配，确认跑通后再平滑升入 0.82+。」

## 面经汇总索引

| 公司 / 轮次 | 原题 | 对应节 |
| --- | --- | --- |
| 腾讯 · 微信基础部一面 | React 转 RN 的两端适配、样式、打包与混合开发 | 1、5、15 |
| 字节 · 剪映二面 | 组织树节点卡顿与长列表性能优化 | 9 |
| 字节 · 一面（75 分钟） | JSBridge 概念与跨端通信区别 | 12 |
| 字节 · 一面（2025-10-09） | RN 开发实际踩过的「坑」 | 1、2、9 |

来源：腾讯微信基础部一面 https://www.nowcoder.com/discuss/865669284599513088 ；剪映二面 https://www.nowcoder.com/discuss/839496349576855552 ；字节 75 分钟 https://www.nowcoder.com/discuss/799382455135293440 ；字节一面 2025-10-09 https://www.kuazhi.com/post/716286102.html

## 依据

- 新架构正式就绪（0.76）：https://reactnative.dev/blog/2024/10/23/the-new-architecture-is-here
- RN 0.82 纯新架构版本发布说明（2025-10）：https://reactnative.dev/blog/2025/10/08/react-native-0.82
- RN 0.84 默认 Hermes V1 发布说明（2026-02）：https://reactnative.dev/blog/2026/02/11/react-native-0.84

## 这一篇没写的东西

- **Expo 完整云构建与工具链**：属于平台托管工程能力。
- **iOS / Android 原生语言与生命周期深挖**：在原生岗位考察，不作为 RN 篇重点。
- **Reanimated Worklets 与 Skia 具体 API**：属于专题动画库扩展。
