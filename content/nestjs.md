# NestJS

对标 Spring 的是模块边界、IoC 依赖注入与请求生命周期。工程定位偏向前端或全栈团队维护的接入层（BFF），不是另一套重型后端微服务引擎。

每一节按四步法编排：**记忆锚点**（一句口诀）→ **痛点与直觉**（为什么这么设计 + 生活类比）→ **核心机制**（空间图 + 3 个核心组块）→ **考场口述**（30 秒第一人称串词）。

## 模块与依赖注入

### 1.🌟NestJS 是什么，为什么用它？

**记忆锚点**：**Node 里的「Spring 工程化架子」：用 TS + 装饰器 + 模块化 + 依赖注入强约束团队目录和分层，底层默认 Express（11 起升级 Express v5）或切换 Fastify**。

**痛点与直觉**：

Express 和 Koa 极简自由，10 个人写能写出 11 种项目目录：有人把 SQL 写进路由回调，有人全局 `new Service()` 互相引用，三个月后谁都不敢改、单元测试也没法 mock！**NestJS** 在 Express 或 Fastify 引擎之上，直接套上了一套参考 Angular/Spring 设计的**硬核工程规范**：路由归 Controller、逻辑归 Service、边界归 Module、校验鉴权切面各自有固定插槽，新人进组一天看懂全项目。

**核心机制**：

```
Express / Koa（自由裸引擎：给路由与中间件，架构全靠团队自觉）
        ▲
        │ 底层 HTTP 适配器可切换：Express (默认，NestJS 11 起升至 Express v5) / Fastify (更高吞吐)
NestJS（强约定全套脚手架）：
  Module 划模块边界 + DI 容器自动组装依赖 + Guard/Interceptor/Pipe/Filter 规范请求生命周期
```

1. **核心价值不是跑得比裸引擎更快，而是「把大型团队的协作与测试成本压下来」**：小脚本或极轻接口用 Express/Hono 几行搞定，根本用不着 Nest；10 人以上协作中大型 Node 服务或长期演进 BFF 才显威力。
2. **TypeScript 优先 + 双底层适配器**：所有路由、参数、DTO 与生命周期钩子全围绕 TS 设计；业务代码与底层 Express/Fastify 隔离，对性能敏感的接入层几乎可以一行换上 **`FastifyAdapter`**。
3. **NestJS 11（2025）最新底座分界**：要求 Node.js >= 20，默认底层升级到 **Express v5**（注意通配符路由要写成命名 `*splat` 或 `{*splat}`，且默认 query 解析改成简单模式不再自动套 `qs` 嵌套解析，需要兼容时配 `app.set('query parser', 'extended')`）。

**考场口述**：

「NestJS 是基于 TypeScript 的渐进式 Node 服务端框架，核心理念是用**模块化、装饰器和依赖注入**（IoC）解决 Express/Koa 过于自由导致的团队架构混乱和难测试问题，底层默认跑 Express（**NestJS 11 起已升级到 Express v5**），也可以无缝切换高性能的 Fastify。它用清晰的 `Module`、`Controller`、`Service` 分层以及守卫、拦截器、管道、异常过滤器把一条请求拆得井井有条，非常适合团队协作的中大型接入层 BFF 或 Node 后端；小工具服务用它反而显得重。」

**面经**：

- 腾讯 · 微信基础部一面：有没有写过 NestJS；团队接入层用 NestJS 对接后端服务。https://www.nowcoder.com/discuss/865669284599513088

### 2.🌟依赖注入是怎么实现的？

**记忆锚点**：**编译期开 `emitDecoratorMetadata` 把构造函数参数类型写进 `design:paramtypes` 元数据；运行时 IoC 容器读清单递归实例化，接口没法直接注（擦除了），还得靠旧版实验装饰器**。

**痛点与直觉**：

在代码里写 `constructor(private readonly repo: UserRepository) {}` 时，谁帮你 `new UserRepository(db)` 传进来的？不是什么魔法！因为 TS 接口在编译成 JS 后全被擦除了，V8 根本不知道构造函数参数原本长啥类型。NestJS 靠在 `tsconfig.json` 打开 `emitDecoratorMetadata` 开关，让编译器在编译产物里悄悄留下一张「**零件类型清单**」；容器启动时顺着这张清单，像乐高自动拼装机一样把依赖从底向上全创建好塞进构造函数。

**核心机制**：

```ts
// 1. 编译前 TS（有 @Injectable() 才触发发射类型元数据！）
@Injectable()
export class UserService { constructor(private readonly repo: UserRepo) {} }

// 2. 编译后 JS 留下的暗桩：Reflect.metadata("design:paramtypes", [UserRepo])
// 3. 运行时 Nest IoC 容器：读 design:paramtypes ──► 递归找 UserRepo 实例化缓存 ──► 注入 UserService！
// ⚠️ 注意：interface 运行时被擦除无法写进清单，必须用 @Inject('TOKEN') 或抽象类占位！
```

1. **为什么 TS 的 `interface` 不能直接当注入类型，必须用 `@Inject('TOKEN')` 或抽象类**：`interface` 经类型擦除后在 `.js` 产物里连渣都不剩，`design:paramtypes` 里只会变成 `[Object]`！改用字符串/`Symbol` Token 配 `@Inject(USER_REPO)`，或者改写成编译后依然留有真实类构造函数的 `abstract class` 才能注入。
2. **为什么 NestJS 至今必须锁死旧版装饰器（`experimentalDecorators`）**：因为 TC39 Stage 3 标准新装饰器**既不支持参数装饰器（如 `@Inject()`、`@Param()`），也不支持向构造函数发射类型元数据 `emitDecoratorMetadata`**——这俩恰好是 Nest 整套 DI 和路由映射的命根子！所以 Nest 项目开旧装饰器是框架刚需，不是技术债。
3. **循环依赖不会像 Spring 那样自动靠三级缓存消解**：两个 Service 互相注入时编译期元数据直接变成 `undefined` 报错，必须两边同时用 `@Inject(forwardRef(() => BService))` 显式延迟解析（但最好重构拆出第三个共享 Service 彻底消环）。

**考场口述**：

