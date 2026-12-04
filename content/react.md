# React

对标 Spring 的是组件与更新模型。工程化拆到另一篇，Vue 的高频对比并进开篇两节，不单开 Vue 篇。

每一节按四步法编排：**记忆锚点**（一句口诀）→ **痛点与直觉**（为什么这么设计 + 生活类比）→ **核心机制**（空间图 + 3 个核心组块）→ **考场口述**（30 秒第一人称串词）。

## 框架选型

### 1.🌟Vue 和 React 的区别？

**记忆锚点**：**Vue 是「精准依赖追踪 + 编译优化」（自动知道改了谁）；React 是「不可变快照 + 重新跑函数再算差异」（配合 Fiber 调度与 React Compiler 自动记忆）**。

**痛点与直觉**：

数据一变，页面总得知道「哪块 DOM 要跟着重画」。Vue 的路子像给每个字段装了**感应门铃**：模板里用到哪个属性就往它身上挂监听器，改 `user.name` 时只通知用到 `name` 的那几个组件；React 的路子像**拍整页新照片比对旧照片**：调用 `setState` 后从头重新跑一遍组件函数算出新虚拟 DOM 树，再跟上一棵树做 Diff。各有代价：Vue 编译优化多、写起来省心；React 数据流单向透明、JS 表达力完全自由。

**核心机制**：

```
Vue 3   ：数据 Proxy 精确收集依赖 (track/trigger) + 模板静态提升/PatchFlags ──► 细粒度更新
React 19：显式 setState ──► 重新执行函数生成新树 ──► Fiber 可中断调度 + Diff
          └── 手动优化 memo/useMemo（React Compiler 1.0 起可在编译期自动记忆化）
```

1. **响应式追踪 vs 函数式重渲染**：Vue 2 用 `defineProperty`（新增属性与数组下标改不动、初始化深递归重），Vue 3 换 `Proxy` 惰性代理彻底补齐；React 坚持「不可变数据 + 重跑 render」，状态来源和副作用极其可预测，不会出现「不知道谁暗中改了对象」的追踪困难。
2. **模板编译优化 vs 并发调度与编译器**：Vue 把模板指令的静态节点提升、动态属性打补丁标记（PatchFlags），把大量 Diff 压在编译期；React 则靠 Fiber 链表做可中断并发渲染，并且从 **React Compiler 1.0（2025-10）** 开始通过编译期数据流分析自动做 memoize，弥补手写 `memo` 的心智负担。
3. **生态与复用**：Vue 官方钦定 SFC + Composition API + Pinia 套件齐整；React 用纯 JSX 写视图、Hooks 复用逻辑，状态与路由交给社区自由组合。

**考场口述**：

「Vue 和 React 最大的差异在于**更新定位机制与模板路线**。Vue 是响应式驱动加模板编译优化：Vue 3 用 `Proxy` 精确追踪每个属性被谁依赖（解决了 Vue 2 `defineProperty` 检测不到新增属性、数组下标且深层递归的问题），配合编译期静态提升和 PatchFlags，更新粒度很细。React 是显式 `setState` 触发函数重新执行，靠不可变数据、Fiber 可中断调度和同层 Diff 算最小变更，数据流非常可预测，传统需要手写 `memo`/`useMemo` 兜底，但 **React Compiler 1.0** 发布后已经能在编译期自动完成记忆化优化。写法上 Vue 用 SFC 指令上手快，React 用纯 JSX 更灵活。」

**面经**：

- 27 届前端高频汇总：Vue 2 与 Vue 3 响应式几乎每场框架首问必问。https://www.nowcoder.com/discuss/889546972099584000
- 字节 · 一面（2025-10-09）：Vue 与 React 的区别；Vue 双向绑定原理。https://www.kuazhi.com/post/716286102.html

### 2.Vue 的双向绑定原理是什么？

**记忆锚点**：**`v-model` 只是「向下传值 + 向上发事件」的语法糖；背后真正撑腰的是 `Proxy` 拦截读（收集依赖 `track`）和写（触发更新 `trigger`）**。

**痛点与直觉**：

表单里改一个输入框文字，既希望页面上预览文案实时变，又希望把最新字写回脚本变量，如果每个 `<input>` 都手写 `value={x}` 加 `onChange={e => setX(e.target.value)}` 会写到手酸。`v-model` 只是一层省事的折叠包装纸，拆开还是单向数据流；而它之所以改完变量还能自动刷新视图，全靠底层响应式把「谁在渲染时读过这个字段」记在小本本上。

**核心机制**：

```
v-model 拆解：
  原生 <input v-model="text">    ──► :value="text" + @input="text = $event.target.value"
  自定义组件 <MyComp v-model="x"> ──► :modelValue="x" + @update:modelValue="x = $event"

响应式引擎（Vue 3 Proxy）：
  读 state.count ──► get 拦截器执行 track()   ──► 把当前活跃 effect 记进 WeakMap[target][key]
  改 state.count ──► set 拦截器执行 trigger() ──► 取出对应 Set<effect> 调度重渲染
```

1. **双向绑定不破坏单向数据流本质**：子组件不能直接改父组件传进来的 props，只能发 `@update:modelValue` 通知父组件去改源头状态（Vue 3.4+ 的 `defineModel()` 宏也是编成这一套）。
2. **Vue 2 vs Vue 3 拦截机制代差**：Vue 2 启动时递归用 `Object.defineProperty` 劫持每个已有属性（所以后来加新键要 `$set`、改 `arr[0]` 侦测不到）；Vue 3 改用 `Proxy` 代理整个对象，天然拦截新增/删除/`in`/数组下标，并且嵌套子对象只在真正访问到那一层时才懒代理，初始化更快。
3. **三层桶结构存依赖**：`WeakMap<target, Map<key, Set<ReactiveEffect>>>`——对象销毁时 `WeakMap` 自动跟着 GC 释放，不会内存泄漏。

**考场口述**：

「Vue 的双向绑定要拆成**语法糖**和**响应式**两层来答。表层的 `v-model` 只是语法糖：在原生表单上展开为绑定 `value` 和监听 `input` 事件，在自定义组件上默认展开为 `:modelValue` 加 `@update:modelValue`，底层依然遵守单向数据流。真正驱动视图自动更新的是响应式系统：Vue 2 用 `Object.defineProperty` 递归劫持属性的 getter/setter（所以检测不到属性增删和数组下标赋值）；Vue 3 改用 **`Proxy` 惰性代理整个对象**，读取时在 `track` 中把当前副作用收进 `WeakMap -> Map -> Set` 依赖桶，修改时由 `trigger` 派发更新，解决了 Vue 2 的三大盲区。」

**面经**：

- 字节 · 一面（2025-10-09）：Vue 双向绑定原理。https://www.kuazhi.com/post/716286102.html

## 组件与渲染

### 3.🌟函数组件和类组件有什么区别？

**记忆锚点**：**类组件是「长在同一个 `this` 实例上的状态」（拿到的永远是最新 `this.props`）；函数组件是「每次渲染拍一张独立闭包快照」（定时器抓的是那一帧）**。

**痛点与直觉**：

写类组件时你感觉在操作一个长期活着的实体对象 `this`：3 秒后弹窗弹出来读 `this.state.count`，读到的是这 3 秒期间被别人改过的最新值；写函数组件时，每次刷新其实是把组件函数从头再调一遍——**每一次渲染都有自己那一轮专属的变量拷贝（闭包）**，3 秒前的 `setTimeout` 死死攥着 3 秒前那张照片里的 `count`，怎么点都不变！理解了「实例 vs 渲染快照」，Hooks 所有特性瞬间通透。

**核心机制**：

```
类组件：唯一实例 ──► 属性挂在可变 this 上（异步回调里读 this.state 会读到最新值，容易串帧）
函数组件（Render 1, count=0）：生成闭包快照 { count: 0 } ──► setTimeout 抓死 0
函数组件（Render 2, count=1）：生成新闭包快照 { count: 1 } ──► 页面显示 1，旧定时仍打 0！
  破局：用 useRef（唯一跨渲染不变的可变盒子）存最新值，或用函数式更新 setCount(c => c + 1)
```

1. **捕获渲染值（Capture Value）是故意设计**：每次 render 的 props、state 和事件处理函数自成一帧稳定快照，不会在异步途中突然被别的渲染窜改了这一帧里的 `props`，并发渲染下才安全。
2. **实例与生命周期表达方式不同**：类组件把同一个逻辑（比如订阅与取消订阅）硬劈成 `componentDidMount` 和 `componentWillUnmount` 两半；函数组件没有 `this` 和实例（外部需要句柄要用 `ref` 配合 `useImperativeHandle`，React 19 起 `ref` 可直接当普通 prop 传，不必再套 `forwardRef`），副作用收拢在同一个 `useEffect` 里。
3. **逻辑复用彻底解放**：类组件复用逻辑靠高阶组件 HOC 或 Render Props（套成嵌套地狱）；函数组件用自定义 Hook 平铺直叙组合。

**考场口述**：

「函数组件和类组件最核心的差异在于**心智模型**：类组件面向实例，属性和状态都挂在同一个可变的 `this` 上，异步回调里读 `this.state` 读到的是最新值；而函数组件是『**每次渲染都是一次独立的函数调用**』，每次渲染都会形成自己的闭包快照，捕获当次的 props 和 state。比如在函数组件里连点三次触发 `setTimeout`，定时器捕获的还是创建那次渲染的旧值——解决闭包陈旧值可以用函数式更新 `setCount(c => c + 1)`，或者把最新值挂在 `useRef` 上。另外函数组件没有实例，靠 Hooks 复用逻辑比类组件的 HOC 更扁平直观。」

