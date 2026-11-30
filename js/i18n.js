window.Game = window.Game || {};

// i18n.js — ngôn ngữ (Index). Nạp SAU mọi file dữ liệu (config, relics, achievements, meta, shapes, input) và i18n-en.js, TRƯỚC main.js.
//   Lưu ở localStorage 'pastelSurvivors.lang' ('vi' | 'en', mặc định 'en'); đổi ngôn ngữ = lưu rồi tải lại trang (Game.I18n.set).
//   Tiếng Anh: (1) dịch tại chỗ mọi chuỗi trong dữ liệu (tên/mô tả chiêu, hệ, relic, thành tựu, skill tree…);
//              (2) MutationObserver dịch chữ trong DOM (text, aria-label, title, placeholder) khi UI dựng/đổi.
//   Cách dịch 1 chuỗi: khớp nguyên chuỗi → luật regex (câu có số) → thay từng cụm theo từ điển (cụm dài trước).
//   Thêm chữ mới: thêm khoá tiếng Việt vào js/i18n-en.js. Chưa có bản dịch thì giữ tiếng Việt.
(function (Game) {
  'use strict';
  var KEY = 'pastelSurvivors.lang';
  var lang = 'en';                                           // v24: mặc định tiếng Anh; chỉ 'vi' khi người chơi đã chọn
  try { lang = localStorage.getItem(KEY) === 'vi' ? 'vi' : 'en'; } catch (e) { /* storage bị chặn: tiếng Anh */ }

  function set(next) {
    try { localStorage.setItem(KEY, next === 'en' ? 'en' : 'vi'); } catch (e) { return; }
    location.reload();
  }

  Game.I18n = { lang: lang, set: set, t: function (s) { return s; } };
  document.documentElement.lang = lang;
  if (lang !== 'en') return;

  var D = Game.I18N_EN || {};
  var VN = /[À-ỹĐđ]|\b(?:Mua|Quay|Xong|Xu|xu|Slime con|Vua slime|Song sinh XP|Xu poker)\b/;
  var RULES = [
    [/^Còn (\d+) quái$/, '$1 left'],
    [/^(.*)· còn (\d+) lượt$/, function (m, a, n) { return tr(a.trim()) + ' · ' + n + ' uses left'; }],
    [/^Lên cấp! Lv (\d+)(?: \(còn (\d+) lần chọn\))?$/, function (m, lv, n) { return 'Level up! Lv ' + lv + (n ? ' (' + n + ' picks left)' : ''); }],
    [/^(\d+) hệ mới · hoàn \+(.+)$/, function (m, n, v) { return n + ' new · refund +' + v.replace(/\bxu\b/, 'coins'); }]
  ];
  var esc = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  var keys = Object.keys(D).sort(function (a, b) { return b.length - a.length; });
  var PHRASE = new RegExp('(?<![\\p{L}\\p{N}])(?:' + keys.map(esc).join('|') + ')(?![\\p{L}])', 'gu');
  var cache = new Map();

  function tr(s) {
    if (!s || !VN.test(s)) return s;
    var hit = cache.get(s);
    if (hit !== undefined) return hit;
    var lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0], core = s.trim(), out = D[core];
    if (out === undefined) {
      for (var i = 0; i < RULES.length && out === undefined; i++) if (RULES[i][0].test(core)) out = core.replace(RULES[i][0], RULES[i][1]);
    }
    if (out === undefined) out = core.replace(PHRASE, function (m) { return D[m]; });
    out = lead + out + tail;
    if (cache.size < 5000) cache.set(s, out);
    return out;
  }
  Game.I18n.t = tr;

  // (1) dữ liệu: dịch mọi giá trị chuỗi (khoá giữ nguyên) — id luôn là ASCII nên không bị đụng
  function walk(o, seen) {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    Object.keys(o).forEach(function (k) {
      var v = o[k];
      if (typeof v === 'string') { var n = tr(v); if (n !== v) { try { o[k] = n; } catch (e) { /* đóng băng: bỏ qua */ } } }
      else if (v && typeof v === 'object') walk(v, seen);
    });
  }
  var seen = new Set();
  [Game.CONFIG, Game.Relics, Game.Achievements, Game.Meta, Game.Shapes, Game.Input].forEach(function (root) { walk(root, seen); });

  // (2) DOM
  var ATTRS = ['aria-label', 'title', 'placeholder'];
  function fixAttrs(n) {
    for (var i = 0; i < ATTRS.length; i++) {
      var a = n.getAttribute(ATTRS[i]);
      if (a) { var ta = tr(a); if (ta !== a) n.setAttribute(ATTRS[i], ta); }
    }
  }
  function fixText(n) { var v = n.nodeValue, t = tr(v); if (t !== v) n.nodeValue = t; }
  function fixNode(n) {
    if (!n) return;
    if (n.nodeType === 3) { fixText(n); return; }
    if (n.nodeType !== 1 || n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    fixAttrs(n);
    var w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT), c = w.nextNode();
    while (c) {
      if (c.nodeType === 3) fixText(c); else fixAttrs(c);
      c = w.nextNode();
    }
  }
  var mo = new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.type === 'characterData') fixText(m.target);
      else if (m.type === 'attributes') fixAttrs(m.target);
      else for (var k = 0; k < m.addedNodes.length; k++) fixNode(m.addedNodes[k]);
    }
  });
  function start() {
    document.title = tr(document.title);
    fixNode(document.body);
    mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})(window.Game);