「NestJS 的依赖注入靠**编译期元数据发射 + 运行时 IoC 容器递归解析**实现。只要在 `tsconfig` 开启 `experimentalDecorators` 和 `emitDecoratorMetadata` 并给类挂上 `@Injectable()`，TS 编译后就会通过 `reflect-metadata` 把构造函数参数列表写进 `design:paramtypes` 元数据。Nest 启动时扫描模块，顺着这张清单从底层依赖逐级实例化（默认单例）并自动注入。有三个高频坑点：第一，**TS 接口会被类型擦除，不能直接当构造参数注入**，得配 `@Inject('TOKEN')` 或用抽象类；第二，Nest 至今依赖旧版装饰器，因为 TC39 Stage 3 新装饰器不支持参数装饰器和类型元数据；第三，Nest 没有 Spring 那种三级缓存，循环依赖必须显式用 `forwardRef` 处理。」

**面经**：

- 腾讯 · 微信基础部一面：依赖注入是什么；和 Java IoC / Spring 的关系。https://www.nowcoder.com/discuss/865669284599513088

### 3.🌟NestJS 的模块是什么，和 Spring 的 IoC 差在哪？

**记忆锚点**：**Spring 的容器默认「全应用一个大池子共享 Bean」；NestJS 的每个 `@Module` 是一间「带进出门禁的独立小车间」——不写 `exports` 别人拿不到，不写 `imports` 你看不见**。

**痛点与直觉**：

在 Spring 里只要两个文件都贴了 `@Service`，全项目任何角落都能 `@Autowired` 互相拿来用，用久了服务边界糊成一团谁调谁说不清。NestJS 把边界焊死在了 **`@Module`** 上：你在 `OrderModule` 里注册的 `OrderService` 默认只在自己屋里私有；想给别人用必须亲自放进 `exports` 展柜，别人要用必须亲自在自己头上 `imports: [OrderModule]` 办出入证！

**核心机制**：

```
Spring IoC                              NestJS Module IoC
  全局统一 ApplicationContext 大容器       每个 @Module 拥有局部作用域容器（强封装边界！）
  @Service 全局默认可见                   providers 默认私有；必须 exports 别人 imports 后才能注入
  循环依赖：三级缓存提前暴露早期引用         循环依赖：必须显式 forwardRef()，无三级缓存黑盒
  配置装配：@Configuration + @Conditional   动态模块：forRoot() / forRootAsync() 返回 DynamicModule
```

1. **强显式模块边界（`imports` / `providers` / `exports`）**：刚写 Nest 最常报的错就是「明明写了 `@Injectable()` 怎么提示找不到依赖」——90% 是忘了把那个 Service 加进对应模块的 `providers`，或者跨模块使用时忘了在提供方加进 `exports` 且在消费方加进 `imports`。
2. **`@Global()` 全局模块慎用，动态模块用 `forRoot/forRootAsync`**：只有 `ConfigModule`、`Logger` 这类全站到处都要用的基础工具才标 `@Global()`；像 Redis、TypeORM 连接等需要传异步配置的模块，做成返回 `{ module, providers, exports }` 对象的静态工厂方法 `forRootAsync`（对标 Spring 的 `@Configuration` + `@Bean`）。
3. **AOP 与循环依赖方式也不同**：Spring 靠切点表达式 + 动态代理拦截全部匹配的方法名；Nest 没有全局切点表达式，靠手动挂在控制器或方法上的装饰器 + Interceptor/Guard 实现切面。

**考场口述**：

「在 NestJS 里，`@Module` 不仅是文件组织单元，更是**IoC 容器的作用域隔离边界**。和 Spring 最大的差异有四点：第一是**容器作用域**，Spring 默认是全局统一的 ApplicationContext，`@Service` 全项目可见；而 Nest 模块的 `providers` 默认是**私有的**，必须提供方显式 `exports` 且调用方显式 `imports` 才能注入，边界感极强。第二是**动态配置**，Nest 用返回配置对象的动态模块 `forRoot`/`forRootAsync` 替代 Spring 的 `@Configuration` 和条件注解。第三是**循环依赖**，Spring 靠三级缓存自动化解，Nest 必须手动加 `forwardRef`。第四是 **AOP**，Nest 没有切点表达式，主要靠装饰器配合拦截器和守卫。」

**面经**：

- 腾讯 · 微信基础部一面：NestJS 和 Spring IoC 的关系与区别。https://www.nowcoder.com/discuss/865669284599513088

### 4.Provider 有哪些注册方式？

**记忆锚点**：**四种注册法全在 `providers` 里：「给类名自己造（`useClass`）」「直接喂常量配置（`useValue`）」「按依赖动态算或异步连库（`useFactory`）」「旧名字指回已有单例（`useExisting`）」**。

**痛点与直觉**：

大多数时候往 `providers: [UserService]` 丢一个类就够了，但真写起业务马上碰到四件麻烦事：① 想注入一个接口抽象 Token 或 `{ port: 3000 }` 配置对象（它压根不是类）；② 想在单测或本地环境把真发短信类无缝替换成假 Mock 类；③ 初始化数据库或读取密钥需要 `async/await` 异步等连上才能交出去；④ 同一个类想同时用两个 Token 别名取到同一份单例。这四个口子正好对应四种标准 Provider 写法。

**核心机制**：

```ts
providers: [
  UserService, // 简写 === { provide: UserService, useClass: UserService }（可按环境换实现）
  { provide: 'CONFIG', useValue: { port: 3000 } },                            // 值注册：直接喂死常量/Mock
  { provide: 'DB', useFactory: async (c) => await connect(c), inject: ['CONFIG'] }, // 工厂：支持 async/await
  { provide: 'ALIAS_SVC', useExisting: UserService },                         // 别名：复用同一个已存在实例！
]
```

1. **分清 `useClass` 和 `useExisting`（别名坑）**：把两个 Token 都用 `useClass: UserService` 注册，容器会各自 **`new` 出两份独立实例**；想要两个不同名字拿到内存里**同一个单例对象**，第二个必须写 **`useExisting: UserService`**！
2. **异步工厂 `useFactory` 会卡住应用启动门闸**：Nest 会阻塞等待 `async useFactory` Promise 兑现完成，才放行依赖它的其他服务和监听端口——极适合初始化 DB、Redis 连接或拉远程配置；但也别在工厂里做几分钟的慢扫描把容器健康探针拖挂。
3. **非类 Token 建议用 `Symbol` 或导出的常量字符串**：`useValue` 在单元测试里直接 `{ provide: UserRepo, useValue: mockObj }` 打桩极为顺手。