**面经**：

- 字节 · 剪映一面：`useState` 闭包陷阱，点 3 次 `count` 是多少、怎么改成延迟 1 秒拿到最新值。https://www.nowcoder.com/discuss/839496349576855552

### 4.🌟Fiber 是什么，解决什么问题？

**记忆锚点**：**旧版递归调用栈一口气跑到死（卡死主线程）；Fiber 把整棵树改成带 `child / sibling / return` 指针的链表，配合双缓冲树做到「算一半能停、高优能插队、算齐再一次性刷 DOM」**。

**痛点与直觉**：

React 15 及以前用的是递归遍历（Stack Reconciler）：一旦开始更新一棵几千个节点的巨型组件树，JS 调用栈深不见底，跑满 120ms 绝对中途停不下来！用户这期间在输入框打字、点按钮全冻结。React 16 花两年重写的 **Fiber**，本质是把不可打断的「JS 函数调用栈」手动搬成堆上的**链表任务节点**——干满 5 毫秒记下当前做到哪个节点，交出主线程去响应用户打字，闲了再顺着链表指针接上往下做。

**核心机制**：

```
Fiber 链表节点（既是静态组件结构，又是工作单元，还是状态存储地）：
  return  ──► 指向父 Fiber
  child   ──► 指向第一个子 Fiber
  sibling ──► 指向下一个兄弟 Fiber

双阶段 + 双缓冲：
  [current 树（屏幕正显示）]  ◄── alternate 指针 ──►  [workInProgress 树（后台算）]
  1. Render 阶段（Reconcile）：可中断、可重来、只算 Diff 标副作用标签（Flags）
  2. Commit 阶段（上屏）：不可中断！一口气改 DOM + 跑 Layout/Effects + 切换 root.current 指针
```

1. **三指针遍历口诀（DFS 先子后兄再回父）**：从根节点出发，有 `child` 先下钻并一路执行「递（`beginWork`）」；走到底没子了完成「归（`completeWork`）」，有 `sibling` 横向切去兄弟；兄弟也完了沿 `return` 退回父级。任意时刻停下来只用记住一个指针 `workInProgress`。
2. **为什么 Render 能断、Commit 绝不能断**：Render 阶段纯粹在内存里构建新链表和计算 Diff 标记，不碰真实 DOM，高优先级输入一进来直接半途扔掉重来也不影响用户界面；Commit 阶段要真改 DOM、跑副作用，切一半停住屏幕就会一半新一半旧撕裂。
3. **`alternate` 双缓冲防止屏幕闪出半成品**：屏幕上永远只挂着完整的 `current` 树；所有更新全在影子树 `workInProgress` 上悄悄算完，Commit 最后只需把 `FiberRootNode.current` 一指针切换过去即可。

**考场口述**：

「Fiber 是 React 16 重写的底层协调架构，专门解决旧版递归渲染不可中断、大组件树更新卡死主线程导致掉帧的问题。它把每个组件节点变成一个自带 **`child`、`sibling`、`return` 指针的链表工作单元**，通过深度优先遍历手动模拟调用栈，做到算到一半可以随时暂停、把主线程还给高优先级用户输入。整体分为两阶段：**Render 阶段**在内存里的 `workInProgress` 影子树上算 Diff 并打标，**完全可中断**；等整棵新树算齐进入 **Commit 阶段**，必须**同步不可中断**地一次性把变更刷进真实 DOM 并切换 `current` 双缓冲指针。」

**面经**：

- 字节 · 一面：Reconciler 如何遍历 Fiber 树；DOM 树和 Fiber 树的区别；为什么用 MessageChannel；时间切片。https://www.nowcoder.com/discuss/868205678375010304
- 阿里 · 提前批一面：Fiber 上留哪些信息；父子节点怎么连。https://www.nowcoder.com/discuss/353158247416799232

### 5.🌟时间切片是怎么实现的？

**记忆锚点**：**每跑 5ms 就看表叫停（`shouldYield`），用无 4ms 延迟钳制的 `MessageChannel` 发宏任务交棒让出主线程，等下一波接着跑**。

**痛点与直觉**：

有了 Fiber 链表能停下来，还得有个调度员（Scheduler）决定「**干几毫秒必须歇**」以及「**歇完怎么立刻接着干**」。浏览器一帧 16.6ms，要留时间给布局绘制和用户点击。React 团队算了一笔账：每次让主线程跑 **5ms** 就停表查一眼 `shouldYield()`，把控制权交还浏览器处理输入和渲染，接着再给自己发一个 0ms 延迟宏任务接力往下算。

**核心机制**：

```
Scheduler 调度循环：
  执行 Fiber 单元 ──► 每做完 1 个检查 performance.now() >= deadline (5ms)?
                        ├── 否：继续做下一个 Fiber
                        └── 是：跳出循环 ──► port2.postMessage()（0ms 宏任务让出主线程！）
                                              └── 浏览器处理点击/渲染 ──► port1 回调接力恢复剩余树
```

1. **为什么不用 `setTimeout(fn, 0)`**：HTML 规范规定多层嵌套的 `setTimeout` 会有 **4ms 最小强制延迟**，每切一次白浪费 4ms，一秒少干几百片活；`MessageChannel` 同样进宏任务队列但没有 4ms 下限，做到几乎零延迟交接。
2. **为什么不用 `requestIdleCallback`**：一是 Safari 长期不支持或表现不一致；二是它的回调频率严重受限于帧末是否有剩余时间，页面忙起来可能每秒只触发二十几次、还切分不出稳定的 5ms 预算，React 干脆基于小顶堆优先级队列自研了 Scheduler。
3. **优先级调度（Lane 模型）插队**：不同更新按紧急程度分不同赛道（同步离散点击 > 连续滚动 > 普通网络回包 > Transition 过渡）；高优先级任务到来时可以抢占低优先级刚算一半的 Fiber，高优上屏后再回来重算被跳过的低优更新。

**考场口述**：

「时间切片是 React Scheduler 基于 Fiber 可中断能力实现的调度策略。工作循环每完成一个 Fiber 节点，就会调 `shouldYield()` 检查当前耗时是否超过了 **5ms 时间片预算**；一旦超时就立即停手，通过 **`MessageChannel`** 发送一个异步宏任务预约下次接力，把当前主线程交还给浏览器去响应点击、输入和屏幕绘制。之所以选择 `MessageChannel` 而不选 `setTimeout(0)`，是因为嵌套 `setTimeout` 有至少 **4ms 的浏览器延迟钳制**；而不用 `requestIdleCallback` 是因为它的跨浏览器兼容性和触发频次都不稳定，React 需要可控的优先级赛道调度。」

**面经**：

- 字节 · 一面：为什么用 MessageChannel 不用 `setTimeout`；听说过时间分片吗。https://www.nowcoder.com/discuss/868205678375010304

### 6.🌟Diff 算法是怎么做的？

**记忆锚点**：**三大铁律砍到 $O(n)$：只比同一层（不跨层）、类型一换整棵拆、同层列表靠稳定 `key` 先头对头再建 `Map` 复用**。

**痛点与直觉**：

计算两棵任意普通树变成一棵的最小编辑路径，标准算法时间复杂度是 **$O(n^3)$**——1000 个组件节点就是十亿次运算，界面直接炸掉。React 根据前端组件开发特点立下三条狠心假设，硬把 $O(n^3)$ 砍成了线性的 **$O(n)$**：几乎没人把弹窗从 `Header` 下面拖进 `Footer` 下面（不跨层），`<div>` 换成 `<p>` 里面多半全换了（不同类型整棵删重建），同级列表大家都有唯一 `key`。

**核心机制**：

```
同层对比三连击：
  1. Tree 层：只比同父同层，跨层移动直接当「旧层删 + 新层建」
  2. Component 层：元素类型变了 (div -> span)，整棵子树销毁重建；相同才保留实例比属性
  3. 列表两轮遍历 (reconcileChildrenArray，单向链表没有尾指针！)：
       第 1 轮：从头同步按位置逐个比对，key 不同立刻停下
       第 2 轮：旧链表没完则把剩余旧 Fiber 塞进 Map<key, fiber>，遍历剩余新节点查 Map 复用（否则 $O(n^2)$）
```

1. **React 列表 Diff 是「两轮单向扫描 + Map」，不是 Vue 的「双端对比 / 最长递增子序列」**：因为 React 的 Fiber 同级节点是通过 `sibling` 连成的**单链表**，没有前驱指针不能从尾部往回扫！所以第一轮从头往后匹配直到 `key` 断掉；剩下没匹配完的把老节点装进哈希表，按新列表顺序从 `Map` 里拿，同时记录 `lastPlacedIndex` 判断要不要把老节点往后挪位置。
2. **为什么绝对不能用数组下标 `index` 做 `key`（除非静态只读列表）**：一旦在头部插入或删除一项，后面所有项的 `index` 全数错位——轻则全部误判更新浪费性能，重则非受控 `<input>` 输入框里的文字或组件内部状态错位张冠李戴挂到别人头上！
3. **不写 `key`（或全是 `index`）复杂度怎么算**：没写 `key` 时同一位置退化成按位置和 `key === null` 硬配；如果老节点位置乱了且没有有效 `key` 索引建立不起有效复用，或者手写线性查找都会丧失精准移动能力（顺带记住：有唯一稳定 `key` 能让移动复杂度保持线性 $O(n)$）。

**考场口述**：

