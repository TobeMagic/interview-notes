# PostgreSQL

不按 MySQL 题号逐条翻译——两者和 InnoDB 差开的地方本身就是核心面试题。Node 和 Go 两套后端共用这一篇。

每一节按四步法编排：**记忆锚点**（一句口诀）→ **痛点与直觉**（为什么这么设计 + 生活类比）→ **核心机制**（空间图 + 3 个核心组块）→ **考场口述**（30 秒第一人称串词）。

## MVCC、隔离级别与 VACUUM

### 1.🌟一行上的 `xmin` 和 `xmax` 表示什么？

**记忆锚点**：**PG 不写 Undo Log——每次更新直接在主表堆页里多插一行新版本：老行写上 `xmax` 标作废，新行写上 `xmin` 标出生，旧版留在原表等 `VACUUM` 打扫**。

**痛点与直觉**：

在 MySQL InnoDB 里，改一行数据时主表只存最新版本，旧版本被抽走挤进独立的回滚段 Undo Log 里，读老快照得顺着链表往回翻。**PostgreSQL 反其道而行之**：它压根不用独立 Undo Log！更新一行就像在笔记本上**直接把旧那一行拿红笔划掉（填上 `xmax`），然后在后面空行重新抄写一条新版（填上 `xmin`）**。写速度非常干脆且回滚瞬间零代价，代价则是主表里迅速攒起大量划掉的死行，必须靠后台保洁工 `VACUUM` 定期扫走复用空间。

**核心机制**：

```
MySQL InnoDB ：主表存最新版 ──roll_ptr──► Undo Log 链（旧版本放表外）
PostgreSQL   ：旧版本直接留在主表堆页 (Heap Page) 里！
  [ Tuple v1 | xmin=100 | xmax=105 ]  (被事务105改掉或删除)
  [ Tuple v2 | xmin=105 | xmax=0   ]  (事务105新插入的新行版本，当前有效)
```

1. **核心系统隐藏列含义**：`xmin` 记录插入该版本行的事务 ID；`xmax` 记录删除或更新该行版本的事务 ID（`0` 代表还没被删/改，仍活跃）；判断对当前事务可见不可见，直接对比事务快照（`xmin`/`xmax`/`xip_list`）和状态提交位（CLOG）即可。
2. **回滚零代价，读取免翻长链，但会引发「表膨胀 + 写放大」**：事务回滚时根本不用像 MySQL 那样拿 Undo Log 反向擦写数据页，只要把事务标成 Aborted 即可；但每次更新都要连带所有二级索引新增一条指向新物理位置的指针（除非满足 **HOT 更新**——新版本塞在同一个 8KB 数据页且没改任何索引列，通过页内链跳过更新二级索引）。
3. **跨句对比一眼收口**：MySQL 更新是原地覆盖主表 + 写 Undo（更新不改索引列时二级索引不动）；PG 更新是「标旧 `xmax` + 插新 `xmin`」，不触发 HOT 时全索引都要跟着插新记录。

**考场口述**：

「PostgreSQL 的 MVCC 实现和 MySQL 完全不同，它**没有单独的 Undo Log，而是把新旧版本全部直接存放在主表堆页（Heap）里**。每一行元组都带着隐藏列 **`xmin` 和 `xmax`**：`xmin` 是创建这一行版本的事务 ID，`xmax` 是删除或更新作废这一行版本的事务 ID（为 0 说明有效）。更新一行在 PG 底层等同于『给旧行填上 `xmax` 标记失效 + 新插入一行 `xmin` 为当前事务的新版本』。这样做让事务回滚瞬间完成、不需要顺着 Undo 链回溯，但代价是表里会积累死元组产生表膨胀，且非 HOT 更新时容易带来索引写放大，需要依赖 `VACUUM` 后台回收空间。」

### 2.🌟PostgreSQL 的隔离级别和 MySQL 差在哪？

**记忆锚点**：**PG 默认就是 Read Committed；语法里的 Read Uncommitted 实际等同读已提交；Repeatable Read 全靠事务开始单一快照，绝不搞 MySQL 那种「UPDATE 时切当前读」，并发改同一行直接报错要业务重试**。

**痛点与直觉**：

习惯了 MySQL 默认 Repeatable Read 的人转到 PG 常惊掉下巴：在 PG 的 Repeatable Read 下，两个并发事务同时去 `UPDATE` 同一条账户记录，后提交的那个**既没阻塞成功覆写，也没有像 MySQL 那样用当前读接着算下去——而是直接抛出 `ERROR: could not serialize access due to concurrent update` 强制回滚失败**！因为 PG 坚决守住严格的快照隔离语义：你这笔事务眼里看到的数据必须停在事务开头那一瞬间，既然中间别人抢先改掉了你正要改的那一行，继续基于老快照改就是丢失更新，不如干脆报错让应用重试。

**核心机制**：

```
隔离级别对照：
  SQL 写法           │ PostgreSQL 实际行为
  ───────────────────┼──────────────────────────────────────────────────────────────
  Read Uncommitted   │ 不存在脏读！实际内部直接等同 Read Committed
  Read Committed(默认)│ 每条 SQL 语句开头拍一次新快照（同一事务内两条 SELECT 读到可能不同）
  Repeatable Read    │ 整个事务只在第 1 条 SQL 拍 1 次快照；无当前读！并发改同 1 行报冲突需重试
  Serializable       │ 真正的真可串行化（SSI 机制），连跨行「写偏斜」也会检测拦截报错！
```