**考场口述**：

「Nest 的 Provider 有四种标准注册形式。最常见的是直接传类或完整写成 **`useClass`**，适合按环境切换不同实现类；**`useValue`** 直接提供现成对象或常量，最常用来注入静态配置以及在单元测试里替换成 Mock 对象；**`useFactory`** 通过工厂函数动态创建依赖，配合 `inject` 数组声明入参，而且**支持 `async/await` 异步返回**，适合连数据库或拉远程配置（应用会等它初始化完再启动）；**`useExisting`** 则是给已有的 Provider 起别名，保证拿到的是**同一个单例实例**而不是用 `useClass` 再新造一份。」

### 5.作用域有哪几种？

**记忆锚点**：**三种作用域：`DEFAULT`（全站唯一单例，99% 用它）、`TRANSIENT`（每次注入各发一个新件）、`REQUEST`（每次 HTTP 请求现建现毁，且会「向上传染」拖垮整条调用链性能）**。

**痛点与直觉**：

想在日志和数据库层随时拿到当前请求的 `traceId` 和登录用户 `userId`，新人最容易拍脑袋给服务贴一个 `@Injectable({ scope: Scope.REQUEST })`（每个请求造一套新实例）。殊不知这一行代码就像**滴进清水里的一滴红墨水**：凡是构造函数里注入了这个 `REQUEST` 作用域服务的上层 Controller 和所有中间 Service，全部被迫失去单例身份，变成每次 HTTP 请求都要重新 `new` 一遍的短命鬼，吞吐直接腰斩！

**核心机制**：

```
Scope.DEFAULT (默认单例)   ：启动创建 1 个全站复用，性能最好（无状态服务首选）
Scope.TRANSIENT (瞬态)    ：谁注入就单独 new 一个给谁，互不共享内部状态
Scope.REQUEST (请求级)    ：每个请求新建一套，请求完丢给 GC
  ⚠️ 向上传染陷阱：Repo(REQUEST) ──► Service(被传染成 REQUEST!) ──► Controller(被传染成 REQUEST!)
  ✅ 现代解药：保持全链 DEFAULT 单例 + Node 原生 AsyncLocalStorage (如 nestjs-cls) 存请求上下文！
```

1. **为什么 `REQUEST` 作用域会向上传染，而 `TRANSIENT` 不会**：`TRANSIENT` 是「注入进单例 A 时造一个专属实例塞给 A 长期用」，A 依然是单例；而 `REQUEST` 必须在每次新请求进来拿到新的请求数据，如果上层 Service 还是单例，它手里早就捏死上一波请求的对象了——所以依赖链上游整条全部被迫改成每次请求重建！
2. **高性能替代方案：`AsyncLocalStorage`（推荐 `nestjs-cls`）**：所有 Controller / Service / Repository 稳稳保持 **`DEFAULT` 全局单例零新建开销**，在请求入口中间件或拦截器里把 `traceId`/`user` 塞进 Node 原生的 `AsyncLocalStorage` 异步上下文，底层任意位置直接取用。
3. **非要用 `REQUEST` 时至少别滥用在前置公共基础模块上**：如果日志、校验或数据库核心工具被设成 `REQUEST`，整个应用就退化成了每请求全量重实例化。

**考场口述**：

「Nest 的 Provider 有三种作用域：**`DEFAULT`** 是默认全局单例，应用启动时创建并复用，性能最高；**`TRANSIENT`** 每次被注入都会创建一个专属新实例，不会影响调用方保持单例；**`REQUEST`** 则是每个请求现建一套、请求完就销毁。使用 `REQUEST` 作用域最大的性能陷阱在于它会『**向上传染**』：只要底层有一个服务标了 `REQUEST`，所有直接或间接依赖它的上层 Service 和 Controller 都会被连带变成请求级重建，大幅拉高实例分配和 GC 开销。所以工程里传递 `traceId`、当前用户信息时，推荐保持全链条 `DEFAULT` 单例，配合 Node 原生的 **`AsyncLocalStorage`**（如 `nestjs-cls`）透传请求上下文。」

## 请求生命周期

### 6.🌟一个请求在 Nest 里经过哪些环节？

**记忆锚点**：**背死七步顺口溜：「中间件先洗脸 → 守卫查门票 → 拦截器进门打表 → 管道把参数整型安检 → 进控制器干活 → 拦截器出门打包 → 出了事全扔给异常过滤器兜底」**。

**痛点与直觉**：

Express 只有一条线性 `Middleware` 队列，日志、CORS、JWT 鉴权、DTO 参数校验、统一改响应格式、错误兜底全糊在一起，谁先谁后全靠开发者手写代码排在哪个位置。NestJS 直接给一个 HTTP 请求划了五种各司其职的关卡，进门先过谁、出错跳去谁全由框架写死，看一眼挂载装饰器就知道代码在请求第几毫秒跑。

**核心机制**：

```
请求进来
  1. 中间件 (Middleware)         ：最外层纯 Express/Fastify 请求（CORS、BodyParser、AccessLog），不知道路由方法
  2. 守卫 (Guard)                ：能读 ExecutionContext 与反射元数据，返回 true/false 决定放行还是 403！
  3. 拦截器·前 (Interceptor pre)  ：AOP 切面入口（RxJS Observable），可记开始时间、提前短路读缓存直接返回
  4. 管道 (Pipe)                 ：按参数转换类型 (ParseIntPipe) 与 DTO 校验 (ValidationPipe)，失败抛 400
  5. 控制器方法 (Route Handler)  ：真正进 Controller -> Service 执行业务逻辑
  6. 拦截器·后 (Interceptor post) ：map/tap 改写包装统一响应 { code, data }、加超时、上报耗时
  7. 异常过滤器 (ExceptionFilter) ：前面任意环节抛出异常，立刻中断跳进 Filter 统一格式化错误输出！
```