「标准树对比算法是 $O(n^3)$，React 通过三条规则降到 **$O(n)$**：第一，**只做同层比较**，不跨层追踪移动；第二，**类型不同直接销毁重建整棵子树**；第三，**同层列表靠稳定 `key` 复用**。具体到列表 Diff 上，因为 Fiber 兄弟节点是单链表没有尾指针，React 不像 Vue 那样做双端对比，而是走**两轮遍历**：第一轮从头依次匹配直到遇到 `key` 不同的节点停下；如果两边都没完，第二轮把剩余旧 Fiber 存入以 `key` 为键的 `Map` 里，再遍历剩余新节点查表复用并结合 `lastPlacedIndex` 判断是否向右移动。另外切忌用数组 `index` 当 `key`，增删排序会引起全量错位和状态串行。」

**面经**：

- 字节 · 剪映三面：Diff 算法复杂度是多少；没有 key 时复杂度是多少。https://www.nowcoder.com/discuss/839496349576855552
- 字节 · 一面：Diff 怎么比。https://www.nowcoder.com/discuss/868205678375010304

### 7.`setState` 是同步还是异步的？

**记忆锚点**：**本身是同步调用方法（入队排队），看起来异步是因为「批量合并渲染」；React 17 只在合成事件里合并，React 18 起全场景自动批处理（除非用 `flushSync`）**。

**痛点与直觉**：

点击按钮调用 `setCount(count + 1)`，紧接着下一行 `console.log(count)` 打印出来的还是 `0`——很多人误以为 `setState` 内部包了个 `setTimeout` 异步。其实调用 `setState` 本身同步把更新任务塞进了 Fiber 队列，不立刻重跑函数是为了**把一次交互里连发的五次 `setState` 攒成一次重新渲染（Batching 批处理）**；至于你打印出来的 `count`，只是当前这次函数执行帧里的普通 JS 常量而已。

**核心机制**：

```
React 17（legacy）：
  合成事件 / 生命周期内 ──► 批处理合并（不立刻刷，打完看还是旧值）
  setTimeout / 原生事件 / Promise.then ──► 脱离了 React 批处理上下文，每次 setState 同步立刻重渲染！

React 18+（createRoot 并发根）：
  全场景自动批处理（Automatic Batching）：连 setTimeout / fetch 回调里多次 setState 也统统合并成 1 次渲染！
  想强行立刻刷 DOM（极少数测量场景）：ReactDOM.flushSync(() => setCount(...))
```

1. **「函数式更新」vs「直接传值」的连点差异**：在同一次渲染内连调三次 `setCount(count + 1)`，三次读的都是旧快照 `0`，结果还是 `1`；连调三次 **`setCount(c => c + 1)`**，三个更新函数依次放进队列串行计算，最终变成 `3`。
2. **调完立刻拿不到新值有两个独立原因**：一是更新排队批处理还没重渲染；二是就算重渲染了，老事件回调闭包里抓的那个 `const [count]` 常量一辈子都不会变，想响应变化后做事用 `useEffect` 或自己保留新值变量。
3. **版本分界点明**：面试官问 `setState` 同步异步，主动区分 **React 17 以前 `setTimeout` 会逃逸批处理同步刷新** 与 **React 18 `createRoot` 全自动批处理 + `flushSync`**，直接收口满分。

**考场口述**：

「`setState` 本身是同步执行的函数调用，它表现为『异步拿不到新值』，本质是 **React 的批处理优化与闭包快照机制**。调用 `setState` 后更新被放进队列等待统一合并渲染，而且当前函数里的 `state` 变量只是一个常量快照，不会就地改写。版本上以 **React 18** 为界：17 及以前只有 React 合成事件和生命周期里会批处理，在 `setTimeout` 或 Promise 回调里是同步立刻刷新的；从 **React 18 `createRoot`** 开始默认开启**全自动批处理**，连定时器与异步回调里的多次更新也会合并成一次渲染。连续累加要传函数式更新 `c => c + 1`，真需要立刻同步落盘 DOM 才用 `flushSync`。」

**面经**：

- 字节 · 剪映一面：`setState` 之后为什么不能立刻拿到新值。https://www.nowcoder.com/discuss/839496349576855552

## Hooks

### 8.🌟Hooks 的状态存在哪，为什么不能写在 `if` 里？

**记忆锚点**：**每个组件的 Hooks 按调用次序串在对应 Fiber 的 `memoizedState` 单链表上——少走一个分支，后面所有格子集体错位张冠李戴**。

**痛点与直觉**：

普通 JS 函数执行完，局部变量就会销毁——但函数组件凭什么记住上次 `useState` 的值？React 偷偷在每个组件背后的 Fiber 节点上挂了一条单链表 `memoizedState`：**第 1 次调 Hook 读链表第 1 格，第 2 次调读第 2 格……全凭顺序号认人，根本不认你的变量名叫 `name` 还是 `age`**！一旦把第 2 个 Hook 塞进 `if (flag)` 里，下次 `flag` 变成 `false` 跳过它，原本排第 3 个的 `useEffect` 就会一脚踩进第 2 格的 `useState` 节点里当场报错崩溃。

**核心机制**：

```
FiberNode.memoizedState（按调用顺序串成单链表，根本不存变量名！）：
  [第1个 Hook: useState('a')] ──next──► [第2个 Hook: useState(0)] ──next──► [第3个 Hook: useEffect(...)]

若第 2 个套了 if (false) 跳过：
  原本调第 3 个 useEffect 时指针正停在第 2 格（类型是 State 不是 Effect）──► 顺序错乱崩溃！
```

1. **状态不是全局的，而是私属于「那一个 Fiber 实例节点」**：同一组件挂载两次，生成两个独立 Fiber 节点，各自有一条互不相干的 `memoizedState` 链表。
2. **自定义 Hook 也遵守同一条链表规则**：自定义 Hook 只是普通函数，里面调的 `useState` / `useEffect` 全按执行先后直接展平接在宿主组件那条 Fiber 链表里；只要外层不在条件/循环里调用自定义 Hook，链表顺序就永远一致。
3. **特例：React 19 新增的 `use(Promise | Context)` 可以写在条件与循环里**：它是唯一打破「不能放 `if` 里」的新原语（因为它不按常规链表槽位存状态，而是读取传入的资源/上下文），面试主动点一句加分很大。

**考场口述**：

「函数组件本身没有实例，Hooks 的状态实际上存在对应 **Fiber 节点的 `memoizedState` 单链表**上（并不是全局共享，每个组件实例有一份自己的链表）。React 在运行期**完全依赖 Hook 的调用顺序**把链表节点和代码一一对应，而不是靠变量名匹配——第 1 个调用取第 1 个节点，第 2 个取第 2 个。如果把 Hook 写进 `if`、循环或条件早退后面，一旦某次渲染调用个数变了，后面所有 Hook 指针都会顺移错位，拿到错误的状态类型直接报错。自定义 Hook 也只是把内部调用展平接在宿主组件的同一条链表上。另外 **React 19 的 `use()`** 是少数允许放进条件分支里读取 Context 或 Promise 的新 API。」

**面经**：

- 阿里 · 提前批一面：Hooks 相对 class 好在哪；状态怎么存；是不是全局；为什么必须写在最上层。https://www.nowcoder.com/discuss/353158247416799232

### 9.🌟`useEffect` 的依赖数组怎么用？

**记忆锚点**：**用 `Object.is` 逐项浅比依赖变没变；清理函数在「下一次重跑之前」和「组件卸载时」收尾；别撒谎漏写依赖，也别塞每次重建的对象引爆死循环**。

**痛点与直觉**：

`useEffect` 的作用是把「画完界面之后要跟外部系统同步的事」（发订阅、绑事件、开定时器）从纯渲染函数里摘出来。最常见的两类事故全出在依赖数组 `[deps]` 上：一种是怕重跑太频繁故意**删掉依赖**，结果回调函数里抓死第一帧的旧 `count` 再也读不到新值；另一种是往依赖里放了一个**每次渲染新造的 `{}` 对象或箭头函数**，结果每次渲染都比对失败重跑又 `setState`，页面瞬间无限死循环打死浏览器。

**核心机制**：

```
不写 deps 参数     ──► 每次渲染后都跑
写空数组 []        ──► 仅首次挂载后跑一次（开发严格模式下会挂载-清理-再挂载故意帮你查漏清理）
写依赖 [a, b]      ──► 用 Object.is 逐项比较，任一项变了：先执行「上一次返回的 cleanup」，再跑本轮 effect！
```

1. **必须记住清理函数（cleanup）的两处触发点**：不只是组件卸载时跑，**每一次依赖变化重跑新版 effect 之前，都会先跑上一轮遗留的 cleanup**，专门用来取消旧定时器、旧订阅或 `AbortController` 取消过期请求，防止竞态覆盖（比如第 1 次慢接口盖掉第 2 次快接口）。
2. **漏写依赖 vs 多写假变化依赖的根治手段**：需要读最新值但不想重跑 effect，可以把状态放进 `useReducer`（`dispatch` 引用稳定）或用 `useRef` / React 19.2 的 `useEffectEvent`；依赖里是组件内临时新建的对象或函数，要拆成原始值依赖、移到组件外面或包 `useCallback`/`useMemo`。
3. **严格模式（StrictMode）下开发环境故意跑两次**：这是为了替你暴露「只绑了事件或连接却忘了在 cleanup 退订销毁」的 bug，不要为了躲它乱加 `isMounted` flag 绕过，老老实实写好幂等清理。

**考场口述**：

