# gRPC

对标微服务里的远程调用。字节 CloudWeGo（Kitex / Hertz / Netpoll）、Gin、GORM 等框架单列在「Go 框架与字节栈」篇。

每一节按四步法编排：**记忆锚点**（一句口诀）→ **痛点与直觉**（为什么这么设计 + 生活类比）→ **核心机制**（空间图 + 3 个核心组块）→ **考场口述**（30 秒第一人称串词）。

## RPC 基础

### 1.🌟RPC 和 REST 有什么区别？

**记忆锚点**：**REST 是「按网址管资源」（文本直观、浏览器直接用）；RPC 是「像调本地函数一样调内网服务」（强契约、二进制高性能）**。

**痛点与直觉**：

对外给网页或第三方开发者发接口，需要用 `curl` 一眼看懂、浏览器直接调试——REST 的 `GET /users/42` 加 JSON 再顺手不过。但到了后端微服务内部，几十个服务每秒互调百万次：每回都拼 URL、手工对齐 JSON 字段名、写一堆 HTTP 客户端胶水代码，既慢又容易因为改个字段名线上悄无声息炸掉。RPC 直接给你生成好强类型客户端桩代码，调远程像调本地函数 `userCli.GetUser(ctx, req)` 一样严丝合缝。

**核心机制**：

```
REST (HTTP/1.1+2 + JSON)               gRPC (HTTP/2 + Protobuf)
  面向资源 URI + 动词 (GET/POST)         面向服务与方法签名 (.proto 强类型 IDL)
  文本可读，浏览器 / curl 原生支持       二进制压缩小快，浏览器需 grpc-web 代理
  通常一问一答（流式需靠 SSE / WS）      原生支持四种流式 + deadline 链路传递
```

1. **内部服务走 RPC，对外开放走 REST**：微服务间高频调用选 gRPC / Kitex（强契约 + 多路复用 + 二进制高吞吐）；对浏览器和外部合作方暴露网关走 REST（调试友好、缓存和生态成熟）。
2. **契约演进与代码生成是硬核优势**：`.proto` 一份定义同时生成 Go/Java/Python/TS 客户端服务端桩代码，字段类型错在编译期就被拦死，不用靠口头对齐文档。
3. **三类不该强上 gRPC 的场景**：浏览器直连（要配 grpc-web 代理）、对外公开三方接口、或结构极度动态不定的配置数据。

**考场口述**：

「RPC 和 REST 核心区别在**抽象模型与协议定位**。REST 围绕资源和 HTTP 动词设计，常用 JSON 文本，可读性强、浏览器和 `curl` 原生就能调，适合对外网关和公开 API；gRPC 则围绕远程函数调用抽象，用 `.proto` 定义强类型契约、走 HTTP/2 和 Protobuf 二进制，体积小、解析快、天然支持流式和链路超时传递，适合微服务内部高频通信。所以大厂常见架构是**外层 API 网关接 REST/Hertz，内网微服务间走 gRPC 或 Kitex**。」

### 2.🌟Protobuf 为什么比 JSON 小？

**记忆锚点**：**不传字段名只传字段号、整数用变长编码、默认值全省略、没有引号花括号废话**。

**痛点与直觉**：

JSON 发十万条用户数据，每一条都要重复发送 `"user_name":`、`"age":` 这些长字段名和一堆引号冒号大括号——真正有用的数据可能才占两成，八成带宽全拿去传结构废话了。Protobuf 把字段名提前留在双方共同持有的 `.proto` 字典里，网上传的只有「1 号字段值、2 号字段值」，像**发电报只报密码编号**，体积往往只有 JSON 的几分之一，解析速度也免了词法扫描直接按字节位移解。

**核心机制**：

```
JSON (42 字节)      : {"userName":"alice","age":20,"vip":false}
Protobuf (约 10 字节): [Tag:1+len+"alice"] [Tag:2+varint(20)]  (vip=false 为默认值不传!)
  Tag = (field_number << 3) | wire_type
  Varint 整数编码：小数字 (<128) 只占 1 字节，高位最高 bit 表示后续是否还有字节
```

1. **消灭重复键名与文本符号**：字段名不进网络包，靠 `Tag`（字段号 + 线类型）定位，省掉全部双引号、冒号、逗号和空格。
2. **Varint 变长整数压缩**：业务里 ID、状态码、数量大多是小整数，`int64` 在定长里要占 8 字节，在 Varint 下小于 128 只需 1 字节（缺点是负数若用普通 `int32` 补码会占 10 字节，所以负数多用 `sint32` ZigZag 编码）。
3. **proto3 零值省略 + 免反思直接生成码解包**：默认值（0、`false`、`""`）默认压根不写进报文；缺点则是抓包不可读（没 `.proto` 解不出来）、必须守好字段号兼容纪律。

**考场口述**：

「Protobuf 比 JSON 小得多主要有四个原因：第一，**不传输字段名**，双方通过 `.proto` 约定编号，网络上只发轻量的字段号加类型 Tag；第二，**没有引号、冒号、花括号**这些文本分隔符；第三，整数使用 **Varint 变长编码**，小整数只占 1 个字节，比字符串数字和定长更省；第四，proto3 下**默认值字段直接省略不传**。此外解析时直接按字节顺序位移解码，不需要像 JSON 那样做词法扫描和反射。代价就是二进制抓包不可读、调试依赖工具，而且必须严格遵守 schema 兼容性规则。」

