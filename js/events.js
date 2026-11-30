window.Game = window.Game || {};

// events.js — Game.Events: pub/sub đồng bộ (SPEC.md §3.1).
(function (Game) {
  'use strict';

  var handlers = Object.create(null);   // tên → mảng listener; copy-on-write nên emit không cấp phát

  function on(name, fn) {
    handlers[name] = (handlers[name] || []).concat(fn);
    return function () { off(name, fn); };
  }

  function off(name, fn) {
    var list = handlers[name];
    if (!list) return;
    handlers[name] = list.filter(function (f) { return f !== fn; });
  }

  function emit(name, payload) {
    var list = handlers[name];
    if (!list) return;
    for (var i = 0; i < list.length; i++) {
      try { list[i](payload); }
      catch (err) { console.error('[Game.Events] listener of "' + name + '" threw', err); }
    }
  }

  Game.Events = { on: on, off: off, emit: emit };
})(window.Game);
