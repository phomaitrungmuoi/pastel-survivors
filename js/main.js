window.Game = window.Game || {};

// main.js — khởi tạo, vòng lặp fixed-step 60Hz, state machine, nối event giữa các module (SPEC.md §7).
(function (Game) {
  'use strict';

  var MAX_FRAME = 0.25;          // giây; chặn "spiral of death" khi tab bị treo
  var AUTO_AIM_RANGE = 700;      // v17: tự nhắm zombie gần nhất khi chơi cảm ứng
  var BOSS_AIM_RANGE = 1100;     // v24b: auto mode boss — tầm tìm boss/miniboss
  var autoPref = 0;              // v24b: chế độ auto người chơi chọn lần trước (giữ qua các ván trong phiên)
  var TOUCH_AIM_MIN = 120, TOUCH_AIM_SPAN = 520;   // khoảng cách aim = MIN + dist01 × SPAN

  // v17: phát hiện cảm ứng TRƯỚC khi các module init (Render đọc Game.isTouch để giới hạn dpr).
  function enableTouch() {
    Game.isTouch = true;
    Game.lowFx = true;
    if (document.body) document.body.classList.add('touch');
  }
  Game.isTouch = false;
  Game.lowFx = false;
  if ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || 'ontouchstart' in window) enableTouch();
  window.addEventListener('touchstart', function () { if (!Game.isTouch) { enableTouch(); Game.Render.resize(); } }, { passive: true });
  var REQUIRED = {
    CONFIG: [],
    Events: ['on', 'emit'],
    Storage: ['getBest', 'saveBest', 'getLoadout', 'saveLoadout', 'getCoins', 'addCoins', 'spendCoins', 'getSkins', 'saveSkins',
      'getUnlocked', 'saveUnlocked', 'getAccessories', 'saveAccessories',
      'getKeys', 'addKeys', 'spendKeys', 'getStones', 'addStones', 'spendStones', 'getTree', 'saveTree', 'getRanks', 'addRank',
      'getProfile', 'saveProfile'],
    Audio: ['init', 'play'],
    Input: ['init', 'getMove', 'consumeDash', 'consumeSkill', 'isSkillDown', 'consumeAutoFireToggle', 'consumeAltFire', 'getTouchAim', 'isTouchAiming',
      'consumeSpeedToggle'],
    Core: ['init', 'newGame', 'update', 'rollUpgrades', 'applyUpgrade', 'normalizeLoadout', 'canEquip', 'upgradeKind'],
    Render: ['init', 'resize', 'screenToWorld', 'draw'],
    UI: ['init', 'showMenu', 'showLoadout', 'showShop', 'hideOverlays', 'showPause', 'showLevelUp', 'showGameOver', 'showBanner', 'updateHUD'],
    Meta: ['bonuses', 'buy'],
    UIMeta: ['init', 'hide', 'showTree', 'showRank', 'showTraining', 'showSettings']
  };
  var MAX_STEPS_PER_FRAME = 10;  // v21: x2 tốc độ nhân acc; chặn số bước mỗi khung
  var SOUND_BY_EVENT = {
    zombieHit: 'hit', zombieKilled: 'kill',
    playerHurt: 'hurt', levelUp: 'levelup', playerDash: 'dash',
    skillNotReady: 'notready', coinPicked: 'coin'
  };
  var SKILL_KEYS = ['Q', 'E', 'R'];
  var EXPLOSION_SOUND = { nova: 'nova', meteor: 'explode', vortex: 'vortex', spout: 'spout', seed: 'seed', gas: 'gas',
    windBurst: 'windBurst', storm: 'thunder', crush: 'crush', boulder: 'boulder', pillar: 'pillar',
    stage: 'stage', shatter: 'shatter', plasma: 'warp', crystalImpact: 'crystalDrop', crystalBurst: 'stage',
    gravity: 'gravity', slam: 'slam',
    lightSword: 'lightSlash', prism: 'holyBoom', sun: 'nova', spark: 'feather', knives: 'daggerSlash', darkOrb: 'explode',
    flame: 'explode', phoenix: 'nova', tail: 'slam', arrowRain: 'arrowRain', holyBoom: 'holyBoom', holy: 'holyBoom',
    salvation: 'holyBoom', spirit: 'spirit', chime: 'chime', clockwork: 'chime',
    acid: 'acid', entropy: 'windBurst', fusion: 'nova', veil: 'stage', clone: 'explode',
    blackBolt: 'thunder', crescent: 'scythe', demonX: 'slash', hellRift: 'crush', rebirth: 'rebirth',
    swordFall: 'pillar', star: 'slash', swordDrop: 'pillar', gravCube: 'gravity', turret: 'explode' };
  var SHOOT_SOUND = { water: 'shootWater', leaf: 'shootLeaf', wind: 'shootWind', lightning: 'zap', earth: 'shootEarth',
    sound: 'shootNote', ice: 'shootSnow', plasma: 'shootPlasma', crystal: 'shootCrystal', gravity: 'whip',
    light: 'lightSlash', dark: 'daggerSlash', phoenix: 'phoenixWhoosh', dragon: 'claw', angel: 'arrow', time: 'tick',
    acid: 'acid', illusion: 'cards', demon: 'scythe', sword: 'swordWave', tech: 'laserShot' }; // còn lại: 'shoot'
  var CAST_SOUND = { waterWall: 'wall', ancientTree: 'tree', gale: 'gust', cyclone: 'cyclone', electricField: 'field',
    echoWave: 'echo', roar: 'roar', blizzard: 'blizzard', deepFreeze: 'freeze', plasmaField: 'plasmaBeam',
    plasmaSphere: 'sphere', floatCrystal: 'crystalHum', crystalBlade: 'slash', gravityZone: 'dash',
    lightSwords: 'lightSlash', prismBeam: 'zap', knifeCircle: 'daggerSlash', voidLaser: 'laser', blueFlameField: 'phoenixWhoosh',
    flameLine: 'phoenixWhoosh', phoenixDive: 'phoenixWhoosh', dragonBreath: 'breath', dragonRider: 'dragonRoar',
    featherWings: 'feather', holyCharge: 'dash',
    dragonSpirit: 'spirit', hourglass: 'hourglass', timeStop: 'timeStop',
    clockwork: 'clockwork', chaosFusion: 'fusion', rebirth: 'rebirth', techTurrets: 'turret',
    acidRain: 'acid', tesseract: 'vortex', mirrorClones: 'cast', illusionVeil: 'stage', chaosMix: 'cast' }; // còn lại: 'cast' (vận chiêu: 'charge')
  var CRATE_TEXT = { magnet: 'Nam châm!', meat: 'Thịt +30 máu', coins: '+40 xu' };
  var SILENT_CAST = { galeBurst: true };   // gồng đã phát 'charge' lúc bắt đầu; lúc nhả phát 'windBurst' qua skillExplosion

  var LOOP_SOUND = { voidLaser: 'laser', rider: 'breath' };   // state key → âm lặp lại khi kênh dài đang chạy (v14)
  var LOOP_EVERY = 0.5;
  var loopT = 0;

  var canvas, ctx, STEP, speedEl;
  var acc = 0, last = 0;
  var audioReady = false;
  var speedMul = 1;              // tốc độ ván 1 | 1.5 | 2 (giữ qua các ván trong phiên)
  var suspended = false;         // v21: có ván đang dừng dở (Về menu từ Tạm dừng) → nút Tiếp tục
  var trainingPick = { id: null, wave: 10 };

  // ---------- Kiểm tra hợp đồng: báo lỗi rõ ràng nếu module thiếu ----------
  function missingParts() {
    var missing = [];
    Object.keys(REQUIRED).forEach(function (mod) {
      if (!Game[mod]) { missing.push('Game.' + mod); return; }
      REQUIRED[mod].forEach(function (fn) {
        if (typeof Game[mod][fn] !== 'function') missing.push('Game.' + mod + '.' + fn + '()');
      });
    });
    return missing;
  }

  function showError(msg) {
    var el = document.getElementById('error');
    if (!el) return;
    el.textContent = msg;     // textContent: không chèn HTML
    el.style.whiteSpace = 'pre-line';
    el.classList.remove('hidden');
  }

  // ---------- State machine ----------
  function setStatus(s) {
    Game.state.status = s;
    var touch = document.getElementById('touch');
    if (touch) touch.classList.toggle('hidden', s !== 'playing');
    // Nút trong overlay đã ẩn vẫn giữ focus → Space sẽ "bấm" nút đó thay vì dash.
    if (s === 'playing' && document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
  }

  function ensureAudio() {
    if (audioReady) return;
    Game.Audio.init();          // phải nằm trong user gesture (click nút)
    audioReady = true;
  }

  // Ván mới: loadout đã lưu + bonus skill tree (+ phòng tập) + màu/phụ kiện nhân vật (Render đọc player.skinId/accessories).
  function newRun(training) {
    var meta = Game.Meta.bonuses(Game.Storage.getTree());
    var opts = { meta: meta, unlocked: Game.Storage.getUnlocked() };
    var eq = Game.Storage.getRelics ? Game.Storage.getRelics().equipped || [] : [];
    opts.relics = [eq[0] || null, eq[1] || null];
    opts.relicUlt = (Game.Storage.getRelics && Game.Storage.getRelics().ult) || [];
    if (training) opts.training = training;
    Game.Core.newGame(savedLoadout(), undefined, opts);
    var s = Game.state;
    s.player.skinId = Game.Storage.getSkins().equipped;
    s.player.accessories = Game.Storage.getAccessories().equipped;
    s.player.shape = Game.Shapes ? Game.Shapes.read().equipped : 'square';   // v23: hình dạng thân
    s.isTraining = !!training;
    s.rerollsLeft = meta.rerolls;          // skill tree "Làm mới"
    s.pendingStartSkill = !training && meta.startSkill;
    s.coinMul = meta.coinMul;
    s.speedMul = speedMul;
  }

  // Cộng phần thưởng của ván vào ví (đúng 1 lần mỗi ván: gameover hoặc bỏ ván). Phòng tập không cộng.
  function bankRun() {
    var s = Game.state;
    if (s.coinsBanked) return;
    s.coinsBanked = true;
    if (s.isTraining) return;
    var coins = Math.floor((s.runCoins || 0) * (s.coinMul || 1) * (s.relicGoldMul || 1));
    if (coins > 0) Game.Storage.addCoins(coins);
    if (s.runStones > 0) Game.Storage.addStones(s.runStones);
    if (s.runKeys > 0) Game.Storage.addKeys(s.runKeys);
    checkAchievements({ wave: s.wave - 1, time: s.time, stats: s.stats, relics: s.relics, runBosses: s.runBossIds || [] });
  }

  // Ghi bảng xếp hạng (wave đã qua) cho ván thật vừa kết thúc / bị bỏ.
  function recordRank() {
    var s = Game.state;
    if (s.isTraining || s.rankRecorded || !(s.time > 5)) return;
    s.rankRecorded = true;
    var row = {
      name: Game.Storage.getProfile().name, wave: Math.max(0, (s.wave || 1) - 1), kills: s.kills || 0,
      time: Math.floor(s.time || 0), weapon: s.player.weaponId, date: new Date().toISOString().slice(0, 10)
    };
    Game.Storage.addRank(row);
    if (Game.OnlineRank && row.wave > 0) Game.OnlineRank.submit(row);   // v24: bảng chung (bỏ ván chưa qua wave nào)
  }

  // Bỏ ván đang dừng dở (khi bắt đầu ván khác): vẫn cộng phần thưởng và ghi rank.
  function abandonSuspended() {
    if (!suspended) return;
    suspended = false;
    recordRank();
    bankRun();
  }

  function enterPlaying() {
    Game.UI.hideOverlays();
    Game.UIMeta.hide();
    flushInput();
    acc = 0;
    setStatus('playing');
    if (Game.state.pendingStartSkill) { Game.state.pendingStartSkill = false; openStartSkill(); }
  }

  function startGame() {
    ensureAudio();
    abandonSuspended();
    newRun();
    enterPlaying();
  }

  function continueGame() {
    if (!suspended || Game.state.status !== 'menu') return;
    ensureAudio();
    suspended = false;
    enterPlaying();
  }

  // v18: ô nào thuộc hệ chưa mở khoá (gacha) → về CONFIG.loadout của ô đó.
  function elementOf(id) {
    var d = Game.CONFIG.weapons[id] || Game.CONFIG.skills[id];
    return d ? d.element : null;
  }
  function unlockedOnly(ld) {
    var un = Game.Storage.getUnlocked(), def = Game.CONFIG.loadout, out = {};
    ['weapon', 'Q', 'E', 'R'].forEach(function (k) {
      out[k] = un.indexOf(elementOf(ld[k])) >= 0 ? ld[k] : def[k];
    });
    return Game.Core.normalizeLoadout(out);
  }

  function savedLoadout() {
    return unlockedOnly(Game.Core.normalizeLoadout(Game.Storage.getLoadout()));
  }

  function openLoadout() {
    if (Game.state.status !== 'menu') return;
    setStatus('loadout');
    Game.UI.showLoadout(savedLoadout(), function (next) {
      if (Game.state.status !== 'loadout') return;
      Game.Storage.saveLoadout(unlockedOnly(Game.Core.normalizeLoadout(next)));
      toMenu();
    }, Game.Storage.getUnlocked(), { relics: relicShopData(), onEquipRelic: doEquipRelic, onUnequipRelic: doUnequipRelic, onSetUlt: doSetUlt });
  }

  // Về menu. Đi từ Tạm dừng: ván giữ nguyên để "Tiếp tục" (phòng tập thì bỏ).
  function toMenu() {
    if (Game.state.status === 'paused' && !Game.state.isTraining && Game.state.player.hp > 0) {
      suspended = true;
    } else if (!suspended) {
      if (Game.state.status === 'paused' || Game.state.status === 'playing') recordRank();
      bankRun();
      newRun();
    }
    Game.UI.hideOverlays();
    Game.UIMeta.hide();
    setStatus('menu');
    showMenu();
  }

  function showMenu() {
    var prof = Game.Storage.getProfile(), sk = Game.Storage.getSkins(), ac = Game.Storage.getAccessories();
    Game.UI.showMenu(Game.Storage.getBest(), Game.Storage.getCoins(), Game.Storage.getStones(), {
      canContinue: suspended, name: prof.name, skinId: sk.equipped, accessories: ac.equipped,
      muted: Game.Audio.isMuted ? Game.Audio.isMuted() : false
    });
    var cont = document.getElementById('btn-continue');
    if (cont) cont.classList.toggle('hidden', !suspended);
    var nm = document.getElementById('menu-name');
    if (nm) nm.textContent = prof.name;
  }

  // ---------- Màn meta (ui-meta.js) ----------
  function backToMenu() { Game.UIMeta.hide(); setStatus('menu'); showMenu(); }

  function openTree() {
    if (Game.state.status !== 'menu') return;
    ensureAudio();
    setStatus('tree');
    renderTree();
  }
  function renderTree() {
    Game.UIMeta.showTree({ tree: Game.Storage.getTree(), stones: Game.Storage.getStones() }, {
      onBuy: function (id) {
        if (Game.state.status !== 'tree') return;
        var r = Game.Meta.buy(Game.Storage.getTree(), id, Game.Storage.getStones());
        if (!r || !Game.Storage.spendStones(r.cost)) { Game.Audio.play('notready'); renderTree(); return; }
        Game.Storage.saveTree(r.tree);
        Game.Audio.play('treeBuy');
        renderTree();
      },
      onDone: function () { if (Game.state.status === 'tree') backToMenu(); }
    });
  }

  function openRank() {
    if (Game.state.status !== 'menu') return;
    setStatus('rank');
    var OR = Game.OnlineRank, view = { mode: OR && OR.enabled ? 'world' : 'local', world: null, worldState: OR && OR.enabled ? 'loading' : 'off' };
    var h = {
      onDone: function () { if (Game.state.status === 'rank') backToMenu(); },
      onMode: function (m) { view.mode = m; draw(); }
    };
    function draw() { if (Game.state.status === 'rank') Game.UIMeta.showRank(Game.Storage.getRanks(), h, view); }
    draw();
    if (view.worldState === 'loading') OR.top(function (err, list) { view.worldState = err ? 'error' : 'ok'; view.world = list || []; draw(); });
  }

  function listOf(obj) {
    if (!obj) return [];
    if (Array.isArray(obj)) return obj.map(function (b) { return { id: b.id, name: b.name, desc: b.desc }; });
    return Object.keys(obj).map(function (id) { return { id: id, name: obj[id].name || id, desc: obj[id].desc }; });
  }
  function openTraining() {
    if (Game.state.status !== 'menu' && Game.state.status !== 'training') return;
    setStatus('training');
    Game.UIMeta.showTraining({
      bosses: listOf(Game.CONFIG.bosses), minibosses: listOf(Game.CONFIG.minibosses),
      wave: trainingPick.wave, selected: trainingPick.id
    }, {
      onSelect: function (id) { trainingPick.id = id; openTraining(); },
      onWave: function (w) { trainingPick.wave = Math.max(5, Math.min(50, w)); openTraining(); },
      onStart: startTraining,
      onDone: function () { if (Game.state.status === 'training') backToMenu(); }
    });
  }
  function startTraining() {
    if (Game.state.status !== 'training' || !trainingPick.id) return;
    ensureAudio();
    abandonSuspended();
    newRun({ id: trainingPick.id, wave: trainingPick.wave });
    enterPlaying();
  }
  // Hết phòng tập (hạ boss hoặc gục): về màn chọn boss.
  function endTraining(text) {
    Game.UI.showBanner(text);
    setStatus('menu');
    newRun();
    setTimeout(function () { if (Game.state.status === 'menu') openTraining(); }, 1200);
  }

  function openSettings(focusName) {
    if (Game.state.status !== 'menu') return;
    ensureAudio();
    setStatus('settings');
    renderSettings(focusName === true);
  }
  function renderSettings(focusName) {
    var el = document.documentElement;
    Game.UIMeta.showSettings({
      name: Game.Storage.getProfile().name, muted: Game.Audio.isMuted ? Game.Audio.isMuted() : false,
      canFullscreen: !!(el.requestFullscreen || el.webkitRequestFullscreen), focusName: focusName
    }, {
      onName: function (v) {
        var name = String(v || '').trim().slice(0, 16);
        if (name) Game.Storage.saveProfile({ name: name });
      },
      onMute: function (m) { Game.Audio.setMuted(m); renderSettings(false); },
      onFullscreen: goFullscreen,
      onDone: function () { if (Game.state.status === 'settings') backToMenu(); }
    });
  }

  function toggleSound() {
    ensureAudio();
    Game.Audio.setMuted(!(Game.Audio.isMuted && Game.Audio.isMuted()));
    if (Game.state.status === 'menu') showMenu();
  }

  function toggleSpeed() {
    speedMul = speedMul === 1 ? 1.5 : speedMul === 1.5 ? 2 : 1;   // v25: x1 → x1.5 → x2 → x1
    Game.state.speedMul = speedMul;
    Game.Audio.play('speedUp');
    Game.UI.showBanner('Tốc độ x' + speedMul);
  }

  function findSkin(id) {
    return Game.CONFIG.skins.filter(function (k) { return k.id === id; })[0] || null;
  }

  var shopTab = 'looks', gachaResults = null;

  function renderShop() {
    var sk = Game.Storage.getSkins(), ac = Game.Storage.getAccessories(), R = Game.CONFIG.rarity;
    Game.UI.showShop(
      { coins: Game.Storage.getCoins(), tab: shopTab, skins: Game.CONFIG.skins, owned: sk.owned, equipped: sk.equipped,
        accessories: { list: Game.CONFIG.accessories, owned: ac.owned, equipped: ac.equipped },
        stones: Game.Storage.getStones(),
        elements: elementShopData(), relics: relicShopData(), shapes: shapeShopData(),
        gacha: { price: R.pullPrice, rarity: R, unlocked: Game.Storage.getUnlocked(), results: gachaResults, keys: Game.Storage.getKeys() } },
      { onTab: setShopTab, onBuy: buySkin, onEquip: equipSkin, onBuyAcc: buyAccessory, onEquipAcc: equipAccessory, onPull: pullGacha,
        onPullKey: pullGachaKey, onBuyElement: buyElement, onBuyShape: buyShape, onEquipShape: equipShape, onBuyRelic: buyRelic, onEquipRelic: equipRelic, onUnequipRelic: unequipRelic,
        onDone: function () { if (Game.state.status === 'shop') toMenu(); } }
    );
  }

  // ---- v23: Shop hình dạng (SPEC §29.4) ----
  function shapeShopData() {
    var v = Game.Shapes.read();
    return { list: Game.Shapes.LIST, owned: v.owned, equipped: v.equipped };
  }
  function buyShape(id) {
    var sh = Game.Shapes.byId(id), v = Game.Shapes.read();
    if (!sh || v.owned.indexOf(id) >= 0) return;
    if (sh.price > 0 && !Game.Storage.spendCoins(sh.price)) { Game.Audio.play('error'); return; }
    Game.Shapes.write({ owned: v.owned.concat(id), equipped: id });
    Game.Audio.play('buy');
    renderShop();
  }
  function equipShape(id) {
    var v = Game.Shapes.read();
    if (v.owned.indexOf(id) < 0) return;
    Game.Shapes.write({ owned: v.owned, equipped: id });
    renderShop();
  }

  // ---- v22: Shop nguyên tố & relic (SPEC §27.2/§27.3) ----
  function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }

  function elementShopData() {
    var C = Game.CONFIG, list = Object.keys(C.shopElements || {}).map(function (id) {
      var t = C.shopElements[id].tier, pr = C.shopPrice[t];
      return { id: id, name: (C.elements[id] || {}).name || id, tier: t, price: pr.coins, stones: pr.stones };
    });
    return { list: list, owned: Game.Storage.getOwnedElements() };
  }

  function buyElement(id) {
    var C = Game.CONFIG, def = C.shopElements && C.shopElements[id], St = Game.Storage;
    if (!def || St.getOwnedElements().indexOf(id) >= 0) return;
    var pr = C.shopPrice[def.tier];
    if (St.getCoins() < pr.coins || St.getStones() < pr.stones) { Game.Audio.play('error'); return; }
    St.spendCoins(pr.coins); St.spendStones(pr.stones);
    St.saveOwnedElements(St.getOwnedElements().concat(id));
    St.saveUnlocked(uniq(St.getUnlocked().concat(id)));   // mở khoá để chọn trong Trang bị
    Game.Audio.play('buy');
    checkAchievements(null);
    renderShop();
  }

  function relicShopData() {
    var St = Game.Storage, R = St.getRelics();
    return { list: Game.Relics.LIST.map(function (r) {
      return { id: r.id, name: r.name, desc: r.desc, price: r.price, stones: r.stones, active: !!r.act, sellable: !r.notForSale, element: r.element, crown: !!r.boss };
    }), owned: R.owned, equipped: R.equipped, ult: R.ult || [null, null], stones: St.getStones(), ultChoices: ultChoices() };
  }

  function buyRelic(id) {
    var St = Game.Storage, r = Game.Relics.byId(id), R = St.getRelics();
    if (!r || r.notForSale || R.owned.indexOf(id) >= 0) return;
    if (St.getCoins() < r.price || St.getStones() < r.stones) { Game.Audio.play('error'); return; }
    St.spendCoins(r.price); St.spendStones(r.stones);
    R.owned = R.owned.concat(id); St.saveRelics(R);
    Game.Audio.play('buy');
    checkAchievements(null);
    renderShop();
  }

  // Mang/tháo relic dùng chung cho màn Trang bị (v22c: dời từ Shop) và Shop. Trả dữ liệu relic mới cho UI vẽ lại.
  function doEquipRelic(id) {
    var St = Game.Storage, R = St.getRelics(), eq = R.equipped.slice();
    if (R.owned.indexOf(id) >= 0 && eq.indexOf(id) < 0) {
      var slot = !eq[0] ? 0 : (!eq[1] ? 1 : 1);   // ô trống đầu tiên, đầy thì thay ô 2
      eq[slot] = id; R.equipped = eq; St.saveRelics(R);
    }
    return relicShopData();
  }

  function doUnequipRelic(id) {
    var St = Game.Storage, R = St.getRelics();
    R.equipped = R.equipped.map(function (x) { return x === id ? null : x; });
    St.saveRelics(R);
    return relicShopData();
  }

  // Thuốc siêu cấp (vip): chiêu R phụ chọn từ R của các hệ đã mở (Core từ chối nếu trùng R chính lúc dùng).
  function ultChoices() {
    var C = Game.CONFIG, un = Game.Storage.getUnlocked() || [];
    return Object.keys(C.skills).filter(function (id) { var d = C.skills[id]; return d.type === 'R' && un.indexOf(d.element) >= 0; })
      .map(function (id) { return { id: id, name: C.skills[id].name, element: C.skills[id].element }; });
  }
  function doSetUlt(slot, skillId) {
    var St = Game.Storage, R = St.getRelics(), ult = (R.ult || [null, null]).slice();
    var d = skillId && Game.CONFIG.skills[skillId];
    if (slot !== 0 && slot !== 1) return relicShopData();
    ult[slot] = d && d.type === 'R' ? skillId : null;
    R.ult = ult; St.saveRelics(R);
    return relicShopData();
  }

  function equipRelic(id) { doEquipRelic(id); renderShop(); }
  function unequipRelic(id) { doUnequipRelic(id); renderShop(); }

  // ---- v22: Thành tựu (SPEC §27.4) ----
  // Dữ liệu cả đời cho thành tựu (boss đã hạ, ...) lưu riêng: Storage.saveProfile chỉ giữ tên.
  var ACH_KEY = 'pastelSurvivors.achData', achMem = {};
  function achData() {
    try { var raw = window.localStorage.getItem(ACH_KEY); if (raw !== null) return JSON.parse(raw) || {}; } catch (err) { /* bị chặn */ }
    return achMem;
  }
  function saveAchData(d) {
    achMem = d;
    try { window.localStorage.setItem(ACH_KEY, JSON.stringify(d)); } catch (err) { /* chỉ giữ trong phiên */ }
  }

  function checkAchievements(run) {
    var St = Game.Storage, A = Game.Achievements, C = Game.CONFIG, s = run || {};
    var prof = achData(), st = s.stats || {};
    var bossesAll = uniq((prof.bosses || []).concat(s.runBosses || []));
    if ((s.runBosses || []).length) { prof.bosses = bossesAll; saveAchData(prof); }
    var rels = Game.Relics.LIST.filter(function (r) { return !r.notForSale; }).map(function (r) { return r.id; });
    var ctx = { wave: s.wave ? s.wave : 0, time: s.time || 0, bossesDefeated: bossesAll, runBosses: s.runBosses || [],
      ownedElements: uniq(St.getOwnedElements().concat(St.getUnlocked())), ownedRelics: St.getRelics().owned,
      allElements: Game.Relics.ELEMENTS, allRelics: rels, elements: st.usedElements || [], relics: s.relics || [],
      idle25: !!st.idle25, gachaDry: prof.gachaDry || 0, soundHits: (prof.soundHits || 0) + (st.soundHits || 0),
      frozenAtOnce: st.frozenAtOnce || 0, holyFull: !!st.holyFull, crystalBossKill: !!st.crystalBossKill,
      skillsAtOnce: st.skillsAtOnce || 0, usedSkillIds: st.usedSkillIds || [] };
    var done = St.getAch(), fresh = A.evaluate(ctx, done);
    if (!fresh.length) return;
    St.saveAch(done.concat(fresh));
    St.addCoins(fresh.length * A.REWARD);
    if (Game.state.status === 'playing' || Game.state.status === 'gameover') Game.UI.showBanner('Thành tựu: ' + A.byId(fresh[0]).name + (fresh.length > 1 ? ' +' + (fresh.length - 1) : ''));
  }

  function openAchievements() {
    if (Game.state.status !== 'menu') return;
    setStatus('shop');
    Game.UI.showAchievements({ list: Game.Achievements.LIST.map(function (a) { return { id: a.id, name: a.name, desc: a.desc, reward: Game.Achievements.REWARD }; }),
      done: Game.Storage.getAch() }, function () { if (Game.state.status === 'shop') toMenu(); });
    var onEsc = function (e) {
      if (e.code !== 'Escape') return;
      window.removeEventListener('keydown', onEsc);
      var ov = document.getElementById('achievements');
      if (Game.state.status === 'shop' && ov && !ov.classList.contains('hidden')) toMenu();
    };
    window.addEventListener('keydown', onEsc);
  }

  function openShop(tab) {
    if (Game.state.status !== 'menu') return;
    ensureAudio();
    setStatus('shop');
    shopTab = typeof tab === 'string' ? tab : 'looks';
    gachaResults = null;
    renderShop();
  }

  function setShopTab(tab) {
    if (Game.state.status !== 'shop') return;
    shopTab = tab;
    gachaResults = null;
    renderShop();
  }

  function findAccessory(id) {
    return Game.CONFIG.accessories.filter(function (a) { return a.id === id; })[0] || null;
  }

  function buyAccessory(id) {
    if (Game.state.status !== 'shop') return;
    var a = findAccessory(id), ac = Game.Storage.getAccessories();
    if (!a || ac.owned.indexOf(id) >= 0) return;
    if (!Game.Storage.spendCoins(a.price)) { Game.Audio.play('notready'); renderShop(); return; }
    Game.Storage.saveAccessories({ owned: ac.owned.concat(id), equipped: ac.equipped });
    Game.Audio.play('buy');
    renderShop();
  }

  // Bấm món đang đeo = tháo; món khác cùng ô = thay.
  function equipAccessory(id) {
    if (Game.state.status !== 'shop') return;
    var a = findAccessory(id), ac = Game.Storage.getAccessories();
    if (!a || ac.owned.indexOf(id) < 0) return;
    var eq = {};
    Object.keys(ac.equipped || {}).forEach(function (k) { eq[k] = ac.equipped[k]; });
    eq[a.slot] = eq[a.slot] === id ? null : id;
    Game.Storage.saveAccessories({ owned: ac.owned, equipped: eq });
    Game.state.player.accessories = eq;
    renderShop();
  }

  // Gacha (SPEC §24.4): bậc theo chance cộng dồn từ legend xuống, phần còn lại là common; hệ đều trong bậc.
  function rollTier(r) {
    var tiers = Game.CONFIG.rarity.tiers, acc2 = 0;
    for (var i = 0; i < tiers.length; i++) {
      if (tiers[i].chance == null) return tiers[i].id;
      acc2 += tiers[i].chance;
      if (r < acc2) return tiers[i].id;
    }
    return tiers[tiers.length - 1].id;
  }
  function elementsOfTier(tier) {
    var el = Game.CONFIG.rarity.elements;
    return Object.keys(el).filter(function (k) { return el[k] === tier; });
  }
  // Hoàn xu khi trùng: theo bậc (v21), số cũ (1 giá trị) vẫn đọc được.
  function dupRefund(tier) {
    var d = Game.CONFIG.rarity.dupRefund;
    return typeof d === 'number' ? d : (d && d[tier]) || 0;
  }
  function pullGacha(n) {
    if (Game.state.status !== 'shop') return;
    var R = Game.CONFIG.rarity;
    n = n === 10 ? 10 : 1;
    if (!Game.Storage.spendCoins(R.pullPrice * n)) { Game.Audio.play('notready'); renderShop(); return; }
    rollGacha(n);
  }
  function pullGachaKey() {
    if (Game.state.status !== 'shop') return;
    if (!Game.Storage.spendKeys(1)) { Game.Audio.play('notready'); renderShop(); return; }
    Game.Audio.play('key');
    rollGacha(1);
  }
  function rollGacha(n) {
    var un = Game.Storage.getUnlocked().slice(), results = [], refund = 0, best = 0;
    var ORDER = ['common', 'uncommon', 'rare', 'epic', 'legend'];
    for (var i = 0; i < n; i++) {
      var tier = rollTier(Math.random()), pool = elementsOfTier(tier);
      var element = pool[Math.floor(Math.random() * pool.length)];
      var isNew = un.indexOf(element) < 0;
      var back = isNew ? 0 : dupRefund(tier);
      if (isNew) un.push(element); else refund += back;
      best = Math.max(best, ORDER.indexOf(tier));
      results.push({ element: element, tier: tier, isNew: isNew, refund: back });
    }
    Game.Storage.saveUnlocked(un);
    if (refund > 0) Game.Storage.addCoins(refund);
    gachaResults = results;
    Game.Audio.play(best >= 2 ? 'rareGet' : 'capsule');
    renderShop();
  }
  Game.__rollTier = rollTier;   // cho kiểm thử tỉ lệ trong trình duyệt

  function buySkin(id) {
    if (Game.state.status !== 'shop') return;
    var skin = findSkin(id), sk = Game.Storage.getSkins();
    if (!skin || sk.owned.indexOf(id) >= 0) return;
    if (!Game.Storage.spendCoins(skin.price)) { Game.Audio.play('notready'); renderShop(); return; }
    Game.Storage.saveSkins({ owned: sk.owned.concat(id), equipped: sk.equipped });
    Game.Audio.play('buy');
    renderShop();
  }

  function equipSkin(id) {
    if (Game.state.status !== 'shop') return;
    var sk = Game.Storage.getSkins();
    if (sk.owned.indexOf(id) < 0) return;
    Game.Storage.saveSkins({ owned: sk.owned, equipped: id });
    Game.state.player.skinId = id;
    renderShop();
  }

  function pause() {
    if (Game.state.status !== 'playing') return;
    setStatus('paused');
    Game.UI.showPause();
  }

  function resume() {
    if (Game.state.status !== 'paused') return;
    Game.UI.hideOverlays();
    flushInput();
    acc = 0;
    setStatus('playing');
  }

  function togglePause() {
    var s = Game.state.status;
    if (s === 'playing') pause();
    else if (s === 'paused') resume();
  }

  // Bỏ các lần nhấn Space/Q/E/R còn đọng lại trong lúc ở menu/pause.
  function flushInput() {
    Game.Input.consumeDash();
    SKILL_KEYS.concat(['F']).forEach(function (k) { Game.Input.consumeSkill(k); });
  }

  // Ô F còn trống? (v22: bỏ bộ B, F là ô kỹ năng nhận từ thẻ lên cấp)
  function slotEmpty(k) {
    var sl = Game.state.player.skills && Game.state.player.skills[k];
    return !sl || !sl.id;
  }

  // Bỏ qua nâng cấp: trừ 1 lượt lên cấp, nhận 1 điểm skill (SPEC §27 mục 34).
  function skipCards() {
    Game.state.pendingLevelUps = Math.max(0, Game.state.pendingLevelUps - 1);
    Game.Core.addSkillPoint(1);
    Game.Audio.play('toggle');
    if (Game.state.pendingLevelUps > 0) openLevelUp(); else resumeAfterCards();
  }

  // Nâng 1 cấp ô kỹ năng bằng điểm skill (nút ^ hoặc Shift+phím).
  Game.upgradeSkill = function (key) {
    if (!Game.state || Game.state.status !== 'playing') return false;
    var ok = Game.Core.upgradeSkill(key);
    if (ok) Game.Audio.play('levelup');
    return ok;
  };

  // Hiện bộ thẻ; thẻ kỹ năng: ô F trống → vào F, đầy → hỏi ô cần thay (SPEC §26.9/§27). skillsOnly cho "Khởi đầu".
  function showCards(options, onApplied, skillsOnly) {
    var s = Game.state;
    Game.UI.showLevelUp(options, function (id) {
      if (s !== Game.state || Game.state.status !== 'levelup') return;   // chống gọi lại sau khi đã rời màn
      var opt = options.filter(function (o) { return o.id === id; })[0];
      if (opt && opt.kind === 'skill') {
        if (slotEmpty('F')) { Game.Core.applyUpgrade(id, 'F'); onApplied(); return; }
        if (Game.UI.askSlot) {
          Game.UI.askSlot(['Q', 'E', 'F'], function (slot) {
            if (Game.state.status !== 'levelup') return;
            Game.Core.applyUpgrade(id, slot); onApplied();
          });
          return;
        }
        Game.Core.applyUpgrade(id, 'F'); onApplied(); return;
      }
      Game.Core.applyUpgrade(id);
      onApplied();
    }, {
      rerolls: s.rerollsLeft || 0,
      onSkip: skillsOnly ? null : skipCards,
      onReroll: function () {
        if (Game.state.status !== 'levelup' || !(s.rerollsLeft > 0)) return;
        s.rerollsLeft -= 1;
        showCards(Game.Core.rollUpgrades(3, skillsOnly ? { skillsOnly: true } : undefined), onApplied, skillsOnly);
      }
    });
  }

  function resumeAfterCards() {
    Game.UI.hideOverlays();
    acc = 0;
    setStatus('playing');
  }

  function openLevelUp() {
    setStatus('levelup');
    showCards(Game.Core.rollUpgrades(3), function () {
      Game.state.pendingLevelUps = Math.max(0, Game.state.pendingLevelUps - 1);
      if (Game.state.pendingLevelUps > 0) { openLevelUp(); return; }
      resumeAfterCards();
    }, false);
  }

  // Skill tree "Khởi đầu": chọn 1 thẻ kỹ năng lúc vào trận.
  function openStartSkill() {
    var options = Game.Core.rollUpgrades(3, { skillsOnly: true }) || [];
    if (!options.length) return;
    setStatus('levelup');
    showCards(options, resumeAfterCards, true);
  }

  function gameOver() {
    var s = Game.state;
    if (s.isTraining) { endTraining('Thất bại — thử lại nhé!'); return; }
    setStatus('gameover');
    Game.Audio.play('gameover');
    var score = Math.floor(s.score);
    var isNewBest = Game.Storage.saveBest(score);
    recordRank();
    bankRun();
    Game.UI.showGameOver({
      score: score,
      best: Game.Storage.getBest(),
      isNewBest: isNewBest,
      time: s.time,
      wave: s.wave,
      kills: s.kills,
      level: s.level,
      coins: Math.floor((s.runCoins || 0) * (s.coinMul || 1)),
      stones: s.runStones || 0,
      keys: s.runKeys || 0
    });
  }

  // ---------- Vòng lặp ----------
  // Chép input thô → state.input (toạ độ thế giới) trước mỗi bước mô phỏng.
  function buildInput() {
    var s = Game.state;
    var raw = Game.Input.state;
    var move = Game.Input.getMove();
    if (s.autoMode === undefined) { s.autoMode = autoPref; s.autoFire = autoPref > 0; }
    if (Game.Input.consumeAutoFireToggle()) {               // v24b: Tắt → Gần nhất → Boss/miniboss → Tắt
      s.autoMode = autoPref = ((s.autoMode | 0) + 1) % 3; s.autoFire = s.autoMode > 0;
      Game.Audio.play('toggle');
      Game.UI.showBanner(['Tắt auto', 'Auto: quái gần nhất', 'Auto: boss / miniboss'][s.autoMode]);
    }
    var aim = Game.isTouch ? touchAim(s) : Game.Render.screenToWorld(raw.mouseX, raw.mouseY, s);
    // v24b: máy tính bật auto → chỉ VŨ KHÍ tự nhắm (input.fireAim); chuột vẫn là tâm ngắm cho kỹ năng. Giữ chuột = bắn theo chuột.
    s.input.fireAim = !Game.isTouch && s.autoMode > 0 && !raw.mouseDown ? autoTarget(s, s.autoMode) : null;
    if (Game.isTouch) {   // vùng hủy ✕ chỉ hiện khi đang kéo nhắm kỹ năng
      var cancel = document.getElementById('touch-cancel');
      if (cancel) cancel.classList.toggle('hidden', !Game.Input.isTouchAiming());
    }
    s.input.moveX = move.x;
    s.input.moveY = move.y;
    s.input.aimX = aim.x;
    s.input.aimY = aim.y;
    s.input.firing = !!raw.mouseDown || s.autoMode > 0;
    s.input.toggleMode = Game.Input.consumeAltFire();   // v14: chuột phải đổi mode vũ khí (Core bỏ qua nếu vũ khí không có modes)
    s.input.dash = Game.Input.consumeDash();   // true đúng 1 step mỗi lần nhấn Space
    if (Game.Input.consumeSpeedToggle()) toggleSpeed();
    s.input.skillQ = Game.Input.consumeSkill('Q');
    s.input.skillE = Game.Input.consumeSkill('E');
    s.input.skillR = Game.Input.consumeSkill('R');
    s.input.skillF = Game.Input.consumeSkill('F');
    s.input.holdF = Game.Input.isSkillDown('F');
    // v23: phím relic (mặc định Q/E) kích hoạt relic ô 1/2; nâng ô kỹ năng bằng nút ^
    [0, 1].forEach(function (i) { if (Game.Input.consumeRelic && Game.Input.consumeRelic(i + 1)) Game.Core.useRelic(i); });
    s.input.holdQ = Game.Input.isSkillDown('Q');
    s.input.holdE = Game.Input.isSkillDown('E');
    s.input.holdR = Game.Input.isSkillDown('R');
  }

  // v17: điểm nhắm khi chơi cảm ứng — vector kéo của nút đang nhắm, nếu không thì tự nhắm zombie gần nhất.
  // v24b: kéo nhắm kỹ năng — kỹ năng có tầm (range) thì độ kéo 0..1 = 0..tầm thật của chiêu; không có tầm thì MIN + dist01 × SPAN.
  function touchAim(s) {
    var p = s.player, t = Game.Input.getTouchAim();
    if (t && !t.auto) {
      var d = t.range > 0 ? t.range * Math.max(0.08, t.dist01) : TOUCH_AIM_MIN + t.dist01 * TOUCH_AIM_SPAN;
      return { x: p.x + t.dx * d, y: p.y + t.dy * d };
    }
    return autoTarget(s, s.autoMode === 2 ? 2 : 1) || { x: p.x + Math.cos(p.aimAngle) * 200, y: p.y + Math.sin(p.aimAngle) * 200 };
  }
  // Mục tiêu tự nhắm: mode 1 = zombie gần nhất (≤ AUTO_AIM_RANGE); mode 2 = boss/miniboss gần nhất (≤ BOSS_AIM_RANGE), không có thì như mode 1.
  function isBossZ(z) { return !!(z.bossId || z.type === 'boss' || /^(mb_|bs_)/.test(z.type || '')); }
  function autoTarget(s, mode) {
    var p = s.player, Z = s.zombies, best = null, boss = null, bd = AUTO_AIM_RANGE * AUTO_AIM_RANGE, bb = BOSS_AIM_RANGE * BOSS_AIM_RANGE;
    for (var i = 0; i < Z.length; i++) {
      var z = Z[i]; if (z.dead || z._dead || z.hp <= 0) continue;
      var dx = z.x - p.x, dy = z.y - p.y, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = z; }
      if (mode === 2 && d2 < bb && isBossZ(z)) { bb = d2; boss = z; }
    }
    var t = boss || best;
    return t ? { x: t.x, y: t.y } : null;
  }

  // v17: toàn màn hình + khoá xoay ngang (điện thoại); lỗi/không hỗ trợ thì bỏ qua.
  function goFullscreen() {
    var el = document.documentElement;
    var req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    try {
      var pr = req.call(el);
      var lock = function () { try { var o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(function () {}); } catch (e) { /* không hỗ trợ */ } };
      if (pr && pr.then) pr.then(lock, function () {}); else lock();
    } catch (e) { /* trình duyệt chặn */ }
  }

  // Một bước mô phỏng cố định. Trả về false nếu trạng thái rời 'playing'.
  function step() {
    buildInput();
    Game.Core.update(STEP);
    playChannelLoops();
    if (Game.state.player.hp <= 0) { gameOver(); return false; }
    if (Game.state.pendingLevelUps > 0) { openLevelUp(); return false; }
    return true;
  }

  // Audio không có âm lặp: phát lại mỗi LOOP_EVERY giây khi laser / cưỡi rồng còn chạy.
  function playChannelLoops() {
    loopT -= STEP;
    if (loopT > 0) return;
    for (var k in LOOP_SOUND) {
      if (Game.state[k]) { Game.Audio.play(LOOP_SOUND[k]); loopT = LOOP_EVERY; return; }
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    var dt = (now - last) / 1000;
    last = now;
    if (dt > MAX_FRAME) dt = MAX_FRAME;
    if (dt < 0) dt = 0;

    if (Game.state.status === 'playing') {
      acc += dt * speedMul;
      var n = 0;
      while (acc >= STEP) {
        acc -= STEP;
        if (!step()) { acc = 0; break; }
        if (++n >= MAX_STEPS_PER_FRAME) { acc = 0; break; }
      }
    }
    if (speedEl) speedEl.textContent = 'x' + speedMul;

    var alpha = Game.state.status === 'playing' ? acc / STEP : 1;
    Game.Render.draw(Game.state, ctx, alpha);
    Game.UI.updateHUD(Game.state);
  }

  // ---------- Nối event ----------
  function wireEvents() {
    Object.keys(SOUND_BY_EVENT).forEach(function (ev) {
      var sound = SOUND_BY_EVENT[ev];
      Game.Events.on(ev, function () { Game.Audio.play(sound); });
    });
    Game.Events.on('relicUsed', function (e) {
      var r = Game.Relics.byId(e.id);
      Game.UI.showBanner((r ? r.name : 'Relic') + (e.usesLeft >= 0 && e.usesLeft < 90 ? ' · còn ' + e.usesLeft + ' lượt' : ''));
      Game.Audio.play('toggle');
    });
    Game.Events.on('relicRevive', function () { Game.UI.showBanner('Đàn thiên thần: hồi sinh!'); Game.Audio.play('levelup'); });
    Game.Events.on('bossDefeated', function (e) {
      if (Game.state.isTraining) { Game.Audio.play('levelup'); endTraining('Hoàn thành!'); return; }
      var st = Game.state;
      st.runBossIds = uniq((st.runBossIds || []).concat(e && e.id ? [e.id] : []));
      var crown = e && e.id && Game.Relics.byId('crown_' + e.id), RS = Game.Storage.getRelics();
      if (crown && RS.owned.indexOf(crown.id) < 0 && Math.random() < 0.1) {   // vương miện: 10%, mỗi boss 1 lần
        RS.owned = RS.owned.concat(crown.id); Game.Storage.saveRelics(RS);
        Game.UI.showBanner('Nhận ' + crown.name + '!');
      }
      Game.UI.showBanner('Đã hạ boss! +2 linh thạch · +1 chìa');
      Game.Audio.play('levelup');
    });
    Game.Events.on('minibossDefeated', function () { if (!Game.state.isTraining) Game.UI.showBanner('+1 linh thạch'); Game.Audio.play('stone'); });
    Game.Events.on('bossSpawned', function (e) { if (e && e.name) Game.UI.showBanner(e.name); Game.Audio.play('bossIntro'); });
    Game.Events.on('enemyBlast', function () { Game.Audio.play('bomberBoom'); });
    Game.Events.on('bossRage', function () { Game.UI.showBanner('Cuồng nộ!'); });
    Game.Events.on('twinRevive', function () { Game.UI.showBanner('Sâu đã hồi sinh!'); });
    Game.Events.on('crateSpawned', function () {});
    
    Game.Events.on('enemyShot', function () { Game.Audio.play('enemyShot'); });
    Game.Events.on('bomberFuse', function () { Game.Audio.play('bomberFuse'); });
    Game.Events.on('bomberExplode', function () { Game.Audio.play('bomberBoom'); });
    Game.Events.on('bossLaser', function () { Game.Audio.play('bossLaser'); });
    Game.Events.on('waveStart', function (e) {
      Game.UI.showBanner(e.isBoss ? 'Wave ' + e.wave + ' — BOSS!' : 'Wave ' + e.wave);
    });
    Game.Events.on('input:pause', togglePause);
    Game.Events.on('shoot', function (e) { Game.Audio.play((e && SHOOT_SOUND[e.element]) || 'shoot'); });
    Game.Events.on('skillCast', function (e) {
      var def = Game.CONFIG.skills[e.id] || {};
      if (SILENT_CAST[e.id]) return;
      Game.Audio.play(def.castTime ? 'charge' : CAST_SOUND[e.id] || 'cast');
    });
    Game.Events.on('skillCharge', function () { Game.Audio.play('charge'); });
    Game.Events.on('weaponMode', function () { Game.Audio.play('toggle'); });
    Game.Events.on('chaosMix', function (e) { if (e && e.names) Game.UI.showBanner(e.names.join(' + ')); });
    Game.Events.on('crateSpawned', function () { Game.UI.showBanner('Hòm thính!'); Game.Audio.play('crate'); });
    Game.Events.on('crateOpened', function (e) {
      Game.UI.showBanner(CRATE_TEXT[e && e.reward] || 'Hòm thính');
      Game.Audio.play('cratePop');
    });
    Game.Events.on('lightningStrike', function () { Game.Audio.play('thunder'); });
    Game.Events.on('skillExplosion', function (e) {
      if (!e || e.kind === 'slimeSplash') return;              // văng nhầy của súng: mỗi phát trúng, không kêu/rung
      Game.Audio.play(EXPLOSION_SOUND[e.kind] || 'explode');
      var st = Game.state;                                      // v25: mọi chiêu nổ rung màn theo cỡ vụ nổ
      if (st) st.shake = Math.max(st.shake || 0, Math.min(7, Math.max(2, (e.radius || 80) / 35)));
    });

    window.addEventListener('resize', function () { Game.Render.resize(); });
    window.addEventListener('blur', pause);
    document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); });
  }

  // Nút menu mới của Index (SPEC §26.12). UI.init vẫn nối Chơi/Trang bị/Shop/Tạm dừng…
  function wireMenu() {
    var on = function (id, fn) { var b = document.getElementById(id); if (b) b.addEventListener('click', fn); };
    on('btn-continue', continueGame);
    on('btn-tree', openTree);
    on('btn-rank', openRank);
    on('btn-ach', openAchievements);
    on('btn-training', openTraining);
    on('btn-settings', function () { openSettings(false); });
    on('btn-profile', function () { openSettings(true); });
    on('menu-name', function () { openSettings(true); });
    on('btn-sound', toggleSound);
    on('btn-coins-plus', function () { openShop('gacha'); });
    on('hud-speed', function () { if (Game.state.status === 'playing') toggleSpeed(); });
  }

  // ---------- Khởi động ----------
  function boot() {
    var missing = missingParts();
    if (missing.length) {
      showError('Thiếu module/hàm theo SPEC.md:\n' + missing.join('\n'));
      return;
    }
    STEP = Game.CONFIG.STEP || 1 / 60;
    canvas = document.getElementById('game');
    ctx = canvas.getContext('2d');

    try {
      Game.Core.init();
      Game.Core.newGame();
      Game.Render.init(canvas, ctx);
      Game.Render.resize();
      Game.Input.init(canvas);
      Game.UI.init({ onStart: startGame, onResume: resume, onRestart: startGame, onMenu: toMenu,
        onLoadout: openLoadout, onShop: openShop, onContinue: continueGame });
      Game.UIMeta.init();
      wireEvents();
      wireMenu();
      speedEl = document.getElementById('hud-speed');
      var fs = document.getElementById('btn-fullscreen');
      if (fs) {
        var el = document.documentElement;
        if (el.requestFullscreen || el.webkitRequestFullscreen) fs.addEventListener('click', goFullscreen);
        else fs.classList.add('hidden');
      }
      toMenu();
    } catch (err) {
      console.error(err);
      showError('Lỗi khởi tạo: ' + (err && err.message ? err.message : err));
      return;
    }

    last = performance.now();
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window.Game);