### 3.🌟Protobuf 的字段号有什么讲究？

**记忆锚点**：**字段号是契约灵魂，上线绝不改不复用；1–15 只占 1 字节留给高频字段，删掉的号必写 `reserved` 封墓**。

**痛点与直觉**：

刚上线时 `1` 号字段叫 `old_status`，半年后需求改了，你顺手把 `1` 号删掉改写成一个新字段 `1: string title`——结果老版本客户端发来的包里 `1` 号还是个整数，新服务端拿字符串规则去解当场反序列化崩溃或读出乱码！Protobuf 靠字段号认字段不靠字段名，所以**删掉的字段号必须立碑封存（`reserved`），永远不许别人再去捡来用**。

**核心机制**：

```proto
message User {
  reserved 5, 8 to 10;      // 封存旧字段号，防止后人误复用
  reserved "old_field";     // 同时封存旧字段名，防 JSON 映射冲突
  int64  id   = 1;          // 1–15：Tag 仅占 1 字节，留给最高频字段！
  string name = 2;          // 16–2047：Tag 占 2 字节（19000–19999 为官方保留禁区）
}
```

1. **1–15 是黄金 1 字节编码位**：Tag 由 `(字段号 << 3) | 3位线类型` 拼成，因为 Varint 最高位留作延续标记，前 4 位只能装 1–15。超过 15 号每个字段白多花 1 字节。
2. **删字段必须 `reserved`，加字段天然兼容**：老客户端收到新加的字段会静默放进 `unknown fields` 跳过不报错；但老字段一旦删除而不写 `reserved`，后来人不小心重新占用了那个数字就会引发跨版本解析事故。
3. **跨类型改兼容看 Wire Type**：`int32` ↔ `int64` ↔ `bool` 都是 Varint 互相兼容（小心大数截断）；`string` ↔ `bytes` 都是 Length-delimited 长度前缀兼容；但 `int64` 改成 `string` 或 `fixed64` 必崩。

**考场口述**：

「Protobuf 的字段号就是线上协议的唯一身份标识，**一旦上线绝对不能修改也不能复用**。核心讲究有三点：第一，**1 到 15 号编码只占 1 个字节**（16 到 2047 占 2 字节），所以 1–15 要优先留给出现最频繁的字段，而 19000 到 19999 是官方保留区间不能用；第二，**删掉废弃字段时必须用 `reserved` 把编号和名字一起锁死**，防止后续同事误复用导致新老客户端数据错乱；第三，兼容演进上新增字段是安全的，老端会自动忽略，同属 Varint 的 `int32` 和 `int64` 等也能兼容。」

## HTTP/2 与传输

### 4.🌟为什么 gRPC 用 HTTP/2？

**记忆锚点**：**一条 TCP 长连接上并发跑成百上千条互不阻塞的 RPC 流（多路复用），外加二进制分帧流式和 HPACK 头部压缩**。

**痛点与直觉**：

HTTP/1.1 的痛点是**队头阻塞 + 文本重复啰嗦**：同一条 TCP 连接上必须等前一个请求的响应彻底收完，下一个请求才能发出，否则就要开一堆 TCP 连接压垮端口；而且每次请求都要把几百字节一模一样的 Header 原封不动重发一遍。HTTP/2 把一根水管升级成了**贴着编号的多车道高速公路**：每个请求变成带 `Stream ID` 的二进制小帧，交错塞进同一根连接里并发收发，互不等待。

**核心机制**：

```
HTTP/1.1：1 条连接同时跑 1 个请求（必须等上一个回完才能发下一个）
HTTP/2  ：1 条 TCP 连接 ──► [Frame Stream 1] [Frame Stream 3] [Frame Stream 1] ... 多路复用！
          ├── 二进制分帧：天然支撑单向/双向流式收发
          ├── HPACK 头部压缩：重复 metadata / header 建索引表只传代号
          └── 残留限制：丢 1 个 TCP 包时，整条连接的全部 Stream 仍要在内核等重传（TCP 队头阻塞）
```

1. **多路复用压榨单连接吞吐**：一个客户端对一个下游只维持一条长连接，就能同时并发发成百上千个 RPC，大幅降低握手与连接维护数。
2. **二进制分帧是四类流式的基础**：请求头（HEADERS 帧）和消息体（DATA 帧）拆成带 `Stream ID` 的小块发送，服务端就能随时先往回吐流帧，不用等整条消息攒满再发。
3. **客观指出 HTTP/2 没解决 TCP 层队头阻塞**：应用层队头阻塞消除了，但如果底层网络丢了一个 TCP 数据包，操作系统 TCP 协议栈还是会卡住整条连接上所有正在飞的 Stream 等重传（彻底解决要靠基于 UDP 的 QUIC / HTTP/3）。另外浏览器 JS 无法精细控制 HTTP/2 帧和 trailer，所以浏览器端仍要 grpc-web 代理。

**考场口述**：