「`useEffect` 用来处理渲染完成后的副作用同步，依赖数组用 `Object.is` 逐项浅比较决定是否重跑：不传数组每次渲染都跑，传空数组 `[]` 只在挂载后跑一次。这里特别要注意两点：第一，**返回清理函数的触发时机**不仅在组件卸载时，**每次依赖更新、新一轮 effect 执行前也会先清理上一轮**，这样才能用 `AbortController` 或布尔锁消除异步请求的竞态问题。第二，依赖漏写会导致拿到旧闭包值，而把每次渲染新创建的引用对象放进依赖又会造成无限死循环；正确做法是按 ESLint 规则诚实声明原始值依赖，或者用 `useReducer`、`useRef` 以及 React 19.2 的 `useEffectEvent` 解耦非响应式逻辑。」

**面经**：

- 影石 · 一面：为什么用 Hooks 不用 class；自定义 Hook 和普通函数的区别。https://www.nowcoder.com/discuss/792836776233562112

### 10.`useMemo` 和 `useCallback` 有什么区别？

**记忆锚点**：**`useMemo` 缓存算出来的「返回值」，`useCallback` 缓存「函数引用本身」（等价于返回函数的 `useMemo`）；React Compiler 1.0 已可编译期自动干这活**。

**痛点与直觉**：

在函数组件里写一句 `const onClick = () => submit(id)`，每刷新一次组件，JS 引擎就新造一个一模一样但内存地址全新的函数实例！平时无所谓，可一旦你把它传给包了 `React.memo` 的重型子表格，子组件拿浅比较一比 `prevProps.onClick !== nextProps.onClick`，全盘白包直接重渲染！所以才需要 `useMemo` 兜住计算结果、`useCallback` 稳住函数引用——而从 **React Compiler 1.0（2025-10）** 开始，这项苦力活已经可以交给编译器自动生成了。

**核心机制**：

```ts
const total  = useMemo(() => heavySum(list), [list]);    // 缓存返回值
const handle = useCallback((id) => del(id), []);         // 缓存函数引用 === useMemo(() => fn, [])
```

1. **真正值回票价的两个场合**：① 传给用 `React.memo` 包裹的子组件（或作为下方 `useEffect` 的依赖项），防止引用抖动引起连锁刷新；② 实测 Profiling 确认真的很耗时的大型数组过滤/排序。
2. **滥用反而变慢的三大反例**：给简单加减乘除和普通原语标签（`<button onClick={...}>`）全包一层（对比依赖数组 + 存缓存比直接重算更贵）；依赖数组里传了每次都在变的新对象（缓存永远命中不了，白花比较成本）；或者拿它保证副作用只跑一次（官方明确声明不保证缓存永远不被驱逐）。
3. **版本演进锚点（React Compiler 1.0）**：在接入 React Compiler 1.0（2025-10 正式发布）的 React 19 项目中，编译器在 Babel/构建阶段把 JSX 和变量依赖自动分析并细粒度记忆化，不再需要满屏手写 `useMemo`/`useCallback`/`memo`。

**考场口述**：

「`useMemo` 和 `useCallback` 都是用来做跨渲染缓存的：`useMemo` 缓存函数执行后的**计算结果**，`useCallback` 缓存**函数引用本身**，其实 `useCallback(fn, deps)` 就等价于 `useMemo(() => fn, deps)`。工程里它们主要有两个用途：一是稳定传给 `React.memo` 子组件或 `useEffect` 的引用，防止无谓连锁重渲染；二是缓存真正昂贵的计算。如果不配合 `memo` 且计算很便宜，滥用反而增加比较和内存开销。另外提一下版本演进：**React Compiler 1.0** 已经在编译期通过数据流分析自动做精细记忆化，新项目启用后可以大幅省掉这些手写包裹。」

**面经**：

- 阿里 · 提前批一面：Hooks 相关原理与优化问题。https://www.nowcoder.com/discuss/353158247416799232

### 11.`useRef` 有哪些用途？

**记忆锚点**：**一个挂在 Fiber 上跨渲染绝不变地址的 `{ current }` 盒子：改 `current` 不触发重渲染，专门拿来存 DOM 节点、定时器和最新闭包快照**。

**痛点与直觉**：

`useState` 每次 `set` 都会重新渲染界面，而每次渲染重新 `let timer = null` 又会在下一帧被初始化清空归零。很多数据跟画面半毛钱关系没有（比如定时器 ID、WebSocket 实例、上一次滚动位置、焦点 DOM 节点），或者你在异步回调里偏偏要偷窥最新一帧的 `count`——你需要一个「**独立于渲染帧之外、跨全生命周期不变的可变储物盒**」，这就是 `useRef`。

**核心机制**：

```ts
// 1. 拿真实 DOM 引用（注意 React 19 起 ref 直接作为普通 prop 传入，不再强制 forwardRef！）
const inputRef = useRef<HTMLInputElement>(null);

// 2. 存跨渲染不变且不触发视图刷新的可变数据（定时器 / 最新回调 / 上一次值）
const latestFn = useRef(onChange);
latestFn.current = onChange; // 在渲染或 useEffect 同步最新引用，彻底破解闭包陈旧问题
```

1. **两大核心用途**：绑定 DOM / 子组件实例（配合 `useImperativeHandle` 只暴露特定方法如 `focus()`）；存放任意不参与 UI 渲染的跨帧可变数据（定时器 ID、防抖节流状态、追踪上一次值、最新回调引用）。
2. **与 `createRef` 的本质差距**：`React.createRef()` 只是一个每次调用都吐出**全新** `{ current: null }` 对象的工厂函数，用在函数组件里每次渲染全重置清零；`useRef` 把对象存在 Fiber Hook 链表节点上，整个组件生命周期内永远返回**同一块引用**。
3. **两条读写纪律**：不要在渲染体（render 期间）读写 `ref.current`（除了惰性只初始化一次的写法，渲染期改 ref 会破坏纯函数并发渲染）；需要让界面感知变化的值绝不能只放 ref 里，必须走 state。

**考场口述**：

「`useRef` 返回一个在组件整个生命周期内引用地址不变的 `{ current }` 对象，修改 `current` **不会触发重渲染**。它主要有两个用途：第一是**获取真实 DOM 节点或暴露子组件方法**（React 19 之后子组件可以直接把 `ref` 当普通 prop 接，不必套 `forwardRef`）；第二是**存储不参与界面渲染的可变状态**，比如定时器 ID、防抖标识，或者把最新的状态或回调函数挂在 `ref.current` 上，让异步回调随时能读取而不被旧闭包锁死。和 `createRef` 的区别在于，`createRef` 每次渲染都会新建对象，而 `useRef` 存在 Fiber 链表里全程复用同一个对象。」

### 12.`useReducer` 和 `useState` 怎么选？

**记忆锚点**：**简单独立布尔值/文本用 `useState`；多个关联字段互相咬合、状态机跳转、或想把稳定性 `dispatch` 往下透传时换 `useReducer`**。

**痛点与直觉**：

页面里一个复杂筛选表格同时带着 `loading`、`data`、`error`、`page`、`filter` 五个状态。如果拆成五个独立的 `useState`，点一次重置按钮要连写五个 `set...`，不仅逻辑碎成一地鸡毛，别人看代码很容易漏掉「把 `loading` 设回 false 却忘了清 `error`」的非法中间态！`useReducer` 把所有状态变更规则收拢进一个**纯函数状态机**里：组件只管喊一嗓子 `dispatch({ type: 'RESET' })`，怎么变由 reducer 一手算死。

**核心机制**：

```ts
// 优势 1：合法状态迁移集中在一个纯函数，方便写单测（不用挂载组件！）
function reducer(state: State, action: Action): State { ... }

// 优势 2：dispatch 引用在组件整个生命周期绝对稳定，向下透传给 memo 子组件不引发重渲染！
const [state, dispatch] = useReducer(reducer, initialState);
```

1. **三个适合切到 `useReducer` 的信号**：同一事件每次都要同时改 3 个以上互相关联的状态；下一状态强依赖上一状态且转换规则像状态机（如向导步骤/请求状态）；想把更新触发器通过 Context 深层往下传且希望引用永远不变。
2. **`dispatch` 引用天生稳定**：跟 `useState` 的 setter 一样，React 保证多次渲染返回的 `dispatch` 恒等（`===`），直接放进 Context Value 或 `useEffect` 依赖里零抖动（不用套 `useCallback`）。
3. **复杂单页别拿 `useReducer + Context` 硬凑假 Redux**：Context 只要 value 变了还是会通知所有消费者一起重渲染，中大型跨页面复杂状态直接换 Zustand。

**考场口述**：

「`useState` 和 `useReducer` 底层其实是同一套机制，甚至 `useState` 内部就是个预设好的 `useReducer`。选型上看状态复杂度：彼此独立的简单字段直接用 `useState`；一旦遇到**多个字段必须联动变更、下一状态依赖前一状态、或者明确存在状态机流转**（比如复杂表单、请求生命周期），我会换成 `useReducer`，把散落的修改逻辑收敛到一个纯函数里，不仅杜绝非法中间态还非常容易写单测。另外 **`dispatch` 的引用永远稳定**，深层传递回调函数时比把 `useState` 状态和回调到处包 `useCallback` 干净得多。」

### 13.Context 怎么用，有什么性能陷阱？

**记忆锚点**：**Provider `value` 一变，底下所有调用 `useContext` 的组件全军重渲染——哪怕那个组件只用了里面没变的那个字段**。

**痛点与直觉**：

为了少写几层 props 透传，很多同学顺手在根组件建了一个大而全的 `<AppContext.Provider value={{ user, theme, notifications, setTheme }}>`。结果每当通知数字跳一下，或者最糟糕的是写成内联对象每次父组件一渲染就重建 `{ ... }`，整个页面底下几十个只读取 `theme` 的按钮组件全跟着无辜重渲染！因为 Context 通知机制只有「整包引用变没变」的粗颗粒开关，没有字段级精准订阅。