1. **五种切面的能力边界一目了然**：**中间件**最外但瞎（看不到 `@Roles()` 元数据）；**守卫**专管布尔权限通行；**管道**是唯一紧贴着方法入参之前做类型转换和校验的；**拦截器**唯一能同时碰进来的请求和出去的响应流；**异常过滤器**兜住全过程（注意中间件里自己手动异步没被 Nest 接住的异常除外，常规抛出全部由过滤器接管）。
2. **多作用域注册时的先后剥洋葱序**：如果同一类组件同时注册了全局、控制器级、方法级：Guards 和 Pipes 都是**全局 → 控制器 → 方法**（由粗到细）；**异常过滤器反过来先看最细的**（方法 → 控制器 → 全局，最贴近现场的先抓）！
3. **一句话区分「守卫」与「中间件」的鉴权选择**：中间件拿不到目标 Controller 和 Handler 方法上贴的 `@Public()` / `@Roles('admin')` 自定义装饰器元数据，所以细粒度权限鉴权永远放 **Guard**。

**考场口述**：

「一个请求进入 NestJS 后会按固定顺序走过：**中间件 → 守卫 → 前置拦截器 → 管道 → 控制器方法 → 后置拦截器**；如果中间任何环节抛出异常，就会直接跳到**异常过滤器**处理。各个环节分工明确：**中间件**处理最外层的日志或 CORS 等通用请求操作，但它不知道要调哪个控制器方法；**守卫**能拿到 `ExecutionContext` 和装饰器元数据，专门做认证与角色鉴权；**拦截器**基于 RxJS 包裹在方法前后，能记录耗时、提前缓存短路或统一改造返回值；**管道**负责入参转换与 DTO 校验；**异常过滤器**负责把异常转成标准错误 JSON 返回。注册优先级上，大多是从全局到方法，唯独异常过滤器是局部方法优先于全局捕获。」

### 7.拦截器和中间件有什么区别？

**记忆锚点**：**中间件是「单程过道」（碰不到方法返回值、看不见控制器元数据）；拦截器是「包住方法的 RxJS 双向太空舱」（能改返回值、能缓存短路跳过 Controller、还能加超时重试）**。

**痛点与直觉**：

很多人用 Express 习惯了，在 Nest 里遇到「统一给所有接口包一层 `{ code: 0, data: ... }`」或者「加个接口 5 秒超时和缓存」也想往中间件里塞。写到一半就卡壳了：中间件只有 `(req, res, next)`，调完 `next()` 根本拿不到 Controller `return user` 回来的那个对象！改写响应体在中间件里只能用脏 hack 劫持重写 `res.json`。用 Nest **拦截器**直接一个 RxJS `map(data => ({ code: 0, data }))` 优雅搞定。

**核心机制**：

```ts
// 拦截器核心：intercept(ctx: ExecutionContext, next: CallHandler): Observable<any>
return next.handle().pipe(
  timeout(3000),                           // 改控制流：超时熔断
  map((data) => ({ code: 0, data })),      // 改返回值：Middleware 完全拿不到这一步的 data！
);
// 若缓存命中：return of(cachedData); 直接不调 next.handle() 即可短路跳过业务执行！
```

1. **三大 Middleware 做不到的超能力**：① 直接拿到 `ExecutionContext`（通过 `Reflector` 读取 `@SkipTransform()` / `@CacheTTL()` 装饰器元数据，知道跨 HTTP/RPC/WS 上下文）；② 能直接拦截并转换 Handler **返回的原始 JS 对象**；③ 基于 RxJS Observable 可以直接组合 `timeout`、`catchError`、缓存短路（不调 `next.handle()`）。
2. **中间件依然有自己的不可替代主场**：跨域预检 CORS、`helmet` 安全头、原始请求体解析、以及在路由根本匹配不上（404 前）就先跑的底层 HTTP 接入记录——这些和具体 Controller 无关的事全归中间件，比拦截器更轻且不走 RxJS。
3. **别把「请求响应耗时」放错地方（小心跳过 Guard 的坑）**：拦截器跑在 Guard **之后**——如果某个非法请求被 Guard 直接 403 拒掉，写在拦截器里的访问日志压根记不到这条记录！全量访问日志应该挂在最外层的**中间件**里（监听 `res.on('finish')`）。

**考场口述**：

「中间件和拦截器的核心差别在于**所处阶段、能否拿到元数据以及能否控制返回值**。**中间件**运行在路由进入守卫之前的底层请求层，只能接触原始的 `req` 和 `res`，不知道具体要执行哪个控制器和装饰器元数据，也拿不到方法返回值，适合做全量访问日志、CORS 和报文解析；而**拦截器**运行在守卫之后、直接包裹着控制器方法，既能拿到 `ExecutionContext` 读元数据、跨 HTTP/RPC 上下文，又能通过 RxJS `Observable` 在方法执行前后切入——**不仅能读取和改造方法返回值，还能不调 `next.handle()` 实现缓存短路，或者加 `timeout` 超时与统一数据脱敏**。」

### 8.管道怎么用，和守卫有什么区别？

**记忆锚点**：**守卫是「保安」看你配不配进这扇门（返回 boolean）；管道是「安检分拣机」把进来的脏参数洗干净转换类型和格式校验（失败抛 400）**。

**痛点与直觉**：

URL 路径上的 `:id` 传进控制器永远是个字符串 `"123"`，查询参数上的 `page="2"` 也是字符串，前端传的 JSON body 经常漏必填字段甚至多塞进一个恶意 `role: "admin"` 属性想越权提权！把 `Number(id)` 和十个 `if (!dto.email)` 写进每个 Controller 方法体里丑陋无比。挂一个全局 **`ValidationPipe({ whitelist: true, transform: true })`**，坏参数连控制器的大门都碰不到直接被 400 拦回，恶意多余字段自动剥光，类型也自动转好！

**核心机制**：

```ts
// 管道双重职责：Transform（"42" -> 42） + Validate（不符合规则直接抛 BadRequestException）
app.useGlobalPipes(new ValidationPipe({
  whitelist: true,            // 自动剔除 DTO 类里没声明的多余危险字段（防 Mass Assignment！）
  forbidNonWhitelisted: true, // 发现多余字段直接 400 拒绝（更严苛）
  transform: true,            // 自动按 TS 类型把路径/Query 字符串转成 number / boolean / DTO 实例
}));
```

