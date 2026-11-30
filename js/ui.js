/* ui.js — DOM overlay + HUD. Không đụng canvas. Màu lấy từ Game.CONFIG.colors
 * và Game.CONFIG.zombies, đẩy vào CSS variables để đổi theme ở một chỗ. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';

  var KEY_LOCK_MS = 300;       // chống bấm nhầm ngay khi thẻ vừa hiện (đang giữ chuột bắn)
  var BANNER_MS = 2000;

  var el = {};                 // cache phần tử DOM
  var handlers = {};
  var last = {};               // giá trị HUD lần ghi trước — chỉ ghi DOM khi đổi
  var best = 0;
  var bannerTimer = 0;
  var pickCb = null;           // callback của đợt chọn nâng cấp hiện tại (null = không mở)
  var lockUntil = 0;
  var bound = false;

  var OVERLAYS = ['menu', 'loadout', 'shop', 'pause', 'levelup', 'gameover', 'slotpick', 'achievements'];

  function byId(id) { return document.getElementById(id); }
  function show(node) { if (node) node.classList.remove('hidden'); }
  function hide(node) { if (node) node.classList.add('hidden'); }
  function setText(node, key, value) {      // ghi textContent khi giá trị đổi
    if (last[key] === value) return;
    last[key] = value;
    node.textContent = value;
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtTime(sec) {
    var s = Math.max(0, Math.floor(sec));
    return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
  }
  function fmtNum(n) { return Math.floor(n || 0).toLocaleString('vi-VN'); }

  // Đẩy bảng màu từ CONFIG sang CSS variables (style.css có sẵn giá trị mặc định tương ứng)
  function applyTheme() {
    var C = Game.CONFIG && Game.CONFIG.colors, Z = Game.CONFIG && Game.CONFIG.zombies;
    if (!C || !Z) return;
    var s = document.documentElement.style;
    var St = Game.CONFIG.style || {};
    s.setProperty('--bg', C.bg);
    if (C.ink) s.setProperty('--ink', C.ink);
    if (C.inkSoft) s.setProperty('--ink-soft', C.inkSoft);
    s.setProperty('--hp', C.hpBar);
    s.setProperty('--xp', C.xpBar);
    s.setProperty('--bar-bg', C.barBg);
    s.setProperty('--edge', C.worldEdge);
    s.setProperty('--mint', C.player);
    if (C.badge) s.setProperty('--badge', C.badge);
    s.setProperty('--peach', Z.normal.color);
    s.setProperty('--butter', Z.fast.color);
    s.setProperty('--lilac', Z.tank.color);
    s.setProperty('--coral', Z.boss.color);
    if (C.fire) s.setProperty('--fire', C.fire);
    if (C.fireCore) s.setProperty('--fire-core', C.fireCore);
    if (C.fireEdge) s.setProperty('--fire-edge', C.fireEdge);
    if (St.font) s.setProperty('--font', St.font);
    if (St.outline) s.setProperty('--ol', St.outline + 'px');
  }

  // Mỗi thẻ nâng cấp một màu pastel, xoay vòng theo vị trí upgrade trong CONFIG
  function tintFor(id) {
    var C = Game.CONFIG, list = C.upgrades || [], i, idx = 0;
    for (i = 0; i < list.length; i++) if (list[i].id === id) { idx = i; break; }
    var tints = [C.zombies.normal.color, C.zombies.fast.color, C.zombies.tank.color,
                 C.colors.player, C.colors.bullet, C.colors.xp, C.zombies.boss.color];
    return tints[idx % tints.length];
  }
  function maxFor(id) {
    var list = (Game.CONFIG && Game.CONFIG.upgrades) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].max;
    return Infinity;
  }

  function hideAllOverlays() { OVERLAYS.forEach(function (id) { hide(el[id]); }); clearShopTimers(); if (el.stage) el.stage.classList.remove('menu-open'); }

  function focusFirst(node) {
    if (node && node.focus) { try { node.focus({ preventScroll: true }); } catch (e) { /* bỏ qua */ } }
  }

  // ---- chỉ báo boss trong hộp HUD trên cùng ----
  var bossChip = null, bossHint = null;
  function buildBossHud() {                // tạo bằng createElement: chip "BOSS" cạnh số wave + nhãn nhắc dưới hộp
    var row = el['hud-wave'] && el['hud-wave'].parentNode, box = row && row.parentNode;
    if (!row || !box) return;
    bossChip = mk('span', 'hud-boss hidden', 'Boss');
    row.appendChild(bossChip);
    bossHint = mk('div', 'hud-hint hidden', 'Hạ boss để qua wave');
    box.appendChild(bossHint);
  }
  function updateBossHud(state) {          // chỉ ghi DOM khi giá trị đổi
    if (!bossChip) return;
    var boss = !!state.bossAlive;
    if (boss !== last.boss) { last.boss = boss; bossChip.classList.toggle('hidden', !boss); }
    var wait = boss && state.waveTime >= ((Game.CONFIG.waves && Game.CONFIG.waves.duration) || Infinity);
    if (wait !== last.bossWait) { last.bossWait = wait; bossHint.classList.toggle('hidden', !wait); }
  }

  // ---- HUD v21: "Còn X quái" / tên boss, thanh máu boss (giáp, Twin 2 thanh), x2, chìa/linh thạch trong ván ----
  var hudLeft = null, bossBox = null, bossTracks = [], lootEl = null, lootStone = null, lootKey = null, speedBtn = null;
  function makeTrack() {
    var tr = mk('div', 'bb-track'), hp = mk('div', 'bb-fill bb-hp'), ar = mk('div', 'bb-fill bb-armor'), tx = mk('span', 'bb-text');
    tr.appendChild(hp); tr.appendChild(ar); tr.appendChild(tx);
    return { root: tr, hp: hp, armor: ar, text: tx, name: mk('span', 'bb-name'), hpK: -1, arK: -1, txt: null, nameTxt: null };
  }
  function buildExtraHud() {
    var hud = el.hud; if (!hud || hudLeft) return;
    hudLeft = mk('div', 'hud-left hidden'); hudLeft.id = 'hud-left'; hud.appendChild(hudLeft);
    bossBox = mk('div', 'hud-bossbar hidden'); bossBox.id = 'hud-boss';
    var i, t; for (i = 0; i < 2; i++) { t = makeTrack(); bossTracks.push(t); bossBox.appendChild(t.name); bossBox.appendChild(t.root); }
    bossBox.appendChild(mk('div', 'bb-extra hidden')); bossBox.appendChild(mk('div', 'bb-note hidden'));
    hud.appendChild(bossBox);
    lootEl = mk('div', 'hud-loot hidden'); lootEl.id = 'hud-loot';
    var a = mk('span', 'loot-chip'), ai = mk('span', 'loot-ic'); if (Game.Icons) ai.appendChild(Game.Icons.create('stone', 16)); lootStone = mk('b', '', '0'); a.appendChild(ai); a.appendChild(lootStone);
    var b = mk('span', 'loot-chip'), bi = mk('span', 'loot-ic'); if (Game.Icons) bi.appendChild(Game.Icons.create('key', 16)); lootKey = mk('b', '', '0'); b.appendChild(bi); b.appendChild(lootKey);
    lootEl.appendChild(a); lootEl.appendChild(b); hud.appendChild(lootEl);
    speedBtn = byId('hud-speed');
    if (!speedBtn) { speedBtn = mk('button', 'hud-speed', 'x1'); speedBtn.id = 'hud-speed'; speedBtn.type = 'button'; hud.appendChild(speedBtn); }
  }
  function setTrack(t, fHp, fAr, text, name) {
    var k = Math.round(Math.max(0, Math.min(1, fHp)) * 500), ak = fAr < 0 ? -1 : Math.round(Math.max(0, Math.min(1, fAr)) * 500);
    if (k !== t.hpK) { t.hpK = k; t.hp.style.transform = 'scaleX(' + (k / 500).toFixed(3) + ')'; }
    if (ak !== t.arK) { t.arK = ak; t.armor.classList.toggle('hidden', ak < 0); if (ak >= 0) t.armor.style.transform = 'scaleX(' + (ak / 500).toFixed(3) + ')'; }
    if (text !== t.txt) { t.txt = text; t.text.textContent = text; }
    if (name !== t.nameTxt) { t.nameTxt = name; t.name.textContent = name || ''; }
  }
  function updateExtraHud(state) {
    if (!hudLeft) return;
    var bars = state.bossBars && state.bossBars.length ? state.bossBars : (state.bossBar ? [state.bossBar] : null), i, b, t, txt, left, boss = !!bars;
    if (boss !== last.bossBar) { last.bossBar = boss; bossBox.classList.toggle('hidden', !boss); }
    if (boss) {
      for (i = 0; i < 2; i++) {
        t = bossTracks[i]; b = bars[i];
        t.root.classList.toggle('hidden', !b); t.name.classList.toggle('hidden', !b);
        if (b) setTrack(t, b.maxHp > 0 ? b.hp / b.maxHp : 0, b.maxArmor > 0 ? b.armor / b.maxArmor : -1, Math.ceil(b.hp) + (b.maxArmor > 0 ? ' + ' + Math.ceil(b.armor) : ''), b.name);
      }
      var ex = bars[0] && bars[0].extra, exEl = bossBox.querySelector('.bb-extra'), noteEl = bossBox.querySelector('.bb-note'), pil = ex && ex.pillar, ntxt = '';
      var rv = bars[0] && (bars[0].reviveIn > 0 ? bars[0].reviveIn : (bars[1] && bars[1].reviveIn > 0 ? bars[1].reviveIn : 0));
      if (rv > 0) ntxt = 'Hồi sinh sau ' + Math.ceil(rv) + 's';
      exEl.classList.toggle('hidden', !pil); if (pil) { var pk = Math.round(pil.maxHp > 0 ? pil.hp / pil.maxHp * 100 : 0); if (pk !== last.pil) { last.pil = pk; exEl.style.setProperty('--p', pk + '%'); exEl.textContent = 'Trụ máu ' + pk + '%'; } }
      if (ntxt !== last.bbNote) { last.bbNote = ntxt; noteEl.textContent = ntxt; noteEl.classList.toggle('hidden', !ntxt); }
    }
    left = boss ? (bars[0].name || 'Boss') : (state.isTraining ? 'Phòng tập' : (state.waveTarget > 0 ? 'Còn ' + Math.max(0, state.waveTarget - (state.waveKills || 0)) + ' quái' : ''));
    if (left !== last.left) { last.left = left; hudLeft.textContent = left; hudLeft.classList.toggle('hidden', !left || boss); }
    var rs = state.runStones | 0, rk = state.runKeys | 0, lk = rs + ':' + rk;
    if (lk !== last.loot) { last.loot = lk; lootStone.textContent = rs; lootKey.textContent = rk; lootEl.classList.toggle('hidden', !(rs || rk)); }
    var sp = state.speedMul || state.gameSpeed || state.speed || 1, spt = 'x' + (sp >= 1.95 ? 2 : sp >= 1.45 ? 1.5 : 1);
    if (spt !== last.speed) { last.speed = spt; speedBtn.textContent = spt; speedBtn.classList.toggle('on', sp > 1); }
  }

  // ---- thanh kỹ năng: ô vũ khí (chuột trái) + Q/E/R ----
  var relicHud = [];           // v23: 2 ô relic trong trận
  var slots = {};              // 'W' | 'Q' | 'E' | 'R' → { root, nameEl, cdEl, sweep, ...giá trị lần ghi trước }
  var SKILL_KEYS = ['Q', 'E', 'R'];

  function makeSlot(key, label, isWeapon) {
    var root = document.createElement('div');
    root.className = 'skill' + (isWeapon ? ' weapon' : '');
    var sweep = document.createElement('div'); sweep.className = 'skill-sweep';
    var keyEl = document.createElement('span'); keyEl.className = 'skill-key'; keyEl.textContent = label;
    var cdEl = document.createElement('span'); cdEl.className = 'skill-cd';
    var nameEl = document.createElement('span'); nameEl.className = 'skill-name';
    var iconEl = document.createElement('span'); iconEl.className = 'skill-icon';
    var modeEl = document.createElement('span'); modeEl.className = 'skill-mode hidden';
    root.appendChild(sweep); root.appendChild(iconEl); root.appendChild(modeEl); root.appendChild(keyEl); root.appendChild(cdEl); root.appendChild(nameEl);
    if (!isWeapon) addRing(root, key);
    root.addEventListener('animationend', function (e) {
      if (e.animationName === 'skill-shake') root.classList.remove('shake');
    });
    slots[key] = { root: root, keyEl: keyEl, nameEl: nameEl, cdEl: cdEl, sweep: sweep, iconEl: iconEl, modeEl: modeEl, mode: '', name: null, pct: -1, txt: null,
                   ready: null, act: null, firing: null, element: null, charging: false, chPct: -1 };
    return root;
  }

  // v22: vòng 4 nấc quanh ô kỹ năng (p.skillLv[key] 0..4) + nút ^ (có điểm p.skillPts) → handlers.onSkillUp(key) (hoặc Core.upgradeSkill(key))
  function addRing(root, key) {
    var ring = document.createElement('span'); ring.className = 'skill-ring';
    var up = document.createElement('button'); up.type = 'button'; up.className = 'skill-up hidden'; up.textContent = '^'; up.setAttribute('aria-label', 'Nâng cấp kỹ năng ' + key);
    // v24b: nâng cấp ngay khi nhấn (pointerdown). Trên điện thoại nút ^ nằm trong <button> nút kỹ năng nên 'click' có thể không tới ^.
    up.addEventListener('pointerdown', function (e) { e.stopPropagation(); e.preventDefault(); skillUp(key); });
    up.addEventListener('click', function (e) { e.stopPropagation(); if (e.detail === 0) skillUp(key); });   // chỉ bàn phím (Enter/Space)
    root.appendChild(ring); root.appendChild(up);
    root.dataset.lv = '0';
  }
  function skillUp(key) {
    if (handlers.onSkillUp) handlers.onSkillUp(key);
    else if (typeof Game.upgradeSkill === 'function') Game.upgradeSkill(key);
    else if (Game.Core && typeof Game.Core.upgradeSkill === 'function') Game.Core.upgradeSkill(key);
  }
  function updateRing(s, lv, canUp) {         // chỉ ghi DOM khi đổi
    if (!s || !s.root) return;
    if (lv !== s.lv) {                        // v24b: 4 cung 1/4 quanh ô sáng dần theo cấp; vừa nâng thì vòng loé
      var grew = s.lv !== undefined && lv > s.lv;
      s.lv = lv; s.root.dataset.lv = String(lv);
      var rg = s.root.querySelector('.skill-ring');
      if (rg && grew) { rg.classList.remove('pop'); void rg.offsetWidth; rg.classList.add('pop'); }
    }
    var up = s.root.querySelector('.skill-up');
    if (up && canUp !== s.canUp) { s.canUp = canUp; up.classList.toggle('hidden', !canUp); }
  }

  function buildSkills() {
    var box = el['hud-skills'];
    if (!box) return;
    box.textContent = '';
    box.appendChild(makeSlot('W', 'Chuột trái', true));
    ['Q', 'E', 'F', 'R'].forEach(function (k) { var sl = makeSlot(k, k, false); if (k === 'F') sl.classList.add('empty'); box.appendChild(sl); });   // thứ tự phím 1-2-3-4
    var pts = mk('span', 'skill-pts hidden'); pts.id = 'skill-pts'; box.appendChild(pts);
    var rh = mk('div', 'hud-relics'); [0, 1].forEach(function (i) {                          // v23: 2 ô relic trong trận
      var r = mk('div', 'relic-hud passive hidden'), ic = mk('span', 'relic-hud-ic'), kk = mk('span', 'relic-hud-key'), us = mk('span', 'relic-hud-uses'), sw = mk('span', 'skill-sweep'), cd = mk('span', 'relic-hud-cd');
      r.appendChild(sw); r.appendChild(ic); r.appendChild(kk); r.appendChild(us); r.appendChild(cd);
      r.addEventListener('animationend', function (e) { if (e.animationName === 'relic-flash') r.classList.remove('flash'); });
      relicHud[i] = { root: r, ic: ic, key: kk, uses: us, sweep: sw, cd: cd, id: null, kl: null, ut: null, ct: null, pct: -1, passive: true };
      rh.appendChild(r);
    }); box.appendChild(rh);
  }

  function onNotReady(e) {                  // rung nhẹ ô kỹ năng khi nhấn lúc đang hồi chiêu
    var s = e && slots[e.key];
    if (!s) return;
    s.root.classList.remove('shake');
    void s.root.offsetWidth;                // khởi động lại animation
    s.root.classList.add('shake');
  }

  function setSlotElement(s, element) {     // màu ô theo nguyên tố (CSS var), chỉ ghi khi đổi
    if (s.element === element) return;
    s.element = element;
    var pal = elPalette(element), st = s.root.style;
    st.setProperty('--el', pal.main); st.setProperty('--el-core', pal.core); st.setProperty('--el-edge', pal.edge);
    if (s.iconEl) putIcon(s.iconEl, element, 16);
  }
  function putIcon(host, element, size) {    // thay icon nguyên tố trong host (an toàn khi icons.js chưa nạp)
    host.textContent = '';
    if (Game.Icons) host.appendChild(Game.Icons.create(element, size));
  }

  // v22c: ô R của Bão cực quang hiện điểm tích luỹ "12.4/30" + thanh nạp; đầy → đổi màu; đang bão → đếm ngược
  function updateAurora(s, state, sk) {
    var on = !!(sk && sk.id === 'auroraStorm');
    if (!on) { if (s.aur) { s.aur.classList.add('hidden'); s.aurOn = false; s.root.classList.remove('aur'); } return; }
    if (!s.aur) { s.aur = mk('span', 'skill-aur'); s.root.appendChild(s.aur); }
    var max = (Game.CONFIG.skills.auroraStorm && Game.CONFIG.skills.auroraStorm.maxPts) || 30, pts = Math.min(max, state.auroraPts || 0), tint = state.auroraTint;
    var txt = tint && tint.t > 0 ? 'Bão ' + tint.t.toFixed(1) + 's' : pts.toFixed(1) + '/' + max, full = !tint && pts >= max - 0.05, f = Math.round(Math.min(1, pts / max) * 100);
    if (!s.aurOn) { s.aurOn = true; s.aur.classList.remove('hidden'); s.root.classList.add('aur'); }
    if (txt !== s.aurTxt) { s.aurTxt = txt; s.aur.textContent = txt; }
    if (f !== s.aurF) { s.aurF = f; s.root.style.setProperty('--aur', f + '%'); }
    if (full !== s.aurFull) { s.aurFull = full; s.root.classList.toggle('aur-full', full); }
  }

  function updateSlot(s, sk, chg) {         // chg = % tiến độ gồng (0..100) nếu ô này đang gồng, ngược lại -1
    var charging = chg >= 0;
    if (sk.name !== s.name) { s.name = sk.name; s.nameEl.textContent = sk.name || ''; }
    var cd = sk.cooldown > 0 ? sk.cooldown : 0, max = sk.cooldownMax > 0 ? sk.cooldownMax : 1;
    var pct = cd > 0 ? Math.min(100, Math.ceil(cd / max * 100)) : 0;
    if (pct !== s.pct) { s.pct = pct; s.sweep.style.setProperty('--p', (pct * 3.6) + 'deg'); }
    var txt = charging ? chg + '%' : (cd > 0 ? (cd >= 10 ? String(Math.ceil(cd)) : cd.toFixed(1)) : '');
    if (txt !== s.txt) { s.txt = txt; s.cdEl.textContent = txt; }
    if (charging !== s.charging) { s.charging = charging; s.root.classList.toggle('charging', charging); }
    if (charging && chg !== s.chPct) { s.chPct = chg; s.root.style.setProperty('--ch', (chg * 3.6) + 'deg'); }
    var ready = cd <= 0 && !charging;
    if (ready !== s.ready) { s.ready = ready; s.root.classList.toggle('ready', ready); }
    var act = sk.active > 0;
    if (act !== s.act) { s.act = act; s.root.classList.toggle('active', act); }
  }

  // ---- nút cảm ứng (v17): #tbtn-Q/E/R có icon + lớp hồi chiêu + số giây, #tbtn-fire theo vũ khí, #tbtn-mode / #tbtn-auto ----
  var tslots = {}, tEl = {}, touchReady = false, trelic = [];
  function setupTouch() {                  // DOM do index.html cấp; thử lại tới khi có (idempotent)
    if (touchReady) return true;
    var fire = byId('tbtn-fire');
    if (!fire) return false;
    ['tbtn-fire', 'tbtn-mode', 'tbtn-auto', 'tbtn-dash', 'tbtn-pause', 'touch-cancel', 'tbtn-swap', 'tbtn-speed'].forEach(function (id) { tEl[id] = byId(id); });
    ['Q', 'E', 'R', 'F', 'fire'].forEach(function (k) {
      var root = byId('tbtn-' + k);
      if (!root) return;
      var sweep = mk('div', 'skill-sweep'), iconEl = mk('span', 'skill-icon'), cdEl = mk('span', 'skill-cd'), keyEl = mk('span', 'tb-key', k === 'fire' ? '' : k);
      if (k === 'fire') keyEl.classList.add('hidden');
      root.textContent = '';
      root.appendChild(sweep); root.appendChild(iconEl); root.appendChild(cdEl); root.appendChild(keyEl);
      if (k !== 'fire') addRing(root, k);
      tslots[k] = { root: root, keyEl: keyEl, nameEl: document.createElement('span'), cdEl: cdEl, sweep: sweep, iconEl: iconEl, name: null, pct: -1, txt: null,
                    ready: null, act: null, firing: null, element: null, charging: false, chPct: -1 };
    });
    if (tEl['tbtn-mode']) tEl['tbtn-mode'].classList.add('hidden');
    [1, 2].forEach(function (n) {                 // nút relic cảm ứng: icon + số lượt + hồi chiêu
      var b = byId('tbtn-relic' + n); if (!b) return;
      b.textContent = '';
      var ic = mk('span', 'tb-relic-ic'), us = mk('span', 'tb-relic-uses'), cd = mk('span', 'tb-relic-cd'), sw = mk('div', 'skill-sweep');
      b.appendChild(sw); b.appendChild(ic); b.appendChild(us); b.appendChild(cd);
      trelic[n - 1] = { root: b, ic: ic, uses: us, cd: cd, sweep: sw, id: null, ut: null, ct: null, pct: -1 };
    });
    touchReady = true;
    return true;
  }
  function updateTouch(state) {
    if (!Game.isTouch || !setupTouch()) return;
    var p = state.player, wd = defOf(p.weaponId) || {}, f = tslots.fire;
    if (f) setSlotElement(f, wd.element || 'fire');
    var nModes = wd.modes > 1 ? wd.modes : (wd.modes && wd.modes.length > 1 ? wd.modes.length : 0), m = tEl['tbtn-mode'];
    if (m) {
      var mTxt = nModes ? 'Mode ' + ((p.weaponMode | 0) + 1) : '';
      if (mTxt !== last.tmode) { last.tmode = mTxt; m.textContent = mTxt; m.classList.toggle('hidden', !nModes); }
    }
    var am = state.autoMode | 0, at = tEl['tbtn-auto'];          // v24b: 0 tắt · 1 gần nhất · 2 boss
    if (at && am !== last.tauto) { last.tauto = am; at.classList.toggle('on', am > 0); at.classList.toggle('boss', am === 2); at.textContent = ['Auto', 'Auto\nGần', 'Auto\nBoss'][am]; }
    var sw = tEl['tbtn-swap']; if (sw && !last.swapHid) { last.swapHid = true; sw.classList.add('hidden'); sw.style.display = 'none'; }   // v22: bỏ F đổi bộ
    var sp = tEl['tbtn-speed'], spd = state.speedMul || state.gameSpeed || state.speed || 1;
    if (sp) { var spt = 'x' + (spd >= 1.95 ? 2 : spd >= 1.45 ? 1.5 : 1); if (spt !== last.tspeed) { last.tspeed = spt; sp.textContent = spt; sp.classList.toggle('on', spd > 1); } }
    if (!p.skills) return;
    var ids = state.relics || [], ri, h, rt, rid, ut, ct, pc;
    for (ri = 0; ri < 2; ri++) {                  // relic cảm ứng
      h = trelic[ri]; if (!h) continue; rt = state.relicRt && state.relicRt[ri]; rid = ids[ri] || (rt && rt.id) || null;
      if (rid !== h.id) { h.id = rid; h.ic.textContent = ''; if (rid && Game.Icons) h.ic.appendChild(Game.Icons.create('relic_' + rid, 22)); h.root.classList.toggle('empty', !rid); h.root.classList.toggle('passive', !rt); }
      ut = rt && rt.usesMax > 0 ? String(rt.uses) : ''; if (ut !== h.ut) { h.ut = ut; h.uses.textContent = ut; }
      ct = rt && rt.cd > 0 ? String(Math.ceil(rt.cd)) : ''; if (ct !== h.ct) { h.ct = ct; h.cd.textContent = ct; }
      pc = rt && rt.cd > 0 && rt.cdMax > 0 ? Math.min(100, Math.ceil(rt.cd / rt.cdMax * 100)) : 0; if (pc !== h.pct) { h.pct = pc; h.sweep.style.setProperty('--p', (pc * 3.6) + 'deg'); }
    }
    var pts = p.skillPts | 0;
    [['Q', 'skillQ'], ['E', 'skillE'], ['F', 'skillF'], ['R', 'skillR']].forEach(function (m) { var ts = tslots[m[0]]; if (ts) { var lb = keyLbl(m[1], m[0]); if (lb !== ts.kl) { ts.kl = lb; ts.keyEl.textContent = lb; } } });
    ['Q', 'E', 'R', 'F'].forEach(function (k) {
      var sk = p.skills[k], d = sk && defOf(sk.id), s = tslots[k];
      if (!s) return;
      if (!sk || !sk.id) { s.root.classList.add('empty'); updateRing(s, 0, false); return; }
      s.root.classList.remove('empty');
      setSlotElement(s, (d && d.element) || 'fire');
      var ch = p.charging, chg = (ch && ch.key === k && ch.max > 0) ? Math.round(Math.min(1, ch.t / ch.max) * 50) * 2 : -1;
      updateSlot(s, sk, chg); if (k === 'R') updateAurora(s, state, sk);
      var lv = p.skillLv ? (p.skillLv[k] | 0) : 0; updateRing(s, lv, pts > 0 && lv < 4);
    });
  }
  function keyLbl(act, fb) { return Game.Input && Game.Input.keyLabel ? Game.Input.keyLabel(act) : fb; }
  function updateRelicHud(state) {                  // icon + phím + số lượt + che hồi chiêu; bị động chỉ hiện icon
    var i, h, rt, id, kl, ut, ct, pct, ids = state.relics || [];
    for (i = 0; i < 2; i++) {
      h = relicHud[i]; if (!h) continue; rt = state.relicRt && state.relicRt[i]; id = ids[i] || (rt && rt.id) || null;
      if (id !== h.id) { h.id = id; h.root.classList.toggle('hidden', !id); h.ic.textContent = ''; if (id) h.ic.appendChild(relicIcon({ id: id })); }
      if (!id) continue;
      var passive = !rt; if (passive !== h.passive) { h.passive = passive; h.root.classList.toggle('passive', passive); }
      kl = passive ? '' : keyLbl('relic' + (i + 1), i ? 'E' : 'Q'); if (kl !== h.kl) { h.kl = kl; h.key.textContent = kl; }
      ut = rt && rt.usesMax > 0 ? String(rt.uses) : ''; if (ut !== h.ut) { h.ut = ut; h.uses.textContent = ut; h.root.classList.toggle('spent', !!rt && rt.usesMax > 0 && rt.uses <= 0); }
      pct = rt && rt.cd > 0 && rt.cdMax > 0 ? Math.min(100, Math.ceil(rt.cd / rt.cdMax * 100)) : 0; if (pct !== h.pct) { h.pct = pct; h.sweep.style.setProperty('--p', (pct * 3.6) + 'deg'); }
      ct = rt && rt.cd > 0 ? String(Math.ceil(rt.cd)) : ''; if (ct !== h.ct) { h.ct = ct; h.cd.textContent = ct; }
    }
  }
  function onRelicUsed(e) { var h = relicHud[e && e.slot]; if (h) { h.root.classList.remove('flash'); void h.root.offsetWidth; h.root.classList.add('flash'); } }
  function onRelicRevive() { relicHud.forEach(function (h) { if (h) { h.root.classList.remove('flash'); void h.root.offsetWidth; h.root.classList.add('flash'); } }); }
  function updateSkills(state) {
    var p = state.player, w = slots.W;
    if (!w) return;
    var wd = defOf(p.weaponId) || {};
    setSlotElement(w, wd.element || 'fire');
    var nModes = wd.modes > 1 ? wd.modes : (wd.modes && wd.modes.length > 1 ? wd.modes.length : 0);
    var modeTxt = nModes ? ((p.weaponMode | 0) + 1) + '/' + nModes : '';
    if (modeTxt !== w.mode) { w.mode = modeTxt; w.modeEl.textContent = modeTxt; w.modeEl.classList.toggle('hidden', !modeTxt); }
    var wName = wd.name || (Game.CONFIG.weapon && Game.CONFIG.weapon.name) || '';
    if (wName !== w.name) { w.name = wName; w.nameEl.textContent = wName; w.root.classList.add('ready'); }
    var firing = !!(state.input && state.input.firing && state.status === 'playing');
    if (firing !== w.firing) { w.firing = firing; w.root.classList.toggle('active', firing); }
    var has = !!p.skills && !Game.isTouch;                 // cảm ứng: nút Q/E/R thể hiện kỹ năng, ẩn thanh kỹ năng
    updateTouch(state);
    if (has !== last.hasSkills) { last.hasSkills = has; el['hud-skills'].classList.toggle('hidden', !has); }
    if (!has) return;
    var kls = keyLbl('skillQ', 'Q') + keyLbl('skillE', 'E') + keyLbl('skillF', 'F') + keyLbl('skillR', 'R') + keyLbl('relic1', 'Q') + keyLbl('relic2', 'E');
    if (kls !== last.kls) { last.kls = kls; [['Q', 'skillQ'], ['E', 'skillE'], ['F', 'skillF'], ['R', 'skillR']].forEach(function (m) { if (slots[m[0]]) slots[m[0]].keyEl.textContent = keyLbl(m[1], m[0]); }); relicHud.forEach(function (h) { if (h) h.kl = null; }); }
    updateRelicHud(state);
    var pts = p.skillPts | 0, pe = byId('skill-pts');
    if (pe && pts !== last.pts) { last.pts = pts; pe.textContent = '★ ' + pts; pe.classList.toggle('hidden', pts <= 0); }
    ['Q', 'E', 'R', 'F'].forEach(function (k) {
      var sk = p.skills[k], d = sk && defOf(sk.id), s = slots[k], emp = !sk || !sk.id;
      if (!s) return;
      if (emp !== s.empty) { s.empty = emp; s.root.classList.toggle('empty', emp); }
      if (emp) { updateRing(s, 0, false); return; }
      setSlotElement(s, (d && d.element) || 'fire');
      var ch = p.charging, chg = (ch && ch.key === k && ch.max > 0) ? Math.round(Math.min(1, ch.t / ch.max) * 50) * 2 : -1;
      updateSlot(s, sk, chg); if (k === 'R') updateAurora(s, state, sk);
      var lv = p.skillLv ? (p.skillLv[k] | 0) : 0; updateRing(s, lv, pts > 0 && lv < 4);
    });
  }

  // ================= màn Trang bị (loadout) =================
  var lo = null;               // bản sao loadout đang chỉnh { weapon, Q, E, R } (id)
  var loDone = null;           // onDone của lần mở hiện tại (null = đang đóng)
  var loElement = null;        // nguyên tố đang chọn ở cột trái
  var loPick = null;           // id thẻ đang chọn (bấm hoặc đang kéo)
  var loUnlocked = null;       // mảng hệ đã mở (null = mở hết)
  var SLOT_KEYS = ['weapon', 'Q', 'E', 'R'];

  function mk(tag, cls, text) {
    var n = document.createElement(tag); n.className = cls; if (text != null) n.textContent = text; return n;
  }
  var COLOR_ALIAS = { lightning: 'bolt' };   // tên khoá màu trong CONFIG.colors khác tên nguyên tố
  function mixHex(h, tr, tg, tb, t) {        // trộn màu hex về phía (tr,tg,tb); dùng để suy ra màu lõi/viền còn thiếu
    if (typeof h !== 'string' || h.charAt(0) !== '#' || h.length !== 7) return h;
    var r = parseInt(h.substr(1, 2), 16), g = parseInt(h.substr(3, 2), 16), b = parseInt(h.substr(5, 2), 16);
    return 'rgb(' + Math.round(r + (tr - r) * t) + ',' + Math.round(g + (tg - g) * t) + ',' + Math.round(b + (tb - b) * t) + ')';
  }
  function elPalette(name) {                // màu theo nguyên tố, đọc từ CONFIG (có suy ra khi thiếu lõi/viền)
    var C = Game.CONFIG, c = C.colors, e = C.elements && C.elements[name], k = COLOR_ALIAS[name] || name;
    var main = (e && e.color) || c[k] || c[name] || c.fire;
    return { main: main, core: c[k + 'Core'] || c[name + 'Core'] || mixHex(main, 255, 255, 255, 0.6),
             edge: c[k + 'Edge'] || c[name + 'Edge'] || mixHex(main, 62, 58, 85, 0.35) };
  }
  function isWeapon(id) { var w = Game.CONFIG.weapons; return !!(w && w[id]); }
  function defOf(id) { var C = Game.CONFIG; return (C.weapons && C.weapons[id]) || (C.skills && C.skills[id]) || null; }
  function canEquip(id, slot) {             // luật do Core giữ; tự tính theo CONFIG nếu Core chưa có
    if (Game.Core && typeof Game.Core.canEquip === 'function') return !!Game.Core.canEquip(id, slot);
    var d = defOf(id);
    if (!d) return false;
    if (isWeapon(id)) return slot === 'weapon';
    return slot === 'R' || (d.type !== 'R' && slot === 'E') || (d.type !== 'R' && slot === 'Q');   // ô R nhận cả Q/E/R
  }
  function isEquipped(id) { return SLOT_KEYS.some(function (k) { return lo[k] === id; }); }

  // Đeo id vào ô; kỹ năng đang ở ô khác thì đổi chỗ hai ô. Trả về true nếu hợp lệ.
  function equip(id, slot) {
    if (!lo || !canEquip(id, slot)) return false;
    var cur = lo[slot];
    if (cur === id) return true;
    if (!isWeapon(id)) {
      for (var i = 0; i < SLOT_KEYS.length; i++) {
        var k = SLOT_KEYS[i];
        if (k !== slot && lo[k] === id) {
          if (!canEquip(cur, k)) return false;
          lo[k] = cur;
          break;
        }
      }
    }
    lo[slot] = id;
    return true;
  }

  var SLOT_NAME = { weapon: 'Vũ khí', Q: 'Kỹ năng 1', E: 'Kỹ năng 2', R: 'Chiêu cuối' };
  var SLOT_ACT = { Q: 'skillQ', E: 'skillE', R: 'skillR' };
  function slotKey(slot) { return slot === 'weapon' ? 'Chuột' : (Game.Input && Game.Input.keyLabel ? Game.Input.keyLabel(SLOT_ACT[slot]) : ({ Q: '1', E: '2', R: '4' })[slot]); }
  function renderSlots() {                        // 4 ô cùng cỡ: icon + tên + huy hiệu phím; màu đầy đủ theo hệ
    var nodes = el.loadout.querySelectorAll('.loadout-slot');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i], slot = node.getAttribute('data-slot'), id = lo && lo[slot], d = id && defOf(id);
      node.textContent = '';
      node.classList.remove('ok', 'dim', 'over', 'filled', 'sel');
      node.appendChild(mk('span', 'ls-key', slotKey(slot)));
      if (d) {
        var pal = elPalette(d.element);
        node.style.setProperty('--el', pal.edge); node.style.setProperty('--el-bg', pal.main);
        node.classList.add('filled');
        var lsi = mk('span', 'ls-icon'); putIcon(lsi, (Game.Icons && Game.Icons.has(id)) ? id : d.element, 26);
        node.appendChild(lsi);
        node.appendChild(mk('span', 'ls-name', d.name));
        if (loPick === id) node.classList.add('sel');
      } else node.appendChild(mk('span', 'ls-empty', 'Trống'));
      if (loPick) node.classList.add(canEquip(loPick, slot) ? 'ok' : 'dim');
    }
  }

  function isUnlocked(name) { return !loUnlocked || loUnlocked.indexOf(name) >= 0; }
  function tierOf(name) {                  // id bậc của hệ theo CONFIG.rarity (thiếu → common)
    var R = Game.CONFIG.rarity, SE = Game.CONFIG.shopElements, id = (SE && SE[name] && SE[name].tier) || (R && R.elements && R.elements[name]) || 'common';
    return id;
  }
  function tierInfo(id) {
    var R = Game.CONFIG.rarity, t = R && R.tiers, i;
    for (i = 0; t && i < t.length; i++) if (t[i].id === id) return t[i];
    return { id: id, name: id, color: '#D8D4E6' };
  }
  function tierColor(name) { return tierInfo(tierOf(name)).color; }
  function lockIcon() {                    // ổ khoá phẳng (svg) cho hệ chưa mở
    var svg = svgNode('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' });
    svg.setAttribute('class', 'lock-icon');
    svg.appendChild(svgNode('rect', { x: 3, y: 7, width: 10, height: 7, rx: 2, fill: 'var(--panel)', stroke: 'var(--ink)', 'stroke-width': 1.5 }));
    svg.appendChild(svgNode('path', { d: 'M5.2 7V5.2A2.8 2.8 0 0 1 10.8 5.2V7', fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.5, 'stroke-linecap': 'round' }));
    return svg;
  }

  function renderElements() {
    var box = el['loadout-elements'], els = Game.CONFIG.elements || {};
    box.textContent = '';
    Object.keys(els).forEach(function (name) {
      var open = isUnlocked(name);
      var b = mk('button', 'element-btn' + (name === loElement ? ' active' : '') + (open ? '' : ' locked'));
      b.type = 'button'; b.dataset.name = name; b.setAttribute('aria-pressed', name === loElement ? 'true' : 'false');
      b.style.setProperty('--el', elPalette(name).main); b.style.setProperty('--tier', tierColor(name));
      if (!open) b.setAttribute('aria-disabled', 'true');
      var ei = mk('span', 'element-dot'); putIcon(ei, name, 20);
      b.appendChild(ei); b.appendChild(mk('span', 'element-name', els[name].name));
      if (!open) b.appendChild(lockIcon());
      b.addEventListener('click', function () {
        if (!open) return;                                        // hệ chưa mở: không chọn được
        var had = document.activeElement === b;                  // vẽ lại sẽ mất focus → trả lại cho bàn phím
        loElement = name; renderElements(); renderCards();
        if (had) { var nb = el['loadout-elements'].querySelector('[data-name="' + name + '"]'); if (nb) nb.focus(); }
      });
      box.appendChild(b);
    });
  }

  function idsOfElement(name) {             // vũ khí rồi kỹ năng Q, E, R của nguyên tố
    var C = Game.CONFIG, out = [], k;
    for (k in C.weapons) if (C.weapons[k].element === name) out.push(k);
    ['Q', 'E', 'R'].forEach(function (t) {
      for (k in C.skills) if (C.skills[k].element === name && C.skills[k].type === t) out.push(k);
    });
    return out;
  }

  function dropOn(slot, id) {
    if (id && equip(id, slot)) loPick = null;
    renderSlots(); renderCards();
  }

  function renderCards() {                        // lưới 2×2: Vũ khí, Kỹ năng 1, Kỹ năng 2, Chiêu cuối của hệ đang duyệt
    var box = el['loadout-skills'], ttl = byId('lo-detail-title'), en = (Game.CONFIG.elements || {})[loElement];
    if (ttl) ttl.textContent = 'Chi tiết: ' + (en ? en.name : '');
    box.textContent = '';
    idsOfElement(loElement).forEach(function (id) {
      var d = defOf(id), pal = elPalette(d.element), weapon = isWeapon(id), eq = isEquipped(id), slot = weapon ? 'weapon' : d.type;
      var card = mk('div', 'lcard' + (loPick === id ? ' selected' : '') + (eq ? ' equipped' : ''));
      card.draggable = true; card.tabIndex = 0; card.setAttribute('role', 'button'); card.dataset.id = id;
      card.setAttribute('aria-pressed', loPick === id ? 'true' : 'false');
      card.style.setProperty('--el', pal.edge); card.style.setProperty('--el-bg', pal.core); card.style.setProperty('--el-main', pal.main);
      var head = mk('span', 'lc-head');
      head.appendChild(mk('span', 'lc-key', SLOT_NAME[slot] || slot));
      var lci = mk('span', 'lc-icon'); putIcon(lci, (Game.Icons && Game.Icons.has(id)) ? id : d.element, 22); head.appendChild(lci);
      card.appendChild(head);
      card.appendChild(mk('span', 'lc-name', d.name));
      card.appendChild(mk('span', 'lc-desc', d.desc));
      if (d.tags && d.tags.length) { var tg = mk('span', 'lc-tags'); d.tags.forEach(function (t0) { tg.appendChild(mk('span', 'tag-chip', '#' + String(t0).replace(/\s+/g, ''))); }); card.appendChild(tg); }
      var foot = mk('span', 'lc-foot'); foot.appendChild(mk('span', 'lc-meta', weapon ? 'Giữ chuột' : 'Hồi ' + d.cooldown + 's'));
      if (eq) foot.appendChild(mk('span', 'lc-on', 'Đang mang'));
      else { var wb = mk('button', 'btn lc-btn', 'Mang'); wb.type = 'button'; wb.addEventListener('click', function (e) { e.stopPropagation(); if (equip(id, slot)) { loPick = null; renderSlots(); renderCards(); } }); foot.appendChild(wb); }
      card.appendChild(foot);
      function toggle() {
        var had = document.activeElement === card;
        loPick = loPick === id ? null : id; renderCards(); renderSlots();
        if (had) { var nc = el['loadout-skills'].querySelector('[data-id="' + id + '"]'); if (nc) nc.focus(); }
      }
      card.addEventListener('click', toggle);
      card.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      card.addEventListener('dragstart', function (e) {       // không dựng lại thẻ lúc bắt đầu kéo, kẻo huỷ thao tác kéo
        loPick = id; e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move';
        card.classList.add('selected'); renderSlots();
      });
      card.addEventListener('dragend', function () { loPick = null; renderSlots(); renderCards(); });
      box.appendChild(card);
    });
  }

  function bindLoadout() {                  // gắn sự kiện cho các ô có sẵn trong DOM (một lần)
    Array.prototype.forEach.call(el.loadout.querySelectorAll('.loadout-slot'), function (node) {
      var slot = node.getAttribute('data-slot');
      node.tabIndex = 0;
      node.addEventListener('click', function () { dropOn(slot, loPick); });
      node.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dropOn(slot, loPick); }
      });
      node.addEventListener('dragover', function (e) {
        if (loPick && canEquip(loPick, slot)) { e.preventDefault(); node.classList.add('over'); }
      });
      node.addEventListener('dragleave', function () { node.classList.remove('over'); });
      node.addEventListener('drop', function (e) {
        e.preventDefault(); node.classList.remove('over');
        dropOn(slot, e.dataTransfer.getData('text/plain') || loPick);
      });
    });
  }

  function finishLoadout() {                // Xong / Esc → onDone(bản sao mới), đúng một lần
    if (!loDone) return;
    var cb = loDone, res = { weapon: lo.weapon, Q: lo.Q, E: lo.E, R: lo.R };
    loDone = null; lo = null; loPick = null;
    cb(res);
  }

  function buildLoadoutLayout() {                 // dựng một lần: tiêu đề, nhãn ô, cột Chi tiết, thanh tab cho màn thấp
    var lv = el.loadout, panel = lv.querySelector('.loadout-panel'), slots = byId('loadout-slots'), lib = lv.querySelector('.loadout-library'), skills = el['loadout-skills'];
    if (!panel || !slots || !lib || lv.dataset.built) return;
    lv.dataset.built = '1';
    var title = mk('span', 'lo-title', 'Đang mang'); panel.insertBefore(title, slots);
    Array.prototype.forEach.call(slots.querySelectorAll('.loadout-group'), function (g) {
      var sl = g.querySelector('.loadout-slot'), lb = g.querySelector('.loadout-label'); if (sl && lb) lb.textContent = SLOT_NAME[sl.getAttribute('data-slot')] || lb.textContent;
    });
    var detail = mk('div', 'lo-col-detail'); detail.appendChild(mk('span', 'loadout-label', 'Chi tiết')); detail.lastChild.id = 'lo-detail-title';
    lib.insertBefore(detail, skills); detail.appendChild(skills);
    var elcol = lib.querySelector('.loadout-elements-col'); if (elcol) elcol.classList.add('lo-col-el');
    var tabs = mk('div', 'lo-tabs'); lib.dataset.tab = 'detail';
    [['el', 'Nguyên tố'], ['detail', 'Chi tiết'], ['relic', 'Relic']].forEach(function (t) {
      var b = mk('button', 'btn lo-tab' + (t[0] === 'detail' ? ' active' : ''), t[1]); b.type = 'button'; b.dataset.tab = t[0];
      b.addEventListener('click', function () { lib.dataset.tab = t[0]; Array.prototype.forEach.call(tabs.children, function (x) { x.classList.toggle('active', x === b); }); });
      tabs.appendChild(b);
    });
    panel.insertBefore(tabs, lib);
  }
  function showLoadout(loadout, onDone, unlocked, extra) {
    buildLoadoutLayout();
    pickCb = null;
    loRelics = extra && extra.relics || null; loRelicH = extra || null;
    if (!byId('loadout-relic-slots')) { var rs = mk('div', 'loadout-relic-slots hidden'); rs.id = 'loadout-relic-slots'; var sl0 = byId('loadout-slots'); if (sl0) { sl0.appendChild(mk('span', 'lo-divider')); sl0.appendChild(rs); } }
    if (!byId('loadout-relics')) { var rp = mk('div', 'loadout-relics hidden'); rp.id = 'loadout-relics'; var lib = el.loadout.querySelector('.loadout-library'); if (lib) lib.appendChild(rp); }
    loRelicSel = null;
    renderRelicPane();
    loUnlocked = Array.isArray(unlocked) ? unlocked : null;
    hideAllOverlays(); hide(el.hud); hide(el.banner);
    lo = { weapon: loadout.weapon, Q: loadout.Q, E: loadout.E, R: loadout.R };
    loDone = onDone; loPick = null;
    var wd = defOf(lo.weapon);
    var names = Object.keys(Game.CONFIG.elements || {});
    loElement = (wd && wd.element && isUnlocked(wd.element)) ? wd.element : (names.filter(isUnlocked)[0] || names[0]);
    renderElements(); renderCards(); renderSlots();
    show(el.loadout); focusFirst(el['btn-loadout-done']); el.loadout.scrollTop = 0;
  }

  // ================= Shop (đổi màu nhân vật) =================
  var shopH = null;            // handlers của lần mở hiện tại (null = đang đóng)
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svgNode(tag, attrs) {
    var n = document.createElementNS(SVGNS, tag), k;
    for (k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  var SHAPE_NAME = { square: 'Vuông', circle: 'Tròn', triangle: 'Tam giác', pentagon: 'Ngũ giác', hexagon: 'Lục giác' };
  function shapeSides(sh) { return sh === 'triangle' ? 3 : sh === 'pentagon' ? 5 : sh === 'hexagon' ? 6 : 0; }
  function shapePath(sh, cx, cy, h) {              // đường bao thân theo hình dạng (chuỗi path SVG) — dùng cho xem trước ở Shop
    var n = shapeSides(sh), R, k, a, d = '';
    if (!n) return null;
    R = h * (n === 3 ? 1.3 : 1.14);
    for (k = 0; k < n; k++) { a = -Math.PI / 2 + k * 2 * Math.PI / n; d += (k ? 'L' : 'M') + (cx + Math.cos(a) * R).toFixed(1) + ' ' + (cy + Math.sin(a) * R).toFixed(1); }
    return d + 'Z';
  }
  function playerPreview(skin, shape) {         // người chơi thu nhỏ: thân vuông 8 tam giác, mắt, nòng — đúng màu skin
    var ink = skin.stroke || (Game.CONFIG.colors && Game.CONFIG.colors.ink) || '#3E3A55';
    var fill = skin.color || Game.CONFIG.colors.player;
    var svg = svgNode('svg', { viewBox: '0 0 56 44', width: 56, height: 44, 'aria-hidden': 'true' });
    svg.setAttribute('class', 'skin-preview');
    svg.appendChild(svgNode('rect', { x: 36, y: 19, width: 14, height: 6, rx: 2, fill: fill, stroke: ink, 'stroke-width': 2 }));
    var sp = shapePath(shape, 22, 22, 16);
    if (shape === 'circle') svg.appendChild(svgNode('circle', { cx: 22, cy: 22, r: 17.5, fill: fill, stroke: ink, 'stroke-width': 2.4 }));
    else if (sp) svg.appendChild(svgNode('path', { d: sp, fill: fill, stroke: ink, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
    else {
      svg.appendChild(svgNode('rect', { x: 5, y: 5, width: 34, height: 34, rx: 3, fill: fill, stroke: ink, 'stroke-width': 2.4, 'stroke-linejoin': 'round' }));
      svg.appendChild(svgNode('path', { d: 'M22 22L5 5M22 22L39 5M22 22L39 39M22 22L5 39M22 22V5M22 22H39M22 22V39M22 22H5', stroke: ink, 'stroke-opacity': 0.3, 'stroke-width': 1.2, fill: 'none' }));
    }
    svg.appendChild(svgNode('circle', { cx: 31, cy: 15, r: 2.5, fill: ink }));
    svg.appendChild(svgNode('circle', { cx: 31, cy: 29, r: 2.5, fill: ink }));
    return svg;
  }
  var shopData = null, shopTimers = [];
  function clearShopTimers() { while (shopTimers.length) clearTimeout(shopTimers.pop()); }
  function later(fn, ms) { shopTimers.push(setTimeout(fn, ms)); }

  function skinCard(skin, data) {
    var owned = data.owned || [], has = owned.indexOf(skin.id) >= 0, using = data.equipped === skin.id;
    var card = mk('div', 'shop-card' + (using ? ' using' : '') + (has ? ' owned' : ''));
    var pv = mk('span', 'shop-preview'); pv.appendChild(playerPreview(skin));
    card.appendChild(pv); card.appendChild(mk('span', 'shop-name', skin.name));
    if (using) { card.appendChild(mk('span', 'shop-state', 'Đang dùng')); return card; }
    var can = has || data.coins >= skin.price;
    var b = mk('button', 'btn shop-btn' + (can ? '' : ' dim'), has ? 'Dùng' : 'Mua · ' + fmtNum(skin.price) + ' xu');
    b.type = 'button'; b.dataset.id = skin.id;
    if (!can) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', function () { var h = shopH; if (!h) return; var fn = has ? h.onEquip : h.onBuy; if (fn) fn(skin.id); });
    card.appendChild(b);
    return card;
  }

  function shapeCard(it, S, data) {                // Shop → tab Hình dạng
    var has = (S.owned || []).indexOf(it.id) >= 0, using = S.equipped === it.id, card = mk('div', 'shop-card' + (using ? ' using' : '') + (has ? ' owned' : ''));
    var skin = null, sk = data.skins || [], i; for (i = 0; i < sk.length; i++) if (sk[i].id === data.equipped) skin = sk[i];
    var pv = mk('span', 'shop-preview'); pv.appendChild(playerPreview(skin || { color: Game.CONFIG.colors.player }, it.id)); card.appendChild(pv);
    card.appendChild(mk('span', 'shop-name', it.name || SHAPE_NAME[it.id] || it.id));
    if (using) { card.appendChild(mk('span', 'shop-state', 'Đang dùng')); return card; }
    var can = has || data.coins >= (it.price || 0), b = mk('button', 'btn shop-btn' + (can ? '' : ' dim'), has ? 'Dùng' : 'Mua · ' + fmtNum(it.price) + ' xu');
    b.type = 'button'; b.dataset.id = it.id; if (!can) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', function () { var h = shopH; if (!h) return; var fn = has ? h.onEquipShape : h.onBuyShape; if (fn) fn(it.id); });
    card.appendChild(b); return card;
  }
  var SLOT_LABEL = { head: 'Đầu', face: 'Mặt', back: 'Lưng', body: 'Thân' };      // 4 ô phụ kiện
  function accCard(acc, A, coins) {
    var has = (A.owned || []).indexOf(acc.id) >= 0, on = A.equipped && A.equipped[acc.slot] === acc.id;
    var card = mk('div', 'shop-card' + (on ? ' using' : '') + (has ? ' owned' : ''));
    var pv = mk('span', 'shop-preview'), cv = document.createElement('canvas'); cv.width = 112; cv.height = 88; cv.className = 'acc-preview';
    pv.appendChild(cv); card.appendChild(pv);
    try { if (Game.RenderAccessories && Game.RenderAccessories.preview) Game.RenderAccessories.preview(cv.getContext('2d'), acc.id); } catch (e) { /* hình xem trước lỗi thì để trống */ }
    card.appendChild(mk('span', 'shop-name', acc.name));
    card.appendChild(mk('span', 'shop-slot', SLOT_LABEL[acc.slot] || acc.slot));
    var can = has || coins >= acc.price;
    var b = mk('button', 'btn shop-btn' + (can ? '' : ' dim'), on ? 'Tháo' : (has ? 'Đeo' : 'Mua · ' + fmtNum(acc.price) + ' xu'));
    b.type = 'button'; b.dataset.id = acc.id;
    if (!can) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', function () { var h = shopH; if (!h) return; var fn = has ? h.onEquipAcc : h.onBuyAcc; if (fn) fn(acc.id); });
    card.appendChild(b);
    return card;
  }

  // ---- Gacha: máy gacha-pon, viên nang mở loé màu bậc, x10 dạng lưới ----
  function gachaMachine() {
    var svg = svgNode('svg', { viewBox: '0 0 120 150', width: 120, height: 150, 'aria-hidden': 'true' });
    svg.setAttribute('class', 'gacha-machine');
    svg.appendChild(svgNode('rect', { x: 14, y: 70, width: 92, height: 68, rx: 8, fill: 'var(--peach)', stroke: 'var(--ink)', 'stroke-width': 2.4 }));
    svg.appendChild(svgNode('circle', { cx: 60, cy: 42, r: 38, fill: 'rgba(248,247,252,.7)', stroke: 'var(--ink)', 'stroke-width': 2.4 }));
    var cols = ['#9EDCB0', '#8EC9F0', '#F6C76B', '#C9A3F0', '#D8D4E6', '#F5B8D0'], i;
    for (i = 0; i < 6; i++) svg.appendChild(svgNode('circle', { cx: 40 + (i % 3) * 20, cy: 34 + ((i / 3) | 0) * 18, r: 8.5, fill: cols[i], stroke: 'var(--ink)', 'stroke-width': 1.5 }));
    svg.appendChild(svgNode('circle', { cx: 60, cy: 100, r: 14, fill: 'var(--panel)', stroke: 'var(--ink)', 'stroke-width': 2.2 }));
    svg.appendChild(svgNode('path', { d: 'M60 90V100L67 104', fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.4, 'stroke-linecap': 'round' }));
    svg.appendChild(svgNode('rect', { x: 38, y: 118, width: 44, height: 16, rx: 5, fill: 'var(--surface)', stroke: 'var(--ink)', 'stroke-width': 2 }));
    return svg;
  }

  function dupRefundOf(tier) { var d = Game.CONFIG.rarity && Game.CONFIG.rarity.dupRefund; return typeof d === 'number' ? d : (d && d[tier]) || 0; }
  function capsule(res, instant) {          // một viên nang: lắc → mở loé màu bậc → hiện icon + tên + MỚI/Trùng
    var info = tierInfo(res.tier), box = mk('div', 'capsule' + (res.tier === 'legend' ? ' legend' : '')), name = (Game.CONFIG.elements && Game.CONFIG.elements[res.element] && Game.CONFIG.elements[res.element].name) || res.element;
    box.style.setProperty('--tier', info.color);
    var shell = mk('div', 'cap-shell'); shell.appendChild(mk('span', 'cap-top')); shell.appendChild(mk('span', 'cap-bot'));
    var flash = mk('div', 'cap-flash'), face = mk('div', 'cap-face');
    var ic = mk('span', 'cap-icon'); putIcon(ic, res.element, 34);
    face.appendChild(ic); face.appendChild(mk('span', 'cap-name', name)); face.appendChild(mk('span', 'cap-tier', info.name));
    face.appendChild(mk('span', 'cap-new' + (res.isNew ? ' is-new' : ''), res.isNew ? 'MỚI!' : 'Trùng · +' + fmtNum(res.refund != null ? res.refund : dupRefundOf(res.tier)) + ' xu'));
    box.appendChild(shell); box.appendChild(flash); box.appendChild(face);
    box.reveal = function () { box.classList.add('shake'); };
    box.open = function () { box.classList.remove('shake'); box.classList.add('open'); };
    if (instant) box.classList.add('open');
    return box;
  }


  // ---- v22: Shop nguyên tố / Relic + bảng hệ theo độ hiếm (Gacha) ----
  // data.elements = { list:[{id,name,tier,price,stones}], owned:[id] }  → h.onBuyElement(id)
  // data.relics   = { list:[{id,name,desc,price,stones,active,sellable}], owned:[id], equipped:[id|null,id|null], stones } → h.onBuyRelic/onEquipRelic/onUnequipRelic(id)
  var TIER_PRICE = { rare: [5000, 3], epic: [10000, 5], legend: [45000, 10], legendary: [45000, 10] };
  function priceTag(price, stones) { return fmtNum(price) + ' xu' + (stones ? ' + ' + stones + ' ◆' : ''); }
  function elementCard(it, E, data) {
    var has = (E.owned || []).indexOf(it.id) >= 0, tp = TIER_PRICE[it.tier || tierOf(it.id)] || [0, 0], sp = Game.CONFIG.shopPrice && Game.CONFIG.shopPrice[it.tier || tierOf(it.id)]; if (sp) tp = [sp.coins, sp.stones];
    var price = it.price != null ? it.price : tp[0], stones = it.stones != null ? it.stones : tp[1];
    var card = mk('div', 'shop-card shop-el' + (has ? ' owned' : ''));
    card.style.setProperty('--tier', tierColor(it.id)); card.style.setProperty('--el', elPalette(it.id).main);
    var pv = mk('span', 'shop-preview el-prev'); putIcon(pv, it.id, 40); card.appendChild(pv);
    card.appendChild(mk('span', 'shop-name', it.name || ((Game.CONFIG.elements[it.id] || {}).name) || it.id));
    card.appendChild(mk('span', 'shop-slot tier-tag', tierInfo(it.tier || tierOf(it.id)).name));
    if (has) { card.appendChild(mk('span', 'shop-state', 'Đã sở hữu')); return card; }
    var can = data.coins >= price && (data.stones == null || data.stones >= stones);
    var b = mk('button', 'btn shop-btn' + (can ? '' : ' dim'), 'Mua · ' + priceTag(price, stones));
    b.type = 'button'; b.dataset.id = it.id; if (!can) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', function () { var h = shopH; if (h && h.onBuyElement) h.onBuyElement(it.id); });
    card.appendChild(b); return card;
  }
  function relicIcon(r) {                          // mỗi relic một icon riêng (Game.Icons 'relic_<id>')
    var host = mk('span', 'shop-preview relic-prev');
    if (Game.Icons) host.appendChild(Game.Icons.create('relic_' + r.id, 34));
    return host;
  }
  function relicCard(r, R, data) {                 // Shop: chỉ MUA; mang/tháo ở màn Trang bị
    var has = (R.owned || []).indexOf(r.id) >= 0;
    var card = mk('div', 'shop-card shop-relic' + (has ? ' owned' : ''));
    card.appendChild(relicIcon(r)); card.appendChild(mk('span', 'shop-name', r.name));
    card.appendChild(mk('span', 'relic-desc', r.desc || ''));
    if (r.active) card.appendChild(mk('span', 'shop-slot', 'Chủ động · bấm phím 1/2'));
    if (has) { card.appendChild(mk('span', 'shop-state', 'Đã sở hữu')); return card; }
    if (r.sellable === false) { card.appendChild(mk('span', 'shop-state', 'Rơi từ boss')); return card; }
    var stones = r.stones != null ? r.stones : Math.floor((r.price || 0) / 1000);
    var can = data.coins >= r.price && (R.stones == null || R.stones >= stones);
    var b = mk('button', 'btn shop-btn' + (can ? '' : ' dim'), 'Mua · ' + priceTag(r.price, stones));
    b.type = 'button'; b.dataset.id = r.id; if (!can) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', function () { var h = shopH; if (h && h.onBuyRelic) h.onBuyRelic(r.id); });
    card.appendChild(b); return card;
  }
  // ---- Màn Trang bị (v23): 2 ô relic nhỏ ở hàng trên (+ ô R phụ cho Thuốc siêu cấp), cột phải = thông tin relic + danh sách relic đã có ----
  var loRelics = null, loRelicH = null, loRelicSel = null;
  function relicById(R, id) { var l = R.list || [], i; for (i = 0; i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function relicAct(fn, a, b) {
    var nr = loRelicH && loRelicH[fn] ? loRelicH[fn](a, b) : null;
    if (nr && typeof nr === 'object') loRelics = nr;
    renderRelicPane();
  }
  function ultChoices() {                          // chiêu R của các hệ đã mở, khác R chính đang trang bị (ưu tiên danh sách do main cấp: relics.ultChoices)
    if (loRelics && loRelics.ultChoices) return loRelics.ultChoices.map(function (c) { return c.id; }).filter(function (id) { return !lo || lo.R !== id; });
    var S = Game.CONFIG.skills || {}, out = [];
    Object.keys(S).forEach(function (id) { var d = S[id]; if (d && d.type === 'R' && isUnlocked(d.element) && (!lo || lo.R !== id)) out.push(id); });
    return out;
  }
  function relicMini(r, key, extraCls) {
    var b = mk('button', 'relic-mini' + (r ? ' on' : '') + (extraCls ? ' ' + extraCls : '')); b.type = 'button';
    if (r) b.appendChild(relicIcon(r)); else b.appendChild(mk('span', 'relic-empty', '+'));
    b.appendChild(mk('span', 'relic-key', key)); return b;
  }
  function renderRelicPane() {
    var top = byId('loadout-relic-slots'), col = byId('loadout-relics');
    if (top) top.textContent = '';
    if (col) col.textContent = '';
    if (!loRelics || !loRelicH) { if (top) top.classList.add('hidden'); if (col) col.classList.add('hidden'); return; }
    if (top) top.classList.remove('hidden'); if (col) col.classList.remove('hidden');
    var R = loRelics, eq = R.equipped || [], i, ult = R.ult || [];
    var kl = function (act, fb) { return Game.Input && Game.Input.keyLabel ? Game.Input.keyLabel(act) : fb; };
    if (top) {
      for (i = 0; i < 2; i++) {
        (function (idx) {
          var id = eq[idx], r = id && relicById(R, id), g = mk('div', 'loadout-group relic-group');
          g.appendChild(mk('span', 'loadout-label', 'Relic ' + (idx + 1)));
          var b = relicMini(r, kl('relic' + (idx + 1), String(idx + 1)));
          b.title = r ? r.name + ' — bấm để xem' : 'Chưa mang relic'; b.addEventListener('click', function () { if (r) { loRelicSel = r.id; renderRelicPane(); } });
          g.appendChild(b);
          top.appendChild(g);
          if (id === 'vip') {                            // Thuốc siêu cấp: ô R phụ (nhóm riêng, cùng chiều cao)
            var uid = ult[idx], ud = uid && defOf(uid), ug = mk('div', 'loadout-group relic-group'), ub = mk('button', 'relic-mini ult' + (ud ? ' on' : '')); ub.type = 'button';
            ug.appendChild(mk('span', 'loadout-label', 'R phụ'));
            if (ud) putIcon(ub, (Game.Icons && Game.Icons.has(uid)) ? uid : ud.element, 26); else ub.appendChild(mk('span', 'relic-empty', '+'));
            ub.appendChild(mk('span', 'relic-key', slotKey('R'))); ub.title = ud ? ud.name + ' — R phụ' : 'Chọn chiêu R phụ';
            ub.addEventListener('click', function () { loRelicSel = 'vip'; renderRelicPane(); });
            ug.appendChild(ub); top.appendChild(ug);
          }
          return;
        })(i);
      }
    }
    if (!col) return;
    col.appendChild(mk('span', 'loadout-label', 'Relic'));
    var sel = loRelicSel && relicById(R, loRelicSel), info = mk('div', 'relic-info');
    if (sel) {
      var on = eq.indexOf(sel.id) >= 0, owned = (R.owned || []).indexOf(sel.id) >= 0;
      info.appendChild(relicIcon(sel)); info.appendChild(mk('span', 'relic-info-name', sel.name)); info.appendChild(mk('span', 'relic-desc', sel.desc || ''));
      if (sel.active) info.appendChild(mk('span', 'shop-slot', 'Chủ động · phím ' + kl('relic1', 'Q') + ' / ' + kl('relic2', 'E')));
      if (owned) { var ab = mk('button', 'btn shop-btn', on ? 'Tháo' : 'Mang'); ab.type = 'button'; ab.addEventListener('click', function () { relicAct(on ? 'onUnequipRelic' : 'onEquipRelic', sel.id); }); info.appendChild(ab); }
      if (sel.id === 'vip' && on) {                      // chọn chiêu R phụ cho ô relic đang giữ vip
        var vi = eq.indexOf('vip'), box = mk('div', 'ult-pick'); box.appendChild(mk('span', 'odds-note', 'Chiêu R phụ'));
        var none = mk('button', 'relic-chip' + (!ult[vi] ? ' on' : '')); none.type = 'button'; none.appendChild(mk('span', 'relic-chip-name', 'Không')); none.addEventListener('click', function () { relicAct('onSetUlt', vi, null); }); box.appendChild(none);
        ultChoices().forEach(function (sid) {
          var sd = defOf(sid), c = mk('button', 'relic-chip' + (ult[vi] === sid ? ' on' : '')); c.type = 'button'; c.title = sd.desc || '';
          var ci = mk('span', 'shop-preview'); putIcon(ci, (Game.Icons && Game.Icons.has(sid)) ? sid : sd.element, 18); c.appendChild(ci); c.appendChild(mk('span', 'relic-chip-name', sd.name));
          c.addEventListener('click', function () { relicAct('onSetUlt', vi, sid); }); box.appendChild(c);
        });
        info.appendChild(box);
      }
    } else info.appendChild(mk('span', 'odds-note', 'Chọn một relic bên dưới để xem'));
    col.appendChild(info);
    var list = mk('div', 'relic-owned'), n = 0;
    (R.list || []).forEach(function (r) {
      if ((R.owned || []).indexOf(r.id) < 0) return; n++;
      var on2 = eq.indexOf(r.id) >= 0, c = mk('button', 'relic-cell' + (on2 ? ' on' : '') + (loRelicSel === r.id ? ' sel' : '')); c.type = 'button'; c.title = r.name + (r.desc ? ' — ' + r.desc : '');
      c.appendChild(relicIcon(r)); c.appendChild(mk('span', 'relic-cell-name', String(r.name).replace(/^Vương miện /, 'VM ').slice(0, 14))); if (on2) c.appendChild(mk('span', 'relic-cell-on', '✓'));
      c.addEventListener('click', function () { loRelicSel = r.id; renderRelicPane(); });
      c.addEventListener('dblclick', function () { relicAct(on2 ? 'onUnequipRelic' : 'onEquipRelic', r.id); });
      list.appendChild(c);
    });
    if (!n) list.appendChild(mk('span', 'odds-note', 'Chưa có relic — mua ở Shop → Relic'));
    col.appendChild(list);
  }
  // v24: 1 bảng gộp Tỉ lệ + Hoàn khi trùng + Hệ trong Gacha (bậc cao ở trên)
  function gachaTable(tiers) {
    var C = Game.CONFIG, els = C.elements || {}, SE = C.shopElements || {};
    var box = mk('div', 'gacha-table');
    var head = mk('div', 'gt-row gt-head');
    ['Bậc', 'Tỉ lệ', 'Hoàn', 'Hệ'].forEach(function (h) { head.appendChild(mk('span', '', h)); });
    box.appendChild(head);
    tiers.forEach(function (t) {                     // tiers đã xếp Huyền thoại → Thường
      var row = mk('div', 'gt-row'); row.style.setProperty('--tier', t.color);
      var name = mk('span', 'gt-tier'); name.appendChild(mk('span', 'odds-dot')); name.appendChild(document.createTextNode(t.name)); row.appendChild(name);
      row.appendChild(mk('span', 'gt-pct', t.chance ? (t.chance * 100 < 1 ? (t.chance * 100).toFixed(2) : (t.chance * 100).toFixed(1).replace(/\.0$/, '')) + '%' : 'Còn lại'));
      row.appendChild(mk('span', 'gt-back', '+' + fmtNum(dupRefundOf(t.id)) + ' xu'));
      var list = mk('span', 'gt-list');
      Object.keys(els).filter(function (n) { return !SE[n] && tierOf(n) === t.id; }).forEach(function (n) {
        var c = mk('span', 'gt-chip'); c.style.setProperty('--el', elPalette(n).main); putIcon(c, n, 14); c.title = els[n].name; list.appendChild(c);
      });
      row.appendChild(list); box.appendChild(row);
    });
    box.appendChild(mk('span', 'odds-note', 'Hệ bán trong Shop không có trong Gacha'));
    return box;
  }

  function renderGacha(data) {
    var G = data.gacha || {}, box = el['shop-items'], price = G.price || 60, tiers = (G.rarity && G.rarity.tiers) || (Game.CONFIG.rarity && Game.CONFIG.rarity.tiers) || [];
    var wrap = mk('div', 'gacha');
    var left = mk('div', 'gacha-left'); left.appendChild(gachaMachine());
    var btns = mk('div', 'gacha-btns');
    [1, 10].forEach(function (n) {
      var can = data.coins >= price * n;
      var b = mk('button', 'btn shop-btn gacha-btn' + (can ? '' : ' dim'), 'Quay ' + n + ' (' + fmtNum(price * n) + ')');
      b.type = 'button'; b.dataset.id = 'pull' + n;
      if (!can) b.setAttribute('aria-disabled', 'true');
      b.addEventListener('click', function () { var h = shopH; if (h && h.onPull) h.onPull(n); });
      btns.appendChild(b);
    });
    if (G.keys !== undefined) {                                  // chìa khoá gacha (boss rơi): 1 chìa = 1 lượt x1 miễn phí
      var kn = G.keys | 0, kb = mk('button', 'btn shop-btn gacha-btn gacha-key' + (kn > 0 ? '' : ' dim'), 'Dùng chìa (' + kn + ')');
      kb.type = 'button'; kb.dataset.id = 'pullKey'; if (kn <= 0) kb.setAttribute('aria-disabled', 'true');
      var kic = mk('span', 'key-ic'); if (Game.Icons) kic.appendChild(Game.Icons.create('key', 16)); kb.insertBefore(kic, kb.firstChild);
      kb.addEventListener('click', function () { var h = shopH; if (h && h.onPullKey) h.onPullKey(); });
      btns.appendChild(kb);
    }
    left.appendChild(btns);
    var right = mk('div', 'gacha-stage');
    var res = G.results;
    if (res && res.length) {
      left.classList.add('rolling');
      var grid = mk('div', 'gacha-grid' + (res.length > 1 ? ' multi' : '')), caps = [], done = false;
      res.forEach(function (r) { var c = capsule(r, false); caps.push(c); grid.appendChild(c); });
      function skip() { if (done) return; done = true; clearShopTimers(); caps.forEach(function (c) { c.open(); }); }
      grid.addEventListener('click', skip);
      right.appendChild(grid);
      var nNew = res.filter(function (r) { return r.isNew; }).length;
      var back = res.reduce(function (a, r) { return a + (r.isNew ? 0 : (r.refund != null ? r.refund : dupRefundOf(r.tier))); }, 0);
      right.appendChild(mk('span', 'gacha-sum', nNew + ' hệ mới · hoàn +' + fmtNum(back) + ' xu'));
      right.appendChild(mk('span', 'gacha-hint', res.length > 1 ? 'Bấm để mở hết' : ''));
      var step = res.length > 1 ? 260 : 700;
      caps.forEach(function (c, i) {
        later(function () { c.reveal(); }, 250 + i * step);
        later(function () { c.open(); }, 250 + i * step + 520);
      });
      later(function () { done = true; }, 250 + res.length * step + 600);
    } else {
      right.appendChild(mk('p', 'gacha-idle', 'Quay để mở khoá nguyên tố mới!'));
    }
    var top = mk('div', 'gacha-top'); top.appendChild(left); top.appendChild(right);
    wrap.appendChild(top); wrap.appendChild(gachaTable(tiers));
    box.appendChild(wrap);
  }

  function renderShop(data, focusId) {
    var box = el['shop-items'], tab = data.tab || 'skins';
    clearShopTimers(); shopData = data;
    if (el['shop-coins']) el['shop-coins'].textContent = fmtNum(data.coins);
    var tabs = byIdAll('#shop-tabs [data-tab]');
    tabs.forEach(function (b) { var on = b.getAttribute('data-tab') === tab; b.classList.toggle('active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    box.textContent = '';
    box.classList.toggle('is-gacha', tab === 'gacha');
    if (tab === 'gacha') renderGacha(data);
    else if (tab === 'elements') {
      var E = data.elements || { list: [], owned: [] };
      (E.list || []).forEach(function (it) { box.appendChild(elementCard(it, E, data)); });
    } else if (tab === 'relics') {
      var R = data.relics || { list: [], owned: [], equipped: [] };
      (R.list || []).forEach(function (r) { box.appendChild(relicCard(r, R, data)); });
    } else {                                     // v24: Ngoại hình = Hình dạng + Màu + Phụ kiện (tab cũ skins/accessories/shapes cũng rơi vào đây)
      var SH = data.shapes || { list: [], owned: [], equipped: 'square' };
      var A = data.accessories || { list: [], owned: [], equipped: {} };
      box.appendChild(mk('h3', 'shop-section', 'Hình dạng'));
      (SH.list || []).forEach(function (it) { box.appendChild(shapeCard(it, SH, data)); });
      box.appendChild(mk('h3', 'shop-section', 'Màu'));
      (data.skins || []).forEach(function (skin) { box.appendChild(skinCard(skin, data)); });
      box.appendChild(mk('h3', 'shop-section', 'Phụ kiện'));
      (A.list || []).forEach(function (acc) { box.appendChild(accCard(acc, A, data.coins)); });
    }
    if (focusId) { var nb = box.querySelector('[data-id="' + focusId + '"]'); if (nb) focusFirst(nb); }
  }
  function byIdAll(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function bindShopTabs() {
    var tb = byId('shop-tabs');                  // Index chưa thêm nút tab thì UI tự thêm
    if (tb) [['elements', 'Nguyên tố'], ['relics', 'Relic']].forEach(function (t) {
      if (!tb.querySelector('[data-tab="' + t[0] + '"]')) { var nb = mk('button', 'btn shop-tab', t[1]); nb.type = 'button'; nb.setAttribute('data-tab', t[0]); tb.appendChild(nb); }
    });
    byIdAll('#shop-tabs [data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { var h = shopH; if (h && h.onTab) h.onTab(b.getAttribute('data-tab')); });
    });
  }
  function showShop(data, handlers) {
    var again = !!shopH, focusId = null;
    var a = document.activeElement;
    if (again && a && a.dataset && a.dataset.id && el['shop-items'].contains(a)) focusId = a.dataset.id;
    pickCb = null; loDone = null; shopH = handlers || {};
    hideAllOverlays(); hide(el.hud); hide(el.banner);
    renderShop(data || { coins: 0, tab: 'looks', skins: [], owned: [], equipped: '' }, focusId);
    show(el.shop);
    if (!focusId) focusFirst(el['btn-shop-done']);
  }
  function finishShop() {                 // Xong / Esc → onDone() đúng một lần
    if (!shopH) return;
    var h = shopH; shopH = null; clearShopTimers();
    if (h.onDone) h.onDone();
  }

  // ---- phím 1/2/3 chọn thẻ ----
  function onKeyDown(e) {
    if (loDone && e.key === 'Escape') { e.preventDefault(); finishLoadout(); return; }
    if (achDone && e.key === 'Escape') { e.preventDefault(); finishAch(); return; }
    if (shopH && e.key === 'Escape') { e.preventDefault(); finishShop(); return; }   // UI tự bắt Esc ở màn này
    if (!pickCb || e.repeat) return;
    if (e.key === '4') { var sk = el.levelup.querySelector('.skip-btn'); if (sk) sk.click(); return; }
    var n = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : -1;
    if (n < 0) return;
    var cards = el['levelup-cards'].children;
    if (cards[n]) cards[n].click();
  }

  function init(h) {
    handlers = h || {};
    buildSlotPick();
    ['stage', 'hud', 'hud-hp-fill', 'hud-hp-text', 'hud-xp-fill', 'hud-level', 'hud-wave', 'hud-time',
     'hud-kills', 'hud-skills', 'menu', 'menu-best', 'btn-start', 'btn-loadout', 'loadout', 'loadout-elements',
     'loadout-skills', 'btn-loadout-done', 'pause', 'btn-resume',
     'btn-pause-menu', 'levelup', 'levelup-cards', 'gameover', 'gameover-stats', 'btn-restart',
     'btn-over-menu', 'banner', 'hud-coins', 'menu-coins', 'shop', 'shop-coins', 'shop-items', 'btn-shop-done',
     'btn-shop', 'hud-auto', 'slotpick'].forEach(function (id) { el[id] = byId(id); });
    applyTheme();
    try { if (Game.Storage) best = Game.Storage.getBest() || 0; } catch (e) { best = 0; }
    if (bound) return;
    bound = true;
    buildSkills();
    bindLoadout();
    buildBossHud();
    buildExtraHud();
    bindShopTabs();
    if (Game.Events) { Game.Events.on('skillNotReady', onNotReady); Game.Events.on('relicUsed', onRelicUsed); Game.Events.on('relicRevive', onRelicRevive); }
    function wire(id, name) {
      el[id].addEventListener('click', function () { if (handlers[name]) handlers[name](); });
    }
    wire('btn-start', 'onStart'); wire('btn-resume', 'onResume'); wire('btn-pause-menu', 'onMenu');
    wire('btn-restart', 'onRestart'); wire('btn-over-menu', 'onMenu'); wire('btn-loadout', 'onLoadout');
    // #btn-continue/#btn-rank/#btn-tree/#btn-training/#btn-settings/#btn-profile/#btn-sound/#btn-coins-plus/#hud-speed do main.js nối; UI không gắn lại để khỏi bắn hai lần
    if (el['btn-shop']) wire('btn-shop', 'onShop');
    if (el['btn-shop-done']) el['btn-shop-done'].addEventListener('click', finishShop);
    el['btn-loadout-done'].addEventListener('click', finishLoadout);
    document.addEventListener('keydown', onKeyDown);
  }

  // ================= Menu v21 (theo ref/v21-menu.png): thẻ nhân vật trái, tiêu đề + ruy băng kỷ lục + nút bên phải, ví góc trên-phải, âm thanh/cài đặt/hồ sơ góc dưới =================
  function drawMenuSkin(x) {                  // canvas #menu-skin: người chơi đúng màu skin + phụ kiện (Game.RenderAccessories)
    var cv = byId('menu-skin');
    if (!cv) return;
    var c = cv.getContext('2d'), W = cv.width, H = cv.height, size = 96, h = size / 2, C = Game.CONFIG, fill = (C.colors && C.colors.player) || '#9EDCC4', stroke = (C.colors && C.colors.ink) || '#3E3A55', i, sk;
    for (i = 0; C.skins && i < C.skins.length; i++) if (C.skins[i].id === x.skinId) { fill = C.skins[i].color; stroke = C.skins[i].stroke || stroke; break; }
    c.clearRect(0, 0, W, H);
    c.save(); c.translate(W / 2, H * 0.58); c.lineJoin = 'round';
    c.globalAlpha = 0.16; c.fillStyle = stroke; c.beginPath(); c.ellipse(0, h + 14, h * 0.9, 9, 0, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
    var pl = { accessories: x.accessories || null };
    if (Game.RenderAccessories && Game.RenderAccessories.drawBack) Game.RenderAccessories.drawBack(c, pl, 0, 0, size, 0);
    c.fillStyle = fill; c.strokeStyle = stroke; c.lineWidth = 4;
    c.beginPath(); c.rect(h - 8, -9, 34, 18); c.fill(); c.stroke();                      // nòng
    var shp = x.shape || (Game.Shapes && Game.Shapes.read && Game.Shapes.read().equipped) || 'square', n = shapeSides(shp), k, a, R;
    c.beginPath();
    if (shp === 'circle') c.arc(0, 0, h * 1.08, 0, Math.PI * 2);
    else if (n) { R = h * (n === 3 ? 1.32 : 1.15); for (k = 0; k < n; k++) { a = -Math.PI / 2 + k * 2 * Math.PI / n; if (k) c.lineTo(Math.cos(a) * R, Math.sin(a) * R); else c.moveTo(Math.cos(a) * R, Math.sin(a) * R); } c.closePath(); }
    else if (c.roundRect) c.roundRect(-h, -h, size, size, 8); else c.rect(-h, -h, size, size);
    c.fill(); c.stroke();
    c.fillStyle = stroke; c.beginPath(); c.arc(h * 0.4, -h * 0.36, 6, 0, Math.PI * 2); c.arc(h * 0.4, h * 0.36, 6, 0, Math.PI * 2); c.fill();
    c.restore();
    if (Game.RenderAccessories && Game.RenderAccessories.draw) Game.RenderAccessories.draw(c, pl, W / 2, H * 0.58, size, 0);
  }

  function showMenu(b, coins, stones, x) {
    x = x || {};
    if (typeof b === 'number') best = Math.max(best, b);
    if (typeof coins === 'number' && el['menu-coins']) el['menu-coins'].textContent = fmtNum(coins);
    var sEl = byId('menu-stones'); if (typeof stones === 'number' && sEl) sEl.textContent = fmtNum(stones);
    pickCb = null; loDone = null; shopH = null;
    hideAllOverlays(); hide(el.hud); hide(el.banner);
    el['menu-best'].textContent = fmtNum(best);
    var cont = byId('btn-continue'); if (cont) cont.classList.toggle('hidden', !x.canContinue);
    var nm = byId('menu-name'); if (nm && x.name) nm.textContent = x.name;
    var snd = byId('btn-sound'); if (snd) { snd.classList.toggle('muted', !!x.muted); snd.setAttribute('aria-pressed', x.muted ? 'true' : 'false'); }
    drawMenuSkin(x);
    show(el.menu); if (el.stage) el.stage.classList.add('menu-open'); focusFirst(el['btn-start']);
  }

  function hideOverlays() {
    pickCb = null; loDone = null; shopH = null;
    hideAllOverlays();
    show(el.hud);
  }

  function showPause() {
    hideAllOverlays();
    show(el.pause); focusFirst(el['btn-resume']);
  }

  function upgradeDesc(o) {                // Đa nòng / Xuyên đổi mô tả theo vũ khí đang cầm (Core.upgradeKind + CONFIG.upgradeDesc)
    var C = Game.CONFIG, st = Game.state, kind = null, tbl;
    try { kind = Game.Core && Game.Core.upgradeKind ? Game.Core.upgradeKind(o.id) : null; } catch (e) { kind = null; }
    tbl = kind && C.upgradeDesc && C.upgradeDesc[kind];
    return (tbl && st && st.player && tbl[st.player.weaponId]) || o.desc;
  }

  var SLOT_ORDER = ['Q', 'E', 'Q2', 'E2'];
  function buildSlotPick() {                                  // hộp "Thay ô nào?" độc lập (main gọi UI.askSlot khi đủ 4 ô)
    if (byId('slotpick') || !byId('stage')) return;
    var o = mk('div', 'overlay hidden'); o.id = 'slotpick'; o.appendChild(mk('h2', '', 'Thay kỹ năng ở ô nào?')); o.appendChild(mk('div', 'slot-pick'));
    byId('stage').appendChild(o);
  }
  function askSlot(slots, onSlot) {
    buildSlotPick();
    var ov = byId('slotpick'), row = ov.querySelector('.slot-pick'), st = Game.state, sk = st && st.player && st.player.skills, first = null, done = false;
    hideAllOverlays(); row.textContent = '';
    (slots || SLOT_ORDER).forEach(function (k) {
      var cur = sk && sk[k], d = cur && defOf(cur.id), b = mk('button', 'slot-opt'); b.type = 'button'; b.dataset.slot = k;
      var el0 = (d && d.element) || 'fire', pal = elPalette(el0); b.style.setProperty('--el', pal.edge); b.style.setProperty('--el-bg', pal.core);
      b.appendChild(mk('span', 'slot-key', k === 'Q' || k === 'E' ? k + ' · A' : k.replace('2', ' · B')));
      var ic = mk('span', 'slot-ic'); putIcon(ic, (Game.Icons && cur && Game.Icons.has(cur.id)) ? cur.id : el0, 26); b.appendChild(ic);
      b.appendChild(mk('span', 'slot-name', d ? d.name : 'Trống'));
      b.addEventListener('click', function () { if (done) return; done = true; hide(ov); if (onSlot) onSlot(k); });
      row.appendChild(b); if (!first) first = b;
    });
    show(ov); focusFirst(first);
  }
  function showLevelUp(options, onPick, extra) {            // extra = { rerolls, onReroll, askSlot: bool | fn(option) → có hỏi thay ô nào không }
    extra = extra || {};
    var box = el['levelup-cards'], st = Game.state;
    hideAllOverlays();
    box.textContent = '';
    var old = el.levelup.querySelector('.reroll-row'); if (old) old.remove();
    var title = el.levelup.querySelector('h2');
    if (title && st) {
      title.textContent = 'Lên cấp! Lv ' + st.level +
        (st.pendingLevelUps > 1 ? ' (còn ' + (st.pendingLevelUps - 1) + ' lần chọn)' : '');
    }
    var done = false;
    lockUntil = performance.now() + KEY_LOCK_MS;
    pickCb = function (id, slot) {
      if (done || performance.now() < lockUntil) return;
      done = true; pickCb = null;
      if (onPick) onPick(id, slot);
    };
    function renderCards() {
      box.textContent = '';
      options.forEach(function (o, i) {
        var skill = o.kind === 'skill', card = document.createElement('button');
        card.type = 'button'; card.className = 'card' + (skill ? ' card-skill' : '');
        if (skill) { var pal = elPalette(o.element || 'fire'); card.style.setProperty('--tint', pal.main); card.style.setProperty('--el', pal.edge); }
        else card.style.setProperty('--tint', tintFor(o.id));
        card.style.setProperty('--i', i);
        var iconId = skill ? ((Game.Icons && o.skillId && Game.Icons.has(o.skillId)) ? o.skillId : (o.element || 'fire')) : o.id;
        if (Game.Icons && (skill || Game.Icons.has(iconId))) { var ic = document.createElement('span'); ic.className = 'card-icon'; ic.appendChild(Game.Icons.create(iconId, 30)); card.appendChild(ic); }
        var key = document.createElement('span'); key.className = 'card-key'; key.textContent = String(i + 1);
        var name = document.createElement('span'); name.className = 'card-name'; name.textContent = o.name;
        var desc = document.createElement('span'); desc.className = 'card-desc'; desc.textContent = upgradeDesc(o);
        var stack = document.createElement('span'); stack.className = 'card-stack';
        if (skill) { var sd = defOf(o.skillId); stack.textContent = 'Kỹ năng ' + ((sd && sd.type) || '') + (sd && sd.cooldown ? ' · hồi ' + sd.cooldown + 's' : ''); }
        else { var max = maxFor(o.id); stack.textContent = isFinite(max) ? 'Lv ' + o.stack + ' / ' + max : 'Lv ' + o.stack; }
        card.appendChild(key); card.appendChild(name); card.appendChild(desc); card.appendChild(stack);
        var tdef = skill ? defOf(o.skillId) : null; if (tdef && tdef.tags && tdef.tags.length) { var tg2 = document.createElement('span'); tg2.className = 'lc-tags'; tdef.tags.forEach(function (t0) { var c0 = document.createElement('span'); c0.className = 'tag-chip'; c0.textContent = '#' + String(t0).replace(/\s+/g, ''); tg2.appendChild(c0); }); card.appendChild(tg2); }
        card.addEventListener('click', function () {
          if (!pickCb) return;
          pickCb(o.id);
        });
        box.appendChild(card);
      });
    }
    renderCards();
    if (extra.rerolls > 0 && extra.onReroll) {              // Skill tree "Làm mới": đổi bộ thẻ 1 lần/ván
      var row = mk('div', 'reroll-row'), rb = mk('button', 'btn reroll-btn', 'Làm mới (' + extra.rerolls + ')'); rb.type = 'button';
      rb.addEventListener('click', function () { if (pickCb) { pickCb = null; extra.onReroll(); } });
      row.appendChild(rb); el.levelup.appendChild(row);
    }
    var skipFn = extra.onSkip || handlers.onSkipUpgrade;       // v22: bỏ qua nâng cấp → +1 điểm skill (Core/Index cộng điểm)
    var oldSk = el.levelup.querySelector('.skip-row'); if (oldSk) oldSk.remove();
    if (skipFn) {
      var srow = mk('div', 'skip-row'), sb = mk('button', 'btn skip-btn', 'Bỏ qua · +1 điểm kỹ năng [4]'); sb.type = 'button';
      sb.addEventListener('click', function () { if (!pickCb || done) return; done = true; pickCb = null; skipFn(); });
      srow.appendChild(sb); el.levelup.appendChild(srow);
    }
    show(el.levelup);
  }

  // ---- v22: màn Thành tựu — data = { list:[{id,name,desc,reward}], done: [id] | {id:true} } ----
  var achDone = null;
  function showAchievements(data, onDone) {
    data = data || {}; hideAllOverlays(); hide(el.hud); hide(el.banner);
    var ov = byId('achievements');
    if (!ov) { ov = mk('div', 'overlay hidden'); ov.id = 'achievements'; byId('stage').appendChild(ov); }
    el.achievements = ov; ov.textContent = '';
    var list = data.list || (Game.Achievements && Game.Achievements.LIST) || [], dn = data.done || {}, isDone = function (id) { return Array.isArray(dn) ? dn.indexOf(id) >= 0 : !!dn[id]; };
    var n = 0; list.forEach(function (a) { if (isDone(a.id)) n++; });
    ov.appendChild(mk('h2', '', 'Thành tựu'));
    var bar = mk('div', 'ach-bar'), fill = mk('span', 'ach-fill'); fill.style.transform = 'scaleX(' + (list.length ? n / list.length : 0).toFixed(3) + ')';
    bar.appendChild(fill); bar.appendChild(mk('b', 'ach-count', n + ' / ' + list.length)); ov.appendChild(bar);
    var grid = mk('div', 'ach-grid');
    list.forEach(function (a) {
      var ok = isDone(a.id), c = mk('div', 'ach-card' + (ok ? ' done' : ''));
      var ic = mk('span', 'ach-ic'); if (Game.Icons) ic.appendChild(Game.Icons.create(ok ? 'trophy' : 'lock', 22)); c.appendChild(ic);
      c.appendChild(mk('span', 'ach-name', a.name)); c.appendChild(mk('span', 'ach-desc', a.desc || ''));
      c.appendChild(mk('span', 'ach-reward', ok ? 'Đã nhận' : '+' + fmtNum(a.reward || 600) + ' xu'));
      grid.appendChild(c);
    });
    ov.appendChild(grid);
    var b = mk('button', 'btn btn-primary', 'Xong'); b.type = 'button'; ov.appendChild(b);
    achDone = onDone || function () {};
    b.addEventListener('click', finishAch);
    show(ov); focusFirst(b);
  }
  function finishAch() { if (!achDone) return; var f = achDone; achDone = null; hide(byId('achievements')); f(); }

  function showGameOver(s) {
    pickCb = null;
    hideAllOverlays();
    best = Math.max(best, s.best || 0);
    var box = el['gameover-stats'];
    box.textContent = '';
    function node(tag, cls, text) {
      var n = document.createElement(tag); n.className = cls; if (text != null) n.textContent = text; return n;
    }
    var main = node('div', 'over-main');            // trái: thời gian sống thật to (+ badge kỷ lục mới)
    main.appendChild(node('span', 'over-label', 'Thời gian sống'));
    main.appendChild(node('div', 'over-time', fmtTime(s.time)));
    if (s.isNewBest) main.appendChild(node('div', 'new-best', 'Kỷ lục mới'));
    var cols = node('div', 'over-cols');            // phải: các chỉ số, ngăn cách bằng nét chấm
    [['Zombie hạ', fmtNum(s.kills)], ['Wave', String(s.wave)], ['Cấp', String(s.level)],
     ['Xu nhặt được', fmtNum(s.coins)], ['Linh thạch', s.stones !== undefined ? fmtNum(s.stones) : null], ['Chìa khoá', s.keys !== undefined ? fmtNum(s.keys) : null], ['Điểm', fmtNum(s.score)], ['Kỷ lục', fmtNum(s.best)]
    ].forEach(function (r) {
      if (r[1] === null) return;
      var row = node('div', 'stat');
      row.appendChild(node('span', 'stat-k', r[0])); row.appendChild(node('span', 'stat-v', r[1]));
      cols.appendChild(row);
    });
    box.appendChild(main); box.appendChild(cols);
    show(el.gameover); focusFirst(el['btn-restart']);
  }

  function showBanner(text) {
    var b = el.banner;
    clearTimeout(bannerTimer);
    b.textContent = text;
    b.classList.remove('show');
    show(b);
    void b.offsetWidth;                 // khởi động lại animation CSS
    b.classList.add('show');
    bannerTimer = setTimeout(function () { b.classList.remove('show'); hide(b); }, BANNER_MS);
  }

  function updateHUD(state) {
    var p = state.player;
    if (!p || !el.hud) return;
    var hp = Math.ceil(p.hp), mhp = Math.round(p.maxHp);
    if (hp !== last.hp || mhp !== last.mhp) {
      last.hp = hp; last.mhp = mhp;
      el['hud-hp-text'].textContent = hp + ' / ' + mhp;
      var f = mhp > 0 ? Math.max(0, Math.min(1, p.hp / p.maxHp)) : 0;
      el['hud-hp-fill'].style.transform = 'scaleX(' + f.toFixed(3) + ')';
      el['hud-hp-fill'].classList.toggle('low', f < 0.3);
    }
    var xpPct = state.xpToNext > 0 ? Math.max(0, Math.min(1, state.xp / state.xpToNext)) : 0;
    var xpKey = Math.round(xpPct * 500);
    if (xpKey !== last.xp) {
      last.xp = xpKey;
      el['hud-xp-fill'].style.transform = 'scaleX(' + (xpKey / 500).toFixed(3) + ')';
    }
    setText(el['hud-level'], 'level', 'Lv ' + state.level);
    setText(el['hud-wave'], 'wave', String(Math.max(1, state.wave)));
    updateBossHud(state);
    setText(el['hud-time'], 'time', fmtTime(state.time));
    setText(el['hud-kills'], 'kills', fmtNum(state.kills));
    updateExtraHud(state);
    if (el['hud-auto']) { var am2 = state.autoMode | 0; if (am2 !== last.auto) { last.auto = am2; el['hud-auto'].classList.toggle('on', am2 > 0); el['hud-auto'].textContent = ['Auto', 'Auto · Gần', 'Auto · Boss'][am2]; } }
    if (el['hud-coins']) setText(el['hud-coins'], 'coins', fmtNum(state.runCoins));
    updateSkills(state);
    // ẩn con trỏ chuột khi đang chơi (Render vẽ tâm ngắm thay thế)
    var hideCur = state.status === 'playing';
    if (hideCur !== last.cur) {
      last.cur = hideCur;
      el.stage.classList.toggle('hide-cursor', hideCur);
    }
  }

  Game.UI = {
    init: init, showMenu: showMenu, hideOverlays: hideOverlays, showPause: showPause,
    showLoadout: showLoadout, showShop: showShop, showLevelUp: showLevelUp, showAchievements: showAchievements, askSlot: askSlot, showGameOver: showGameOver, showBanner: showBanner, updateHUD: updateHUD
  };
})(window.Game);