**核心机制**：

```tsx
// 反例：App 每次重渲染都新造一个 {}，底下 100 个消费组件全陪跑！
<Ctx.Provider value={{ theme, user }}>

// 三招止血：
//   1. value 用 useMemo 锁住，或者状态与 setter 拆成两个独立 Context（DataCtx + DispatchCtx）
//   2. 按变化频率拆细 Context（低频 ThemeContext 别跟高频 Scroll/UnreadContext 混一起）
//   3. 高频细粒度多字段共享直接切 Zustand / Jotai（按 selector 订阅）
```

1. **最大陷阱是「全量通杀式重渲染」**：哪怕 `<Child>` 套了 `React.memo` 挡住 props，只要它内部调了 `useContext(Ctx)` 且 Provider 的 `value` 引用变了（`Object.is` 不等），依然强制绕过 `memo` 重渲染！
2. **三步优化法则**：① 用 `useMemo` 包住 `value` 对象；② **读写分离**——把变化的状态放进 `StateContext`，把永远不变的 `dispatch` 放进 `DispatchContext`（只管触发动作的按钮完全不订阅状态变化！）；③ 按更新频率拆开多个小 Context。
3. **Context 是「依赖注入透传通道」，不是「高性能状态管理库」**：高频更新（鼠标坐标、实时表格、多组件各自订阅一个局部字段）直接换支持 selector 精确订阅的 Zustand / Jotai，不要硬拿 Context 抗。

**考场口述**：

「Context 用来解决组件跨层级传参（类似轻量依赖注入），但它有一个非常著名的性能陷阱：**只要 Provider 的 `value` 引用通过 `Object.is` 对比发生变化，所有消费该 Context 的子组件都会强制重渲染（哪怕套了 `React.memo` 也没用）**，并且它不支持只订阅对象里的某一个字段。治法有三招：第一，一定要用 `useMemo` 稳定 `value` 对象引用，避免内联字面量每次重建；第二，按更新频率拆分多个细 Context，并把不变的 `dispatch` 和易变的 `state` 拆成两个 Context 做到读写分离；第三，如果是高频细粒度共享状态，直接换 Zustand 或 Jotai 这类支持 selector 订阅的状态库。」

### 14.`useLayoutEffect` 和 `useEffect` 有什么区别？

**记忆锚点**：**`useLayoutEffect` 堵在「改完 DOM、屏幕还没画上去」那一刻同步跑（专治测宽高改位置防闪烁）；`useEffect` 等屏幕已经画完再异步跑（不卡首帧）**。

**痛点与直觉**：

你写了一个气泡弹窗 Tooltip，挂载后要先量一下自己有多高再决定向上挪多少像素才不会超出屏幕。如果把测量+改位置放进 `useEffect`：浏览器已经把气泡在错误坐标上画出来露了半帧脸，下一瞬间你又改位置跳上去——用户眼睛就能看见明显的「**位置闪烁跳变**」！放到 `useLayoutEffect` 里，React 刚把新 DOM 挂上去、**浏览器还没来得及光栅化刷上屏**，同步测量完一把挪正，用户第一眼看见的就是完美位置。

**核心机制**：

```
React Commit 阶段（更新真实 DOM）：
  1. 改完 DOM
  2. 同步执行 useLayoutEffect 清理 & 回调（此时阻塞浏览器绘制，改完样式在同一帧一起上屏！）
  3. 浏览器绘制上屏（Paint）
  4. 异步执行 useEffect 清理 & 回调（不阻塞首帧显示，适合发请求 / 埋点 / 监听）
```

1. **核心差异就在「是不是堵在 Paint 之前同步跑」**：`useLayoutEffect` 同步阻塞绘制、绝不会出现中间错位闪烁；`useEffect` 调度在绘制之后异步跑，让页面更快亮出来。
2. **95% 业务用 `useEffect`，只有「先测 DOM 布局再立刻同步改样式」才用 `useLayoutEffect`**：比如气泡防遮挡重定位、恢复滚动条精确位置、同步动画首帧初始化。放太重的计算进去会直接拖慢首帧渲染。
3. **服务端渲染（SSR）会报红警告**：服务端压根没有 DOM 布局可测，在 Next.js/SSR 里直接跑 `useLayoutEffect` 会有控制台警告，跨端库一般封装成服务端用 `useEffect`、客户端用 `useLayoutEffect` 的 `useIsomorphicLayoutEffect`。

**考场口述**：

「`useLayoutEffect` 和 `useEffect` 的签名完全一样，核心差别在于**执行时机与是否阻塞屏幕绘制**。React 在 Commit 阶段修改完真实 DOM 之后，**浏览器还没绘制上屏之前会同步执行 `useLayoutEffect`**；等浏览器正式把画面画到屏幕上之后，才异步执行 `useEffect`。所以 95% 的发请求、设订阅、打埋点都应该放在 `useEffect` 避免阻塞首屏渲染；只有需要『**先测量刚挂载的 DOM 尺寸，再同步调整位置避免画面闪烁**』的场景（比如 Tooltip 位置自适应），才用 `useLayoutEffect`。另外服务端渲染环境没有 DOM，用 `useLayoutEffect` 会触发警告。」

### 15.自定义 Hook 怎么写，和普通函数有什么区别？

**记忆锚点**：**名字必须以 `use` 开头、内部调了内置 Hook；它和普通函数的唯一分水岭是「能否安全接入组件 Fiber 的 Hook 链表，且每次调用拥有独立状态」**。

**痛点与直觉**：

以前在项目里写了一个公共工具函数 `formatDate()` 谁都能在 `if` 里调；但一旦你想把「防抖输入 + 定时清理」这一段带状态和副作用的逻辑抽成函数复用，写进普通函数直接报错——因为 React 靠 `useXxx` 命名前缀来开启 ESLint 规则扫描并要求它遵守「只能在顶层调」的链表纪律。记住：**自定义 Hook 复用的是「带状态的行为逻辑」，不是「共享同一份状态数据」**，两个组件调同一个 `useCounter()`，各自有各自独立的计数！

**核心机制**：

```ts
// 以 use 开头 ──► ESLint 识别并强制保证顶层顺序调用，状态展平挂在调用方组件 Fiber 上
function useDebounce<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(id);
  }, [value, delay]);
  return debounced;
}
```

1. **名字 `use` 前缀不是仪式感，是工具链开关**：`eslint-plugin-react-hooks`（以及 React Compiler）全凭函数名以 `use` 开头才启用 Hook 调用规则检查；如果函数内部**根本没调任何内置 Hook**，不要强行叫 `useSomething` 误导别人。
2. **「逻辑复用」≠「状态共享」**：组件 A 和组件 B 同时调用 `useFetchUser()`，在 Fiber 链表里分别各自新建一份 `data` 和 `loading` 互不相干；要共享同一份数据必须配合 Context 或外部状态库。
3. **返回值约定减少调用心智**：只回 2 个且希望调用方随意改名用元组 `[state, toggle]`（TS 注意加 `as const`）；超过 3 个字段或带多个动作方法一律返回对象 `{ data, loading, refetch }` 方便按需解构。

**考场口述**：

「自定义 Hook 本质上是一个**以 `use` 开头、且内部调用了其他 React Hook 的函数**。它和普通工具函数的核心区别在于：普通函数无状态、可以在 `if` 或循环里随便调；而自定义 Hook 参与组件生命周期，内部调用的 Hook 会被直接展平挂载到**调用方组件的 Fiber `memoizedState` 链表**上，因此必须以 `use` 开头让 ESLint 和编译器检查顶层调用顺序。另外一定要分清：**自定义 Hook 复用的是状态逻辑，而不是共享同一份状态**，两个组件各自调用同一个自定义 Hook 时，彼此的状态是完全隔离的。」

**面经**：

- 影石 · 一面：自定义 Hook 和普通函数差在哪。https://www.nowcoder.com/discuss/792836776233562112

## 并发与更新

### 16.🌟React 18 的并发特性有哪些？

**记忆锚点**：**18 把更新分成「紧急交互」和「可让步过渡」两类赛道：`useTransition` 包更新函数、`useDeferredValue` 滞后值、`Suspense` 声明加载态、全自动批处理**。

**痛点与直觉**：

你在搜索框里打字，每敲一个字母不仅输入框要变（用户必须 0ms 感受到跟手），下面还要顺便过滤渲染 5000 条列表（算起来要 80ms）。如果不分轻重缓急，输入一个字就被下面 80ms 的列表卡住，打字卡成 PPT！React 18 并发特性就像给渲染开了**急诊与普通门诊双通道**：改输入框值算急诊立刻插队先画，5000 条列表包进 `startTransition` 当成普通号慢慢后台算，你打字不停它就先弃疗重算，绝不卡输入。

**核心机制**：

```
紧急更新 (setQuery)    ──► Sync/Input Lane ──► 立刻优先渲染输入框，0 阻塞跟手
过渡更新 (startTransition) ──► Transition Lane ──► 后台可中断渲染大列表，被新按键打断直接作废重算！

React 18/19 并发家族：
  ├── useTransition()       ：包住 setState（自带 isPending 过渡态；React 19 支持异步 Action！）
  ├── useDeferredValue(val) ：只拿到别人传来的 props 值时，派一个滞后不卡顿的影子值
  ├── Suspense              ：异步组件/数据就绪前显示 fallback，防止阻塞已就绪区块
  └── Automatic Batching    ：异步/定时器里多次 setState 自动合并
```

