#!/usr/bin/env node
/**
 * 八股志生成器（认知记忆版）。
 *
 * 源文件分层：
 *   # 篇名
 *   ## 大章
 *   ### 1.🌟小节标题
 *
 * 认知四步标记（按行分段）：
 *   **记忆锚点**：／**一句话**：  → 顶部记忆钩子 (.oneline)
 *   **痛点与直觉**：／**背景**：  → 痛点推导与生活类比 (.phase--bg)
 *   **核心机制**：／**三点组块**： → 视觉图解 + 3±1 组块 (.phase--why)
 *   **考场口述**：               → 30s 第一人称口述串词 (.recite-box)
 *   **面经**：                   → 真实公司原题出处 (.src)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';
import { SITE, MODULES, GROUPS } from './site.config.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONTENT = path.join(ROOT, 'content');
const DIST = path.join(ROOT, 'dist');
const CHECK = process.argv.includes('--check');

marked.setOptions({ gfm: true, breaks: false });

/* ---------------------------------------------------------------- 工具 */

const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const plainTitle = (s) => String(s || '').replace(/`/g, '').trim();

function renderInlineTitle(s) {
  return String(s || '')
    .split(/(`[^`]+`)/g)
    .map((part) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
        return `<code>${esc(part.slice(1, -1))}</code>`;
      }
      return esc(part);
    })
    .join('');
}

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^\w\u4e00-\u9fa5\- ]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48) || 'sec';

function parseHeading(raw) {
  let text = raw.trim();
  const star = /🌟/.test(text);
  text = text.replace(/🌟/g, '').trim();
  const m = text.match(/^(\d+)\s*[.、．]\s*(.*)$/);
  if (m) return { no: m[1], star, title: m[2].trim() };
  return { no: null, star, title: text };
}

/* ---------------------------------------------------------------- 解析 */

const APPENDIX_RE = /面经汇总|这一篇没写|这一章没写|^依据$/;

function parseDoc(raw) {
  const lines = raw.split('\n');
  const chapters = [];
  let intro = [];
  let cur = null;
  let sec = null;
  let fence = false;

  const pushSec = () => {
    if (sec && cur) cur.sections.push(sec);
    sec = null;
  };
  const pushChapter = () => {
    pushSec();
    if (cur) chapters.push(cur);
    cur = null;
  };

  for (const line of lines) {
    if (/^```/.test(line)) fence = !fence;
    if (!fence && /^#\s+/.test(line)) continue;

    if (!fence && /^##\s+/.test(line)) {
      pushChapter();
      const title = line.replace(/^##\s+/, '').trim().replace(/🌟/g, '');
      cur = { title, id: 'c-' + slugify(title), sections: [], pre: [] };
      continue;
    }
    if (!fence && /^###\s+/.test(line)) {
      pushSec();
      if (!cur) cur = { title: '正文', id: 'c-zhengwen', sections: [], pre: [] };
      const { no, star, title } = parseHeading(line.replace(/^###\s+/, ''));
      sec = { no, star, title, id: 's-' + slugify((no ? no + '-' : '') + title), lines: [] };
      continue;
    }

    if (sec) sec.lines.push(line);
    else if (cur) cur.pre.push(line);
    else intro.push(line);
  }
  pushChapter();

  const kept = chapters.filter((c) => c.title);
  return {
    intro: intro.join('\n').trim(),
    chapters: kept.filter((c) => !APPENDIX_RE.test(c.title)),
    appendix: kept.filter((c) => APPENDIX_RE.test(c.title)),
  };
}

/* ---------------------------------------------------------------- 渲染 */

const CALLOUTS = {
  痛点与直觉: 'bg',
  背景: 'bg',
  视觉图解: 'diagram',
  核心机制: 'why',
  三点核心组块: 'why',
  三点组块: 'why',
  核心组块: 'why',
  原理: 'why',
  细节: 'detail',
  展开: 'detail',
  注意: 'warn',
  结论: 'concl',
  对比: 'detail',
  做法: 'detail',
};

const PHASE_RE =
  /^\*\*(记忆锚点|一句话|痛点与直觉|背景|视觉图解|核心机制|三点核心组块|三点组块|核心组块|原理|细节|展开|注意|结论|对比|做法|考场口述|30\s*秒口述|面经)\*\*[：:]\s*(.*)$/;

function renderSegment(seg) {
  const md = seg.lines.join('\n').trim();
  if (!seg.label) {
    return md ? marked.parse(md) : '';
  }

  if (seg.label === '记忆锚点' || seg.label === '一句话') {
    const tag = seg.label === '记忆锚点' ? '记忆锚点' : '一句话';
    return `<div class="oneline"><span class="oneline-tag">${tag}</span><div class="oneline-body">${marked.parse(md)}</div></div>`;
  }

  if (seg.label === '考场口述' || /口述/.test(seg.label)) {
    return `<div class="recite-box"><div class="recite-head"><span class="recite-badge">30s 考场口述</span></div><div class="recite-body">${marked.parse(md)}</div></div>`;
  }

  if (seg.label === '面经') {
    if (!md || /^暂无/.test(md)) return '';
    return `<div class="src"><span class="src-tag">面经</span><div class="src-body">${marked.parse(md)}</div></div>`;
  }

  const kind = CALLOUTS[seg.label] || 'detail';
  return `<div class="phase phase--${kind}"><div class="phase-l">${esc(seg.label)}</div><div class="phase-b">${marked.parse(md)}</div></div>`;
}

function renderBody(md) {
  const lines = (md || '').split('\n');
  const segments = [];
  let cur = { label: null, lines: [] };
  let inFence = false;

  for (const line of lines) {
    if (/^```/.test(line)) inFence = !inFence;
    if (!inFence) {
      const m = line.match(PHASE_RE);
      if (m) {
        if (cur.label || cur.lines.join('').trim()) segments.push(cur);
        cur = { label: m[1].replace(/\s+/g, ' '), lines: [] };
        if (m[2] && m[2].trim()) cur.lines.push(m[2].trim());
        continue;
      }
    }
    cur.lines.push(line);
  }
  if (cur.label || cur.lines.join('').trim()) segments.push(cur);

  return segments.map(renderSegment).join('\n');
}

