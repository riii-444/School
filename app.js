/* デジタル学校意見箱 共通データ層
   ・config.js に Supabase の情報があれば「共有モード」(全端末で共有される)
   ・空なら「デモモード」(そのブラウザの中だけに保存される)
   どちらも同じ関数で使えるようにしてあります。 */
(function () {
  var CFG = window.YV_CONFIG || {};
  var CONFIGURED = !!(String(CFG.supabaseUrl || '').trim() && String(CFG.supabaseAnonKey || '').trim());
  var REMOTE = CONFIGURED;
  var BASE = '', KEY = '', CONFIG_ERROR = '';
  if (CONFIGURED) {
    KEY = String(CFG.supabaseAnonKey).trim();
    try {
      var u = new URL(String(CFG.supabaseUrl).trim());
      if (u.protocol !== 'https:') throw new Error('not https');
      if (u.pathname.replace(/\/+$/, '') !== '') CONFIG_ERROR = 'config.js の supabaseUrl に余計な部分があります。「https://(英数字).supabase.co」だけにしてください。';
      BASE = u.origin;
    } catch (e) {
      CONFIG_ERROR = 'config.js の supabaseUrl が正しい形ではありません。「https://(英数字).supabase.co」の形にしてください。';
    }
  }

  var ROUTE = ['生徒会', '教頭', '校長', '教育委員会'];
  var ADMIN = '管理者';
  var TITLES = { '生徒会': '生徒会 役員', '教頭': '教頭先生', '校長': '校長先生', '教育委員会': '教育委員会 担当者', '管理者': '管理者(システム管理)' };
  var CATEGORIES = ['学校設備・環境', '授業・学習', '校則・制服', '行事・部活動', '学校生活', 'その他'];
  var LIKE = 'yv_liked_v1', CLIENT = 'yv_client_id';

  /* ---------- 進捗確認用パスワード(DB側 schema.sql の条件と同じ) ---------- */
  var WEAK = ['123456', '1234567', '12345678', '123456789', '1234567890', 'password', 'passw0rd', 'qwerty', 'qwerty123', 'abcdef', 'abcdefg',
    'abc123', '111111', '000000', '654321', '123123', 'iloveyou', 'admin123', '11111111', '00000000'];
  function normPw(s) { s = String(s == null ? '' : s); try { s = s.normalize('NFKC'); } catch (e) {} return s.trim().toLowerCase(); }
  function pwProblem(pw) {
    var p = normPw(pw);
    if (p.length < 6) return 'パスワードは6文字以上にしてください。';
    if (p.length > 50) return 'パスワードは50文字以内にしてください。';
    if (/^(.)\1+$/.test(p) || WEAK.indexOf(p) >= 0) return 'かんたんすぎるパスワードです。他の人に推測されにくいものにしてください。';
    return '';
  }
  function fieldError(msg) { var e = new Error(msg); e.field = 'password'; return e; }

  /* ---------- 共通の小物 ---------- */
  function read(k) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function rnd() {
    try { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) { return Math.random(); }
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function date(i) { var d = new Date(i); return d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(d.getDate()).padStart(2, '0'); }
  function isPublic(p) { return !!(p.publicConsent && p.pubOk); }
  function clientId() {
    var id = read(CLIENT);
    if (!id) { id = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : ('c' + Date.now().toString(36) + Math.floor(rnd() * 1e9).toString(36)); write(CLIENT, id); }
    return id;
  }
  function likedList() { return read(LIKE) || []; }
  function setLiked(id, on) {
    var l = likedList().filter(function (x) { return x !== id; });
    if (on) l.push(id);
    write(LIKE, l);
  }

  /* ---------- 似た意見の検出(2文字の並びの重なり具合) ---------- */
  function grams(s) { s = String(s).replace(/\s+/g, ''); var o = {}; for (var i = 0; i < s.length - 1; i++) o[s.substr(i, 2)] = 1; return o; }
  function jac(a, b) { var i = 0, u = 0, k; for (k in a) { u++; if (b[k]) i++; } for (k in b) if (!a[k]) u++; return u ? i / u : 0; }
  function similar(list, subject, body) {
    var g = grams(subject + body);
    return list.map(function (p) { return { p: p, s: jac(g, grams(p.publicSubject + p.publicBody)) }; })
      .filter(function (x) { return x.s >= 0.25; }).sort(function (a, b) { return b.s - a.s; }).slice(0, 3).map(function (x) { return x.p; });
  }

  /* ---------- アイコン(線画のSVG) ---------- */
  var IC = {
    truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
    route: '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    postbox: '<rect x="4" y="4" width="16" height="7" rx="1.5"/><path d="M7.5 7.5h9"/><path d="M6 11v7a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-7"/><path d="M10.5 15h3"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checksq: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/>',
    checkcircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    xcircle: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/><path d="M10 9H8"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'
  };
  function icon(name) {
    return '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (IC[name] || '') + '</svg>';
  }
  function paintIcons(root) {
    if (typeof document === 'undefined') return;
    Array.prototype.forEach.call((root || document).querySelectorAll('[data-ic]'), function (el) { if (!el.firstChild) el.innerHTML = icon(el.getAttribute('data-ic')); });
  }
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', function () { paintIcons(); });

  /* ---------- 表示用の部品 ---------- */
  function statusText(p) {
    if (p.result === 'approved') return '成立';
    if (p.result === 'rejected') return ROUTE[p.stage] + 'にて不成立';
    return '「' + ROUTE[p.stage] + '」で審議中';
  }
  function badge(p) {
    var c = p.result === 'approved' ? 'ok' : p.result === 'rejected' ? 'ng' : 'now';
    var ic = p.result === 'approved' ? 'check' : p.result === 'rejected' ? 'x' : 'mail';
    return '<span class="badge ' + c + '">' + icon(ic) + esc(statusText(p)) + '</span>';
  }
  // 荷物追跡のような「進行ルート・現在地」(トラックが現在地まで進む)
  function routeHtml(p, small) {
    var n = ROUTE.length, rej = p.result === 'rejected', ok = p.result === 'approved';
    var pct = ok ? 100 : Math.round(p.stage / (n - 1) * 100);
    var h = '<div class="route' + (small ? ' small' : '') + '">' +
      '<div class="ctitle">' + icon('truck') + '進行ルート・現在地</div>' +
      '<div class="truckline' + (rej ? ' ng' : '') + (ok ? ' done' : '') + '"><div class="rail"><div class="fill" style="width:' + pct + '%"></div>' +
      '<span class="truck" style="left:' + pct + '%">' + icon(rej ? 'x' : 'truck') + '</span></div></div><div class="steps">';
    ROUTE.forEach(function (name, i) {
      var st, label, ic;
      if (ok) { st = 'done'; label = '通過'; ic = 'check'; }
      else if (rej) {
        if (i < p.stage) { st = 'done'; label = '通過'; ic = 'check'; }
        else if (i === p.stage) { st = 'ng'; label = '不成立'; ic = 'x'; }
        else { st = 'wait'; label = '未到達'; ic = 'box'; }
      } else {
        if (i < p.stage) { st = 'done'; label = '通過'; ic = 'check'; }
        else if (i === p.stage) { st = 'now'; label = '審議中'; ic = 'postbox'; }
        else { st = 'wait'; label = '未到達'; ic = 'box'; }
      }
      h += '<div class="step ' + st + '"><span class="mark">' + icon(ic) + '</span><small>STEP ' + (i + 1) + '</small><b>' + esc(name) + '</b><em>' + label + '</em></div>';
    });
    return h + '</div></div>';
  }
  // 配送履歴(受付と、各審査ステーションの記録・コメントを時系列で)
  function commentsHtml(p, title) {
    var rows = [];
    if (p.createdAt) rows.push({ at: p.createdAt, who: '受付', text: 'ポストに投函されました。', kind: 'recv' });
    (p.comments || []).forEach(function (c) {
      rows.push({ at: c.at, who: c.role, text: c.text || (c.action === 'approve' ? '承認しました。(通過)' : ''), kind: c.action === 'reject' ? 'ng' : 'ok' });
    });
    if (rows.length <= 1 && !(p.comments || []).length && !title) { if (!rows.length) return ''; }
    var h = '<div class="history"><div class="ctitle">' + icon('file') + esc(title || '配送履歴(各審査ステーションの記録・コメント)') + '</div><ol class="tl">';
    rows.forEach(function (r) {
      h += '<li class="' + r.kind + '"><span class="dot"></span><div class="row"><span class="cd">' + date(r.at) + '</span><span class="who">' + esc(r.who) + '</span>' +
        '<span class="ct">' + esc(r.text) + '</span></div></li>';
    });
    return h + '</ol></div>';
  }

  /* =====================================================================
     デモモード用(ブラウザ内保存)
     ===================================================================== */
  var LOCAL = (function () {
    var KEY = 'yv_posts_v2', AUTH = 'yv_role_v1', mem = null;
    // ★デモ用の仮パスワード(共有モードでは使いません)
    var PW = { '生徒会': 'seito1234', '教頭': 'kyoto1234', '校長': 'kocho1234', '教育委員会': 'iinkai1234', '管理者': 'admin1234' };
    function iso(d) { return new Date(Date.now() - d * 86400000).toISOString(); }
    function C(role, action, text, d) { return { role: role, action: action, text: text, at: iso(d) }; }
    function sample(n, subject, cat, body, stage, result, comments, likes, created) {
      return { id: 's' + n, no: n, pw: 'demo' + n + n + n + n, subject: subject, category: cat, body: body, publicSubject: subject, publicBody: body,
        grade: '', cls: '', num: '', name: '', publicConsent: true, pubOk: true, stage: stage, result: result, comments: comments, likes: likes,
        createdAt: iso(created), updatedAt: iso(created - 1), sample: true };
    }
    function seed() {
      return [
        sample(1, '購買で売るパンの種類にアレルギー表示を分かりやすく記載してほしい', '学校設備・環境', '食物アレルギーを持っている生徒が安心して購買を利用できるように、ポップ等でアレルゲン物質の表示を大きく掲示してほしいです。',
          1, 'pending', [C('生徒会', 'approve', 'アレルギーを持つ生徒が安心して購買を利用できるよう、ぜひ実現すべきだと判断しました。', 21)], 14, 23),
        sample(2, '図書室への新しい漫画(学習漫画含む)の導入', '授業・学習', '歴史や科学の学習漫画を入れることで、普段本を読まない生徒も図書室を利用しやすくなると思います。',
          1, 'rejected', [C('生徒会', 'approve', '読書へのハードルを下げる良い案だと思います。承認します。', 58),
            C('教頭', 'reject', '学習漫画であっても娯楽要素が強く、現在の図書予算枠で購入する優先順位としては低いと判断せざるを得ません。', 55)], 6, 60),
        sample(3, '体育館に大型扇風機(冷房)を設置してほしい', '学校設備・環境', '夏の体育館は暑すぎて、授業や部活動で体調を崩す人がいます。冷房または大型扇風機の設置をお願いします。',
          3, 'approved', [C('生徒会', 'approve', '熱中症対策として重要です。', 90), C('教頭', 'approve', '安全面から優先度が高いと判断します。', 85),
            C('校長', 'approve', '予算を確保し、まず大型扇風機から導入します。', 80), C('教育委員会', 'approve', '承認します。', 70)], 24, 95),
        sample(4, '雨の日の傘立てを増やしてほしい', '学校生活', '昇降口の傘立てが足りず、雨の日は傘が通路にあふれています。',
          3, 'approved', [C('生徒会', 'approve', '通路の安全のためにも必要です。', 120), C('教頭', 'approve', '承認します。', 118),
            C('校長', 'approve', '各昇降口に追加します。', 115), C('教育委員会', 'approve', '承認します。', 110)], 17, 125),
        sample(5, '昼休みのスマホ利用ルールを見直したい', '校則・制服', '昼休みだけでも、調べ学習や連絡用にスマホを使えるようにしてほしいです。',
          2, 'pending', [C('生徒会', 'approve', 'ルールの見直しを検討する価値があります。', 12), C('教頭', 'approve', '運用方法の案も含めて校長に諮ります。', 9)], 9, 14)
      ];
    }
    function posts() { var l = read(KEY); if (!l) { l = mem || seed(); save(l); } return l; }
    function save(l) { mem = l; write(KEY, l); }
    function nextNo(l) { var max = 0; l.forEach(function (p) { if (p.no > max) max = p.no; }); return max + 1; }
    function curRole() { try { return sessionStorage.getItem(AUTH) || ''; } catch (e) { return ''; } }
    function pubView(p) {
      return { id: p.id, no: '', subject: p.publicSubject, category: p.category, body: p.publicBody, publicSubject: p.publicSubject, publicBody: p.publicBody,
        publicConsent: true, pubOk: true, stage: p.stage, result: p.result, likes: p.likes || 0, createdAt: p.createdAt, comments: p.comments || [] };
    }
    function clone(o) { return JSON.parse(JSON.stringify(o)); }

    return {
      submit: async function (d) {
        var prob = pwProblem(d.password);
        if (prob) throw fieldError(prob);
        var l = posts();
        if (l.some(function (x) { return x.pw === normPw(d.password); })) throw fieldError('このパスワードはすでに使われています。別のパスワードにしてください。');
        var p = {
          id: 'p' + Date.now().toString(36) + Math.floor(rnd() * 1e4), no: nextNo(l), pw: normPw(d.password),
          subject: d.subject, category: d.category, body: d.body, publicSubject: d.subject, publicBody: d.body,
          grade: d.grade || '', cls: d.cls || '', num: d.num || '', name: d.name || '',
          publicConsent: !!d.publicConsent, pubOk: false, stage: 0, result: 'pending', comments: [], likes: 0,
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
        };
        l.push(p); save(l); return { no: p.no };
      },
      track: async function (password) {
        var pw = normPw(password);
        var p = pw ? posts().filter(function (x) { return x.pw === pw; })[0] : null;
        if (!p) return null;
        var o = clone(p); delete o.pw; delete o.grade; delete o.cls; delete o.num; delete o.name; return o;
      },
      publicList: async function () { return posts().filter(isPublic).map(pubView); },
      toggleLike: async function (id) {
        var on = likedList().indexOf(id) < 0, l = posts(), likes = 0;
        l.forEach(function (p) { if (p.id === id) { p.likes = Math.max(0, (p.likes || 0) + (on ? 1 : -1)); likes = p.likes; } });
        save(l); setLiked(id, on); return { on: on, likes: likes };
      },
      init: async function () { return curRole(); },
      login: async function (role, pw) {
        if (PW[role] && PW[role] === pw) { try { sessionStorage.setItem(AUTH, role); } catch (e) {} return true; }
        return false;
      },
      role: curRole,
      logout: async function () { try { sessionStorage.removeItem(AUTH); } catch (e) {} },
      staffList: async function () {
        var r = curRole(); if (!r) throw new Error('権限がありません。');
        return clone(posts()).map(function (p) { delete p.pw; if (r !== ADMIN) { p.cls = ''; p.num = ''; p.name = ''; } return p; })
          .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
      },
      review: async function (id, action, text) {
        var role = curRole(), l = posts(), p = l.filter(function (x) { return x.id === id; })[0];
        text = String(text || '').trim();
        if (!role || role === ADMIN) return { ok: false, msg: '審査の権限がありません。' };
        if (!p || p.result !== 'pending' || ROUTE[p.stage] !== role) return { ok: false, msg: 'この意見は現在あなたの担当ではありません。' };
        if (action === 'reject' && !text) return { ok: false, msg: '不成立にする場合は理由を入力してください。' };
        p.comments.push({ role: role, action: action, text: text, at: new Date().toISOString() });
        if (action === 'reject') p.result = 'rejected';
        else if (p.stage >= ROUTE.length - 1) p.result = 'approved';
        else p.stage += 1;
        p.updatedAt = new Date().toISOString(); save(l); return { ok: true };
      },
      setPublic: async function (id, subject, body, pubOk) {
        var l = posts(), p = l.filter(function (x) { return x.id === id; })[0];
        if (!p) throw new Error('意見が見つかりません。');
        if (pubOk && !p.publicConsent) throw new Error('投稿者の公開許可がないため掲載できません。');
        p.publicSubject = subject; p.publicBody = body; p.pubOk = !!pubOk; save(l);
      },
      remove: async function (id) { save(posts().filter(function (p) { return p.id !== id; })); },
      hasSamples: function () { return posts().some(function (p) { return p.sample; }); },
      addSamples: async function () { save(seed().concat(posts().filter(function (p) { return !p.sample; }))); },
      removeSamples: async function () { save(posts().filter(function (p) { return !p.sample; })); },
      clearAll: async function () { save([]); }
    };
  })();

  /* =====================================================================
     共有モード(Supabase)
     ===================================================================== */
  var REMOTEAPI = (function () {
    if (!REMOTE) return null;
    var SKEY = 'yv_sb_session', IS_JWT = /^eyJ/.test(KEY), cur = '';

    function getSess() { try { return JSON.parse(sessionStorage.getItem(SKEY) || 'null'); } catch (e) { return null; } }
    function setSess(s) { try { if (s) sessionStorage.setItem(SKEY, JSON.stringify(s)); else sessionStorage.removeItem(SKEY); } catch (e) {} }
    function store(j) {
      setSess({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (j.expires_in || 3600) });
    }
    // 通信(ライブラリを使わず fetch だけで行う)
    function http(path, opts) {
      return fetch(BASE + path, opts).then(function (r) {
        return r.text().then(function (t) {
          var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
          return { status: r.status, ok: r.ok, json: j, text: t };
        });
      }, function () { throw new Error('サーバーに接続できません。ネットワークと config.js のURLを確認してください。'); });
    }
    function errMsg(r) {
      var j = r.json || {};
      return j.message || j.msg || j.error_description || j.error || ('通信エラー(' + r.status + ')');
    }
    // 有効なログイン用トークンを返す(期限が近ければ更新。なければ空)
    async function token() {
      var s = getSess(); if (!s) return '';
      if (s.expires_at - Date.now() / 1000 > 60) return s.access_token;
      var r = await http('/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: s.refresh_token }) });
      if (!r.ok) { setSess(null); cur = ''; return ''; }
      store(r.json); return r.json.access_token;
    }
    async function rpc(fn, args) {
      var h = { apikey: KEY, 'Content-Type': 'application/json' }, t = await token();
      if (t) h.Authorization = 'Bearer ' + t;
      else if (IS_JWT) h.Authorization = 'Bearer ' + KEY;       // 旧形式(eyJ…)のキーのときだけ
      var r = await http('/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args || {}) });
      if (!r.ok) { var e = new Error(errMsg(r)); e.status = r.status; throw e; }
      return r.json;
    }
    function norm(r) {
      return {
        id: r.id, no: r.no || '', subject: r.subject || r.public_subject || '', category: r.category, body: r.body || r.public_body || '',
        publicSubject: r.public_subject, publicBody: r.public_body,
        publicConsent: r.public_consent === undefined ? true : !!r.public_consent, pubOk: r.pub_ok === undefined ? true : !!r.pub_ok,
        stage: r.stage, result: r.result, likes: r.likes || 0, createdAt: r.created_at, updatedAt: r.updated_at,
        comments: (r.comments || []).map(function (c) { return { role: c.role, action: c.action, text: c.text, at: c.at }; }),
        grade: r.grade || '', cls: r.cls || '', num: r.num || '', name: r.name || ''
      };
    }
    async function signOut() {
      var t = await token().catch(function () { return ''; });
      setSess(null); cur = '';
      if (t) { try { await http('/auth/v1/logout', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + t } }); } catch (e) {} }
    }
    return {
      submit: function (d) {
        var prob = pwProblem(d.password);
        if (prob) return Promise.reject(fieldError(prob));
        return rpc('submit_suggestion', { p_subject: d.subject, p_category: d.category, p_body: d.body, p_grade: d.grade || '', p_cls: d.cls || '',
          p_num: d.num || '', p_name: d.name || '', p_consent: !!d.publicConsent, p_password: d.password }).then(function (r) {
          if (r && r.ok === false) throw fieldError(r.message || 'このパスワードは使えません。');
          return { no: r.no };
        });
      },
      track: function (password) {
        if (!normPw(password)) return Promise.resolve(null);
        return rpc('track_suggestion', { p_password: password }).then(function (r) { return r ? norm(r) : null; });
      },
      publicList: function () { return rpc('public_suggestions').then(function (a) { return (a || []).map(norm); }); },
      toggleLike: function (id) { return rpc('toggle_like', { p_id: id, p_client: clientId() }).then(function (r) { setLiked(id, r.on); return r; }); },
      init: async function () {
        if (!getSess()) { cur = ''; return ''; }
        var t = await token(); if (!t) return '';
        try { cur = (await rpc('staff_role')) || ''; } catch (e) { cur = ''; }
        return cur;
      },
      login: async function (email, pw) {
        var r = await http('/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email, password: pw }) });
        if (!r.ok) {
          if (r.status === 400 || r.status === 401 || r.status === 422) return false;      // メールかパスワードの間違い
          throw new Error(errMsg(r));
        }
        store(r.json);
        var role = await rpc('staff_role');
        if (!role) { await signOut(); return false; }
        cur = role; return true;
      },
      role: function () { return cur; },
      logout: function () { return signOut(); },
      staffList: function () { return rpc('staff_suggestions').then(function (a) { return (a || []).map(norm); }); },
      review: function (id, action, text) {
        return rpc('review_suggestion', { p_id: id, p_action: action, p_text: text || '' }).then(function () { return { ok: true }; },
          function (e) { return { ok: false, msg: e.message }; });
      },
      setPublic: function (id, subject, body, pubOk) { return rpc('set_public', { p_id: id, p_subject: subject, p_body: body, p_pub_ok: !!pubOk }); },
      remove: function (id) { return rpc('delete_suggestion', { p_id: id }); },
      hasSamples: function () { return false; }
    };
  })();

  var B = REMOTE ? REMOTEAPI : LOCAL;

  window.YV = {
    remote: REMOTE, configError: CONFIG_ERROR,
    ROUTE: ROUTE, ADMIN: ADMIN, TITLES: TITLES, CATEGORIES: CATEGORIES,
    ROLES: ROUTE.concat([ADMIN]),
    // 生徒用
    submit: function (d) { return Promise.resolve(B.submit(d)); },
    track: function (password) { return Promise.resolve(B.track(password)); },
    pwProblem: pwProblem,
    publicList: function () { return Promise.resolve(B.publicList()); },
    toggleLike: function (id) { return Promise.resolve(B.toggleLike(id)); },
    isLiked: function (id) { return likedList().indexOf(id) >= 0; },
    similar: similar,
    // 教員用
    init: function () { return Promise.resolve(B.init()); },
    login: function (id, pw) { return Promise.resolve(B.login(id, pw)); },
    role: function () { return B.role(); },
    logout: function () { return Promise.resolve(B.logout()); },
    staffList: function () { return Promise.resolve(B.staffList()); },
    review: function (id, action, text) { return Promise.resolve(B.review(id, action, text)); },
    setPublic: function (id, s, b, ok) { return Promise.resolve(B.setPublic(id, s, b, ok)); },
    remove: function (id) { return Promise.resolve(B.remove(id)); },
    // デモモード専用
    hasSamples: function () { return B.hasSamples(); },
    addSamples: function () { return LOCAL.addSamples(); },
    removeSamples: function () { return LOCAL.removeSamples(); },
    clearAll: function () { return LOCAL.clearAll(); },
    // 表示
    esc: esc, date: date, isPublic: isPublic, statusText: statusText, badge: badge, routeHtml: routeHtml, commentsHtml: commentsHtml, icon: icon, paintIcons: paintIcons
  };
})();
