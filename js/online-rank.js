window.Game = window.Game || {};

// online-rank.js — bảng xếp hạng chung qua Firebase Realtime Database (REST, không thư viện). Index.
//   DB_URL rỗng → tắt (chỉ còn bảng trên máy). Dữ liệu: /scores/<pushId> = {name, wave, kills, time, weapon, ts}
//   ts do máy chủ ghi ({".sv":"timestamp"}). Luật bảo mật (Firebase → Realtime Database → Rules) ở SPEC.md §31. Hiện TẮT.
//   submit(row) gửi ngầm, lỗi mạng bỏ qua. top(cb) → cb(null, list10) hoặc cb(err).
(function (Game) {
  'use strict';
  var DB_URL = '';                                   // ví dụ 'https://pastel-survivors-default-rtdb.asia-southeast1.firebasedatabase.app'
  var NAME_MAX = 16, LIMIT = 10, FETCH = 100;

  function num(v, max) { v = Math.floor(Number(v)); return Number.isFinite(v) && v > 0 ? Math.min(v, max) : 0; }
  function clean(r) {
    return {
      name: String(r.name || 'Player').replace(/[\u0000-\u001f]/g, '').trim().slice(0, NAME_MAX) || 'Player',
      wave: num(r.wave, 999), kills: num(r.kills, 1e7), time: num(r.time, 1e6),
      weapon: typeof r.weapon === 'string' ? r.weapon.slice(0, 32) : ''
    };
  }
  function sort(list) { return list.sort(function (a, b) { return (b.wave - a.wave) || (b.kills - a.kills) || (a.ts - b.ts); }); }

  function submit(row) {
    if (!DB_URL || typeof fetch !== 'function') return;
    var body = clean(row); body.ts = { '.sv': 'timestamp' };
    fetch(DB_URL + '/scores.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .catch(function () { /* ngoại tuyến: bỏ qua, bảng trên máy vẫn có */ });
  }

  function top(cb) {
    if (!DB_URL || typeof fetch !== 'function') { cb(new Error('off')); return; }
    fetch(DB_URL + '/scores.json?orderBy=' + encodeURIComponent('"wave"') + '&limitToLast=' + FETCH)
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (obj) {
        var list = Object.keys(obj || {}).map(function (k) { var c = clean(obj[k]); c.ts = Number(obj[k].ts) || 0; return c; });
        cb(null, sort(list).slice(0, LIMIT));
      })
      .catch(function (err) { cb(err); });
  }

  Game.OnlineRank = { enabled: !!DB_URL, submit: submit, top: top };
})(window.Game);