1. **守卫 vs 管道职责绝不混写**：守卫判断「**当前用户有没有资格调这个接口**」（JWT 校验、RBAC 角色权限，失败抛 `401/403`）；管道处理「**传进来的参数合不合格式、要转成啥类型**」（`ParseIntPipe`、`ParseUUIDPipe`、`ValidationPipe`，失败抛 `400`）。
2. **为什么 DTO 必须写 `class` 配 `class-validator` 装饰器，不能写 `interface`**：和第 2 节 DI 同一个原因——`interface` 在编译成 JS 后彻底擦除不见了，`ValidationPipe` 在运行时必须拿到真实的类和挂在属性上的装饰器元数据才能知道 `email` 要不要校验邮箱格式！
3. **开启 `whitelist: true` 是重要的安全防线**：如果用户注册接口直接把未剥离多余字段的 `req.body` 丢进 ORM 更新数据库，黑客传一个 `{ name: "bob", isAdmin: true }` 就可能越权；`whitelist: true` 保证只留 DTO 白名单里显式标了校验装饰器的字段。

**考场口述**：

「管道和守卫虽然都挡在控制器执行前，但职责完全分开：**守卫解决『能不能进』**（身份认证和权限判断，返回布尔值，不通过抛 401 或 403）；**管道解决『进来的参数对不对、怎么转』**（做类型转换如 `ParseIntPipe`，以及用 `ValidationPipe` 校验请求体，不通过抛 400）。工程里配置全局 `ValidationPipe` 时有两个必知要点：第一是 **DTO 必须写成 `class` 而不能用 `interface`**，因为运行期 `class-validator` 需要类装饰器元数据，接口已经被擦除了；第二是务必打开 **`whitelist: true`** 自动剥离 DTO 中未声明的多余字段，防止越权篡改属性。」

### 9.异常过滤器怎么统一错误格式？

**记忆锚点**：**`@Catch()` 像兜在底部的安全网——区分「业务已知异常（带具体错误码）」和「未预料崩溃（500 + 藏起堆栈只记日志不露给前端）」；注意自定义全捕获过滤器别吞掉 HTTP 状态码**。

**痛点与直觉**：

如果不配异常过滤器，有的接口抛出 Nest 内置 `NotFoundException` 回 `{ statusCode: 404, message: "..." }`，数据库驱动炸了回一段长长的 SQL 报错堆栈暴露表结构，业务参数校验又吐回一堆字符串数组——前端根本没法写统一的弹窗报错！写一个全局 `AllExceptionsFilter` 把所有乱七八糟的异常全收口变成同一份 `{ code, message, traceId, timestamp }`，同时把真实异常堆栈偷偷藏进后台日志，绝不吐给客户端泄密。

**核心机制**：

```ts
@Catch() // 空括号捕获全部未知异常；写 @Catch(HttpException) 只抓 HTTP 异常
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp(); // 可靠 host.getType() 区分 'http' | 'rpc' | 'ws'
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    // ⚠️ 重点：500 未知异常记录完整 stack 到服务端日志，但响应客户端只给通用提示，防漏表结构/路径！
    ctx.getResponse().status(status).json({ code: status, message: status >= 500 ? 'Internal error' : ... });
  }
}
```

1. **必须区分「可暴露业务错误」和「500 内部未知堆栈」**：自己定义的 `BusinessException` 带业务错误码（比如余额不足 `10023`）和友好文案直接返前端；真正未捕获的 `TypeError`、数据库死锁只能打印 `exception.stack` 到内部日志并带上 `traceId`，接口只给前端返「系统繁忙」加 `traceId`，防止泄露源码路径和 SQL 结构。
2. **用 `ArgumentsHost` 兼容多协议上下文**：Nest 的异常过滤器不仅能接 HTTP（`switchToHttp()`），还能同时在微服务 RPC（`switchToRpc()`）和 WebSocket（`switchToWs()`）复用同一套报错体系，动手前用 `host.getType()` 判清。
3. **注册姿势影响 DI 注入（`APP_FILTER` vs `useGlobalFilters`）**：直接在 `main.ts` 写 `app.useGlobalFilters(new MyFilter())` 是脱离 DI 容器手动 `new` 出来的，注入不了内部的 `LoggerService` 或 `ConfigService`！想在全局过滤器/守卫/拦截器里用依赖注入，标准写法是在 `AppModule` 的 `providers` 里注册 `{ provide: APP_FILTER, useClass: MyFilter }`。

**考场口述**：

「异常过滤器通过 `@Catch()` 装饰器兜底拦截全链路抛出的异常，把分散的 HTTP 异常、参数校验错误和未知崩溃统一规范成固定的 JSON 结构。实战中有三个关键细节：第一是**敏感信息隔离**，对于 500 级别的未知运行时错误，只把完整堆栈写进服务端日志并附上 `traceId`，返回给客户端的响应一定要脱敏，避免暴露 SQL 语句或目录路径；第二是利用 **`ArgumentsHost`** 区分 HTTP、RPC 和 WebSocket 上下文；第三是如果全局过滤器、守卫或拦截器需要注入其他依赖（比如日志或配置服务），不要在 `main.ts` 手动 `new`，而要在模块 `providers` 中通过 **`APP_FILTER` 等令牌注册**交给 IoC 容器托管。」

## 与 Express / Koa 对比

### 10.🌟Express、Koa、Nest 有什么区别？

**记忆锚点**：**Express 线性回调自由简单（老生态最大）；Koa 用 `async/await` 做出优雅对称的洋葱中间件（极简微内核）；Nest 在 Express/Fastify 之上搭出完整的企业级 DI 分层框架**。

**痛点与直觉**：

为什么 Node 圈已经有 Express 和 Koa 还要出 Nest？Express 诞生早，拿来写个几百行小接口极快，但它的 `next()` 是线性回调、捕获异步错误在 v4 里还得手动 `next(err)`（v5 才补上自动接 Promise 报错）；Koa 把中间件改成极度干净的 `await next()` 洋葱模型，却故意做成了「除了洋葱核心啥都不带」的极简微内核，连路由都得自己选插件装。**Nest** 就是解决「大团队多人协同需要开箱即用统一架构」的那一步。

**核心机制**：

```
Express ：线性中间件 (next 往下顺流)     ── 自由、社区包最多、大项目缺约束（v4 异步错误难兜，v5 修复）
Koa     ：洋葱模型 (await next() 双向环) ── 极简、异步错误处理极其优雅、但一切路由/校验全靠手拼
NestJS  ：底层跑 Express(v5) 或 Fastify  ── 上层用 TS + Module + DI + 五层请求管线锁死规范与可测试性
```