「gRPC 选择 HTTP/2 主要有三个原因：第一是**多路复用**，允许在同一个 TCP 连接上通过不同的 Stream ID 并行交错收发成百上千个 RPC 请求，彻底解决了 HTTP/1.1 的应用层队头阻塞并省掉大量连接数；第二是**二进制分帧**，帧自带流标识和结束标记，天然支撑服务端流、双向流和 Trailer 传 `grpc-status` 错误码；第三是 **HPACK 头部压缩**，能把每次 RPC 重复携带的 metadata 压缩传输。不过也要知道，HTTP/2 在底层丢包时**依然存在 TCP 层的队头阻塞**。」

### 5.🌟gRPC 有哪四种流？

**记忆锚点**：**按「哪边连续发多条」分成 1-1 一元、1-N 服务端流、N-1 客户端流、N-N 双向流；双向流的收发两根管彻底独立互不等**。

**痛点与直觉**：

普通 RPC 是一发一收（1-1），但遇到大模型打字机流式吐字、导出百万行账单（服务端吐 N 条）、或者大文件分片上传（客户端发 N 片）时，一次一问一答要么内存直接攒爆，要么反复建请求太慢。gRPC 在 `.proto` 参数或返回值前加个 `stream` 关键字，就把一条请求变成了可持续推送的数据通道。

**核心机制**：

```
1. 一元 RPC (Unary)        ：Req ──► Resp              （普通接口）
2. 服务端流 (Server Stream)：Req ──► Resp1, Resp2...   （订阅、大列表流式吐、AI 流式）
3. 客户端流 (Client Stream)：Req1, Req2... ──► Resp    （分片上传、批量上报）
4. 双向流 (Bidi Stream)    ：Req1, Req2... ◄══► Resp1, Resp2... （实时对话、协同）
```

1. **`.proto` 语法一眼区分**：`stream` 放在返回值前是服务端流，放在参数前是客户端流，两边都加就是双向流。
2. **双向流的读写完全异步独立**：客户端可以一口气连发 10 帧再关发送方向（`CloseSend`），也可以一边开着 `Recv` 协程收、一边开着 `Send` 协程发——实现时千万别写成「两边都在死等对方先发第一帧」的死锁。
3. **流式中途出错靠 HTTP/2 Trailer 传状态码**：流刚开始时 HTTP/2 响应头早就回了 `200 OK`，中途业务翻车没法改 HTTP 状态码，于是 gRPC 在流结尾的 `HEADERS` 尾帧（Trailer）里塞进 `grpc-status` 和 `grpc-message`，客户端在 `Recv()` 读到 `io.EOF` 或报错时才能拿到真正错误。

**考场口述**：

「gRPC 按客户端和服务端各自发一条还是发多条，分为四种通信模式：**一元 RPC**是一问一答；**服务端流**是客户端发一次请求、服务端连续推送多条响应，适合大结果拉取或实时订阅；**客户端流**是客户端连续发分片、服务端最后回一次汇总，适合上传或批量上报；**双向流**两边都能独立异步地收发多条消息。实现双向流时要注意两个方向的通道独立，通常开独立协程收发避免互相干等死锁；另外因为流开始后 HTTP 状态码已经是 200，中途出错都是靠流尾部的 Trailer 里的 `grpc-status` 传给客户端的。」

### 6.gRPC 的消息大小有限制吗？

**记忆锚点**：**默认接收上限 4MB、发送不主动卡；单条消息要整块吃进内存解码，传大文件别傻调上限，改走流式分片**。

**痛点与直觉**：

一个 RPC 帧进内存后，gRPC 需要把整条 Protobuf 消息全部收齐、解包成完整的 Go 结构体才能交给你的 handler。如果不设防，别人恶意发一个 2GB 的包或者业务不小心吐出 500MB 大列表，服务瞬间就会 OOM 崩掉！所以 gRPC 把默认接收门坎锁在 **4MB**。

**核心机制**：

```go
// 服务端 / 客户端各自管自己的最大接收尺寸（默认 4MB，超限报 ResourceExhausted）
srv := grpc.NewServer(grpc.MaxRecvMsgSize(16 * 1024 * 1024))
conn, _ := grpc.NewClient(addr, grpc.WithDefaultCallOptions(grpc.MaxCallRecvMsgSize(16<<20)))
```

1. **卡的是接收端，超限返回 `ResourceExhausted`**：默认单个消息最大接收 `4MB`（`4 * 1024 * 1024`），默认发送上限几乎不卡（`MaxInt32`）；只要接收方没调大就会当场拒收报错。
2. **为什么不能顺手设成几百 MB**：Protobuf 消息不是边读字段边释放的，解包时整条原始字节缓冲 + 反序列化后的结构体树全躺在堆上，十几个并发请求就够把容器炸掉。
3. **超过几 MB 的正规解法是流式分片或对象存储**：几十 MB 以上的导出、文件传输直接走客户端/服务端流按 64KB–1MB 切块，或者上传到 TOS/OSS 后在 RPC 里只传一个 URL。

**考场口述**：

「有，gRPC 默认的**单条消息接收上限是 4MB**（发送端默认基本不限制）。如果某次请求或响应超过 4MB，接收方会直接拒绝并返回 `ResourceExhausted` 错误。设这个防御性上限是因为 Protobuf 解码需要把整条消息收齐到内存再反序列化，不设上限很容易被异常大包打到 OOM。虽然可以通过 `MaxRecvMsgSize` 调大一点，但如果是几十 MB 以上的传输，正规解法绝对不是把上限调到几百 MB，而是改用 gRPC 流式分片传输，或者走对象存储只传文件地址。」