1. **默认隔离级别与并发冲突处理天差地别**：MySQL 默认是 `REPEATABLE READ`，遇到并发 `UPDATE` 靠**当前读 + 行锁/Next-Key Lock 排队顺着最新已提交行继续更新**；PG 默认是 **`READ COMMITTED`**（每句拿新快照，更新撞车时等锁释放后重新读最新版看还满不满足 `WHERE` 条件再更新），而一旦显式开到 **`REPEATABLE READ`**，PG **直接禁止对事务开始后才被修改的行做更新**，碰到就甩错回滚！
2. **PG 的 `REPEATABLE READ` 天然就不会有传统范围幻读，但仍允许「写偏斜」**：因为整个事务全部固定在最初同一个快照上，别的事务新插进来的行一辈子看不见（不像 MySQL 在快照读与当前读混用时可能出现幻读）；但它防不住两个事务各自读对方未改的行再修改各自不同行产生的**写偏斜（Write Skew）**，解决这步要靠 `SERIALIZABLE`（见下节）。
3. **业务接入 PG 可重复读/可串行化必须写重试包装**：碰到 SQLSTATE `40001`（`serialization_failure`）不要当成普通 500 报错抛给前端，在服务端事务包装器里按指数退避重试 2–3 次即可。

**考场口述**：

「PostgreSQL 和 MySQL 在事务隔离级别上有三个关键差异。第一，**PG 默认隔离级别是 `READ COMMITTED`（读已提交）**，而且 SQL 里即使写 `READ UNCOMMITTED` 也会自动退成读已提交，根本不会脏读。第二，在 **`REPEATABLE READ`** 下，MySQL 允许通过当前读加间隙锁去修改并发提交的新行，而 PG 整个事务固定使用**开头那一个快照，没有当前读**，虽然直接杜绝了幻读，但如果两个事务并发修改同一行，后提交者会直接抛出并发冲突错误 `40001` 要求业务回滚重试。第三，PG 的 **`SERIALIZABLE`** 并非全表串行加锁，而是基于 SSI 乐观检测冲突。」

### 3.🌟什么是写偏斜（Write Skew），可串行化怎么解决？

**记忆锚点**：**两个事务同时读同一批值班记录（觉得够数），然后各自下掉「不同行」的自己（彼此没改同一行却打破总人数底线）；PG 用 SSI 盯住「谁读过却被别人改了」，抓到环路就杀掉一个**。

**痛点与直觉**：

医院规定值班表里至少必须留 1 名医生在岗。此刻张医生和李医生都在岗。两人在同一秒各自发起事务：先查 `SELECT count(*) FROM duty WHERE on_call = true`（快照里都看见是 2 名医生，满足 ≥2 条件），接着张医生更新**自己那一行** `status = 'off'`，李医生更新**自己那一行** `status = 'off'`——因为改的是**两行完全不同的记录**，连普通锁和可重复读都放行了！结果提交完值班室空无一人！这就是**写偏斜（Write Skew）**。

**核心机制**：

```
事务 A（张医生）：读 {张=在岗, 李=在岗} ──► 改 张=请假  (只锁张行，没改李行！)
事务 B（李医生）：读 {张=在岗, 李=在岗} ──► 改 李=请假  (只锁李行，没改张行！)
  ──► Repeatable Read 快照隔离放行通过，打破「至少留1人」全局业务不变量（Write Skew）！

PG Serializable (SSI 可串行化快照隔离)：
  给快照读加上轻量级「谓词锁 SIREAD（不阻塞任何读写！只做记录）」
  检测到 A 读的集合被 B 改 ∧ B 读的集合被 A 改（构成读写反依赖环 rw-antidependency）──► 强杀一个报错 40001！
```

1. **写偏斜发生在「互改不同行，但决策都读了重叠的范围」**：MySQL 想在 `RR` 下硬防写偏斜得手工写 `SELECT ... FOR UPDATE` 强行把所有在岗行锁死成当前读串行；PG 只要开到 `SERIALIZABLE` 就能全自动防住。
2. **PG 的 `SERIALIZABLE` 不靠粗暴悲观锁阻塞读，而是「乐观追踪（SSI）」**：Serializable Snapshot Isolation 给索引/表加上不阻塞并发写的 **`SIREAD` 标记锁**，只在后台跟踪交易之间的 `rw-conflict`（A 读过未改的数据集被 B 改了）；只有检测到出现「两个连续相邻读写依赖构成闭环」的危险结构时，才逼其中一个事务回滚（`40001`），平时并发吞吐依然很高！
3. **SSI 存在少量「假阳性」误杀也是设计取舍**：为了不花过高内存精确回放整张依赖图，只要依赖结构近似可能成环就宁可保守回滚重跑一次，所以高冲突表开 Serializable 一定要确保业务端带着标准重试框架。

**考场口述**：

「写偏斜（Write Skew）是快照隔离（Repeatable Read）下防不住的经典异常：两个并发事务先各自读同一批数据做校验（比如检查至少两名值班医生在岗），随后各自修改**互不重叠的不同行**（各自请假），因为没有写冲突所以都被快照隔离放行提交，最终破坏了整体业务约束。PostgreSQL 的 `SERIALIZABLE` 并没有退化成全表串行锁，而是采用 **SSI**（可串行化快照隔离）——通过给读取范围加上**不阻塞正常读写的 `SIREAD` 谓词记录锁**，一旦检测到多个事务之间形成了危险的读写依赖环路，就让其中一个事务提交失败抛出 `40001`，由业务重试，从而兼顾并发性能与严格串行一致性。」