1. **异步错误处理与中间件模型代差**：Express v4 的路由抛异步 rejection 若不自己 `try/catch` 调 `next(err)` 直接未捕获崩溃（Express v5 才原生支持 async）；Koa 从第一天起全部中间件是 `async/await` 返回 Promise，外层一个 `try { await next() } catch` 接住整条链所有同步异步异常。
2. **Nest 并不和 Express 站在同一层级互斥，而是站在它肩膀上**：Nest 本质是在 Express/Fastify 引擎外面包了一整套 DI 与架构层；如果吞吐遭遇瓶颈，把底层换成 **`FastifyAdapter`** 通常比业务改写能白捡一截 QPS（注意更换后不能直接用强依赖 Express 私有 API 的旧中间件）。
3. **选型一句话收口**：个人工具/极简网关选 Koa/Fastify/Hono；存量插件迁移选 Express；多人长期协作、接入后端 RPC 的中大型 Node 服务端 / BFF 选 NestJS。

**考场口述**：

「这三个框架正好代表 Node 服务端从自由走向规范的三代演进。**Express** 最早也最生态庞大，采用线性 `next()` 中间件流，自由度高但缺乏架构约束（Express v4 连异步错误都需要手动转发，直到 v5 才原生支持 async）。**Koa** 砍掉了多余内置功能变成微内核，最大亮点是用原生 `async/await` 实现了对称的**洋葱模型中间件**，处理请求前后的切面和异常捕获非常优雅，但路由和架构依然得自己搭。**NestJS** 则是把 Express（NestJS 11 已默认用 Express v5）或高性能 Fastify 当作底层引擎，在上面加了一整套 TS 驱动的模块化、IoC 依赖注入和标准化请求管线，用适度的约束换取大型团队的维护性和可测试性。」

### 11.Koa 的洋葱模型是怎么实现的？

**记忆锚点**：**核心不到 20 行的 `compose` 递归函数：把第 `i` 个中间件包进 Promise，并把「调用第 `i+1` 个的函数」当成 `next` 参数传进去——`await next()` 就卡住等里面全跑完再回来**。

**痛点与直觉**：

Express 调完 `next()` 就直接往下顺流走了，想在所有后续逻辑全跑完后再统计一下总共花了几毫秒、或者统一抓住下层抛出的报错，只能狼狈去监听底层 `res.on('finish')`。Koa 怎么做到「先跑外层前半段 → 钻到最内层 → 再原路退回跑外层后半段」？说破了一点不神秘，就是**靠返回一个 `Promise` 的递归调度函数 `dispatch(i)`**！

**核心机制**：

```js
function compose(middlewares) {
  return (ctx) => {
    function dispatch(i) {
      const fn = middlewares[i];
      if (!fn) return Promise.resolve();
      try {
        // 把「去执行第 i+1 层的触发器」作为 next 参数喂给当前中间件 fn！
        return Promise.resolve(fn(ctx, () => dispatch(i + 1)));
      } catch (err) {
        return Promise.reject(err);
      }
    }
    return dispatch(0);
  };
}
```

1. **看懂「为什么 `await next()` 之前是入栈、之后是出栈」**：执行 `fn0` 碰到 `await next()` 时，其实就是 `await dispatch(1)`；于是主控权压进第 1 层、第 2 层……直到最底层中间件返回 `Promise.resolve()`，栈帧顺着 `await` 逐层解开，自然接着执行每个中间件下半段代码！
2. **一个致命手误：中间件里漏写 `await`（或 `return next()`）**：如果在第 1 层只写了 `next()` 没加 `await`，那 `fn0` 会不等内层数据库查询完就立刻跑完下半段提前返回响应给客户端，直接引发 `Cannot set headers after they are sent` 错乱！
3. **顺便知道源码里的防重调保护 `index`**：真实 `koa-compose` 里还维护了一个 `lastIndex` 变量，防止你在同一个中间件里脑抽连续调用两次 `await next()` 把后面链路跑两遍。

**考场口述**：

「Koa 洋葱模型的底层核心就是 `koa-compose` 里不到 20 行的递归 `dispatch` 函数。它接收中间件数组后，从 `dispatch(0)` 开始，把当前中间件函数包裹成 `Promise.resolve(fn(ctx, () => dispatch(i + 1)))` 执行——也就是把**调用下一层中间件的函数当作 `next` 参数传进去**。因为每个中间件都是 `async` 函数，执行到 **`await next()`** 时就会挂起等待后续所有内层中间件全部 resolve 返回后，才接着执行 `await next()` 之后的后半段代码，从而形成对称的『入栈前处理、出栈后处理』结构。这也使得外层一个 `try/catch` 就能接住内层抛出的所有异步错误，使用时注意必须写 `await next()` 且不能重复调用 `next()`。」

## BFF 与工程实践

### 12.🌟BFF 是什么，为什么需要它？

**记忆锚点**：**BFF（Backend For Frontend）是夹在前端端侧与下游微服务之间的「端侧定制适配器」——只管接口聚合、字段裁剪、协议翻译，绝不抢后端微服务的领域业务逻辑**。

**痛点与直觉**：

后端按领域拆成了「用户中心、订单服务、营销活动、商品服务」几十个精细微服务，而且内部全跑着浏览器直连不了的二进制 gRPC/Thrift！如果让 App、Web 和小程序直接连后端：① 打开一个商品详情页得前端自己连发 6 个 HTTP 请求（移动端弱网直接白屏）；② 后端吐出 80 个字段，前端只要 5 个白费流量；③ 三端需要的结构完全不同，总不能让底层的订单服务为每个端各改一套接口！于是专门给前端搭一层 **BFF 胶水接入层**。

**核心机制**：

```
Web / App / 小程序 ──(1 次定制 HTTP/JSON 请求)──► NestJS BFF 层（按端裁剪）
                                                       ├── 并行调 用户 gRPC
                                                       ├── 并行调 订单 gRPC  ──► 聚合裁剪 5 个字段 + 错码转换
                                                       └── 并行调 营销 gRPC
```