function renderSection(item, ci, si, chTitle = '') {
  const no = item.no ? `<span class="q-no">${esc(item.no)}.</span>` : '';
  const star = item.star ? '<em class="q-star" title="高频考点">★</em>' : '';
  return `<section class="sec" id="${item.id}" data-chapter="${ci}" data-sec="${si}" data-no="${esc(item.no || '')}" data-ch-title="${esc(plainTitle(chTitle))}" data-title="${esc(plainTitle(item.title))}">
  <h3 class="sec-h">${no}${star}<span class="sec-t">${renderInlineTitle(item.title)}</span><button class="sec-note-btn" type="button" title="给本节添加批注并提 Issue" aria-label="批注本节">✎ 批注</button><a class="sec-anchor" href="#${item.id}" aria-label="锚点">#</a></h3>
  <div class="sec-anno-strip" hidden></div>
  <div class="sec-body">${renderBody(item.lines.join('\n'))}</div>
</section>`;
}

function renderChapter(ch, ci) {
  const secs = ch.sections.filter((x) => x.title);
  return `<section class="chapter" id="${ch.id}" data-chapter="${ci}">
  <header class="ch-h">
    <span class="ch-idx">${String(ci + 1).padStart(2, '0')}</span>
    <h2>${renderInlineTitle(ch.title)}</h2>
    <span class="ch-count">${secs.length} 节</span>
  </header>
  ${ch.pre.length ? `<div class="ch-pre">${renderBody(ch.pre.join('\n'))}</div>` : ''}
  ${secs.map((x, si) => renderSection(x, ci, si, ch.title)).join('\n')}
</section>`;
}

function renderAppendix(chs) {
  if (!chs.length) return '';
  return `<section class="appendix">
  ${chs
    .map(
      (ch) => `<div class="appx-block" id="${ch.id}">
    <h2 class="appx-h">${esc(ch.title)}</h2>
    ${ch.pre.length ? renderBody(ch.pre.join('\n')) : ''}
    ${ch.sections.filter((x) => x.title).map((x, i) => renderSection(x, 99, i, ch.title)).join('')}
  </div>`
    )
    .join('\n')}
</section>`;
}

/* ---------------------------------------------------------------- 统计 */

function statsOf(chapters) {
  const secs = chapters.flatMap((c) => c.sections).filter((x) => x.title);
  const cited = secs.filter((x) => {
    const t = x.lines.join('\n');
    return /\*\*面经\*\*/.test(t) && !/暂无/.test(t);
  }).length;
  return { chapters: chapters.length, sections: secs.length, stars: secs.filter((x) => x.star).length, cited };
}