### 4.🌟长事务为什么让表膨胀，`VACUUM` 为什么有时清不掉？

**记忆锚点**：**死元组只要还有任何活跃长事务的老快照可能回头看见它，`VACUUM` 就绝对不敢删；普通 `VACUUM` 只打标回收页内空位不缩文件体积，真缩磁盘必须走锁全表的 `VACUUM FULL`**。

**痛点与直觉**：

后台有个运维同事打开一个 `BEGIN;` 查完一张表忘了 `COMMIT`，挂在终端上逛了一下午；另一边业务表每秒更新几万次，表体积从 1GB 暴涨到 80GB，连 `VACUUM` 跑了十遍空间照样一点不降！因为 PostgreSQL 必须向那个下午 2 点开着的长事务发誓「你随时回来再查还看得到下午 2 点的世界」，从下午 2 点之后产生的所有死行通通成了受保护文物，保洁工根本动不了！

**核心机制**：

```
问题 1：为什么 VACUUM 扫完一遍死行还在（清不掉）？
  活跃长事务拿着 xmin=1000 的老快照（或孤儿 PREPARE TRANSACTION / 死掉但占槽的逻辑复制槽）
  ──► 全局最老活跃边界 xmin=1000 钉死不动！所有比 1000 新的死行全不能回收！

问题 2：VACUUM vs VACUUM FULL 别混用！
  ├── 普通 VACUUM       ：不阻塞常规读写！把死行空间标记为「空闲可用(FSM)」，供后续新写入复用（不缩小 OS 物理文件大小）
  └── VACUUM FULL       ：重写整张新表并把磁盘还给 OS，但全程持 ACCESS EXCLUSIVE 排他锁（彻底锁死表读写，线上慎用！）
```

1. **卡死 `VACUUM` 的三大隐蔽元凶（面试必答）**：① 闲置未提交的 **长事务 / `idle in transaction`**（可用 `idle_in_transaction_session_timeout` 自动掐断）；② 从库开了 **`hot_standby_feedback`** 汇报了一个正在执行长查询的从库快照给主库；③ 断开的业务消费端留下了一个**废弃未消费的 Replication Slot（复制槽）** 或未提交的 `2PC` 准备事务。
2. **不只是回收空间，`VACUUM` 还肩负阻止「事务 ID 回卷停库（XID Wraparound）」的生死任务**：PG 内部 XID 是 32 位无符号整数（可用约 21 亿），如果极古老的有效行一直不经过 `VACUUM` 打上 **`Frozen（永久冻结可见）`** 标记，等事务号转回一圈回来老数据会一夜之间全变成「未来事务写入而不可见」！一旦逼近极限，PG 会直接拒绝所有写操作强制停库清理。
3. **怎么不锁表解决严重表膨胀**：如果表已经膨胀到几十 GB 必须把文件缩回硬盘，不要用会锁死业务的 `VACUUM FULL`，生产通常用 **`pg_repack`** 在线双写影子表并在最后毫秒级切换表名。

**考场口述**：

「PostgreSQL 把历史版本直接留在主表堆页，一旦有**长事务（特别是 `idle in transaction`）、开着 `hot_standby_feedback` 的慢从库查询或卡住未推进的复制槽**把全局最老活跃事务快照 `xmin` 钉在原地，在这之后产生的所有死元组都可能被那个老快照读取，`VACUUM` 就一个都不敢清理，导致表体积迅速膨胀。另外注意普通 **`VACUUM`** 只是不锁表地标记空闲槽位给后续写入复用（物理文件大小不缩小），同时给古老数据做 `Freeze` 防止 32 位事务 ID 回卷撞车；真正要把磁盘文件缩回去的 `VACUUM FULL` 会加最高排他锁阻塞全部读写，生产上应该先用 `idle_in_transaction_session_timeout` 掐长事务，严重膨胀则用 `pg_repack` 在线重组。」

## WAL

### 5.🌟提交时先落的是哪份日志，为什么没有 MySQL 的两阶段提交？

**记忆锚点**：**提交前先把变更顺写入 WAL（预写日志）即可安全返还客户端（数据页延后慢慢刷）；PG 自己一份 WAL 就管全了崩溃恢复、物理流复制和逻辑解码，不像 MySQL 需要协调 Redo Log 与 Binlog 两份日志**。

**痛点与直觉**：

每次 `COMMIT` 如果都要把随机散落在硬盘几千个角落的 8KB 数据页现场刷盘，磁盘磁头寻道直接把吞吐干到几十 QPS。所以数据库都搞「预写日志（Write-Ahead Logging）」：在内存改完数据页后，只把改动记录顺追加写进一条顺序日志并 `fsync` 落盘就算提交成功。而在 MySQL 里因为有 Server 层（管逻辑 Binlog 复制）和 InnoDB 引擎层（管物理 Redo Log 崩溃恢复）两套班子，提交时不得不搞一套昂贵的内部 XA 两阶段提交防两份账本对不上；**PostgreSQL 从引擎到复制全是一家子，只用一份 WAL 搞定全部，天生没有两阶段提交的额外开销**！

**核心机制**：

```
MySQL InnoDB：Redo Log (引擎物理) + Binlog (Server逻辑) ──► 必须靠内部 XA 两阶段提交对齐！
PostgreSQL  ：唯一核心日志 WAL (pg_wal，16MB 一段)
  1. 内存修改 Shared Buffers 脏页
  2. 先把对应 XLog 记录顺序追加写 + fsync 落盘 (COMMIT 立刻返回成功!)
  3. 脏页由 bgwriter / checkpointer 后台异步慢慢刷入数据文件
  └── 同一份 WAL 兼任：崩溃前滚恢复 + 主从物理流复制 + 逻辑复制解码源头！
```