## 超时、取消、重试

### 7.🌟deadline 是怎么传播的？

**记忆锚点**：**传的是「还剩几秒死」的倒计时（`grpc-timeout` 头），下游拿到的是扣掉已耗时间的剩余寿命，整条链路共享同一个死线**。

**痛点与直觉**：

假设网关总共只愿意等 1 秒，请求链路 `A -> B -> C -> D` 串了四层。如果每一层各自傻傻设一个独立的「超时 1 秒」，B 卡了 900ms 才把请求发给 C，C 以为自己还有整整 1 秒慢慢磨蹭——其实用户在第 1 秒整早就断开走了，B、C、D 还在白忙活甚至越雪球越滚越慢！gRPC 通过 HTTP/2 请求头 `grpc-timeout` 沿整条调用树**递减接力**，只要上头时间归零，下面所有人一起踩刹车。

**核心机制**：

```
客户端总预算 1000ms ──(耗时 150ms)──► 到达服务 B
                                        ├── gRPC 读请求头 grpc-timeout: 850m
                                        ├── 自动给 B 的 handler 生成只剩 850ms 的 ctx！
                                        └── B 再调用 C 时自动扣除自身耗时再往下传剩余毫秒
```

1. **为什么传相对剩余时间（Timeout），却叫截止死线（Deadline）**：传绝对时间戳最怕两台服务器时钟不同步差几秒！gRPC 用「还剩多少毫秒 `grpc-timeout`」在线路上传输，服务端收到当场用自己本机时钟加出局部 `ctx` 截止点，既避开了时钟漂移，又实现整条链路同生共死。
2. **服务间传同一套 `ctx` 就会自动接力**：只要你在服务端 handler 里拿收到的 `ctx` 去调下游（或者用 `context.WithTimeout` 设一个更短的局部上限），gRPC 拦截器和拨号层会自动把剩余时间继续写进下一个请求头往下传；一旦自己另起一个 `context.Background()`，链路就断了！
3. **生产铁律：每条 RPC 必须设 deadline**：不设死线的调用一旦碰到下游死锁或慢 SQL，会像毒气一样沿上游把整个微服务的连接池与协程耗尽。

**考场口述**：

「gRPC 实现全链路超时传播靠的是 HTTP/2 头部里的 **`grpc-timeout`**。客户端发起前用 `context.WithTimeout` 定好截止时间，发请求时 gRPC 会把它换算成剩余时长放进 `grpc-timeout` 头传给服务端；服务端框架收包后自动解析这个剩余时间，创建一个带截止点的子 `context` 交给业务逻辑；业务逻辑只要把这个 `ctx` 继续透传给下一跳 RPC，剩余时间就会沿整条调用树层层递减。注意两点：传剩余时长而不是绝对时间戳是为了避开服务器时钟漂移；而且生产环境绝不能不设 deadline，也不要随便另起 `context.Background()` 把传播链掐断。」

**面经**：

- 腾讯 · C++ 一面：deadline、取消和重试怎么互相影响。https://www.nowcoder.com/discuss/907356052906131456

### 8.🌟重试要注意什么？

**记忆锚点**：**重试只能重「幂等请求」且「可重试状态码」，吃的是同一段剩余 deadline，必须配指数退避与重试预算防雪崩**。

**痛点与直觉**：

下游刚好遇到一个瞬间抖动返回 `UNAVAILABLE`，自动重试一次确实能把成功率救回来。但如果不管三七二十一所有接口开 3 次重试——「创建订单扣款」被连调 3 次直接多扣三份钱；下游已经过载快死掉时，全网 3 倍重试风暴直接把下游锤进彻底宕机；或者最后剩下的 deadline 只有 20ms 还傻傻重试，纯属浪费带宽。

**核心机制**：

```
重试四道闸门：
  1. 幂等性守门：只重读接口或带幂等键的写接口（扣款/下单不带幂等键严禁自动重！）
  2. 状态码守门：只重 UNAVAILABLE 等瞬时错误；INVALID_ARGUMENT / NOT_FOUND / PERMISSION_DENIED 绝不重
  3. 死线共享：第 1、2、3 次尝试共用最初那一份 deadline，剩余时间耗尽立刻终止
  4. 防雪崩：加指数退避 + 随机抖动（Jitter）+ 重试预算（Retry Throttling，如超过 10% 停重）
```

1. **重哪几个码、不重哪几个码**：`UNAVAILABLE`（连接断或服务不可达）最适合重；参数错（`INVALID_ARGUMENT`）、没权限（`PERMISSION_DENIED`）、找不到（`NOT_FOUND`）重一万遍结果还是一样，白加压。
2. **退避抖动与重试预算（Retry Budget）防雪崩**：gRPC 内置 `service config` 支持 `retryPolicy`（配置 `initialBackoff`、`maxBackoff`、`backoffMultiplier`）以及 `retryThrottling`（统计失败令牌桶，下游大片挂掉时自动暂停重试）。
3. **对冲请求（Hedged Requests）与重试的区别**：普通重试等超时失败了再发第二份；对冲请求是在延迟超过 P95 阈值还没回时提前再并发发一份给另一台副本抢速度——同样必须严格幂等。