1. **BFF 的三大正当职责**：**多接口并行聚合**（减少端到服务端往返次数）、**按端裁字段与数据结构整形**（H5 要轻、PC 要全表、老版本 App 兼容）、**协议与鉴权转换**（把对外 REST/GraphQL/SSE 翻译成内网 gRPC/Thrift，收拢 Cookie/JWT 解析）。
2. **BFF 为什么常选 Node / NestJS 而不是再写一个 Java/Go**：主要是**研发组织协同和 I/O 并发模型匹配**——前端或全栈团队自己掌控 BFF 的字段拼装能省掉大量跨团队排期沟通，TypeScript 类型定义能直连前后端共享；而且聚合层几乎全是发平行 RPC 等待返回的 I/O 密集活，正好落在 Node 的甜区。
3. **最大防失控红线：「别把 BFF 写成另一座业务巨石后端！」**：一旦开始在 BFF 里直连写核心订单库、算扣款事务和复杂业务状态机，不仅职责撕裂还多出一层单点故障。**业务逻辑和持久存储必须留在后端领域微服务里，BFF 只做轻量聚合适配**，下游非关键服务（比如营销挂件挂了）要懂得局部降级保证主数据吐出。

**考场口述**：

「BFF（Backend For Frontend）是面向特定前端应用的**中间适配聚合层**。它主要解决三大痛点：第一是**聚合请求**，把移动端打开首屏需要调的五六个下游微服务接口在内网并行聚合成一个，减少弱网往返；第二是**字段裁剪与端侧差异适配**，按 Web、App、小程序各自需求裁剪并重组返回结构；第三是**协议与安全转换**，对外提供 REST 或 SSE，对内走 gRPC 并统一处理用户鉴权。选用 Node/NestJS 写 BFF 一方面是因为聚合全是 I/O 密集等待场景、Node 很合适，另一方面便于前端团队自主维护并和前端共享 TS 类型。唯一红线是**控制职责边界**，只做胶水聚合和部分降级，绝不能把核心业务逻辑和写库搬进 BFF。」

**面经**：

- 腾讯 · 微信基础部一面：团队接入层用 NestJS，后面接 C++ 微服务（BFF 架构与职责边界）。https://www.nowcoder.com/discuss/865669284599513088

### 13.BFF 里怎么调 gRPC 服务？

**记忆锚点**：**用 `@nestjs/microservices` 或 `@grpc/grpc-js` 靠 `.proto` 生成强类型客户端并复用长连接通道；千万别忘了传 `deadline` 超时并把 gRPC 状态码翻译成标准 HTTP 状态码**。

**痛点与直觉**：

NestJS 作为 BFF 面对浏览器吐 HTTP/JSON，背后往往对着一群 Go 或 C++ 的 gRPC 微服务。直接把原封不动的 gRPC 客户端裸丢进代码里经常出现三连翻车：① 每次请求都新建连接打爆端口；② 某个下游 RPC 挂住不回导致 BFF 所有接口吊死耗尽连接；③ 下游报错抛出 `14 UNAVAILABLE` 或 `5 NOT_FOUND`，BFF 没做映射直接给浏览器吐了一个含糊的 `500 Internal Server Error`。

**核心机制**：

```ts
// 1. 通过 ClientsModule.register 引入并全局复用长连接 ClientGrpc（启动建好，不每次拨号）
// 2. 发起调用必传 deadline 超时（如 timeout(3000) / metadata 透传 traceId 与用户信息）
// 3. 在全局 Interceptor / ExceptionFilter 把 gRPC code 精确映射为 HTTP status：
//    NOT_FOUND(5) -> 404 │ INVALID_ARGUMENT(3) -> 400 │ UNAUTHENTICATED(16) -> 401 │ DEADLINE_EXCEEDED(4) -> 504
```

1. **契约与长连接复用**：通过 `.proto` 生成（推荐用 `ts-proto`）完全类型安全的 TS 请求响应定义和接口；客户端 `ClientGrpc` 在模块初始化时注册进 IoC 容器全局单例复用底层 HTTP/2 连接。
2. **元数据透传 + 强制超时 + 局部降级**：把网关进来的 `x-request-id` / TraceID 和用户身份塞进 gRPC `Metadata` 透传给后端；必须包一层 `deadline`（例如 RxJS `timeout(2500)` 加 `deadline` metadata），防止单个慢 RPC 拖死整个 BFF 的聚合接口；聚合页里次要挂件报错时 `catchError` 兜底降级返回空列表。
3. **大响应别全量拼 JSON，善用流式和 HTTP/2 负载均衡**：遇到 BFF 跑在 K8s 里连后端 gRPC，同样要防 L4 Service 长连接粘连（走 Headless + 客户端 LB 或 Envoy/Mesh 代理）。

**考场口述**：

「在 NestJS BFF 里调用后端 gRPC 服务，通常使用 `@nestjs/microservices` 的 `ClientsModule` 或底层 `@grpc/grpc-js`，配合 `ts-proto` 从同一份 `.proto` 契约生成强类型客户端。工程落地要点有四个：第一，在模块内**单例注册并复用 `ClientGrpc`** 底层的 HTTP/2 长连接，不能每次请求新建；第二，每个 RPC 调用必须传递 **`deadline` 超时**，并把请求头的 TraceID 和鉴权信息放进 `Metadata` 透传；第三，多接口并行聚合时配合 `Promise.allSettled` 或 RxJS 对非核心接口做降级；第四，在全局异常过滤器中做好 **gRPC 状态码到 HTTP 状态码的映射**（如 `NOT_FOUND` 转 404、`DEADLINE_EXCEEDED` 转 504）。」

### 14.Nest 的配置怎么管理？

**记忆锚点**：**用官方 `@nestjs/config` 注入 `ConfigService`，并在启动 `forRoot` 时配好 `Joi` / `zod` 强校验 Schema——缺配置或端口写错在启动第 1 秒当场拒启动，绝不留到线上跑到半夜报错**。

**痛点与直觉**：

如果在业务 Service 里随处裸写 `process.env.REDIS_PORT`：一则读出来的永远是字符串和 `undefined` 没有类型；二则模块刚加载完 `dotenv` 还没读到 `.env` 就已经读了 `undefined`；最要命的是发版忘了在新环境配 `JWT_SECRET`，服务居然正常启动了，直到半夜第一个用户登录或支付才报出签名密钥空的 500 崩溃！