1. **为什么提交只需写 WAL 就能保证 ACID 里的持久性（D）**：只要 WAL 记录已经安全 `fsync` 进磁盘，哪怕下一毫秒机器突然断电内存全丢，重启时 PG 直接从上次 CheckPoint 位置出发把后面的 WAL 从头重放（Redo）一遍，所有已提交数据一丝不差恢复，未提交脏页则留给 MVCC `xmin` 自动视为无效。
2. **省掉两阶段提交意味着少一次额外 `fsync` 和锁协调**：MySQL 即使有组提交，内部依然要走 `prepare (redo fsync) → binlog write/fsync → commit (redo marker)`；PostgreSQL 提交一次就对同一条 WAL 写盘一次，结构简洁彻底，也不会出现「主从数据与本地恢复状态撕裂」的窘境。
3. **`synchronous_commit` 的工程弹性**：默认 `on` 确保本机 WAL 写磁盘才回复成功；要求极致低延迟容忍几百毫秒丢数据的非核心日志表，甚至能按单事务级设 `SET LOCAL synchronous_commit = off` 异步提交，吞吐翻数倍。

**考场口述**：

「PostgreSQL 提交时必须先落盘的是 **WAL（预写日志，存在 `pg_wal` 下）**，内存里的 Shared Buffers 脏页可以延后由后台进程异步刷盘——把随机页 I/O 变成顺序追加写来扛高吞吐，断电重启时顺着 WAL 重放就能恢复所有已提交变更。至于为什么 PG 没有 MySQL 那种两阶段提交（2PC），是因为 MySQL 分成了引擎层管崩溃恢复的 **Redo Log** 和 Server 层管主从复制的 **Binlog**，为了防止两份日志状态不一致不得不用内部 XA 两阶段提交协调；而 PostgreSQL 的崩溃恢复、物理流复制和逻辑解码全都共用**同一份 WAL 日志**，单一日志流天然保持自洽，提交时一次写入即可，不需要两阶段提交。」

### 6.检查点（Checkpoint）和 `full_page_writes` 防什么？

**记忆锚点**：**Checkpoint 把海量内存脏页统一落盘并立起一条安全起点线（截断老旧 WAL 防磁盘爆、缩短重启恢复时间）；`full_page_writes` 专门救「OS 4KB 与 PG 8KB 尺寸错位」导致的断电半页撕裂（Torn Page）**。

**痛点与直觉**：

如果光写 WAL 从不刷数据页，跑了一年之后 WAL 攒出 1TB，一旦断电重启得把 1TB 日志从去年重放一遍，恢复两天两夜起不来！**Checkpoint**（检查点）负责定期（如每 5 分钟或 WAL 写到 `max_wal_size`）把内存里累积的脏页彻底刷回磁盘并在 WAL 记下一笔「这之前的脏页全落稳了」。但这也引出另一个极其阴险的硬件问题：PG 一页是 **8KB**，Linux 文件系统刷盘一页是 **4KB**——万一刚写进一半（前 4KB 是新的、后 4KB 还是旧的）突然停电，半残页连校验都崩掉，普通增量 WAL 根本没法贴上去！

**核心机制**：

```
问题：PG 数据页 = 8KB  vs  OS 块大小 = 4KB
  断电瞬间写了前 4KB 新页 + 后 4KB 旧页 ──► 整页撕裂 (Torn Page)！增量重放 WAL 直接报错！

救星：full_page_writes = on（默认必开）：
  Checkpoint 刚过，某个数据页「第 1 次」在内存被修改时 ──► WAL 里不记增量 diff，直接把整张 8KB 全页抄进去 (FPW)！
  恢复时直接拿 WAL 里的完整 8KB 原样盖掉撕裂残页，再接着重放后续增量 WAL！
```

1. **检查点两大核心作用**：把内存 Shared Buffers 脏页批量平稳刷盘（通过 `checkpoint_completion_target=0.9` 拉长平滑写盘防止 I/O 尖刺抖动）；明确崩溃恢复的 `REDO` 起始位点，让这之前的老旧 WAL 文件安全回收或归档。
2. **对应 MySQL 的 Doublewrite Buffer（双写缓冲）思路异曲同工**：MySQL 怕 16KB 页半写撕裂，是在刷脏页前先写进共享双写缓冲区的固定空间再写表空间；PG 则借着 **`full_page_writes`** 把每次 Checkpoint 后**第一次动到该页**时的整张 8KB 塞进 WAL——缺点是 Checkpoint 刚结束那会儿 WAL 体积会瞬间膨胀暴涨，千万别为了省几百兆硬盘线上贸然关掉 `full_page_writes`！
3. **调太密 vs 调太疏的权衡**：`checkpoint_timeout` 太短导致频繁触发大量全页写（FPW）狂吃带宽和磁盘写；太长又导致崩溃恢复要重放几十 GB 日志起不来，生产一般配 `15min–30min` 配足 `max_wal_size` 与平滑参数 `0.9`。

**考场口述**：