**考场口述**：

「gRPC 里做重试必须把住四个原则。第一是**只重试幂等操作**，非幂等写接口如果不带幂等键绝不能自动重试；第二是**区分状态码**，只对 `UNAVAILABLE` 这类瞬时故障重试，参数错误、无权限和找不到资源重试没有意义；第三是**所有重试共享同一份剩余 deadline**，总时间一到立刻停止，不能重置计时；第四是**防重试风暴**，必须配合指数退避加随机抖动，并设置重试预算或熔断限流，避免下游刚抖动或过载时被全网 3 倍重试流量直接打死。」

**面经**：

- 腾讯 · C++ 一面：deadline、取消和重试怎么互相影响。https://www.nowcoder.com/discuss/907356052906131456

### 9.服务端怎么感知客户端取消？

**记忆锚点**：**客户端一取消或断连，HTTP/2 发 `RST_STREAM` 帧；服务端业务里盯紧 `ctx.Done()` 立刻停算退场，别当聋子继续空烧 CPU**。

**痛点与直觉**：

用户点了一下复杂导出报表，等了半秒嫌慢把页面关了。客户端早就取消了请求，但很多服务端的 Go handler 写了一个耗时 10 秒的循环查库，全程根本没看一眼 `ctx.Done()`，照样把剩下的 9.5 秒算完、查完几十万行数据库，最后往已经关闭的连接一写才发现人早就走了！不仅浪费自己的 CPU，还把下游数据库拖死。

**核心机制**：

```
客户端 cancel() / 超时 ──► 发送 HTTP/2 RST_STREAM 帧 ──► 服务端自动关闭 handler ctx.Done()
                                                           │
服务端正确响应：select { case <-ctx.Done(): return nil, status.FromContextError(ctx.Err()).Err() ... }
```

1. **协议层信号如何抵达**：当客户端 `ctx` 取消或超时，gRPC 客户端底层会立刻向该流发送一个 HTTP/2 `RST_STREAM(CANCEL)` 帧；服务端收到后马上触发自己 `handler` 参数里的 `ctx` 取消，关闭 `ctx.Done()`。
2. **一元接口与流式接口怎么接信号**：一元接口把 `ctx` 透传给 SQL/Redis/下游 RPC，长循环里定期 `select { case <-ctx.Done(): return ... }`；流式接口直接监听 `stream.Context().Done()`，同时发送 `stream.Send()` 也会报错退出。
3. **返回标准 gRPC 状态码**：用 `status.FromContextError(ctx.Err()).Err()` 把 Go 原生 `context.Canceled` / `DeadlineExceeded` 转换成标准的 `codes.Canceled` / `codes.DeadlineExceeded`，方便监控指标按正确原因归类。

**考场口述**：

「客户端主动取消或到达 deadline 时，底层会立刻发 HTTP/2 的 **`RST_STREAM`** 控制帧给服务端，服务端框架收到后会关闭对应请求 `ctx` 的 `Done()` 通道。所以服务端感知取消的标准做法，就是在长耗时循环或阻塞等待里监听 `<-ctx.Done()`（流式 RPC 监听 `stream.Context().Done()`），同时把 `ctx` 透传给数据库和下游调用。一旦触发取消，立刻释放资源并返回 `status.FromContextError(ctx.Err()).Err()`，避免客户端早就走了服务端还在白烧 CPU 和连接池。」

## 连接与负载均衡

### 10.🌟gRPC 的连接复用是怎么做的？

**记忆锚点**：**一个 `ClientConn` 在进程内长期复用，底层一条 HTTP/2 TCP 长连接通过多路复用扛起成百上千并发 RPC；不要每次调都新建连接**。

**痛点与直觉**：

写 HTTP/1.1 短连接时每次调接口都要重新三次握手加 TLS 握手，并发一高不仅延迟暴涨，本地端口还会耗尽在 `TIME_WAIT` 里。gRPC 的客户端连接对象（`grpc.ClientConn`）天生是线程安全且带后台重连和连接管理的：一个 `ClientConn` 对象在启动时建好放进全局或依赖注入单例，全服务千万个协程同时拿它发 RPC，底层在一条或数条 HTTP/2 连接上多路复用飞出去。

**核心机制**：

```
业务协程 1 ──┐
业务协程 2 ──┼──► 全局复用单个 *grpc.ClientConn ──► 1 条(或少量) HTTP/2 长连接 ──► 多 Stream 并行
业务协程 N ──┘         （内置健康检查、断线自动指数退避重连、空闲保活 Keepalive）
```

1. **进程启动建一次、长期持有、退出时 `Close()`**：每次请求调一次 `grpc.NewClient` / `Dial` 再用完 `Close`，相当于把连接复用和多路复用全部废掉，直接退化成高延迟短连接且泄漏文件描述符。
2. **`grpc.NewClient`（推荐）与旧 `Dial` 的懒连接差异**：`grpc.NewClient`（gRPC-Go 1.63+ 推荐替代旧 `Dial`）是**默认懒连接**的——创建对象本身不发起网络 I/O 也不会立刻报错，等到第一次实际发 RPC 时才异步建连；断网后会在后台按指数退避自动重连。
3. **什么时候才需要多条物理连接**：单条 HTTP/2 TCP 连接受单核内核处理或 `MAX_CONCURRENT_STREAMS` 限制（常见默认 100–250），或者客户端要连多台后端节点做负载均衡时——这时候也不用手写连接池，交给下文内置的负载均衡器给每个后端节点维护一条子连接（`SubConn`）即可。