**核心机制**：

```ts
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true, // 注册一次全局可注入 ConfigService
      validationSchema: Joi.object({
        PORT: Joi.number().default(3000),
        JWT_SECRET: Joi.string().required(), // 漏配启动立刻自爆拦截！
      }),
    }),
  ],
})
```

1. **启动期 Fail-Fast 校验比什么都重要**：通过 `validationSchema`（或自定义 `validate` 接入 `zod` / `class-validator`）把所有必填环境变量、端口类型、枚举模式全部在 `bootstrap` 时校验死，少一个字段容器立刻启动失败，在发布灰度第一台就会被健康探针拦住。
2. **用 `ConfigService` + 命名空间 `registerAs` 替代裸读 `process.env`**：配合依赖注入的 **`forRootAsync({ inject: [ConfigService], ... })`**，确保配置已经加载并校验完才去连数据库或 Redis，彻底告别加载顺序错乱拿到 `undefined`。
3. **密钥绝不进代码库 `.env`**：`.env` 只放本地开发默认值（或只写进 `.gitignore`）；生产环境全部由 K8s Secret / Vault / 云配置中心注入进程环境变量，敏感配置支持动态监听重载。

**考场口述**：

「NestJS 工程配置管理一般用官方的 `@nestjs/config` 模块，核心做好三件事：第一，通过 **`forRoot({ isGlobal: true })`** 配合 **`registerAs`** 按命名空间提供强类型配置，业务代码统一注入 `ConfigService` 取值，不要到处直接读裸 `process.env`；第二，一定要配置 **`validationSchema`**（接 Joi 或 zod）做启动期强校验，缺失关键变量或格式不对直接阻止服务启动，实现 Fail-Fast；第三，像连接数据库这类依赖配置的模块，必须使用 `forRootAsync` 注入 `ConfigService` 确保加载顺序。生产密钥统一走 K8s Secret 或配置中心注入，不提交进仓库。」

### 15.Nest 怎么测试？

**记忆锚点**：**依赖注入让 Nest 单测异常顺滑——用 `@nestjs/testing` 的 `Test.createTestingModule` 起轻量容器直接 `useValue` 塞入假 Repository；集成端到端测试用 `supertest` 跑真实请求管线（含 Guard/Pipe/Filter）**。

**痛点与直觉**：

在裸 Express 里写测试很痛苦：路由文件顶部死死 `require('../db/userRepo')`，做单测得用 `jest.mock()` 硬劫持模块加载系统，一不小心就把全局搞脏。而在 Nest 里因为全部依赖都写在 `constructor` 里注入，测试时只需要起一个迷你测试模块，顺手把 `UserRepository` 替换成一个假对象 `{ findOne: jest.fn() }`，不用连真数据库毫秒级跑完千条业务单测！

**核心机制**：

```ts
// 1. 单元测试：隔离测 Service 逻辑，直接替换底层依赖 Provider
const mod = await Test.createTestingModule({
  providers: [UserService, { provide: UserRepository, useValue: mockRepo }],
}).compile();

// 2. 集成 / E2E 测试：起完整 Nest 应用测 Guard/Pipe/Filter 整条链路！
//    用 .overrideProvider(AuthGuard).useValue(mockGuard) 灵活绕开或模拟特定关卡 + supertest(app.getHttpServer())
```

1. **三层测试金字塔各司其职**：**单元测试**直接拿 `Test.createTestingModule` 只装目标 Service 和 Mock Provider 测核心逻辑（快到毫秒）；**集成测试**组装整个特性模块并用 **`supertest`** 发真实 HTTP 请求验证控制器、DTO `ValidationPipe`、守卫与异常过滤器联动；**E2E 测试**用 Testcontainers 拉起真容器数据库跑全链路。
2. **用 `overrideProvider` / `overrideGuard` 精准替换某一个局部零件**：导入整个 `AppModule` 跑集成测试时，不改源码也能一句 `.overrideProvider(EmailClient).useValue(fakeEmail)` 把外部第三方发邮件或支付接口打桩替换掉。
3. **测试完记得 `await app.close()` / `moduleRef.close()`**：关闭测试容器触发生命周期销毁钩子断开临时数据库连接，防止 Jest/Vitest 跑完报错提示「有未关闭的异步句柄进程挂着退不出」。

**考场口述**：

「NestJS 因为有 IoC 依赖注入，测试比传统 Express 好写得多，不用到处 hack 模块加载。测试分两层走：做**单元测试**时，用 `@nestjs/testing` 的 `Test.createTestingModule` 构建轻量测试容器，只注入被测 Service 并把依赖的 Repository 通过 `useValue` 换成 Mock 对象，毫秒级跑通逻辑验证；做**接口集成和 E2E 测试**时，创建完整测试应用并用 `overrideProvider` / `overrideGuard` 替掉外部三方客户端，再配合 **`supertest`** 发起真实 HTTP 请求，就能连同守卫、DTO `ValidationPipe`、拦截器和异常过滤器整条链路一起测通。最后别忘了在 `afterAll` 调 `app.close()` 回收句柄。」

## 面经汇总索引

| 公司 / 轮次 | 原题 | 对应节 |
| --- | --- | --- |
| 腾讯 · 微信基础部一面 | 有没有写过 NestJS；依赖注入是什么；与 Spring IoC 关系 | 1、2、3 |
| 腾讯 · 微信基础部一面 | 团队接入层用 NestJS、后面接 C++ 微服务（BFF 定位） | 12 |

来源：腾讯微信基础部一面 https://www.nowcoder.com/discuss/865669284599513088

## 依据

- NestJS v11 官方发布与迁移文档（Node >= 20、Express v5 默认集成、命名通配符 `*splat` 与 `query parser` 变更）：https://github.com/nestjs/nest/releases/tag/v11.0.0 、https://github.com/nestjs/docs.nestjs.com/blob/ba85c6a2/content/migration.md

## 这一篇没写的东西

- **GraphQL / WebSocket 网关集成**：属于专题扩展能力，按需查官方适配器文档。
- **TypeORM / Prisma 底层对比**：ORM 实践已在 Go 栈 GORM 节做对比，数据库存储与 MVCC 在下两篇。
- **底层消息队列与容器部署**：属于中间件与 DevOps，不属于 NestJS 框架本身。