「**检查点**（Checkpoint）负责定期把 Shared Buffers 里的脏页刷回磁盘数据文件，并在 WAL 里划出一条安全起点线：崩溃恢复只需从最近一次完成的 Checkpoint 往后重放，无需扫描历史全部 WAL，也能借此安全回收老旧 WAL 段。而 **`full_page_writes`（默认开启）** 用来防止底层半页写撕裂（Torn Page）：因为 PG 一页是 8KB 而 OS 块通常是 4KB，刷脏页中途断电可能出现一半新一半旧的损坏页。打开 `full_page_writes` 后，每次 Checkpoint 之后某个页**第一次被修改时**，PG 会把整张 8KB 完整页图像写进 WAL 里——功能上对标 MySQL 的 Doublewrite Buffer，只是 PG 借 WAL 实现，恢复时直接覆盖撕裂页，所以生产绝对不能关。」

### 7.流复制、逻辑复制与声明式分区的差异？

**记忆锚点**：**流复制搬的是「一模一样的 8KB 物理字节页」（主从全盘镜像高可用读扩展）；逻辑复制把 WAL 解码成「SQL 行级增删改」（可跨版本升级、挑表同步）；声明式分区是单库内部拆表治膨胀与加速归档，不是分布式分库分表**。

**痛点与直觉**：

面试官问完 WAL，常顺势把 PG 三大扩展工具放一起考选型：主从高可用用哪个？不停机把 PG 14 升到 PG 18 用哪个？单表涨到 10 亿行按月归档用哪个？只要分清「物理字节镜像（流复制）」「逻辑行订阅（逻辑复制）」「单机表切块（声明式分区）」，一秒对号入座。

**核心机制**：

```
WAL 同一份日志的两种消费姿态：
  ├── 物理流复制 (Streaming Replication)：原样传 WAL 字节流 ──► 备库做一模一样物理副本（高可用 Failover + 只读分流）
  └── 逻辑复制   (Logical Replication)  ：用解码器译出表/行变更 ──► 发布/订阅（跨大版本升级、只同步个别表到数仓）

单机大表治理（声明式分区）：
  PARTITION BY RANGE (created_at) ──► 仍在同一台 PG 实例里！路由写入对应子表 + 查询自动分区剪枝 + 过期按天秒 DROP 整张子表！
```

1. **流复制 vs 逻辑复制关键区别**：物理流复制要求**主从大版本、硬件架构一模一样**，整个实例整库全盘同步（从库只能全只读不能写局部表）；逻辑复制依托 `Publication/Subscription` 把 WAL 解码成行级变更事件，**允许主从大版本不同**（零停机跨代升 PG 14 → 18 利器），还能只挑两张核心表同步给分析库或允许目标库额外建不同索引。
2. **别把 PG 原生「声明式分区」和 MySQL 「ShardingSphere 分库分表中间件」混为一谈**：MySQL 圈谈分表往往指跨多台机器水平切库（如 ShardingSphere / Vitess）；PG 原生声明式分区是在**同一个数据库实例内部**把一张大表按时间/哈希拆成几十个物理子表，优化器自动做「分区剪枝（Partition Pruning）」只扫今天那张小表，且删三个月前旧日志直接 `DROP TABLE logs_2026_01` 毫秒释放空间，零产生死元组也不惊动 `VACUUM`！（真要跨多机分布式扩写才轮到 Citus 等扩展）。
3. **PG 18 最新原生强化**：PG 18 引入了内置**异步 I/O**（AIO）提升全表顺序扫、`Bitmap Heap Scan` 与 `VACUUM` 吞吐，还允许给多列复合索引做跳扫（Skip Scan），进一步减少单靠手工拆表的刚需。

**考场口述**：

「流复制和逻辑复制都是消费同一份 WAL，但抽象层级完全不同：**物理流复制**直接实时传送物理 WAL 字节流，从库是主库的严格物理镜像，延迟最低、配置简单，用于**高可用切换和读写分离**，但要求主从大版本和架构一致且整库同步；**逻辑复制**则是通过逻辑解码把 WAL 翻译成行级增删改事件按发布/订阅发送，虽然开销略高但**支持按表过滤、目标库独立建索引以及跨大版本在线平滑升级**。至于 PG 的**声明式分区**，它是在单机同库内把逻辑大表拆成物理子表，用来实现查询分区剪枝和按时间一键 `DROP` 子表免 `VACUUM` 归档，而不是跨多台数据库的分布式分库分表。」

## 索引

### 8.🌟B-tree、GIN、GiST、BRIN 四种索引怎么选？

**记忆锚点**：**等值范围标配 B-tree（18 起还支持缺前导列的 Skip Scan）；JSONB/数组/全文包含用倒排 GIN；地理范围重叠用 GiST；亿级时序追加表只管拿 1000 倍小的 BRIN 兜范围**。

**痛点与直觉**：

在 MySQL 里基本上 99% 的业务索引问题只靠一招 B+ 树打天下；一到 PostgreSQL 里，你会发现同事建了一堆 `USING gin(...)`、`USING brin(...)` 甚至 `USING gist(...)`——因为 PG 是可扩展对象关系库，专门针对 JSONB 嵌套检索、全文分词、地理坐标包含和千亿级日志时序追加，量身定做了四套完全不同的数据结构。

**核心机制**：

```
B-tree (默认) ：等值 (=)、范围 (< > BETWEEN)、排序、前缀 LIKE 'abc%' （PG 18 支持缺前缀列的 Skip Scan!）
GIN (倒排)    ：JSONB 字段 (data @> '{"tag":"go"}')、数组包含、全文检索 tsvector（多值拆开进倒排表，读极快、写偏重）
GiST (广义搜索)：PostGIS 地理经纬度近邻、时间区间防重叠 (EXCLUDE USING gist)、范围包含判定
BRIN (块范围) ：按时间/自增严格顺序追加的巨型日志表！每 128 个数据页只记 1 条 {min, max}，体积比 B-tree 小千倍！
```