**考场口述**：

「gRPC 通过**全局复用单个 `ClientConn` 对象**配合底层 **HTTP/2 多路复用**来实现连接复用。`ClientConn` 是并发安全的，应用启动时创建一次并长期持有，所有业务协程并发调用都会被复用到底层长连接的多个并行 Stream 上，断线后内部也会自动指数退避重连；所以**绝不能每次调用都新建和关闭连接**。如果单条连接遇到单核网卡瓶颈或并发 Stream 上限，或者后面挂了多个服务端实例，只需要配合内置客户端负载均衡管理多个后端 SubConn，通常不需要业务自己再造连接池。」

### 11.gRPC 的负载均衡怎么做？

**记忆锚点**：**别把 gRPC 直接扔在 K8s 默认 L4 Service 后面（长连接粘死单台 Pod）；正道是「Headless 无头服务 + 客户端 LB」或「七层 Envoy/Mesh 代理」**。

**痛点与直觉**：

在 K8s 里直接通过普通 `ClusterIP Service` 调 gRPC，经常遇到诡异事故：明明后端扩了 10 个 Pod，监控看 1 号 Pod CPU 打满 100%，另外 9 个 Pod 全在 0% 发呆！因为 K8s 默认 Service 走的是 **L4（传输层 TCP）负载均衡**，只在建 TCP 连接那一瞬间选一台 Pod，而 gRPC 把千万个请求全复用在**同一条 TCP 长连接**里，结果整整一周所有流量全死死焊死在那一台 Pod 上。

**核心机制**：

```
踩坑：Client ──(1条HTTP/2长连接)──► K8s L4 Service ──(永远粘死!)──► Pod 1 (Pod 2..10 饿死)

正解 1（客户端侧 LB）：Client 靠 Resolver (DNS/etcd/Headless Service) 拿到全部 Pod IP，内置 P2C/RR 轮询打散
正解 2（L7 代理/Mesh）：Client ──► Envoy / Istio / 七层网关（拆开 HTTP/2 Stream 再按请求级分发）
```

1. **为什么 L4 搞不定 HTTP/2 长连接**：HTTP/1.1 短连接时代每条请求建新连接，L4 还能顺便打散；HTTP/2 长连接一连几个月不关，L4 根本看不见里面的请求边界，只能把整条水管死死绑给一台机器。
2. **客户端侧 LB（性能最高、少一跳代理）**：在 K8s 里把 Service 配成 `clusterIP: None`（Headless），配合 gRPC 的 `dns:///`（或 etcd/Consul 服务发现 Resolver）拿到全量后端 IP 列表，客户端给每台机器建一条 `SubConn`，用 `round_robin` 或 `pick_first`（或 ByteDance Kitex 常用的 P2C）按每次 RPC 轮流分发。
3. **服务端侧 L7 代理 / Service Mesh（对业务最透明）**：客户端照旧只管连 Envoy 或本地 Sidecar，由支持 HTTP/2 的七层代理把单个长连接里的多路请求拆开，按每次 RPC 重新均衡分给所有后端 Pod。

**考场口述**：

「gRPC 负载均衡和普通短连接最大区别在于：**因为 HTTP/2 复用长连接，传统的 L4 四层负载均衡会失效，所有请求会被同一条 TCP 连接粘死在某一个后端实例上**。工程上主要有两种解法：第一种是**客户端侧负载均衡**，通过 etcd、Consul 或 K8s Headless Service 的服务发现 Resolver 拿到所有节点 IP 列表，在客户端用 `round_robin` 等策略给每个节点建连接并按请求分发，少一跳代理延迟最低；第二种是**七层代理或 Service Mesh**（如 Envoy、Istio），由七层网关在 HTTP/2 请求级别拆流再均衡打散给后端。」

### 12.怎么优雅关闭 gRPC 服务？

**记忆锚点**：**先摘注册中心等流量切走（`preStop`），再调 `GracefulStop()` 拒新客等老客，最后设个超时定时器兜底 `Stop()` 强杀**。

**痛点与直觉**：

滚动发布重启服务时，如果直接 `kill -9` 或调 `srv.Stop()`，正在执行到一半的扣款、写库 RPC 连接会被暴力切断，客户端直接收到 `Unavailable` 报错抖动；但如果死等 `srv.GracefulStop()`，万一客户端挂着一条永远不断开的双向长流，K8s 直到杀掉容器前新版本都切不上去。必须「先断上游来路 + 温柔等在途结束 + 超时强收」。

**核心机制**：

```
收到 SIGTERM / SIGINT：
  1. 从服务发现摘除节点 + K8s preStop sleep 几秒（让上游客户端先感知不再往这台发新请求！）
  2. 调 srv.GracefulStop()：立刻拒收新连接与新流，发送 GOAWAY 帧通知客户端重连别台，等已进来的 RPC 跑完
  3. 挂一个如 15s 的兜底定时器：若到时间还有长流卡着不退，调 srv.Stop() 强制关闭释放
```

