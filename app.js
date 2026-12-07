/* YOUR VOICE 共通データ層(試作版・統合版)
   データはこのブラウザの localStorage に保存されます。
   本番運用ではサーバー(DB)・教員認証に置き換えてください。 */
(function () {
  var KEY = 'yv_posts_v2', LIKE = 'yv_liked_v1', MINE = 'yv_mine_v1', AUTH = 'yv_role_v1';

  // 承認ルート(この順番で審議されます)
  var ROUTE = ['生徒会', '教頭', '校長', '教育委員会'];
  var ADMIN = '管理者';
  // ★試作用の仮パスワード。本番では必ず正式な認証に置き換えてください
  var PW = { '生徒会': 'seito1234', '教頭': 'kyoto1234', '校長': 'kocho1234', '教育委員会': 'iinkai1234', '管理者': 'admin1234' };
  var TITLES = { '生徒会': '生徒会 役員', '教頭': '教頭先生', '校長': '校長先生', '教育委員会': '教育委員会 担当者', '管理者': '管理者(システム管理)' };
  var CATEGORIES = ['学校設備・環境', '授業・学習', '校則・制服', '行事・部活動', '学校生活', 'その他'];
  var mem = null;

  function read(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function iso(daysAgo) { return new Date(Date.now() - daysAgo * 86400000).toISOString(); }
  function C(role, action, text, d) { return { role: role, action: action, text: text, at: iso(d) }; }

  function sample(n, subject, cat, body, stage, result, comments, likes, created) {
    return {
      id: 's' + n, no: 'YV-' + (1000 + n), code: 'DEMO0' + n, subject: subject, category: cat, body: body,
      publicSubject: subject, publicBody: body, grade: '', cls: '', num: '', name: '',
      publicConsent: true, pubOk: true, stage: stage, result: result, comments: comments, likes: likes,
      createdAt: iso(created), updatedAt: iso(created - 1), sample: true
    };
  }
  function seed() {
    return [
      sample(1, '購買で売るパンの種類にアレルギー表示を分かりやすく記載してほしい', '学校設備・環境',
        '食物アレルギーを持っている生徒が安心して購買を利用できるように、ポップ等でアレルゲン物質の表示を大きく掲示してほしいです。',
        1, 'pending', [C('生徒会', 'approve', 'アレルギーを持つ生徒が安心して購買を利用できるよう、ぜひ実現すべきだと判断しました。', 21)], 14, 23),
      sample(2, '図書室への新しい漫画(学習漫画含む)の導入', '授業・学習',
        '歴史や科学の学習漫画を入れることで、普段本を読まない生徒も図書室を利用しやすくなると思います。',
        1, 'rejected', [C('生徒会', 'approve', '読書へのハードルを下げる良い案だと思います。承認します。', 58),
          C('教頭', 'reject', '学習漫画であっても娯楽要素が強く、現在の図書予算枠で購入する優先順位としては低いと判断せざるを得ません。', 55)], 6, 60),
      sample(3, '体育館に大型扇風機(冷房)を設置してほしい', '学校設備・環境',
        '夏の体育館は暑すぎて、授業や部活動で体調を崩す人がいます。冷房または大型扇風機の設置をお願いします。',
        3, 'approved', [C('生徒会', 'approve', '熱中症対策として重要です。', 90), C('教頭', 'approve', '安全面から優先度が高いと判断します。', 85),
          C('校長', 'approve', '予算を確保し、まず大型扇風機から導入します。', 80), C('教育委員会', 'approve', '承認します。', 70)], 24, 95),
      sample(4, '雨の日の傘立てを増やしてほしい', '学校生活',
        '昇降口の傘立てが足りず、雨の日は傘が通路にあふれています。',
        3, 'approved', [C('生徒会', 'approve', '通路の安全のためにも必要です。', 120), C('教頭', 'approve', '承認します。', 118),
          C('校長', 'approve', '各昇降口に追加します。', 115), C('教育委員会', 'approve', '承認します。', 110)], 17, 125),
      sample(5, '昼休みのスマホ利用ルールを見直したい', '校則・制服',
        '昼休みだけでも、調べ学習や連絡用にスマホを使えるようにしてほしいです。',
        2, 'pending', [C('生徒会', 'approve', 'ルールの見直しを検討する価値があります。', 12), C('教頭', 'approve', '運用方法の案も含めて校長に諮ります。', 9)], 9, 14)
    ];
  }

  function posts() {
    var l = read(KEY);
    if (!l) { l = mem || seed(); save(l); }
    return l;
  }
  function save(l) { mem = l; write(KEY, l); }

  function rnd() {
    try { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) { return Math.random(); }
  }
  function genCode() {
    var c = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', s = '';
    for (var i = 0; i < 6; i++) s += c[Math.floor(rnd() * c.length)];
    return s;
  }
  function nextNo(l) {
    var max = 1000;
    l.forEach(function (p) { var n = parseInt(String(p.no).replace(/\D/g, ''), 10); if (n > max) max = n; });
    return 'YV-' + String(max + 1).padStart(4, '0');
  }
  function liked() { return read(LIKE) || []; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function date(i) { var d = new Date(i); return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0'); }
  function isPublic(p) { return !!(p.publicConsent && p.pubOk); }

  // ---- 重複チェック(2文字の並びの重なり具合で似た意見を探す簡易版) ----
  function grams(s) { s = String(s).replace(/\s+/g, ''); var o = {}; for (var i = 0; i < s.length - 1; i++) o[s.substr(i, 2)] = 1; return o; }
  function jac(a, b) { var i = 0, u = 0, k; for (k in a) { u++; if (b[k]) i++; } for (k in b) if (!a[k]) u++; return u ? i / u : 0; }

  // ---- 表示用の部品 ----
  function statusText(p) {
    if (p.result === 'approved') return '成立';
    if (p.result === 'rejected') return ROUTE[p.stage] + 'にて不成立';
    return '「' + ROUTE[p.stage] + '」で審議中';
  }
  function badge(p) {
    var c = p.result === 'approved' ? 'ok' : p.result === 'rejected' ? 'ng' : 'now';
    return '<span class="badge ' + c + '">' + esc(statusText(p)) + '</span>';
  }
  function routeHtml(p, small) {
    var h = '<div class="route' + (small ? ' small' : '') + '">';
    ROUTE.forEach(function (name, i) {
      var st, label, mark;
      if (p.result === 'approved') { st = 'done'; label = '通過'; mark = '✓'; }
      else if (p.result === 'rejected') {
        if (i < p.stage) { st = 'done'; label = '通過'; mark = '✓'; }
        else if (i === p.stage) { st = 'ng'; label = '不成立'; mark = '✕'; }
        else { st = 'wait'; label = '未到達'; mark = '–'; }
      } else {
        if (i < p.stage) { st = 'done'; label = '通過'; mark = '✓'; }
        else if (i === p.stage) { st = 'now'; label = '審査中'; mark = '●'; }
        else { st = 'wait'; label = '未到達'; mark = '–'; }
      }
      h += '<div class="step ' + st + '"><span class="mark">' + mark + '</span><small>STEP ' + (i + 1) + '</small><b>' + esc(name) + '</b><em>' + label + '</em></div>';
    });
    return h + '</div>';
  }
  function commentsHtml(p, title) {
    if (!p.comments || !p.comments.length) return '';
    var h = '<div class="comments"><div class="ctitle">' + esc(title || '各審査ステーションからの記録・コメント') + '</div>';
    p.comments.forEach(function (c) {
      var txt = c.text || (c.action === 'approve' ? '承認しました。' : '');
      h += '<div class="comment ' + (c.action === 'reject' ? 'ng' : '') + '"><span class="who">' + esc(c.role) + '</span><span class="ct">' + esc(txt) +
        '</span><span class="cd">' + date(c.at) + '</span></div>';
    });
    return h + '</div>';
  }

  window.YV = {
    ROUTE: ROUTE, ADMIN: ADMIN, ROLES: ROUTE.concat([ADMIN]), TITLES: TITLES, CATEGORIES: CATEGORIES,
    all: posts, isPublic: isPublic,
    add: function (d) {
      var l = posts(), p = {
        id: 'p' + Date.now().toString(36) + Math.floor(rnd() * 1e4), no: nextNo(l), code: genCode(),
        subject: d.subject, category: d.category, body: d.body, publicSubject: d.subject, publicBody: d.body,
        grade: d.grade || '', cls: d.cls || '', num: d.num || '', name: d.name || '',
        publicConsent: !!d.publicConsent, pubOk: false, stage: 0, result: 'pending', comments: [], likes: 0,
        createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
      };
      l.push(p); save(l);
      var m = read(MINE) || []; m.push(p.id); write(MINE, m);
      return p;
    },
    mine: function () { var m = read(MINE) || []; return posts().filter(function (p) { return m.indexOf(p.id) >= 0; }); },
    find: function (no, code) {
      no = String(no || '').trim().toUpperCase(); code = String(code || '').trim().toUpperCase();
      return posts().filter(function (p) { return p.no.toUpperCase() === no && p.code.toUpperCase() === code; })[0] || null;
    },
    update: function (id, patch) {
      var l = posts();
      l.forEach(function (p) { if (p.id === id) { for (var k in patch) p[k] = patch[k]; p.updatedAt = new Date().toISOString(); } });
      save(l);
    },
    // 審査:role が現在の担当で、審議中のときだけ実行できる
    review: function (id, role, action, text) {
      var l = posts(), p = l.filter(function (x) { return x.id === id; })[0];
      text = String(text || '').trim();
      if (!p || p.result !== 'pending' || ROUTE[p.stage] !== role) return { ok: false, msg: 'この意見は現在あなたの担当ではありません。' };
      if (action === 'reject' && !text) return { ok: false, msg: '不成立にする場合は理由を入力してください。' };
      p.comments.push({ role: role, action: action, text: text, at: new Date().toISOString() });
      if (action === 'reject') p.result = 'rejected';
      else if (p.stage >= ROUTE.length - 1) p.result = 'approved';
      else p.stage += 1;
      p.updatedAt = new Date().toISOString(); save(l); return { ok: true };
    },
    remove: function (id) { save(posts().filter(function (p) { return p.id !== id; })); },
    similar: function (subject, body) {
      var g = grams(subject + body);
      return posts().filter(isPublic).map(function (p) { return { p: p, s: jac(g, grams(p.publicSubject + p.publicBody)) }; })
        .filter(function (x) { return x.s >= 0.25; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3).map(function (x) { return x.p; });
    },
    isLiked: function (id) { return liked().indexOf(id) >= 0; },
    toggleLike: function (id) {
      var ls = liked(), i = ls.indexOf(id), l = posts(), on;
      if (i >= 0) { ls.splice(i, 1); on = false; } else { ls.push(id); on = true; }
      write(LIKE, ls);
      l.forEach(function (p) { if (p.id === id) p.likes = Math.max(0, (p.likes || 0) + (on ? 1 : -1)); });
      save(l); return on;
    },
    removeSamples: function () { save(posts().filter(function (p) { return !p.sample; })); },
    addSamples: function () { save(seed().concat(posts().filter(function (p) { return !p.sample; }))); },
    clearAll: function () { save([]); },
    login: function (role, pw) {
      if (PW[role] && PW[role] === pw) { try { sessionStorage.setItem(AUTH, role); } catch (e) {} return true; }
      return false;
    },
    role: function () { try { return sessionStorage.getItem(AUTH) || ''; } catch (e) { return ''; } },
    logout: function () { try { sessionStorage.removeItem(AUTH); } catch (e) {} },
    esc: esc, date: date, statusText: statusText, badge: badge, routeHtml: routeHtml, commentsHtml: commentsHtml
  };
})();