1. **看数据形态和查询算符对号入座**：普通数值、字符串唯一主键和常规范围排序一律用 **B-tree**（另外 **PG 18** 新加入了 B-tree **Skip Scan**，即使联合索引 `(status, user_id)` 查询条件只写了 `WHERE user_id = 10` 也能在前缀低基数时跳跃利用索引！）；遇到在 **JSONB 里查任意深层键值对（`@>`）** 或数组交集、中文全文检索立刻上 **GIN**（配合 `gin_pending_list` 缓解写入慢，注意高频多值写场景权衡）。
2. **GiST 的杀手锏在防业务时段重叠约束**：除了地理经纬度，会议室预订系统要求「同一个会议室的两场预订时间段绝对不能交叉重叠」，用 PG 的 `EXCLUDE USING gist (room_id WITH =, during WITH &&)` 直接在数据库底层一行约束死，应用层并发锁都省一大半！
3. **BRIN 专门拯救「百亿级顺序流水大表建不起 B-tree」**：一张 500GB 日志表给 `created_at` 建 B-tree 索引自己就要吃掉几十 GB 硬盘还拖慢写入；如果数据本身按插入时间单调物理有序，**BRIN 索引只记录连续物理块区间的极值 `(min_time, max_time)`**，整张索引才几十 MB，查某天日志瞬间扫过跳过 99.9% 无关块！前提是数据物理顺序不能乱（一旦乱序更新打散，BRIN 就扫不出效果了）。

**考场口述**：

「PostgreSQL 的索引按数据类型和查询方式分成四类主力选型：**B-tree** 是默认首选，负责等值、范围查询和排序（**PG 18** 开始还对多列 B-tree 支持了 Skip Scan）；**GIN（通用倒排索引）** 把文档内部的多值拆成倒排项，专治 **JSONB（`@>`）、数组包含和全文检索**，查询极快但写入维护成本略高；**GiST** 适合二维地理坐标空间查询、最近邻排序以及时间段冲突防重叠排他约束；**BRIN（块范围索引）** 只记录物理连续页块里的最大最小值，索引体积通常只有 B-tree 的千分之一，专门用于按插入时间物理单调递增的海量日志与时序大表。」

### 9.🌟Index Only Scan 为什么有时还是要回表？

**记忆锚点**：**因为 PG 的二级索引叶子里压根不存 `xmin/xmax` 可见性信息！扫描只能先看一眼「可见性映射（Visibility Map）」——哪几页还没来得及被 `VACUUM` 标成全员可见，就老老实实回堆表查一次**。

**痛点与直觉**：

你在 MySQL 或 PG 里建好了一个覆盖索引 `(user_id, status)`，满怀期待地执行 `SELECT status FROM orders WHERE user_id = 42`，结果 `EXPLAIN ANALYZE` 居然爆出 **`Heap Fetches: 8540`**——索引明明覆盖了查询所需的所有字段，凭什么还要跑回主表（Heap）抓八千多次数据？！根源全在 PG 的 MVCC 架构里：**索引页是全事务共用的，里面没有存这行到底属于哪个 `xmin`/`xmax` 事务版本！**

**核心机制**：

```
查询：SELECT status FROM orders WHERE user_id = 42   (索引已包含 status！)
  ──► 扫 B-tree 索引叶子拿到匹配条目及对应堆页号 (ctid)
  ──► 查询该堆页在 Visibility Map (VM) 的对应标志位：
        ├── all_visible == 1 (自打上次 VACUUM 后该页没人改过，全员可见!) ──► 直接从索引返回！(Heap Fetches=0)
        └── all_visible == 0 (近期刚改过/插入过，VACUUM 还没扫过!)       ──► 被迫回表翻主表 xmin/xmax！(Heap Fetches +1)
```

1. **PG 索引与 MySQL 二级索引的关键结构差**：PG 的所有索引（包括主键索引在内）全部指向物理堆页元组地址 `ctid`（**PG 没有 InnoDB 那种把整行数据塞在主键里、二级索引存主键值、更新不改表只靠回表查 Undo 的聚簇索引结构**）；索引自身不维护可见性版本号，全指望 **Visibility Map（VM）** 给「最近没人碰过的干净页」盖个绿色全通行章。
2. **大量写入或更新后 `Heap Fetches` 暴增怎么治**：这代表对应表的 `autovacuum` 跑得不够勤、或者刚导入大批数据还没做过 `VACUUM` 更新 Visibility Map！手动执行一次 **`VACUUM tablename`**（或调低该表的 `autovacuum_vacuum_scale_factor` 加快触发频率），VM 全绿之后 **`Heap Fetches` 瞬间掉回 0**！
3. **额外技巧 `INCLUDE` 挂非键字段扩大覆盖范围**：建 `CREATE INDEX idx ON orders (user_id) INCLUDE (status, amount)`，把只用来返回、不做检索条件的列放进 `INCLUDE` 载荷叶子里，减少中间层 B-tree 分支节点体积，再配合干净的 VM 达成完美 Index Only Scan。

**考场口述**：