1. **`GracefulStop` 自己没有超时机制**：遇到一直开着的流式长连接，它会一直阻塞卡死到 K8s `terminationGracePeriodSeconds` 强发 `SIGKILL`；所以工程标准写法一定是**把 `GracefulStop()` 放进协程，配合 `time.After` 超时调 `Stop()`**。
2. **千万别忘了「先摘流、再关服」顺序**：如果注册中心还没把实例摘干净、上游还在发请求过来，刚调 `GracefulStop` 就可能撞出少量连接拒收错误；先标不健康或 `preStop` 等几秒，再停服就能做到发布零抖动。
3. **收到 `GOAWAY` 后客户端的平滑接力**：`GracefulStop` 会主动发 HTTP/2 `GOAWAY` 帧，正常的客户端收到后会立刻把下一条新 RPC 切往别的健康节点，不会傻傻往即将关闭的连接继续发包。

**考场口述**：

「gRPC 优雅关闭要按『**先摘流、再温和停、最后兜底强杀**』三步走。收到 `SIGTERM` 信号后，第一步先把实例从注册中心摘除并配合 K8s `preStop` 等待几秒，确保上游新流量切走；第二步调用 **`srv.GracefulStop()`**，它会自动发 HTTP/2 `GOAWAY` 帧、停止接收新请求并等待所有正在处理的 RPC 完成；第三步一定要把 `GracefulStop` 放在 goroutine 里配一个**兜底超时定时器**（比如 15 秒），防止有长耗时或不断开的流式连接永远卡住，超时后调 **`srv.Stop()`** 强制结束。」

## 工程实践

### 13.拦截器能做什么？

**记忆锚点**：**拦截器就是 gRPC 的洋葱中间件，分一元和流式两种；记住在流式里只包了建流那一刻，真想拦每条消息得自己包 `ServerStream`**。

**痛点与直觉**：

几十个 RPC 接口每个都要打日志、统计耗时、做 JWT 鉴权、抓 `panic` 转成标准错误码、注入链路追踪 TraceID——如果写进每个业务 handler 里，业务代码早晚被样板代码淹没。gRPC 拦截器（Interceptor）在请求进 handler 前后套一层洋葱皮，把横切关注点全部收拢到一处。

**核心机制**：

```go
// 一元服务端拦截器：在 handler(ctx, req) 前后做切片织入
func loggingInterceptor(ctx context.Context, req any, info *grpc.UnaryServerInfo, handler grpc.UnaryHandler) (any, error) {
    start := time.Now()
    resp, err := handler(ctx, req)
    log.Printf("%s cost=%v err=%v", info.FullMethod, time.Since(start), err)
    return resp, err
}
// 注册用 grpc.ChainUnaryInterceptor(recovery, trace, auth, logging) 按顺序串起！
```

1. **分清「一元」和「流式」四套接口**：服务端有 `UnaryServerInterceptor` 和 `StreamServerInterceptor`；客户端也有对应的 `Unary` 和 `Stream` 拦截器（常用来统一注入 `metadata`、记录耗时）。
2. **链式顺序直接影响安全与可观测性**：用 `ChainUnaryInterceptor(panicRecover, trace, auth, log)` 组合时，**`panic` 恢复和最外层日志要包在最外面，鉴权放在业务逻辑之前**；注意流式拦截器默认只在流建立/结束跑一次，想拦截流中途每一次 `RecvMsg`/`SendMsg` 必须包装 `grpc.ServerStream` 重写这两个方法。
3. **不要在拦截器里乱改 `req` 指针内容**：除非协议级解密，否则拦截器改请求体会导致后续链路极其难排查，通常只读取信息、在 `ctx` 挂新值或改写 `metadata`。

**考场口述**：

「gRPC 拦截器相当于 HTTP 框架里的中间件，用于在请求前后统一处理**日志、链路追踪、指标监控、鉴权、超时和 `panic` 恢复**。它按客户端/服务端、以及一元/流式分成四类，多拦截器用 `ChainUnaryInterceptor` 串联。工程上有两个细节：第一是顺序，通常把 `recover` 和日志放在最外层包住全链路，鉴权放在业务前；第二是流式拦截器只会在流建立时执行一次，如果想拦截流中每一条消息的收发，需要自己包装 `grpc.ServerStream` 并重写 `RecvMsg` 和 `SendMsg`。」

### 14.gRPC 怎么做鉴权？

**记忆锚点**：**外层传输靠 TLS/mTLS 防窃听与验机器身份，请求业务凭证走 `metadata` 带 `authorization` 头交服务端拦截器统一校验**。

**痛点与直觉**：

刚写 Demo 时用 `insecure.NewCredentials()` 裸奔没问题，上生产如果跨机房走公网，数据包和 Token 明文飞在路上随时被抓；同时，微服务间调用和终端用户调用需要的信任等级不同：客户端调网关需要校验用户 JWT，服务 A 调服务 B 还要防止内网里随便起一个假服务冒充调用。

**核心机制**：

```
传输安全层：grpc.NewServer(grpc.Creds(credentials.NewTLS(tlsCfg)))   // TLS 加密 / mTLS 双向证书验机器
业务凭证层：
  客户端：metadata.AppendToOutgoingContext(ctx, "authorization", "Bearer "+tok)
  服务端：md, ok := metadata.FromIncomingContext(ctx) ──► 拦截器校验，不通过回 codes.Unauthenticated
```

