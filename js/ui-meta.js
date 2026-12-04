window.Game = window.Game || {};

// ui-meta.js — các màn ngoài trận của Index (SPEC §26.12): Skill tree, Rank, Phòng tập, Cài đặt/Hồ sơ.
// Tự tạo DOM trong #stage lúc init; dùng class .overlay/.btn có sẵn của style.css + css/meta.css. Không đổi state game:
// mọi hành động gọi handler do main truyền vào.
(function (Game) {
  'use strict';

  var root = {}, keyHandler = null;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function button(text, cls, onClick) {
    var b = el('button', 'btn ' + (cls || ''), text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  function makeOverlay(id, title) {
    var o = el('div', 'overlay meta-overlay hidden');
    o.id = id;
    var panel = el('div', 'meta-panel');
    var head = el('div', 'meta-head');
    head.appendChild(el('h2', '', title));
    var info = el('div', 'meta-info');
    head.appendChild(info);
    var body = el('div', 'meta-body');
    var foot = el('div', 'meta-foot');
    panel.appendChild(head); panel.appendChild(body); panel.appendChild(foot);
    o.appendChild(panel);
    document.getElementById('stage').appendChild(o);
    return { o: o, info: info, body: body, foot: foot };
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function init() {
    root.tree = makeOverlay('tree', 'Skill tree');
    root.rank = makeOverlay('rank', 'Bảng xếp hạng');
    root.training = makeOverlay('training', 'Phòng tập');
    root.settings = makeOverlay('settings', 'Cài đặt');
    // Esc đóng màn đang mở (main cũng xử lý Esc trong trận; ở đây chỉ khi một màn meta đang hiện).
    window.addEventListener('keydown', function (e) {
      if (e.code === 'Escape' && keyHandler) { e.preventDefault(); keyHandler(); }
    });
  }

  function show(name, onClose) {
    hide();
    root[name].o.classList.remove('hidden');
    keyHandler = onClose;
  }

  function hide() {
    Object.keys(root).forEach(function (k) { root[k].o.classList.add('hidden'); });
    keyHandler = null;
  }

  function stoneLabel(n) { return '◆ ' + n + ' linh thạch'; }

  // ---------------- Skill tree ----------------
  // data = { tree, stones }; handlers = { onBuy(nodeId), onDone() }
  function showTree(data, h) {
    var M = Game.Meta, R = root.tree, tree = data.tree || {};
    clear(R.body); clear(R.foot);
    R.info.textContent = stoneLabel(data.stones);
    var spent = 0;
    M.BRANCHES.forEach(function (b) { b.nodes.forEach(function (n) { spent += M.rankOf(tree, n.id) * M.nodeCost(n); }); });
    var cols = el('div', 'tree-cols');
    M.BRANCHES.forEach(function (b) {
      var col = el('div', 'tree-col');
      col.style.setProperty('--branch', b.color);
      col.appendChild(el('div', 'tree-branch', b.name));
      b.nodes.forEach(function (n, i) {
        var rank = M.rankOf(tree, n.id), max = M.nodeMax(n), unlocked = M.isUnlocked(tree, n.id);
        var full = rank >= max, can = M.canBuy(tree, n.id, data.stones);
        if (i > 0) col.appendChild(el('div', 'tree-link' + (unlocked ? ' on' : '')));
        var node = el('button', 'tree-node ' + n.kind + (full ? ' full' : '') + (unlocked ? '' : ' locked') + (can ? ' can' : ''));
        node.type = 'button';
        node.appendChild(el('span', 'tree-name', M.nodeLabel(n)));
        if (n.kind === 'special') node.appendChild(el('span', 'tree-desc', n.desc));
        node.appendChild(el('span', 'tree-rank', full ? (n.kind === 'special' ? 'Đã mở' : 'Tối đa ' + rank + '/' + max)
          : (unlocked ? rank + '/' + max + ' · ◆' + M.nodeCost(n) : '🔒 ' + rank + '/' + max)));
        node.disabled = !can;
        node.addEventListener('click', function () { if (can) h.onBuy(n.id); });
        col.appendChild(node);
      });
      cols.appendChild(col);
    });
    R.body.appendChild(cols);
    R.foot.appendChild(el('span', 'meta-note', 'Đã dùng ' + spent + ' / ' + M.totalCost() + ' linh thạch · nút sau mở khi nút trước đầy cấp'));
    R.foot.appendChild(button('Xong', 'btn-primary', h.onDone));
    show('tree', h.onDone);
  }

  // ---------------- Rank ----------------
  // list = [{ name, wave, kills, time, element, date }]; handlers = { onDone() }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }
  function elementName(id) {
    var w = Game.CONFIG.weapons[id];
    return w ? w.name : (id || '—');
  }

  // view (v24, tuỳ chọn) = { mode: 'world'|'local', world: [rows]|null, worldState: 'loading'|'ok'|'error'|'off' }; h.onMode(m) đổi tab
  function showRank(list, h, view) {
    var R = root.rank, V = view || { mode: 'local', worldState: 'off' }, world = V.mode === 'world' && V.worldState !== 'off';
    clear(R.body); clear(R.foot);
    R.info.textContent = world ? 'Top 10 người chơi theo wave đã qua' : 'Top 10 theo wave đã qua';
    if (V.worldState !== 'off' && h.onMode) {
      var tabs = el('div', 'rank-tabs');
      [['world', 'Thế giới'], ['local', 'Trên máy này']].forEach(function (t) {
        tabs.appendChild(button(t[1], V.mode === t[0] ? 'btn-primary' : '', function () { if (V.mode !== t[0]) h.onMode(t[0]); }));
      });
      R.body.appendChild(tabs);
    }
    var rows = world ? (V.world || []) : list;
    if (world && V.worldState === 'loading') R.body.appendChild(el('p', 'meta-empty', 'Đang tải…'));
    else if (world && V.worldState === 'error') R.body.appendChild(el('p', 'meta-empty', 'Không kết nối được bảng xếp hạng'));
    else if (!rows || !rows.length) {
      R.body.appendChild(el('p', 'meta-empty', 'Chưa có ván nào. Chơi một ván để lên bảng!'));
    } else {
      var t = el('table', 'rank-table');
      var hr = el('tr');
      ['#', 'Tên', 'Wave', 'Kill', 'Thời gian', 'Vũ khí'].forEach(function (c) { hr.appendChild(el('th', '', c)); });
      t.appendChild(hr);
      rows.forEach(function (r, i) {
        var tr = el('tr', i < 3 ? 'top' + (i + 1) : '');
        [String(i + 1), r.name || '—', String(r.wave || 0), String(r.kills || 0), fmtTime(r.time), elementName(r.weapon)]
          .forEach(function (c) { tr.appendChild(el('td', '', c)); });
        t.appendChild(tr);
      });
      R.body.appendChild(t);
    }
    R.foot.appendChild(el('span', 'meta-note', world ? 'Bảng chung — ván của bạn tự gửi khi kết thúc' : 'Bảng xếp hạng lưu trên máy này'));
    R.foot.appendChild(button('Xong', 'btn-primary', h.onDone));
    show('rank', h.onDone);
  }

  // ---------------- Phòng tập ----------------
  // data = { bosses: [{id,name,desc}], minibosses: [...], wave, selected }; handlers = { onSelect(id), onWave(w), onStart(), onDone() }
  function showTraining(data, h) {
    var R = root.training;
    clear(R.body); clear(R.foot);
    R.info.textContent = 'Không nhận xu / linh thạch / kỷ lục';
    function group(title, list) {
      var g = el('div', 'train-group');
      g.appendChild(el('div', 'tree-branch', title));
      var grid = el('div', 'train-grid');
      (list || []).forEach(function (b) {
        var c = el('button', 'train-card' + (data.selected === b.id ? ' sel' : ''));
        c.type = 'button';
        c.appendChild(el('span', 'tree-name', b.name));
        if (b.desc) c.appendChild(el('span', 'tree-desc', b.desc));
        c.addEventListener('click', function () { h.onSelect(b.id); });
        grid.appendChild(c);
      });
      g.appendChild(grid);
      return g;
    }
    R.body.appendChild(group('Boss', data.bosses));
    R.body.appendChild(group('Miniboss', data.minibosses));
    var row = el('div', 'train-wave');
    row.appendChild(el('span', 'meta-note', 'Wave'));
    row.appendChild(button('−5', 'btn-small', function () { h.onWave(data.wave - 5); }));
    row.appendChild(el('b', 'train-wave-num', String(data.wave)));
    row.appendChild(button('+5', 'btn-small', function () { h.onWave(data.wave + 5); }));
    R.body.appendChild(row);
    var start = button('Vào phòng tập', 'btn-primary', h.onStart);
    start.disabled = !data.selected;
    R.foot.appendChild(button('Quay lại', '', h.onDone));
    R.foot.appendChild(start);
    show('training', h.onDone);
  }

  // v23: gán lại phím (Game.Input keymap). rerender() vẽ lại màn Cài đặt sau khi đổi.
  function keySection(rerender) {
    var I = Game.Input, box = el('div', 'set-keys');
    if (!I || !I.getKeymap) return box;
    box.appendChild(el('div', 'tree-branch', 'Phím'));
    var grid = el('div', 'key-grid'), map = I.getKeymap();
    Object.keys(I.DEFAULT_KEYS).filter(function (act) { return act !== 'skillF'; }).forEach(function (act) {   // v26: bỏ ô kỹ năng 3
      var row = el('div', 'key-row');
      row.appendChild(el('span', 'meta-note', I.ACTION_LABELS[act] || act));
      var b = button(I.codeLabel(map[act]), 'btn-small key-btn', function () {
        b.textContent = 'Nhấn phím…'; b.classList.add('wait');
        I.captureKey(function (code) { if (code) I.setKey(act, code); rerender(); });
      });
      row.appendChild(b);
      grid.appendChild(row);
    });
    box.appendChild(grid);
    var foot = el('div', 'key-foot');
    foot.appendChild(el('span', 'meta-note', 'Mũi tên luôn di chuyển · Esc tạm dừng · trùng phím thì 2 hành động đổi chỗ'));
    foot.appendChild(button('Phím mặc định', 'btn-small', function () { I.resetKeys(); rerender(); }));
    box.appendChild(foot);
    return box;
  }

  // ---------------- Cài đặt / Hồ sơ ----------------
  // data = { name, muted, canFullscreen, focusName }; handlers = { onName(str), onMute(bool), onFullscreen(), onDone() }
  function showSettings(data, h) {
    var R = root.settings;
    clear(R.body); clear(R.foot);
    R.info.textContent = '';
    var nameRow = el('label', 'set-row');
    nameRow.appendChild(el('span', 'meta-note', 'Tên người chơi'));
    var input = el('input', 'set-name');
    input.type = 'text'; input.maxLength = 16; input.value = data.name || '';
    input.addEventListener('change', function () { h.onName(input.value); });
    input.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') input.blur(); });
    nameRow.appendChild(input);
    R.body.appendChild(nameRow);
    var soundRow = el('div', 'set-row');
    soundRow.appendChild(el('span', 'meta-note', 'Âm thanh'));
    soundRow.appendChild(button(data.muted ? 'Đang tắt' : 'Đang bật', data.muted ? '' : 'btn-primary', function () { h.onMute(!data.muted); }));
    R.body.appendChild(soundRow);
    var langRow = el('div', 'set-row');                    // v24: ngôn ngữ — đổi là tải lại trang (Game.I18n.set)
    langRow.appendChild(el('span', 'meta-note', 'Language / Ngôn ngữ'));
    var cur = (Game.I18n && Game.I18n.lang) || 'en', langBtns = el('div', 'set-lang');
    [['vi', 'Tiếng Việt'], ['en', 'English']].forEach(function (L) {
      var b = button(L[1], cur === L[0] ? 'btn-primary' : '', function () { if (L[0] !== cur && Game.I18n) { h.onName(input.value); Game.I18n.set(L[0]); } });
      b.setAttribute('translate', 'no'); langBtns.appendChild(b);
    });
    langRow.appendChild(langBtns);
    R.body.appendChild(langRow);
    if (data.canFullscreen) {
      var fsRow = el('div', 'set-row');
      fsRow.appendChild(el('span', 'meta-note', 'Màn hình'));
      fsRow.appendChild(button('Toàn màn hình', '', h.onFullscreen));
      R.body.appendChild(fsRow);
    }
    R.body.appendChild(keySection(function () { showSettings({ name: input.value, muted: data.muted, canFullscreen: data.canFullscreen }, h); }));
    R.foot.appendChild(button('Xong', 'btn-primary', function () { h.onName(input.value); h.onDone(); }));
    show('settings', function () { h.onName(input.value); h.onDone(); });
    if (data.focusName) setTimeout(function () { input.focus(); input.select(); }, 30);
  }

  Game.UIMeta = { init: init, hide: hide, showTree: showTree, showRank: showRank, showTraining: showTraining, showSettings: showSettings };
})(window.Game);