1. **`useTransition` vs `useDeferredValue` 选型一秒分清**：能控制**触发更新的 `setState` 调用**（比如自己写的输入框回调）用 `useTransition`（还能拿 `isPending` 展示加载态）；手里**只能拿到从上层传下来已经变了的 `props` 值**时，用 `useDeferredValue(value)`。
2. **防抖（Debounce）与并发过渡（Transition）的区别**：防抖是干等 300ms 才敢开始算，网络/CPU 快也白等 300ms；Transition **立刻开始算**，只是算的过程中允许被下一次输入随时打断让出，高配机丝滑快出结果、低配机也不卡死输入。
3. **Render 阶段必须纯净的铁律**：因为低优分支随时可能算了一半被高优打断扔掉重算多次，绝不能在组件函数体内直接写外部副作用（改外部变量、`push` 数组等）。

**考场口述**：

「React 18 并发特性的核心是引入**基于优先级的抢占式可中断渲染**，代表能力有自动批处理、`Suspense`、`useTransition` 和 `useDeferredValue`。它把更新拆成高优紧急更新和低优过渡更新：比如搜索框打字时，更新输入框本身是高优立即执行，而下面重型列表过滤放进 `startTransition` 作为可中断任务后台算，一旦用户继续按键就立刻打断重来，保证输入跟手不卡顿。选型上，能直接包住 `setState` 函数用 `useTransition`，只拿到上层传来的值则用 `useDeferredValue`。另外 **React 19** 把 `useTransition` 进一步扩展支持异步函数（Actions），可以直接跟踪异步提交的 pending 状态。」

**面经**：

- 27 届前端高频汇总：React 18 / 19 并发特性为框架高频。https://www.nowcoder.com/discuss/889546972099584000

### 17.Suspense 是怎么工作的？

**记忆锚点**：**子组件还没就绪时往外抛出一个 Promise，被外层最近的 `<Suspense>` 边界接住先画 `fallback` 骨架，等 Promise 兑现再自动重渲染**。

**痛点与直觉**：

以前在页面里发数据请求，每个组件各自写一套 `if (loading) return <Spin />`，结果父组件没下完之前子组件连挂载都轮不到，形成一层等一层的请求瀑布流，页面闪来闪去。`Suspense` 借用了类似 `try/catch` 的异常冒泡机制——只不过捕获的不是 `Error` 而是**一个「正在路上的 Promise」**：子组件算到一半发现数据还在飞，直接 `throw promise`，外层 `<Suspense>` 兜住显示统一的骨架屏，等 Promise `resolve` 了自动唤醒重来。

**核心机制**：

```
<Suspense fallback={<Skeleton />}>
  <AsyncProfile />   ──(数据/代码没好!)──► throw promise (或调 React 19 use(promise))
</Suspense>                                      │
       ▲                                         ▼
       └── Promise.then(retry) ◄── 最近外层 Suspense 捕获到 thenable，渲染 fallback 占位
```

1. **`React.lazy` 和框架数据请求共用这一套底层机关**：`React.lazy(() => import('./Page'))` 第一次渲染时动态加载脚本没完就抛出 import Promise，下载完立刻重渲染；Next.js / Relay 数据挂起也是同样机制。
2. **React 19 官方原生 API `use(promise)` 正式转正**：不再只靠手写缓存扔 Promise 的黑魔法，组件内可以直接写 `const user = use(userPromise)` 配合外层 `<Suspense>` 和 `<ErrorBoundary>` 声明式接异步数据（注意这个 Promise 必须稳定缓存或从上层/RSC 传下来，不能每次重渲染现场 `fetch` 新建否则死循环）。
3. **配合 SSR 流式渲染解锁选择性水合（Selective Hydration）**：服务端先把整页骨架和就绪模块 HTML 流式吐给浏览器，慢模块留个占位，后端数据好了再补吐一块 `<script>` 换上去；客户端水合时用户先点了哪个块，React 优先给哪个块水合交互。

**考场口述**：

「`Suspense` 的底层原理是一种**控制流捕获机制**，类似于 `ErrorBoundary` 捕获错误，只是它向上捕获的是子组件在渲染时抛出的 **Promise（thenable）**。当 `React.lazy` 懒加载模块、或者 React 19 里用 `use(promise)` 读取尚未就绪的异步数据时，子组件挂起并向外抛 Promise；外层最近的 `<Suspense>` 边界接住后，把这棵子树暂时切回 `fallback` 占位，同时往 Promise 挂上 `.then` 回调；等 Promise 兑现后自动触发重渲染显示真实内容。在 SSR 流式渲染里它还能解锁选择性水合，让慢区块不拖累整个首屏可交互时间。」

### 18.Server Components 是什么？

**记忆锚点**：**只在服务端跑一次、代码永远不打进前端 JS 包的零客户端组件（可直接连库读文件）；它和 SSR 不是二选一，而是「减包体积 + 零水合」的上下游搭档**。

**痛点与直觉**：

传统单页应用（CSR）甚至普通 SSR，只要你在组件里 `import marked` + `highlight.js` 来渲染一篇博客正文，哪怕这篇正文在客户端根本不需要任何点击交互，打包器照样要把几百 KB 的解析和高亮库全部打包送给用户的手机下载并再水合跑一遍！**React Server Components（RSC）** 把组件切回服务端执行：博客组件直接在服务器上读库、拿 Markdown 渲染成轻量的序列化虚拟 DOM（RSC Payload）发给前端——前端 JS 包里 **0 字节** 出现 `marked` 和数据库密钥！

**核心机制**：

```
普通 SSR (旧)：服务端拼出完整 HTML ──► 浏览器照样要下载全量组件 JS 并执行全量水合 (Hydration)
RSC (现代)：
  服务端组件 (默认，无 'use client')：可 async/await 直连 DB、不打进客户端 bundle、不可用 Hook/事件
  客户端组件 ('use client' 边界)     ：打进客户端 bundle、正常水合响应点击交互 (useState/onClick)
  输出流 ──► 轻量 RSC Payload（服务端组件结果） + 仅需交互的客户端组件 JS（两者可组合配 SSR！）
```

1. **RSC 与 SSR 根本不是一回事，也不互斥**：SSR 解决「首屏先出一份 HTML 防白屏」，但它默认要把所有组件代码送到浏览器再水合一遍；RSC 解决「**把纯展示、重依赖的服务端组件永远留在服务端，客户端根本不用下载它们的 JS 也不用水合**」。实际框架（如 Next.js App Router）是**首次请求先做 RSC + SSR 一起吐出首屏 HTML，后续路由切换只增量拉取轻量 RSC Payload**。
2. **两条组件边境铁律**：服务端组件里可以用 `async/await`、读写文件、查数据库，但**不能用 `useState`/`useEffect` 和事件监听**；一旦标了 `'use client'`，它及它静态 `import` 的子组件都会打进客户端包（如果客户端组件想包住服务端组件，只能作为 `children` 插槽传进去）。
3. **配套出现的 Server Actions（`'use server'`）**：React 19 正式定型，表单或按钮可以直接调一个标记 `'use server'` 的服务端异步函数完成提交，框架自动生成安全 RPC 端点。

**考场口述**：

「React Server Components（RSC）是指**只在服务端运行、代码不会被打包进浏览器客户端 bundle 的 React 组件**。在 RSC 组件里可以直接 `async/await` 访问数据库、文件系统或引入重型解析库，最终只把渲染好的轻量 RSC Payload 发给前端，因此不能使用 `useState`、`useEffect` 和浏览器事件，需要交互的子树要用 `'use client'` 显式划出客户端边界。重点要分清它和传统 SSR 并不冲突：传统 SSR 只是服务端先生成一次 HTML，客户端依然要下载全部组件 JS 做完整水合；而 RSC 从根上把非交互组件的 JS 体积和水合成本一起抹掉了，现代框架里两者经常配合使用。」

**面经**：

- 字节 · 前端一面（75 分钟）：SSR / RSC / CSR 区别与演进。https://www.nowcoder.com/discuss/799382455135293440

## 性能优化

### 19.🌟父组件重渲染时，子组件一定会重渲染吗？

**记忆锚点**：**默认一定陪跑（哪怕子组件自己没传任何 props）；要想跳过只靠两条路：用 `React.memo` 挡住浅比，或把子组件写成上层传下来的 `children` 插槽**。

**痛点与直觉**：

很多人误以为「只有传给子组件的 props 变了，子组件才会重渲染」。大错特错！父组件是一个普通函数，`Parent()` 只要重跑一遍，里面写的 `<Child />` 就会被编译成一次全新的 `jsx(Child, {})` 调用，生成一个**全新的 React 元素对象**，React 一比指针发现变了就一路顺着子组件继续往下重渲染。哪怕 `<Child />` 一个 props 都没有，父组件每次刷新秒表计时器它都要跟着白跑一遍！

**核心机制**：

```tsx
// 1. 靠 memo 挡：props 浅比较全等才跳过（注意里面别传每次重建的箭头函数/对象字面量！）
const Child = React.memo(function Child({ onClick }) { ... });

// 2. 靠「内容提升 / children 下传」挡（不用写任何 memo！）：
//    ScrollWrapper 自己滚动更新 state，但 {children} 是上层早就建好的同一引用元素，React 直接跳过它！
function ScrollWrapper({ children }) {
  const [y, setY] = useState(0);
  return <div onScroll={...}>{children}</div>;
}
```