1. **`metadata` 本质就是 HTTP/2 的 Header**：用法和 HTTP 请求头如出一辙，`authorization`、`x-request-id` 全放里面；千万别把 Token 塞进每一个 `.proto` 请求结构体字段里污染业务模型。
2. **区分内部身份（mTLS / Service Mesh）和终端用户身份（JWT）**：外网或高敏内网启用 TLS 或双向证书认证（mTLS，或由 Istio Mesh 透明接管双向 TLS）确认「谁连过来了」；用户登录态用签名 JWT 放进 metadata 透传，避免每层重新查鉴权库。
3. **内置凭证接口 `PerRPCCredentials`**：除了手写客户端拦截器塞头，还可以实现 `credentials.PerRPCCredentials` 接口挂在 `ClientConn` 上（注意默认它要求底层必须是 TLS 才肯发凭证，防明文泄露 Token）。

**考场口述**：

「gRPC 鉴权分传输层和请求级两层来做。传输层使用 **TLS 加密或 mTLS 双向证书认证**，防止报文被窃听，并验证服务节点身份（在 Service Mesh 下通常由 Sidecar 透明代劳）；请求级业务鉴权则通过 HTTP/2 Header 封装的 **`metadata`** 传递 Token（比如放进 `authorization` 字段），服务端在统一拦截器里用 `metadata.FromIncomingContext` 取出来校验签名或权限，失败返回 `Unauthenticated` 或 `PermissionDenied`。为了防止 Token 走明文泄露，gRPC 的 `PerRPCCredentials` 接口也默认要求配合 TLS 使用。」

### 15.`net/http` 和 Gin 差在哪？

**记忆锚点**：**Go 1.22 起标准库 `net/http` 已经补齐了方法路由和路径参数；Gin 依然赢在 Radix Tree 路由、零拷上下文池、声明式参数绑定和庞大中间件生态（字节还常用自研 Hertz）**。

**痛点与直觉**：

Go 1.22 以前，标准库 `http.ServeMux` 连 `/users/{id}` 和区分 `GET/POST` 都做不到，写业务接口几乎非用 Gin 不可。1.22 补上增强路由之后，很多人问「还需要框架吗」？其实标准库只负责把路由匹配后丢给你两个原始参数 `(w, r)`——手写解 JSON、校验必填字段、写参数绑定和洋葱中间件照样写到吐；框架帮你的正是这些日常工程胶水（而高并发字节场景还会用到基于 Netpoll 的 Hertz）。

**核心机制**：

```
标准库 net/http (1.22+)   ：原生方法+路径参数 {id}、http.Handler 嵌套包装、零外部依赖
Gin                       ：Radix Tree 压缩前缀树路由 + sync.Pool 复用 gin.Context + ShouldBind + validator
CloudWeGo Hertz / go-zero ：服务治理全家桶（Netpoll 网络库 / 限流熔断 / 链路追踪 / IDL 生成）
```

1. **标准库适合轻服务，业务开发效率选 Gin**：1.22+ 写内部小工具、健康检查或指标端点用标准库零依赖完全够用；中大型业务 HTTP 服务用 Gin 的 `ShouldBindJSON` + `validator` tag 校验、路由组 `Group` 和 `c.JSON` 效率高一大截。
2. **底层原理与坑点在「字节栈」篇展开**：Gin 用压缩前缀树加速路由，用 `sync.Pool` 复用 `gin.Context` 减 GC，但也带来了异步协程里不写 `c.Copy()` 就会串请求的经典坑。
3. **微服务架构往上一层是 Hertz / Kratos / go-zero**：它们把服务发现、限流熔断、链路监控、代码脚手架和高性能网络库（如字节 Hertz 的 Netpoll）打包进一套体系，具体选型对比见下一篇「Go 框架与字节栈」。

**考场口述**：

「在 **Go 1.22 之后**，标准库 `net/http` 的 `ServeMux` 已经支持按 HTTP 方法匹配和 `{id}` 路径参数，写简单接口或内部管理端完全够用。Gin 相比标准库依然有三大优势：第一是**基于 Radix Tree 压缩前缀树的高性能路由和 `sync.Pool` 复用的上下文**；第二是开箱即用的**参数绑定和 `validator` 校验**（如 `ShouldBindJSON`）；第三是丰富的**洋葱模型中间件和路由组**。至于字节内部的 Hertz 或社区的 go-zero、Kratos，则是在 HTTP 框架之上进一步集成了 Netpoll 高性能网络库和服务治理能力。」

## 面经汇总索引

| 公司 / 轮次 | 原题 | 对应节 |
| --- | --- | --- |
| 腾讯 · C++ 一面 | deadline、取消和重试怎么互相影响 | 7、8 |

来源：腾讯 C++ 一面 https://www.nowcoder.com/discuss/907356052906131456

## 这一篇没写的东西

- **Protocol Buffers 完整语法细节**：这里聚焦编码体积和字段号兼容性，语法速查官方手册。
- **字节 Kitex / Hertz / Netpoll、Gin、GORM、go-zero、Kratos**：单独收在下一篇「Go 框架与字节栈」。
- **服务网格（Istio / Envoy）底层架构**：属于云原生基础设施层，这里只写其与 gRPC 负载均衡和 TLS 的衔接。
