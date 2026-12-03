/* 八股志 · 阅读交互与 GitHub Issue 批注 */
(function () {
  'use strict';

  var body = document.body;
  var REPO = body.getAttribute('data-repo') || 'TobeMagic/interview-notes';
  var BASE = body.getAttribute('data-base') || '/interview-notes/';
  var SLUG = body.getAttribute('data-slug') || '';
  var DOC_TITLE = body.getAttribute('data-title') || '';
  var AUTH_KEY = 'in_gh_auth_v1';
  var CACHE_KEY = SLUG ? 'in_anno_cache_v1_' + SLUG : '';

  function lsGet(key) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }
  function lsSet(key, val) {
    try {
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  /* ---------- 首页筛选 ---------- */
  var filterBar = document.querySelector('.filters');
  if (filterBar) {
    var rows = Array.prototype.slice.call(document.querySelectorAll('.tbl tbody tr'));
    filterBar.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-filter]');
      if (!btn) return;
      var f = btn.getAttribute('data-filter');
      filterBar.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('on', b === btn);
      });
      rows.forEach(function (tr) {
        var show =
          f === 'all' ||
          tr.getAttribute('data-group') === f ||
          (f === 'done' && tr.getAttribute('data-status') === 'done');
        tr.hidden = !show;
      });
    });
  }

  /* ---------- 右侧跟随轨 & 移动端目录 ---------- */
  var secs = Array.prototype.slice.call(document.querySelectorAll('.sec[data-chapter]'));
  var railLinks = Array.prototype.slice.call(document.querySelectorAll('.rail-secs a'));
  var railChapters = Array.prototype.slice.call(document.querySelectorAll('.rail-ch'));
  var railList = document.querySelector('.rail-list');
  var bar = document.getElementById('rail-bar');
  var mbToggle = document.getElementById('mb-toggle');
  var mbPanel = document.getElementById('mb-panel');
  var mbCur = document.getElementById('mb-cur');

  function activate(secEl) {
    if (!secEl) return;
    var ci = secEl.getAttribute('data-chapter');
    var si = secEl.getAttribute('data-sec');

    railChapters.forEach(function (el) {
      el.classList.toggle('on', el.getAttribute('data-chapter') === ci);
    });
    var activeLink = null;
    railLinks.forEach(function (a) {
      var on = a.getAttribute('data-chapter') === ci && a.getAttribute('data-sec') === si;
      a.classList.toggle('on', on);
      if (on) activeLink = a;
    });
    if (activeLink && railList) {
      var lr = railList.getBoundingClientRect();
      var ar = activeLink.getBoundingClientRect();
      if (ar.top < lr.top + 16 || ar.bottom > lr.bottom - 16) {
        activeLink.scrollIntoView({ block: 'nearest' });
      }
    }
    if (mbCur) {
      var chEl = document.querySelector('.chapter[data-chapter="' + ci + '"] .ch-h h2');
      var secTitle = secEl.getAttribute('data-title') || '';
      mbCur.textContent = (chEl ? chEl.textContent + ' · ' : '') + secTitle;
    }
  }

  var current = null;
  if ('IntersectionObserver' in window && secs.length) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          if (en.target === current) return;
          current = en.target;
          activate(current);
        });
      },
      { rootMargin: '-68px 0px -72% 0px', threshold: 0 }
    );
    secs.forEach(function (s) {
      io.observe(s);
    });
    activate(secs[0]);
  }

  if (mbToggle && mbPanel) {
    mbToggle.addEventListener('click', function () {
      var open = mbPanel.classList.toggle('open');
      mbToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    mbPanel.addEventListener('click', function (e) {
      if (e.target.closest('a')) {
        mbPanel.classList.remove('open');
        mbToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ---------- 阅读进度 ---------- */
  var article = document.querySelector('.doc-body');
  if (bar && article) {
    var onScroll = function () {
      var rect = article.getBoundingClientRect();
      var total = rect.height - window.innerHeight * 0.6;
      var done = -rect.top;
      var p = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
      bar.style.width = (p * 100).toFixed(1) + '%';
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();
  }

  /* ---------- 外部链接 & 键盘翻篇 ---------- */
  document.querySelectorAll('.doc-body a[href^="http"], .sec-body a[href^="http"]').forEach(function (a) {
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });

  var prev = document.querySelector('.pager.prev');
  var next = document.querySelector('.pager.next');
  document.addEventListener('keydown', function (e) {
    if (e.target.matches('input, textarea, select')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') {
      closeAllModals();
      hideFab();
      return;
    }
    if (e.key === 'ArrowLeft' && prev) window.location.href = prev.href;
    if (e.key === 'ArrowRight' && next) window.location.href = next.href;
  });

  /* ---------- Toast & Modal 工具 ---------- */
  var toastEl = document.getElementById('anno-toast');
  var toastTimer = null;
  function showToast(html, ms) {
    if (!toastEl) return;
    toastEl.innerHTML = html;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.hidden = true;
    }, ms || 4200);
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach(function (m) {
      m.hidden = true;
    });
  }
  document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-close-modal');
      var el = document.getElementById(id);
      if (el) el.hidden = true;
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach(function (bd) {
    bd.addEventListener('click', function (e) {
      if (e.target === bd) bd.hidden = true;
    });
  });

  /* ---------- GitHub 登录 ---------- */
  var authBtn = document.getElementById('gh-auth-btn');
  var loginModal = document.getElementById('gh-login-modal');
  var loggedInView = document.getElementById('gh-logged-in-view');
  var loggedOutView = document.getElementById('gh-logged-out-view');
  var tokenInput = document.getElementById('gh-token-input');
  var loginMsg = document.getElementById('gh-login-msg');
  var loginSubmit = document.getElementById('gh-login-submit');
  var logoutBtn = document.getElementById('gh-logout-btn');
  var syncBtn = document.getElementById('gh-sync-btn');
  var userAvatar = document.getElementById('gh-user-avatar');
  var userName = document.getElementById('gh-user-name');

  function getAuth() {
    return lsGet(AUTH_KEY);
  }

  function renderAuthUI() {
    var auth = getAuth();
    if (authBtn) {
      if (auth && auth.login) {
        authBtn.classList.add('logged');
        authBtn.innerHTML =
          (auth.avatar ? '<img src="' + escHtml(auth.avatar) + '" alt="">' : '') +
          '<span>@' + escHtml(auth.login) + '</span>';
      } else {
        authBtn.classList.remove('logged');
        authBtn.textContent = '登录批注';
      }
    }
    if (loggedInView && loggedOutView) {
      if (auth && auth.login) {
        loggedInView.hidden = false;
        loggedOutView.hidden = true;
        if (userName) userName.textContent = '@' + auth.login;
        if (userAvatar) userAvatar.src = auth.avatar || '';
      } else {
        loggedInView.hidden = true;
        loggedOutView.hidden = false;
      }
    }
  }

  function openLoginModal() {
    renderAuthUI();
    if (loginMsg) loginMsg.textContent = '';
    if (loginModal) loginModal.hidden = false;
  }

  if (authBtn) authBtn.addEventListener('click', openLoginModal);

  function ghFetch(path, opts) {
    var auth = getAuth();
    var headers = Object.assign(
      {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      (opts && opts.headers) || {}
    );
    if (auth && auth.token) {
      headers.Authorization = 'Bearer ' + auth.token;
    }
    if (opts && opts.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    return fetch('https://api.github.com' + path, Object.assign({}, opts, { headers: headers }));
  }

  if (loginSubmit) {
    loginSubmit.addEventListener('click', function () {
      var tok = (tokenInput && tokenInput.value ? tokenInput.value : '').trim();
      if (!tok) {
        if (loginMsg) loginMsg.textContent = '请粘贴 GitHub Token。';
        return;
      }
      loginSubmit.disabled = true;
      if (loginMsg) loginMsg.textContent = '';
      fetch('https://api.github.com/user', {
        headers: {
          Authorization: 'Bearer ' + tok,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      })
        .then(function (r) {
          return r.json().then(function (d) {
            return { ok: r.ok, status: r.status, data: d };
          });
        })
        .then(function (res) {
          if (!res.ok || !res.data || !res.data.login) {
            throw new Error((res.data && res.data.message) || 'Token 验证失败');
          }
          lsSet(AUTH_KEY, {
            token: tok,
            login: res.data.login,
            avatar: res.data.avatar_url || '',
          });
          if (tokenInput) tokenInput.value = '';
          renderAuthUI();
          if (loginModal) loginModal.hidden = true;
          showToast('已登录 @' + escHtml(res.data.login) + '，可划选或长按正文直提 Issue');
          if (SLUG) syncIssuesFromGitHub(false);
        })
        .catch(function (err) {
          if (loginMsg) loginMsg.textContent = err.message || '验证失败，请检查 Token 权限或网络。';
        })
        .finally(function () {
          loginSubmit.disabled = false;
        });
    });
  }

  if (logoutBtn) {
    logoutBtn.addEventListener('click', function () {
      lsSet(AUTH_KEY, null);
      renderAuthUI();
      showToast('已退出 GitHub 登录');
    });
  }

  if (syncBtn) {
    syncBtn.addEventListener('click', function () {
      if (loginModal) loginModal.hidden = true;
      if (SLUG) syncIssuesFromGitHub(true);
    });
  }

  renderAuthUI();

  /* ---------- 文章页：划选 + 长按批注 → GitHub Issues ---------- */
  if (!SLUG || !article) return;

  var fab = document.getElementById('anno-fab');
  var fabBtn = document.getElementById('anno-fab-btn');
  var fabClose = document.getElementById('anno-fab-close');
  var annoModal = document.getElementById('anno-modal');
  var annoLoc = document.getElementById('anno-loc');
  var annoQuote = document.getElementById('anno-quote');
  var annoNote = document.getElementById('anno-note');
  var annoMsg = document.getElementById('anno-msg');
  var annoSubmit = document.getElementById('anno-submit-btn');
  var annoAuthSwitch = document.getElementById('anno-auth-switch');
  var annoDrawerBtn = document.getElementById('anno-drawer-btn');
  var annoDrawer = document.getElementById('anno-drawer');
  var annoDrawerClose = document.getElementById('anno-drawer-close');
  var annoRefreshBtn = document.getElementById('anno-refresh-btn');
  var annoDrawerList = document.getElementById('anno-drawer-list');
  var annoCount = document.getElementById('anno-count');
  var tagGroup = document.getElementById('anno-tags');

  var pendingContext = null;
  var selectedTag = '表达太绕';
  var annotations = lsGet(CACHE_KEY) || [];

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function hideFab() {
    if (fab) fab.hidden = true;
  }

  function sectionMetaOf(secEl) {
    if (!secEl) return { secId: '', secNo: '', secTitle: DOC_TITLE, chTitle: '' };
    return {
      secId: secEl.id || '',
      secNo: secEl.getAttribute('data-no') || '',
      secTitle: secEl.getAttribute('data-title') || '',
      chTitle: secEl.getAttribute('data-ch-title') || '',
    };
  }

  function showFabForSelection() {
    if (!fab) return;
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      hideFab();
      return;
    }
    var text = sel.toString().replace(/\s+/g, ' ').trim();
    if (text.length < 2) {
      hideFab();
      return;
    }
    var range = sel.getRangeAt(0);
    var container = range.commonAncestorContainer;
    var el = container.nodeType === 1 ? container : container.parentElement;
    var secEl = el && el.closest ? el.closest('.sec[data-chapter]') : null;
    if (!secEl || !article.contains(secEl)) {
      hideFab();
      return;
    }
    pendingContext = Object.assign(sectionMetaOf(secEl), {
      quote: text.slice(0, 260),
    });
    var shortCount = text.length > 40 ? text.slice(0, 18) + '…' : text.length + ' 字';
    if (fabBtn) fabBtn.textContent = '✎ 添加备注 (' + shortCount + ')';

    fab.hidden = false;
    if (window.innerWidth > 640) {
      var rect = range.getBoundingClientRect();
      var fw = fab.offsetWidth || 180;
      var left = Math.min(window.innerWidth - fw - 12, Math.max(12, rect.left + rect.width / 2 - fw / 2));
      var top = rect.top > 96 ? rect.top - 44 : Math.min(window.innerHeight - 52, rect.bottom + 8);
      fab.style.left = Math.round(left) + 'px';
      fab.style.top = Math.round(top) + 'px';
    }
  }

  var selTimer = null;
  function scheduleSelectionCheck() {
    clearTimeout(selTimer);
    selTimer = setTimeout(showFabForSelection, 160);
  }
  document.addEventListener('mouseup', scheduleSelectionCheck);
  document.addEventListener('selectionchange', function () {
    if (!annoModal || !annoModal.hidden) return;
    scheduleSelectionCheck();
  });

  if (fabClose) {
    fabClose.addEventListener('click', function () {
      hideFab();
      var sel = window.getSelection();
      if (sel) sel.removeAllRanges();
    });
  }

  if (fabBtn) {
    fabBtn.addEventListener('click', function () {
      if (pendingContext) openComposer(pendingContext);
      hideFab();
    });
  }

  /* 长按段落 / 代码块兜底：按住 520ms 抬起后若无系统选区，直接打开批注 */
  var pressState = null;
  article.addEventListener(
    'pointerdown',
    function (e) {
      if (e.button && e.button !== 0) return;
      if (e.target.closest('a, button, mark.anno-mark, .anno-mark-ref')) return;
      var block = e.target.closest('.sec-body p, .sec-body li, .sec-body pre, .oneline, .recite-box');
      var secEl = e.target.closest('.sec[data-chapter]');
      if (!block || !secEl) return;
      pressState = {
        x: e.clientX,
        y: e.clientY,
        start: Date.now(),
        block: block,
        secEl: secEl,
        fired: false,
      };
      pressState.timer = setTimeout(function () {
        if (!pressState) return;
        var selText = (window.getSelection() && window.getSelection().toString().trim()) || '';
        // 只在代码块或未触发原生选区时高亮提示
        if (!selText) {
          pressState.fired = true;
          pressState.block.classList.add('anno-press-flash');
          setTimeout(function () {
            block.classList.remove('anno-press-flash');
          }, 600);
        }
      }, 520);
    },
    { passive: true }
  );

  article.addEventListener(
    'pointermove',
    function (e) {
      if (!pressState) return;
      if (Math.hypot(e.clientX - pressState.x, e.clientY - pressState.y) > 10) {
        clearTimeout(pressState.timer);
        pressState = null;
      }
    },
    { passive: true }
  );

  function endPress() {
    if (!pressState) return;
    clearTimeout(pressState.timer);
    var st = pressState;
    pressState = null;
    if (!st.fired) return;
    setTimeout(function () {
      var selText = (window.getSelection() && window.getSelection().toString().trim()) || '';
      if (selText.length >= 2) {
        showFabForSelection();
        return;
      }
      var snippet = (st.block.innerText || st.block.textContent || '').replace(/\s+/g, ' ').trim();
      if (snippet) {
        openComposer(Object.assign(sectionMetaOf(st.secEl), { quote: snippet.slice(0, 220) }));
      }
    }, 60);
  }
  article.addEventListener('pointerup', endPress, { passive: true });
  article.addEventListener('pointercancel', function () {
    if (pressState) clearTimeout(pressState.timer);
    pressState = null;
  });

  /* 小节标题上的快捷批注按钮 */
  article.addEventListener('click', function (e) {
    var btn = e.target.closest('.sec-note-btn');
    if (btn) {
      var secEl = btn.closest('.sec[data-chapter]');
      openComposer(Object.assign(sectionMetaOf(secEl), { quote: '' }));
      return;
    }
    var pill = e.target.closest('.anno-pill, .anno-mark-ref, mark.anno-mark');
    if (pill) {
      openDrawer();
    }
  });

  /* 标签选择 */
  if (tagGroup) {
    tagGroup.addEventListener('click', function (e) {
      var chip = e.target.closest('.tag-chip');
      if (!chip) return;
      tagGroup.querySelectorAll('.tag-chip').forEach(function (c) {
        c.classList.toggle('on', c === chip);
      });
      selectedTag = chip.getAttribute('data-tag') || '其他';
    });
  }

  function openComposer(ctx) {
    pendingContext = ctx;
    if (annoLoc) {
      annoLoc.textContent =
        DOC_TITLE +
        (ctx.chTitle ? ' / ' + ctx.chTitle : '') +
        (ctx.secTitle ? ' / ' + (ctx.secNo ? ctx.secNo + '. ' : '') + ctx.secTitle : '');
    }
    if (annoQuote) annoQuote.value = ctx.quote || '';
    if (annoNote) annoNote.value = '';
    if (annoMsg) annoMsg.textContent = '';
    var auth = getAuth();
    if (annoSubmit) {
      annoSubmit.textContent = auth && auth.token ? '提交到 GitHub Issue' : '去 GitHub 新建 Issue ↗';
    }
    if (annoModal) {
      annoModal.hidden = false;
      setTimeout(function () {
        if (annoNote) annoNote.focus();
      }, 40);
    }
  }

  if (annoAuthSwitch) {
    annoAuthSwitch.addEventListener('click', function () {
      if (annoModal) annoModal.hidden = true;
      openLoginModal();
    });
  }

  function buildIssuePayload() {
    var ctx = pendingContext || { secId: '', secNo: '', secTitle: DOC_TITLE, chTitle: '' };
    var quote = (annoQuote && annoQuote.value ? annoQuote.value : '').trim();
    var note = (annoNote && annoNote.value ? annoNote.value : '').trim();
    var pageUrl = 'https://tobemagic.github.io' + BASE + SLUG + '/' + (ctx.secId ? '#' + ctx.secId : '');
    var shortNote = note.replace(/\s+/g, ' ').slice(0, 32);
    var prefix = '[' + DOC_TITLE + (ctx.secNo ? ' #' + ctx.secNo : '') + ']';
    var title = '[批注]' + prefix + ' ' + (shortNote || selectedTag);

    var meta = {
      slug: SLUG,
      secId: ctx.secId,
      secNo: ctx.secNo,
      secTitle: ctx.secTitle,
      tag: selectedTag,
      quote: quote.slice(0, 220),
      note: note,
    };

    var lines = [
      '- **篇目**：' + DOC_TITLE + ' (`content/' + SLUG + '.md`)',
      ctx.chTitle ? '- **章节**：' + ctx.chTitle : '',
      ctx.secTitle ? '- **小节**：' + (ctx.secNo ? ctx.secNo + '. ' : '') + ctx.secTitle : '',
      '- **类型**：' + selectedTag,
      '- **定位**：' + pageUrl,
      '',
    ].filter(Boolean);

    if (quote) {
      lines.push('> ' + quote.replace(/\n+/g, '\n> '), '');
    }
    lines.push('**备注说明**：', '', note, '', '<!-- review-meta:' + JSON.stringify(meta) + ' -->');

    return { title: title, body: lines.join('\n'), meta: meta };
  }

  function submitIssue() {
    var note = (annoNote && annoNote.value ? annoNote.value : '').trim();
    if (!note) {
      if (annoMsg) annoMsg.textContent = '请填写备注说明。';
      return;
    }
    var payload = buildIssuePayload();
    var auth = getAuth();

    if (!auth || !auth.token) {
      var url =
        'https://github.com/' +
        REPO +
        '/issues/new?title=' +
        encodeURIComponent(payload.title) +
        '&body=' +
        encodeURIComponent(payload.body) +
        '&labels=' +
        encodeURIComponent('review-note');
      window.open(url, '_blank', 'noopener,noreferrer');
      if (annoModal) annoModal.hidden = true;
      showToast('已打开 GitHub 新建 Issue 页面（也可点右上角登录实现站内直提）');
      return;
    }

    if (annoSubmit) annoSubmit.disabled = true;
    if (annoMsg) annoMsg.textContent = '';

    var postIssue = function (withLabels) {
      var data = { title: payload.title, body: payload.body };
      if (withLabels) data.labels = ['review-note', SLUG];
      return ghFetch('/repos/' + REPO + '/issues', {
        method: 'POST',
        body: JSON.stringify(data),
      }).then(function (r) {
        return r.json().then(function (json) {
          return { ok: r.ok, status: r.status, data: json };
        });
      });
    };

    postIssue(true)
      .then(function (res) {
        if (!res.ok && res.status === 422) {
          return postIssue(false);
        }
        return res;
      })
      .then(function (res) {
        if (!res.ok || !res.data || !res.data.number) {
          throw new Error((res.data && res.data.message) || '创建 Issue 失败');
        }
        var item = {
          number: res.data.number,
          url: res.data.html_url,
          title: res.data.title,
          createdAt: res.data.created_at,
          meta: payload.meta,
        };
        annotations = [item].concat(
          annotations.filter(function (x) {
            return x.number !== item.number;
          })
        );
        lsSet(CACHE_KEY, annotations);
        renderAnnotations();
        if (annoModal) annoModal.hidden = true;
        showToast(
          '已创建 Issue #' +
            item.number +
            '<a href="' +
            escHtml(item.url) +
            '" target="_blank" rel="noopener">查看 ↗</a>'
        );
      })
      .catch(function (err) {
        if (annoMsg) annoMsg.textContent = err.message || '提交失败，请检查 Token 是否含 Issues 写权限。';
      })
      .finally(function () {
        if (annoSubmit) annoSubmit.disabled = false;
      });
  }

  if (annoSubmit) annoSubmit.addEventListener('click', submitIssue);
  if (annoNote) {
    annoNote.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        submitIssue();
      }
    });
  }

  /* ---------- 解析、渲染、关闭远端 Issues ---------- */
  function parseIssueMeta(issue) {
    var b = issue.body || '';
    var m = b.match(/<!--\s*review-meta:([\s\S]*?)-->/);
    if (!m) return null;
    try {
      var meta = JSON.parse(m[1]);
      if (meta.slug !== SLUG) return null;
      return {
        number: issue.number,
        url: issue.html_url,
        title: issue.title,
        createdAt: issue.created_at,
        meta: meta,
      };
    } catch (_) {
      return null;
    }
  }

  function syncIssuesFromGitHub(notify) {
    return ghFetch('/repos/' + REPO + '/issues?state=open&per_page=100')
      .then(function (r) {
        return r.json().then(function (d) {
          return { ok: r.ok, data: d };
        });
      })
      .then(function (res) {
        if (!res.ok || !Array.isArray(res.data)) {
          throw new Error((res.data && res.data.message) || '同步失败');
        }
        annotations = res.data.map(parseIssueMeta).filter(Boolean);
        lsSet(CACHE_KEY, annotations);
        renderAnnotations();
        if (notify) showToast('已同步，本篇共有 ' + annotations.length + ' 条未关闭批注');
      })
      .catch(function (err) {
        if (notify) showToast('同步失败：' + escHtml(err.message || '网络受限或触发匿名限流'));
      });
  }

  function clearDomMarks() {
    article.querySelectorAll('.anno-mark-ref').forEach(function (el) {
      el.remove();
    });
    article.querySelectorAll('mark.anno-mark').forEach(function (mark) {
      var parent = mark.parentNode;
      while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
      parent.removeChild(mark);
      parent.normalize();
    });
    article.querySelectorAll('.sec-anno-strip').forEach(function (strip) {
      strip.innerHTML = '';
      strip.hidden = true;
    });
  }

  function highlightQuoteInSection(secEl, item) {
    var quote = (item.meta && item.meta.quote ? item.meta.quote : '').trim();
    if (!secEl || !quote || quote.length < 2) return;
    var root = secEl.querySelector('.sec-body');
    if (!root) return;
    var needle = quote.slice(0, 60);
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        if (node.parentElement && node.parentElement.closest('mark.anno-mark, .anno-mark-ref')) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    var node;
    while ((node = walker.nextNode())) {
      var idx = node.nodeValue.indexOf(needle);
      if (idx === -1 && needle.length > 24) {
        idx = node.nodeValue.indexOf(needle.slice(0, 20));
        if (idx !== -1) needle = needle.slice(0, 20);
      }
      if (idx !== -1) {
        try {
          var range = document.createRange();
          range.setStart(node, idx);
          range.setEnd(node, Math.min(node.nodeValue.length, idx + needle.length));
          var mark = document.createElement('mark');
          mark.className = 'anno-mark';
          mark.setAttribute('data-issue-no', String(item.number));
          mark.title = '#' + item.number + ' ' + (item.meta.note || '');
          range.surroundContents(mark);

          var ref = document.createElement('span');
          ref.className = 'anno-mark-ref';
          ref.textContent = '#' + item.number;
          mark.after(ref);
          return;
        } catch (_) {}
      }
    }
  }

  function renderAnnotations() {
    clearDomMarks();
    if (annoCount) annoCount.textContent = String(annotations.length);

    annotations.forEach(function (item) {
      var secEl = item.meta && item.meta.secId ? document.getElementById(item.meta.secId) : null;
      if (!secEl) return;
      var strip = secEl.querySelector('.sec-anno-strip');
      if (strip) {
        strip.hidden = false;
        var pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'anno-pill';
        pill.innerHTML =
          '<b>#' +
          escHtml(item.number) +
          '</b><span>' +
          escHtml((item.meta.tag ? '[' + item.meta.tag + '] ' : '') + (item.meta.note || item.title)) +
          '</span>';
        strip.appendChild(pill);
      }
      highlightQuoteInSection(secEl, item);
    });

    if (!annoDrawerList) return;
    if (!annotations.length) {
      annoDrawerList.innerHTML = '<div class="anno-empty">本篇暂无未关闭的批注。划选或长按任意段落即可添加。</div>';
      return;
    }

    var logged = !!(getAuth() && getAuth().token);
    annoDrawerList.innerHTML = annotations
      .map(function (item) {
        var m = item.meta || {};
        return (
          '<div class="anno-item" data-issue="' +
          escHtml(item.number) +
          '">' +
          '<div class="anno-item-top"><span>' +
          escHtml((m.secNo ? '#' + m.secNo + ' ' : '') + (m.secTitle || '')) +
          ' · ' +
          escHtml(m.tag || '批注') +
          '</span><a href="' +
          escHtml(item.url) +
          '" target="_blank" rel="noopener">#' +
          escHtml(item.number) +
          ' ↗</a></div>' +
          (m.quote ? '<div class="anno-item-quote">' + escHtml(m.quote) + '</div>' : '') +
          '<div class="anno-item-note">' +
          escHtml(m.note || item.title) +
          '</div>' +
          '<div class="anno-item-ops">' +
          (m.secId ? '<button type="button" data-jump="' + escHtml(m.secId) + '">定位到正文</button>' : '') +
          (logged ? '<button type="button" data-close-issue="' + escHtml(item.number) + '">标记已解决</button>' : '') +
          '</div></div>'
        );
      })
      .join('');
  }

  function openDrawer() {
    if (annoDrawer) annoDrawer.hidden = false;
  }
  if (annoDrawerBtn) {
    annoDrawerBtn.addEventListener('click', function () {
      if (annoDrawer) annoDrawer.hidden = !annoDrawer.hidden;
    });
  }
  if (annoDrawerClose) {
    annoDrawerClose.addEventListener('click', function () {
      if (annoDrawer) annoDrawer.hidden = true;
    });
  }
  if (annoRefreshBtn) {
    annoRefreshBtn.addEventListener('click', function () {
      syncIssuesFromGitHub(true);
    });
  }
  if (annoDrawerList) {
    annoDrawerList.addEventListener('click', function (e) {
      var jumpBtn = e.target.closest('[data-jump]');
      if (jumpBtn) {
        var id = jumpBtn.getAttribute('data-jump');
        var target = document.getElementById(id);
        if (target) {
          target.scrollIntoView({ block: 'start' });
          target.classList.add('anno-press-flash');
          setTimeout(function () {
            target.classList.remove('anno-press-flash');
          }, 900);
        }
        return;
      }
      var closeBtn = e.target.closest('[data-close-issue]');
      if (closeBtn) {
        var num = closeBtn.getAttribute('data-close-issue');
        closeBtn.disabled = true;
        ghFetch('/repos/' + REPO + '/issues/' + num, {
          method: 'PATCH',
          body: JSON.stringify({ state: 'closed' }),
        })
          .then(function (r) {
            if (!r.ok) throw new Error('关闭失败');
            annotations = annotations.filter(function (x) {
              return String(x.number) !== String(num);
            });
            lsSet(CACHE_KEY, annotations);
            renderAnnotations();
            showToast('已关闭 Issue #' + escHtml(num));
          })
          .catch(function (err) {
            closeBtn.disabled = false;
            showToast(escHtml(err.message || '关闭失败'));
          });
      }
    });
  }

  renderAnnotations();
  if (getAuth() && getAuth().token) {
    syncIssuesFromGitHub(false);
  }
})();