「即使索引已经包含了查询所需的全部字段，PostgreSQL 的 `Index Only Scan` 在执行时还是可能被迫回表（体现在执行计划里 **`Heap Fetches` 数值不为 0**）。原因在于 **PG 的索引结构里根本不存储 `xmin`/`xmax` 事务可见性元数据**，它没法单凭索引条目判断这一行对当前事务算不算已提交、是不是刚被删掉！为了免去每行回表验明正身，PG 引入了 **`Visibility Map（可见性映射）`**：当一个数据页自从上次 `VACUUM` 之后再也没有发生过增删改时，VM 会把该页标记为全员可见（all-visible），扫描直接信任索引返回；反之如果近期频繁写改导致对应页的 VM 标记失效、`autovacuum` 又还没及时跑过来重新打标，扫描就只能老老实实回主表堆页确认一次可见性。」

## EXPLAIN

### 10.🌟`EXPLAIN` 和 `EXPLAIN (ANALYZE, BUFFERS)` 差在哪，估错行怎么办？

**记忆锚点**：**裸 `EXPLAIN` 只是优化器靠统计直方图「拍脑袋纸上谈兵」；加了 `ANALYZE` 是真刀真枪跑一遍 SQL 拿真实耗时和行数（写语句必套回滚事务！）；加上 `BUFFERS` 才能看清走了内存命中还是硬盘慢读；预估与实测相差十倍先敲 `ANALYZE` 更新统计**。

**痛点与直觉**：

慢 SQL 甩出来，直接贴一个 `EXPLAIN SELECT ...` 看着才 `cost=0.43..12.5`，心里奇怪「这预计才几毫秒怎么线上跑了 8 秒？」因为不带 `ANALYZE` 的 `EXPLAIN` **根本没有运行 SQL**！优化器拿到的统计表早就过期了，它以为这张表里 `status='ERROR'` 只有 5 行（估出来走索引），真跑起来其实有 300 万行（疯狂随机回表把磁盘打爆）！

**核心机制**：

```sql
-- 1. 只估不算（安全、快，但容易被过期统计信息骗）：EXPLAIN SELECT ...
-- 2. 真执行 + 看实际耗时 + 看真实行数偏差 + 看缓冲 I/O：
BEGIN;
EXPLAIN (ANALYZE, BUFFERS) DELETE FROM orders WHERE ...; -- 写语句务必包在事务里最后 ROLLBACK!
ROLLBACK;

-- 必看三处指标：
--   rows=5 vs actual rows=3000000 ──► 统计过期或两列强相关！立刻 ANALYZE 表 / 建 CREATE STATISTICS
--   Loops=10000                    ──► Nested Loop 内部循环跑了一万遍！
--   Buffers: shared hit=500 read=48000 ──► 磁盘真实硬读了 48000 页！(每页 8KB ≈ 375MB 磁盘 I/O)
```

1. **加上 `ANALYZE` 等于真执行一遍 SQL**：如果用来诊断慢 `UPDATE` 或 `DELETE` 却忘了外面包一层 `BEGIN; ... ROLLBACK;`，表里真实数据当场就被改光删光了！而且有时超慢 SQL 跑不完，带 `ANALYZE` 一样会卡到跑完为止。
2. **`BUFFERS` 是发现真实磁盘瓶颈的 X 光机**：`shared hit` 是从 Shared Buffers 内存秒读到的页数；`shared read` 是被迫向 OS / 磁盘去拉的页数；`temp read/written` 一旦出现说明 `work_mem` 排序或哈希内存不够，被迫落盘临时文件跑慢了！
3. **估算行数 `rows` 与 `actual rows` 差几个数量级时的三板斧**：① 对刚大批量写入的表运行 **`ANALYZE table_name`** 刷新直方图与高频值统计；② 数据分布极度倾斜的列调高采样样本率 `ALTER TABLE ... ALTER COLUMN ... SET STATISTICS 1000`；③ 如果是「国家 + 城市」这种两列高度强相关导致优化器把选择率直接相乘算崩（例如 `country='CN' AND city='Beijing'` 优化器傻算 $0.1 \times 0.01$ 偏低百倍），给两列建扩展统计 **`CREATE STATISTICS`**！

**考场口述**：

「`EXPLAIN` 只是查询优化器根据系统表里的统计信息**静态估算**出来的执行计划和理论成本，SQL 并没有真正运行；加上 `ANALYZE` 后则会**真正执行一次这条语句**（所以诊断写操作必须放进 `BEGIN ... ROLLBACK` 事务里），并给出每个算子真实的启动和总耗时、实际返回行数 `actual rows` 以及循环次数 `loops`；再配齐 `BUFFERS` 还能看到 `shared hit`（内存命中）和 `shared read`（磁盘读）以及 `temp` 临时落盘情况。当看到估算行数和实际行数差距巨大导致选错索引或 Join 方式时，优先运行 **`ANALYZE`** 更新表统计信息，倾斜字段调大 `statistics_target`，多列相关性强导致的估算错误则通过 **`CREATE STATISTICS`** 建立扩展多列统计。」

## 实用 SQL 与高频追问

### 11.🌟窗口函数取每组前 N 名，以及深分页怎么优化？

**记忆锚点**：**分组排 Top-N 用窗口函数 `ROW_NUMBER() OVER (PARTITION BY 分组列 ORDER BY 排序列 DESC)` 套子查询过滤 `rn <= 10`；深分页千万别靠 `OFFSET 100000` 丢弃前十万行，改用 Keyset / 游标分页顺着 `(sort_col, id)` 索引往下翻**。

**痛点与直觉**：

