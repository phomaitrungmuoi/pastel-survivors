window.Game = window.Game || {};

// shapes.js — hình dạng thân nhân vật bán trong Shop (SPEC §29.4). Lưu riêng ở localStorage 'pastelSurvivors.shapes' = { owned, equipped }
// (Storage.saveProfile chỉ giữ tên nên không dùng được).
(function (Game) {
  'use strict';

  var LIST = [
    { id: 'square',   name: 'Vuông',     price: 0 },
    { id: 'circle',   name: 'Tròn',      price: 5000 },
    { id: 'triangle', name: 'Tam giác',  price: 8000 },
    { id: 'pentagon', name: 'Ngũ giác',  price: 12000 },
    { id: 'hexagon',  name: 'Lục giác',  price: 15000 }
  ];

  function byId(id) { for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i]; return null; }

  var KEY = 'pastelSurvivors.shapes', mem = null;
  function load() {
    try { var raw = window.localStorage.getItem(KEY); if (raw !== null) return JSON.parse(raw); } catch (err) { /* bị chặn: dùng bản trong phiên */ }
    return mem;
  }

  /** Đọc { owned, equipped } hợp lệ (square luôn có). */
  function read() {
    var sh = load() || {};
    var owned = Array.isArray(sh.owned) ? sh.owned.filter(function (id) { return !!byId(id); }) : [];
    if (owned.indexOf('square') < 0) owned.unshift('square');
    var equipped = byId(sh.equipped) && owned.indexOf(sh.equipped) >= 0 ? sh.equipped : 'square';
    return { owned: owned, equipped: equipped };
  }

  function write(v) {
    mem = { owned: v.owned.slice(), equipped: v.equipped };
    try { window.localStorage.setItem(KEY, JSON.stringify(mem)); } catch (err) { /* chỉ giữ trong phiên */ }
  }

  Game.Shapes = { LIST: LIST, byId: byId, read: read, write: write };
})(window.Game);