/* ---------------------------------------------------------------- 公共壳与批注组件 */

const repoSlug = SITE.repo.replace('https://github.com/', '');

function annotationWidgets(isDoc) {
  return `
<div class="anno-fab" id="anno-fab" hidden>
  <button type="button" class="anno-fab-btn" id="anno-fab-btn">✎ 添加批注 · 提 Issue</button>
  <button type="button" class="anno-fab-close" id="anno-fab-close" aria-label="取消">✕</button>
</div>

<div class="modal-backdrop" id="gh-login-modal" hidden>
  <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="gh-login-title">
    <div class="modal-head">
      <h3 id="gh-login-title">连接 GitHub 提交批注</h3>
      <button type="button" class="modal-x" data-close-modal="gh-login-modal" aria-label="关闭">✕</button>
    </div>
    <div class="modal-body" id="gh-login-body">
      <div id="gh-logged-in-view" hidden>
        <div class="gh-user-card">
          <img id="gh-user-avatar" src="" alt="" width="36" height="36">
          <div>
            <div class="gh-user-name" id="gh-user-name"></div>
            <div class="gh-user-sub">已连接仓库 ${esc(repoSlug)}，划选或长按正文可直接建 Issue</div>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn--ghost" id="gh-sync-btn">同步本篇 Issues</button>
          <button type="button" class="btn btn--danger" id="gh-logout-btn">退出登录</button>
        </div>
      </div>
      <div id="gh-logged-out-view">
        <p class="modal-desc">纯静态站点通过浏览器直连 GitHub Issues API 创建与回显批注，Token 只保存在你的浏览器 <code>localStorage</code>，不会上传到任何第三方服务器。</p>
        <ol class="modal-steps">
          <li>打开 <a href="https://github.com/settings/personal-access-tokens/new?name=interview-notes-review&description=Create+review+issues+for+interview-notes&expires_in=90" target="_blank" rel="noopener">GitHub Token 创建页 ↗</a></li>
          <li>Repository access 选 <strong>Only select repositories</strong> → <code>${esc(repoSlug)}</code></li>
          <li>Repository permissions 展开 <strong>Issues</strong>，设为 <strong>Read and write</strong> 后生成并粘贴到下方：</li>
        </ol>
        <label class="field-label" for="gh-token-input">GitHub Token (Fine-grained PAT 或 Classic Token)</label>
        <input type="password" class="field-input" id="gh-token-input" placeholder="github_pat_... 或 ghp_..." autocomplete="off">
        <div class="modal-msg" id="gh-login-msg"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn--ghost" data-close-modal="gh-login-modal">不登录（提交时跳 GitHub 新建页）</button>
          <button type="button" class="btn btn--primary" id="gh-login-submit">验证并登录</button>
        </div>
      </div>
    </div>
  </div>
</div>

${
  isDoc
    ? `<div class="modal-backdrop" id="anno-modal" hidden>
  <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="anno-modal-title">
    <div class="modal-head">
      <h3 id="anno-modal-title">提交文章批注</h3>
      <button type="button" class="modal-x" data-close-modal="anno-modal" aria-label="关闭">✕</button>
    </div>
    <div class="modal-body">
      <div class="anno-loc" id="anno-loc"></div>
      <label class="field-label" for="anno-quote">原文摘录（可微调）</label>
      <textarea class="field-textarea field-textarea--sm" id="anno-quote" rows="3" placeholder="选中或长按一段文字..."></textarea>
      <div class="field-label">问题类型</div>
      <div class="anno-tags" id="anno-tags">
        <button type="button" class="tag-chip on" data-tag="表达太绕">表达太绕</button>
        <button type="button" class="tag-chip" data-tag="有错或过时">有错或过时</button>
        <button type="button" class="tag-chip" data-tag="缺图解">缺图解</button>
        <button type="button" class="tag-chip" data-tag="缺真题">缺真题</button>
        <button type="button" class="tag-chip" data-tag="补充拓展">补充拓展</button>
      </div>
      <label class="field-label" for="anno-note">备注说明</label>
      <textarea class="field-textarea" id="anno-note" rows="4" placeholder="写下这里哪里没讲清、怎么改更好（Ctrl/Cmd + Enter 提交）..."></textarea>
      <div class="modal-msg" id="anno-msg"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn--ghost" id="anno-auth-switch">配置 GitHub 登录</button>
        <button type="button" class="btn btn--primary" id="anno-submit-btn">提交到 GitHub Issue</button>
      </div>
    </div>
  </div>
</div>

<aside class="anno-drawer" id="anno-drawer" hidden>
  <div class="anno-drawer-head">
    <div>
      <strong>本篇批注</strong>
      <span id="anno-drawer-sub">来自仓库 Issues</span>
    </div>
    <div class="anno-drawer-ops">
      <button type="button" class="icon-btn" id="anno-refresh-btn" title="从 GitHub 刷新">↻</button>
      <button type="button" class="icon-btn" id="anno-drawer-close" aria-label="关闭">✕</button>
    </div>
  </div>
  <div class="anno-drawer-tip">划选或长按任意一段正文，即可标记问题并同步为 GitHub Issue。</div>
  <div class="anno-drawer-list" id="anno-drawer-list"></div>
</aside>`
    : ''
}
<div class="toast" id="anno-toast" hidden></div>`;
}