业务里最常见的两条 SQL 考题：① 取「每个班级成绩前十名」（很多人拿 `GROUP BY` 写不出来或者写成超慢相关子查询）；② 第 5000 页列表加载卡成 6 秒——因为 **`SELECT ... ORDER BY id LIMIT 10 OFFSET 100000` 并不是直接跳到第 10 万行，而是老老实实扫出全部 100010 行排完序、走完回表再把前 10 万行当场扔进垃圾桶**，页数越深越慢成指数灾难！

**核心机制**：

```sql
-- 1. 每班前十名（ROW_NUMBER 不并列 1,2,3；RANK 并列跳号 1,1,3；DENSE_RANK 并列不跳号 1,1,2）
SELECT * FROM (
  SELECT class_id, student_id, score,
         ROW_NUMBER() OVER (PARTITION BY class_id ORDER BY score DESC, student_id ASC) AS rn
  FROM scores
) t WHERE t.rn <= 10;

-- 2. 深分页改造：用联合索引 (created_at DESC, id DESC) + 记着上一页末行游标直奔目的地！
SELECT id, created_at, title FROM articles
WHERE (created_at, id) < ('2026-12-01 10:00:00', 98421)
ORDER BY created_at DESC, id DESC LIMIT 20;
```

1. **三兄弟窗口排序函数一眼区分**：`ROW_NUMBER()` 严格给唯一顺序号 `1,2,3,4`；`RANK()` 允许同分并列但会跳过名次 `1,1,3,4`；`DENSE_RANK()` 同分并列且不跳号 `1,1,2,3`。配 `PARTITION BY ... ORDER BY ...` 并用外部 `WHERE rn <= N` 过滤，如果表里有 `(class_id, score DESC)` 索引甚至可以走紧凑流式局部扫。
2. **为什么 `(created_at, id) < ($1, $2)` 行值比较是深分页最优解**：PostgreSQL 原生支持元组行比较语法 `(a, b) < (v1, v2)`，而且优化器能完美把它匹配进联合 B-tree 索引 `(created_at DESC, id DESC)` 里直接 $O(\log N)$ 定位到上一页末尾的下一行！不管翻到第 1 万页还是第 100 万页，耗时永远稳定在 **1 毫秒**，而且不会因为中途前头插了一条新数据导致翻页重复看见上一页最后一条！
3. **前端非要跳页码（比如必须直接点「第 50 页」）时的妥协方案**：限制最大跳页范围（如前 100 页）；或者先**只查覆盖索引的主键 ID（延迟关联）** `SELECT a.* FROM articles a JOIN (SELECT id FROM articles ORDER BY ... LIMIT 20 OFFSET 100000) t USING (id)`，把十万行的堆表回表省掉，只回那最终 20 条。

**考场口述**：

「取每个分组的前十名，标准写法是用**窗口函数** `ROW_NUMBER() OVER (PARTITION BY 分组列 ORDER BY 排序列 DESC)` 给每组编行号，外面套一层过滤 `rn <= 10`（允许并列按业务换 `RANK` 或 `DENSE_RANK`）。至于深分页 `OFFSET 100000` 之所以慢，是因为数据库必须先扫完并排序十万零几十行再扔掉前面十万行，白白浪费大量回表和排序 I/O。主流优化方案是改成 **Keyset 游标分页**：前端把上一页最后一条的排序字段和唯一 `id` 传回来，SQL 利用 PG 的元组比较语法写成 `WHERE (created_at, id) < (last_time, last_id) ORDER BY created_at DESC, id DESC LIMIT 20` 直接命中联合 B-tree 索引，不管翻多深耗时都恒定在几毫秒。如果业务强制要求跳任意页码，则至少先对覆盖索引做延迟关联再回表。」

## 面经汇总索引

| 知识点主题 | 高频考法 | 对应节 |
| --- | --- | --- |
| PG vs MySQL MVCC 差异 | `xmin`/`xmax` 堆内多版本、无独立 Undo Log、HOT 更新与表膨胀 | 1、4 |
| 事务隔离与写偏斜 | 默认 RC、RR 无当前读直接报冲突 `40001`、SSI 可串行化防 Write Skew | 2、3 |
| WAL 与复制机制 | 单一 WAL 无需两阶段提交、Checkpoint 与 `full_page_writes` 防撕裂、流复制 vs 逻辑复制 | 5、6、7 |
| 索引与执行计划调优 | B-tree/GIN/GiST/BRIN 选型、Visibility Map 解释回表、`EXPLAIN (ANALYZE, BUFFERS)` | 8、9、10 |
| SQL 实战 | 窗口函数分组 Top-N、`OFFSET` 深分页与游标/延迟关联优化 | 11 |

注：大厂公开面经里 PostgreSQL 原题密度低于 MySQL，本篇按「与 MySQL 架构机制对照」的高频追问链路编排。

## 依据

- PostgreSQL 18 发布说明（原生异步 I/O 子系统 `io_method` 与多列 B-tree Skip Scan）：https://www.postgresql.org/docs/release/18.0/ 、https://www.postgresql.org/about/news/postgresql-18-released-3142/
- PostgreSQL 官方文档（MVCC / Routine Vacuuming / WAL / Visibility Map / Index-Only Scans）：https://www.postgresql.org/docs/current/mvcc.html

## 这一篇没写的东西

- **MySQL InnoDB 间隙锁、Redo/Binlog 两阶段提交、Buffer Pool 细则**：继续看源站 MySQL 篇，本篇只写 PG 与它分道扬镳的机制。
- **PostgreSQL 分布式水平扩展方案（Citus / 读写分离中间件 PgBouncer）**：属于数据库运维架构专题。
- **MongoDB 文档存储与分片机制**：在下一篇。