1. **为什么 `{children}` 不用写 `memo` 也能自动免疫重渲染**：React 判断一个组件能不能直接复用，看的是**传进来的 React Element 对象引用是不是和上次一模一样（`oldEl === newEl`）**。`<App>` 把 `<HeavyChild />` 作为 `children` 传给 `<ScrollWrapper>`，只要 `<App>` 自己没重渲染、只有 `ScrollWrapper` 内部 `setState`，那么传给 `ScrollWrapper` 的 `props.children` 永远是同一个旧对象引用，React 直接 bailout 跳过 `<HeavyChild />`！
2. **`React.memo` 为什么经常莫名其妙失效**：默认只做一层浅比较（`Object.is`），只要父组件往里传了 `style={{ color: 'red' }}`、`onClick={() => ...}`、或者 `children`（JSX 每次都会产生新对象），引用全变立刻穿透；必须配合 `useMemo`/`useCallback`（或开启 **React Compiler 1.0**）。
3. **治本永远胜过满屏贴 `memo`**：优先级第一是「**状态下沉**」（把只影响输入框的 `state` 拆进小组件自己管，别挂在页面顶层连累几百个邻居）和「**内容提升（children）**」，最后才给大组件加 `memo`。

**考场口述**：

「**默认情况下，父组件重渲染会导致所有子组件无条件跟着重渲染**，不管子组件有没有收到 props，因为父组件重新执行 `jsx(Child)` 生成了全新的元素对象，React 会沿着这棵子树继续往下协调。要让子组件跳过重渲染，主要有三种解法：第一是**状态下沉与组件拆分**，把频繁更新的状态关到最小叶子组件里；第二是用 **`children` 插槽（内容提升）**，把不会随内部状态变化的重组件作为 `props.children` 从上层传进来，引用不变就能自动跳过；第三是用 **`React.memo` 浅比较 props**，并配合 `useCallback`/`useMemo` 稳定引用——如果项目升级到了 **React Compiler 1.0**，这一步已经可以由编译器自动完成了。」

**面经**：

- 字节 · 一面：父组件重渲染如何防止子组件重渲染。https://www.nowcoder.com/feed/main/detail/e0c62c65730b40d181ccea8c9e839f79

### 20.虚拟列表是怎么实现的？

**记忆锚点**：**1 万条数据只真正在 DOM 里摆出看得见的那 15 条；上面和下面拿空白总高度撑住滚动条，滚动时按 `scrollTop` 算出当前该切哪一截并用 `translateY` 推上去**。

**痛点与直觉**：

表格或树形组织架构一次性塞进 10,000 条 DOM 节点，浏览器光是建 DOM 和算 1 万个盒子的重排就要好几秒，滚轮一滑直接掉到 10 帧。虚拟列表就像**只铺三节的传送带**：虽然账本上有 1 万件货，但用户手机屏幕同一瞬间最多看得见 12 条，我们只在 DOM 里养着 16 条真实节点（含上下各 2 条缓冲区防白屏）；你往下滑时，节点内容瞬间替换成第 500–516 条并向下挪到对应位置，滚动条和体验跟全量渲染毫无区别！

**核心机制**：

```
容器固定高度 H + overflow-y: auto
  └── 总占位撑高元素（height = totalCount * itemHeight，让滚动条真实比例正确）
        └── 可视列表层（transform: translateY(startIndex * itemHeight)）
              └── 只挂载 start .. end + buffer 共 ~20 个 DOM 节点！

固定高计算：start = Math.floor(scrollTop / itemH)，end = start + Math.ceil(H / itemH) + overscan
动态不定高：先用 estimatedHeight 建累计偏移位置表，渲染后拿 ResizeObserver 实测真实高度并更新位置表 + 二分查找定位 start！
```

1. **三层结构缺一不可**：外层滚动视口、中间撑起总高度的 phantom 幽灵容器（负责让滚动条比例与原生一致）、内层只放几十个真实 item 并靠 `transform: translateY` 偏移对齐的窗口容器。
2. **为什么不定高列表难度翻十倍**：高度不固定时不能用除法直接算出 `start`，必须给每项先填一个 `estimatedHeight` 维护前缀和偏移数组，再用**二分查找**定位 `scrollTop` 对应的起始下标；item 真正渲染进 DOM 后拿 `ResizeObserver` 实测真实高度回填修正偏差（代表库 `react-window`、`@tanstack/react-virtual`）。
3. **为什么不用 `IntersectionObserver` 替代**：`IntersectionObserver` 只擅长「向下滚到露头时才异步懒加载更多」，没法在快速大幅度拖拽滚动条瞬间精准算出「此刻 `scrollTop=85000px` 对应第 1700–1715 条」并把中间空白撑齐。

**考场口述**：

「虚拟列表的核心思想是**按需只渲染可视区域（外加少量上下缓冲区 overscan）的 DOM 节点**，通常由外层定高滚动容器、内部负责撑起全部数据总高度的占位容器，以及通过 `transform: translateY` 偏移到当前视口位置的可视列表三层构成。固定高度下直接用 `scrollTop / itemHeight` 就能 $O(1)$ 算出起始索引；如果每一行**高度不固定**，就要先用预估高度建立累计偏移表，滚动时用**二分查找**定位起始索引，并在渲染后利用 `ResizeObserver` 测量真实高度动态修正偏移表。线上通常直接用 `@tanstack/react-virtual` 或 `react-window` 实现。」

**面经**：

- 字节 · 剪映二面：组织树节点卡顿，做过哪些性能优化。https://www.nowcoder.com/discuss/839496349576855552
- 字节 · 一面（2025-10-09）：列表滚动卡顿怎么排查。https://www.kuazhi.com/post/716286102.html

### 21.怎么定位 React 的性能问题？

**记忆锚点**：**先拿 DevTools Profiler 录制一次卡顿交互抓出「耗时最长的 Commit」和「反复重渲染的红框组件（Why did this render）」，再对照 Chrome Performance 看有没有长任务**。

**痛点与直觉**：

听到页面卡顿就闭眼把所有组件套一遍 `React.memo`，结果优化半天一毫秒没省——真正卡住主线程的可能是一个只渲染了一次、却跑了个 $O(n^2)$ 表格计算的组件，或者是全屏 Context 每次点按键触发 300 个子组件连带重渲染。先用仪器测量，把钱花在刀刃上。

**核心机制**：

```
定位三步走：
  1. React DevTools Profiler 录制操作 ──► Flamegraph 火焰图找最长黄色条（自身耗时 + 子树累计耗时）
  2. 开启「Record why each component rendered」──► 查明是哪个 prop / state / hook 变了引发重渲染
  3. 对照 Chrome Performance 面板看 JS/Layout/Paint ──► 区分卡在「React 计算」还是「浏览器重排/长任务」
```

1. **看对指标：总时长（Duration）优先于次数（Count）**：如果一个纯文本小组件重渲染了 20 次每次才 0.05ms（合计 1ms），根本不用动它；真正要砍的是单个耗时 35ms 的巨型图表或一连串 200 个跟着白跑的小组件（合计 40ms）。
2. **`Highlight updates` 直观抓闪屏**：勾上之后操作界面，哪个区域框框狂闪绿色/红色就在白白重渲染。
3. **线上真实用户监控靠 `web-vitals` + `<Profiler>`**：开发机是 M 系顶配芯片根本感受不到低端安卓机的卡顿，线上用 `onINP` 指标配合关键子树 `<React.Profiler onRender={...}>` 打点采样。

**考场口述**：

「定位 React 性能问题我一般用『**DevTools Profiler + Chrome Performance**』配合定位。首先用 React DevTools Profiler 录制卡顿的那次交互，在火焰图（Flamegraph）里直接找出渲染总耗时最长的那个 Commit 和热点组件，并打开『记录为什么渲染』选项，确认是被哪个变动的 prop、state 或 Context 带动了无效重渲染；同时结合 Chrome Performance 面板看 Main 轨道，分清卡顿到底是卡在 React 自身的 render 计算，还是提交之后触发的浏览器强制同步布局或大长任务。如果只有几次重渲染但单次算得很慢，要优化组件算法或上虚拟列表；如果是大量轻量组件跟着高频空转，就用状态下沉或 `memo`/Compiler 隔离。」

### 22.`key` 除了列表还能用在哪？

**记忆锚点**：**改掉 `key` 就等于让 React 把旧组件整棵卸载毁掉再重新挂载一个全新的——专门用来一行代码「彻底重置组件内部全部状态」**。

**痛点与直觉**：

你写了一个带本地草稿 `state`、表单校验状态、折叠展开状态和滚动条的用户编辑弹窗。现在在列表里切换选中了另一个用户 `userId = 2`，如果不小心只改了 `props.user`，弹窗里面刚才为 1 号用户输入的草稿字样、报错红字全还死死粘在屏幕里！与其在 `useEffect([userId])` 里痛苦地手动 `setA(''); setB(false); setErr(null)` 写十行重置代码，不如直接往 `<EditModal key={userId} />` 头上贴一个 `key`。

**核心机制**：

```tsx
// 切换 userId 时，React 在 Diff 阶段看到 key 变了 ──► 直接销毁旧表单 Fiber + 挂载全新实例！
<UserEditor key={activeUser.id} user={activeUser} />
```

1. **核心原理仍是 Diff 识别身份**：React 对比同一位置节点时，只要发现 `key` 和上一次不一样，就会果断判定「这是完全不同的两个人」，直接走完整卸载（跑 cleanup）+ 全新挂载（重跑所有 `useState` 初始值与挂载副作用）。
2. **三大实战奇效**：切换账号/Tab 时一键清零复杂表单和第三方富文本编辑器内部脏状态；强制重置并重放一次性挂载 CSS 动画；隔离同一位置不同业务形态的子组件避免状态串台。
3. **绝对禁忌**：只用它做业务语义上的「状态重置」，**千万别往 `key` 上塞 `Math.random()` 或随渲染变化的随机数**——那会导致每次父组件刷新都把整棵子组件连同原生 `<input>` 焦点一起卸载重造！

