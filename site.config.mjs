// 站点元数据：模块顺序、分组、对标关系、完稿状态。
// 新增一篇 = 在 content/ 放一个 md + 这里加一条。

export const SITE = {
  title: '八股志',
  subtitle: 'Interview Notes',
  description:
    '前端、Node、Go、PostgreSQL、MongoDB 的开源八股文笔记。全部 14 篇均按记忆锚点、痛点与直觉、核心机制（图解+三点组块）和 30 秒考场口述编写，支持划选或长按直提 GitHub Issue 批注。',
  repo: 'https://github.com/TobeMagic/interview-notes',
  base: '/interview-notes/',
  license: 'MIT',
};

/**
 * 顺序即目录顺序。
 * status: 'done' 表示已按 AGENTS.md 的四步法验收完稿。
 * 'outline' 表示尚未按四步法重写完稿。
 * counterpart: 对标的 Java 侧模块，用于目录副标题。
 */
export const MODULES = [
  { slug: 'java-quick-review', group: 'Java', title: '快速复习',   counterpart: '本站的主线：计算机基础 + Java 八股 + 场景题', status: 'done' },

  { slug: 'typescript',    group: '前端',   title: 'TypeScript',    counterpart: 'Java SE + 集合', status: 'done' },
  { slug: 'browser',       group: '前端',   title: '浏览器',         counterpart: 'JVM 的运行模型', status: 'done' },
  { slug: 'react',         group: '前端',   title: 'React',         counterpart: 'Spring 的渲染模型', status: 'done' },
  { slug: 'tooling',       group: '前端',   title: '工程化',         counterpart: '源站无对标篇', status: 'done' },
  { slug: 'react-native',  group: '前端',   title: 'React Native',  counterpart: 'Spring 的端上版本', status: 'done' },

  { slug: 'node-runtime',  group: 'Node',  title: 'Node 运行时',    counterpart: 'JVM + 并发', status: 'done' },
  { slug: 'nestjs',        group: 'Node',  title: 'NestJS',        counterpart: 'Spring', status: 'done' },

  { slug: 'go-language',   group: 'Go',    title: 'Go 语言',        counterpart: 'Java SE + 集合', status: 'done' },
  { slug: 'go-runtime',    group: 'Go',    title: 'Go 运行时',      counterpart: 'JVM', status: 'done' },
  { slug: 'go-concurrency',group: 'Go',    title: 'Go 并发',        counterpart: 'Java 并发', status: 'done' },
  { slug: 'grpc',          group: 'Go',    title: 'gRPC',          counterpart: '微服务远程调用', status: 'done' },
  { slug: 'go-frameworks', group: 'Go',    title: 'Go 框架与字节栈', counterpart: 'Spring Boot / Netty / MyBatis', status: 'done' },

  { slug: 'postgresql',    group: '数据库', title: 'PostgreSQL',    counterpart: 'MySQL 的章节，机制换掉', status: 'done' },
  { slug: 'mongodb',       group: '数据库', title: 'MongoDB',       counterpart: '同一骨架，删掉纯 SQL 题', status: 'done' },
];

export const GROUPS = ['Java', '前端', 'Node', 'Go', '数据库'];