function shell({ title, body, bodyClass = '', depth = 0, dataAttrs = '', isDoc = false }) {
  const up = '../'.repeat(depth);
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(SITE.description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(SITE.description)}">
<meta name="theme-color" content="#FFFFFF">
<link rel="stylesheet" href="${up}assets/style.css">
</head>
<body class="${bodyClass}" data-repo="${esc(repoSlug)}" data-base="${esc(SITE.base)}" ${dataAttrs}>
${body}
${annotationWidgets(isDoc)}
<script src="${up}assets/site.js" defer></script>
</body>
</html>`;
}

function masthead(depth = 0, isDoc = false) {
  const up = '../'.repeat(depth);
  const home = depth === 0 ? './' : up;
  return `<header class="masthead">
  <div class="mast-inner">
    <a href="${home}" class="brand"><h1>${SITE.title}</h1></a>
    <nav class="mast-nav">
      ${GROUPS.map((g) => `<a href="${home}#g-${encodeURIComponent(g)}">${g}</a>`).join('')}
    </nav>
    <div class="mast-actions">
      ${isDoc ? '<button class="mast-btn" id="anno-drawer-btn" type="button">批注 <span class="anno-count" id="anno-count">0</span></button>' : ''}
      <button class="mast-btn mast-btn--auth" id="gh-auth-btn" type="button">登录批注</button>
      <a href="${SITE.repo}/issues" target="_blank" rel="noopener" class="mast-link">Issues</a>
      <a href="${SITE.repo}" target="_blank" rel="noopener" class="mast-link">GitHub</a>
    </div>
  </div>
</header>`;
}

function footer(doneCount, totalSec) {
  return `<footer class="site-foot">
  <div class="foot-inner">
    <span><strong>${SITE.title}</strong> · ${doneCount}/${MODULES.length} 篇已按四步法完稿${totalSec ? ` · 共 ${totalSec} 节` : ''}</span>
    <span><a href="${SITE.repo}" target="_blank" rel="noopener">${SITE.repo.replace('https://', '')}</a> · ${SITE.license}</span>
  </div>
</footer>`;
}

function buildSideNav(activeSlug = '') {
  return GROUPS.map(
    (g) => `<div class="side-group" id="g-${encodeURIComponent(g)}">${g}</div>
    ${MODULES.filter((m) => m.group === g)
      .map((m) => {
        const prefix = activeSlug ? '../' : './';
        const on = m.slug === activeSlug ? ' on' : '';
        return `<a href="${prefix}${m.slug}/" class="side-link${on}">
        <span>${esc(m.title)}</span>
        ${m.status === 'done' ? '<em class="side-done">完稿</em>' : ''}
      </a>`;
      })
      .join('')}`
  ).join('');
}

/* ---------------------------------------------------------------- 首页 */

function buildIndex(docs) {
  const done = MODULES.filter((m) => m.status === 'done');
  const totalSec = docs.reduce((a, d) => a + d.stats.sections, 0);
  const totalCite = docs.reduce((a, d) => a + d.stats.cited, 0);

  const groupCards = GROUPS.map((g) => {
    const items = MODULES.filter((m) => m.group === g)
      .map((m) => {
        const d = docs.find((x) => x.mod.slug === m.slug);
        const s = d?.stats || { chapters: 0, sections: 0, stars: 0, cited: 0 };
        const idx = String(MODULES.indexOf(m) + 1).padStart(2, '0');
        return `<tr data-group="${g}" data-status="${m.status}">
          <td class="c-num">${idx}</td>
          <td class="c-name"><a href="./${m.slug}/"><span class="n">${esc(m.title)}</span><small>${esc(m.counterpart)}</small></a></td>
          <td class="c-sec">${s.chapters || '—'}</td>
          <td class="c-q">${s.sections || '—'}</td>
          <td class="c-cite">${s.cited || '—'}</td>
          <td class="c-status"><span class="st st--${m.status}">${m.status === 'done' ? '完稿' : '待重写'}</span></td>
          <td class="c-go"><a href="./${m.slug}/" aria-label="进入 ${esc(m.title)}">→</a></td>
        </tr>`;
      })
      .join('');
    return items;
  }).join('');

  const body = `${masthead(0, false)}
<div class="home-shell">
  <aside class="doc-side"><div class="doc-side-inner">${buildSideNav('')}</div></aside>
  <main class="home-main">
    <section class="home-hero">
      <div class="hero-copy">
        <h2>前端、Node、Go 与数据库面试手册</h2>
        <p>每节固定四步：<strong>记忆锚点</strong>（一句口诀）→ <strong>痛点与直觉</strong>（为什么这么设计）→ <strong>核心机制</strong>（空间图 + 3 个组块）→ <strong>30s 考场口述</strong>。支持登录后划选/长按正文直接提交 GitHub Issue 批注。</p>
      </div>
      <div class="hero-stats">
        <div><b>${MODULES.length}</b><span>模块</span></div>
        <div><b>${done.length}</b><span>四步法完稿</span></div>
        <div><b>${totalSec}</b><span>小节</span></div>
        <div><b>${totalCite}</b><span>节带原题</span></div>
      </div>
    </section>

    <section class="catalog">
      <div class="catalog-bar">
        <div class="filters" role="group" aria-label="筛选">
          <button class="on" data-filter="all">全部 ${MODULES.length}</button>
          ${GROUPS.map((g) => `<button data-filter="${g}">${g} ${MODULES.filter((m) => m.group === g).length}</button>`).join('')}
          <button data-filter="done">四步法完稿 ${done.length}</button>
        </div>
        <span class="catalog-hint">Go 1.24 Swiss Table / Sync HashTrie · Go 1.25 容器感知 GOMAXPROCS · Go 1.26 Green Tea GC · CloudWeGo</span>
      </div>
      <table class="tbl">
        <thead><tr><th class="c-num">#</th><th>模块</th><th class="c-sec">章</th><th class="c-q">节</th><th class="c-cite">带原题</th><th class="c-status">状态</th><th class="c-go"></th></tr></thead>
        <tbody>${groupCards}</tbody>
      </table>
    </section>
    ${footer(done.length, totalSec)}
  </main>
</div>`;

  return shell({ title: `${SITE.title} · ${SITE.subtitle}`, body, bodyClass: 'page-home', depth: 0, isDoc: false });
}

/* ---------------------------------------------------------------- 模块页 */

function buildModule(doc, pos) {
  const { mod, chapters, stats } = doc;
  const prev = MODULES[pos - 1];
  const next = MODULES[pos + 1];

  const rail = chapters
    .map((c, i) => {
      const secs = c.sections.filter((x) => x.title);
      return `<div class="rail-ch" data-chapter="${i}">
      <a class="rail-ch-t" href="#${c.id}"><span class="rail-ct">${renderInlineTitle(c.title)}</span></a>
      <ol class="rail-secs">
        ${secs.map((s, si) => `<li><a href="#${s.id}" data-chapter="${i}" data-sec="${si}">${s.no ? `<i>${esc(s.no)}</i>` : ''}${s.star ? '<em class="rail-star">★</em>' : ''}<span>${renderInlineTitle(s.title)}</span></a></li>`).join('')}
      </ol>
    </div>`;
    })
    .join('');

  const body = `${masthead(1, true)}
<div class="doc-shell">
  <aside class="doc-side"><div class="doc-side-inner">${buildSideNav(mod.slug)}</div></aside>

  <main class="doc-main">
    <div class="mobile-bar">
      <button class="mb-toggle" id="mb-toggle" aria-expanded="false" aria-controls="mb-panel">
        <span class="mb-cur" id="mb-cur">目录</span>
        <span class="mb-ico">☰</span>
      </button>
      <div class="mb-panel" id="mb-panel">
        <div class="mb-panel-in">
          ${chapters
            .map(
              (c, i) => `<div class="mb-ch">
            <a class="mb-ch-t" href="#${c.id}"><i>${String(i + 1).padStart(2, '0')}</i>${renderInlineTitle(c.title)}</a>
            <ol class="mb-secs">${c.sections.filter((x) => x.title).map((s2) => `<li><a href="#${s2.id}">${s2.no ? `<i>${esc(s2.no)}</i>` : ''}${s2.star ? '<em class="rail-star">★</em>' : ''}<span>${renderInlineTitle(s2.title)}</span></a></li>`).join('')}</ol>
          </div>`
            )
            .join('')}
        </div>
      </div>
    </div>

    <header class="doc-head">
      <div class="doc-head-top">
        <div class="doc-crumb">
          <a href="../">${SITE.title}</a><span>/</span><span>${mod.group}</span><span>/</span><b>${esc(mod.title)}</b>
        </div>
        <span class="st st--${mod.status}">${mod.status === 'done' ? '四步法完稿' : '待按四步法重写'}</span>
      </div>
      <div class="doc-title-row">
        <h1>${esc(mod.title)}</h1>
        <div class="doc-meta">
          <span>对标 ${esc(mod.counterpart)}</span>
          <span>${stats.chapters} 章</span>
          <span>${stats.sections} 节</span>
          <span>${stats.stars} 高频</span>
          <span>${stats.cited} 原题</span>
        </div>
      </div>
      ${mod.status === 'outline' ? '<div class="doc-warn">这一篇还是旧版或题目大纲，待按四步法重写。</div>' : ''}
    </header>

    <article class="doc-body">
      ${chapters.map((c, i) => renderChapter(c, i)).join('\n')}
      ${renderAppendix(doc.appendix || [])}
    </article>

    <nav class="doc-pager">
      ${prev ? `<a class="pager prev" href="../${prev.slug}/"><span>上一篇</span><b>${esc(prev.title)}</b></a>` : '<span></span>'}
      ${next ? `<a class="pager next" href="../${next.slug}/"><span>下一篇</span><b>${esc(next.title)}</b></a>` : '<span></span>'}
    </nav>
    ${footer(MODULES.filter((m) => m.status === 'done').length, 0)}
  </main>

  <aside class="doc-rail">
    <div class="rail-sticky">
      <div class="rail-progress"><span id="rail-bar"></span></div>
      <div class="rail-list">${rail}</div>
    </div>
  </aside>
</div>`;

  return shell({
    title: `${mod.title} · ${SITE.title}`,
    body,
    bodyClass: 'page-doc',
    depth: 1,
    dataAttrs: `data-slug="${esc(mod.slug)}" data-title="${esc(mod.title)}"`,
    isDoc: true,
  });
}

/* ---------------------------------------------------------------- 主流程 */

function main() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(path.join(DIST, 'assets'), { recursive: true });

  const docs = [];
  for (const mod of MODULES) {
    const file = path.join(CONTENT, `${mod.slug}.md`);
    if (!fs.existsSync(file)) {
      if (CHECK) console.warn(`缺少 content/${mod.slug}.md`);
      continue;
    }
    const parsed = parseDoc(fs.readFileSync(file, 'utf8'));
    docs.push({ mod, ...parsed, stats: statsOf(parsed.chapters) });
  }

  fs.writeFileSync(path.join(DIST, 'assets', 'style.css'), fs.readFileSync(path.join(ROOT, 'assets', 'style.css')));
  fs.copyFileSync(path.join(ROOT, 'assets', 'site.js'), path.join(DIST, 'assets', 'site.js'));
  fs.writeFileSync(path.join(DIST, 'index.html'), buildIndex(docs));

  docs.forEach((doc) => {
    const dir = path.join(DIST, doc.mod.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), buildModule(doc, MODULES.indexOf(doc.mod)));
  });

  fs.writeFileSync(
    path.join(DIST, '404.html'),
    shell({
      title: `404 · ${SITE.title}`,
      depth: 0,
      body: `${masthead(0, false)}<main class="notfound"><h1>404</h1><p>这一页不存在，或者还没写。</p><a href="./">回目录</a></main>`,
      isDoc: false,
    })
  );
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '');

  console.log(`✓ 生成 ${docs.length} 篇 → dist/`);
  if (CHECK) {
    for (const d of docs) {
      console.log(`  ${d.mod.slug.padEnd(16)}${String(d.stats.chapters).padStart(4)} 章 ${String(d.stats.sections).padStart(4)} 节  ${String(d.stats.cited).padStart(3)} 带原题`);
    }
  }
}

main();