**考场口述**：

「`key` 在 React 里的本质是**在 Diff 时标明组件节点的唯一身份**。除了在列表里帮助复用移动外，最经典的用法就是**强制重置组件状态**。只要把一个组件的 `key` 换掉（比如 `<Form key={userId} />`），React 就会认为这是一个全新节点，直接卸载旧实例并清除它内部的全部 `state` 和副作用，再重新挂载一个干净的实例，比在 `useEffect` 里手动逐个 reset 状态字段干净得多。但千万不能用 `Math.random()` 当 `key`，否则每次渲染都会引发整棵子树销毁重建。」

## 状态管理

### 23.全局状态该怎么选？

**记忆锚点**：**先切开「服务端缓存数据」和「客户端 UI 状态」——后端接口数据扔给 TanStack Query / SWR 管缓存失效，客户端全局状态小而快选 Zustand、原子级细颗粒选 Jotai、超大型团队强审计才选 Redux Toolkit**。

**痛点与直觉**：

以前写 React 动辄把用户信息、商品列表、分页缓存、弹窗开关、主题色全一股脑塞进一个大 Redux Store，光写个加载状态就要配 `FETCH_START`、`FETCH_SUCCESS`、`FETCH_FAIL` 一堆模板代码，最后还得自己手写「接口超时过期重拉、窗口切回来自动刷新、乐观更新回滚」。把「**服务端数据的本地缓存副本**」和「**纯客户端自己的界面状态**」拆开治，80% 的全局状态代码直接消失！

**核心机制**：

```
全局状态一刀切两半：
  ├── 1. 服务端状态（接口拉回来的缓存数据：列表/详情/权限）──► TanStack Query / SWR
  │      自带：缓存去重、后台静默更新、失效重试、分页与乐观更新（不要手塞进 Redux！）
  └── 2. 客户端状态（真正留在浏览器里的状态）：
         ├── 局部/低频配置（主题/Locale）        ──► React Context + useMemo
         ├── 通用轻量全局状态（Store 集中式）    ──► Zustand（无 Provider，selector 精确防重渲染）
         ├── 高频原子交叉派生（表单画布/编辑器） ──► Jotai（自底向上原子订阅）
         └── 强规范、复杂状态流/时间旅行追溯     ──► Redux Toolkit
```

1. **分清「服务端状态」是第一原则**：接口吐回来的数据本质只是后端数据库的**过时缓存快照**，它需要缓存键、Stale-While-Revalidate 自动刷新、请求去重和错误重试——这是 TanStack Query / SWR 的主场，别往客户端 Store 里生搬。
2. **Zustand 成为现代 React 客户端状态第一主流的原因**：不需要在根节点套一层 `<Provider>`、API 极其精简、支持脱离开组件在普通函数里读写，更重要的是靠 **`useStore(s => s.count)` 选择器**做到只有关心的那个字段变了才重渲染。
3. **Jotai（自底向上原子化）vs Redux Toolkit（自顶向下单向规范）**：画布/复杂多联动表格每个单元格只想订阅自己那一个原子状态用 Jotai（替代旧 Recoil）；几十人团队需要强制规范 Action 轨迹、中间件日志或时间旅行调试用 Redux Toolkit（RTK 已消灭当年 Redux 的繁琐样板代码）。

**考场口述**：

「React 状态管理选型我先做一刀切分：**服务端状态和客户端状态分开管**。所有来自后端接口的数据（带过期、去重、失败重试、切屏自动刷新需求）统一交给 **TanStack Query 或 SWR**，不要硬塞进全局 Store；剩下的纯客户端 UI 状态再按规模挑：低频主题配置用 **Context**；绝大多数中大型项目首选 **Zustand**，不用包 Provider、API 极简且自带 selector 精确订阅防重渲染；如果是画布编辑等高频颗粒度联动用原子化的 **Jotai**；只有超大型团队需要强规范 Action 审计和 Redux DevTools 时间旅行调试时，才选 **Redux Toolkit**。」

**面经**：

- 27 届前端高频汇总：Vue Pinia/Vuex 与 React 状态管理选型对比。https://www.nowcoder.com/discuss/889546972099584000

### 24.受控组件和非受控组件有什么区别？

**记忆锚点**：**受控组件把值死锁在 React `state` 里（随时能校验拦截改格式，但每次按键重渲染）；非受控把值留在真实 DOM 自己兜里，提交时拿 `ref` 或 `FormData` 一次掏出来（大表单快，`<input type="file">` 只能非受控）**。

**痛点与直觉**：

你在写一个有 80 个输入框的企业配置表单，如果每个框全做成受控组件 `value={form.a} onChange={...}` 挂在顶层，用户每敲一个字母整个 80 格大表单连带重渲染一遍，打字都能卡出残影；反过来如果是密码强度实时提示、手机号自动加空格或两框联动禁用，非受控在打字途中根本拦不住输入内容！看清场景再用。

**核心机制**：

```tsx
// 受控组件：React state 是唯一数据源，每次输入都经过 React 管教
<input value={name} onChange={(e) => setName(e.target.value.trim())} />

// 非受控组件：DOM 自己管值，初始化传 defaultValue，提交时靠 ref 或 form.onSubmit(FormData) 读取
<input defaultValue="alice" ref={inputRef} />
<input type="file" ref={fileRef} />  // 文件选择器出于浏览器安全只读，只能非受控！
```

1. **受控赢在「实时可控与联动」，非受控赢在「零重渲染高性能」**：需要输入即格式化（如限输入数字）、实时禁用提交按钮、跨字段联动校验选受控；大表单提交前才校一次或配合原生文件框选非受控。
2. **文件上传 `<input type="file">` 天生只能非受控**：处于安全策略，JS 绝不允许通过 `value="..."` 强行把用户电脑里的本地文件路径塞进 `<input type="file">`，所以它的值永远只由浏览器 DOM 管理、通过 `ref` 或事件读取。
3. **现代大表单主流方案（React Hook Form / React 19 Form Actions）**：像 `react-hook-form` 默认利用非受控 `ref` 注册字段收集数据，做到按键零整表重渲染、只在报错或提交时精准更新局部错误提示；React 19 的 `<form action={fn}>` 配合 `FormData` 也天然推广轻量的非受控表单流。

**考场口述**：

「受控组件和非受控组件的区别在于**表单数据的『唯一数据源』在 React state 还是在真实 DOM 里**。**受控组件**把 `value` 绑定到 React state 并通过 `onChange` 同步更新，优点是能实时拦截格式化、实时校验和做字段联动，缺点是每次按键都触发组件重渲染；**非受控组件**用 `defaultValue` 给初值，数据留在 DOM 里，提交时再通过 `ref` 或 `FormData` 读取，大表单性能极佳，而且 `<input type="file">` 因为浏览器安全限制只能是非受控的。实际大型表单里一般用 **React Hook Form** 这种基于非受控 `ref` 的库，兼顾性能与校验体验。」

## 面经汇总索引

| 公司 / 轮次 | 原题 | 对应节 |
| --- | --- | --- |
| 字节 · 一面（2025-10-09） | Vue 与 React 的区别、Vue 双向绑定原理 | 1、2 |
| 字节 · 剪映一面 | `useState` 闭包陷阱、`setState` 为什么不能立刻拿到新值 | 3、7 |
| 字节 · 一面 | Reconciler 如何遍历 Fiber、DOM 树与 Fiber 树区别、为何用 MessageChannel 不用 `setTimeout` | 4、5 |
| 阿里 · 提前批一面 | Fiber 上留哪些信息；Hooks 状态存在哪、为什么必须写在最上层 | 4、8、10 |
| 字节 · 剪映三面 | Diff 算法复杂度、没有 key 时复杂度 | 6 |
| 影石 · 一面 | 为什么用 Hooks 不用 class、自定义 Hook 与普通函数的区别 | 9、15 |
| 字节 · 一面（75 分钟） | SSR / RSC / CSR | 18 |
| 字节 · 一面 | 父组件重渲染如何防止子组件重渲染 | 19 |
| 字节 · 剪映二面 & 一面 | 组织树节点卡顿与列表滚动卡顿怎么排查优化 | 20 |
| 27 届前端高频汇总 | Vue 2/3 响应式、React 18/19 并发特性、状态管理选型 | 1、16、23 |

来源：27 届前端高频汇总 https://www.nowcoder.com/discuss/889546972099584000 ；字节一面 https://www.nowcoder.com/discuss/868205678375010304 ；剪映一面/二面/三面 https://www.nowcoder.com/discuss/839496349576855552 ；影石一面 https://www.nowcoder.com/discuss/792836776233562112 ；阿里提前批 https://www.nowcoder.com/discuss/353158247416799232 ；字节 75 分钟 https://www.nowcoder.com/discuss/799382455135293440 ；字节一面 2025-10-09 https://www.kuazhi.com/post/716286102.html ；字节防重渲染面经 https://www.nowcoder.com/feed/main/detail/e0c62c65730b40d181ccea8c9e839f79

## 依据

- React Compiler v1.0 官方发布说明（2025-10）：https://react.dev/blog/2025/10/07/react-compiler-1
- React 官方版本记录（React 19 / 19.2 / 19.3）：https://react.dev/versions

## 这一篇没写的东西

- **Vue 完整生态与 Pinia 源码**：仅在第 1、2 节做框架选型与响应式底层对照，不单开 Vue 篇。
- **Next.js / React Router 具体路由 API**：属于元框架层，仅在第 17、18 节交界点明 RSC 与流式 SSR 关系。
- **构建分包、Tree Shaking 与产物优化**：在工程化篇。
