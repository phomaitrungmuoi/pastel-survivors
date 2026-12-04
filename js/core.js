window.Game = window.Game || {};

// core.js — Game.Core + Game.state: mô phỏng thuần (SPEC.md §3.2, §3.3, §5). Không đụng DOM/canvas.
// Core KHÔNG đổi state.status — main.js làm việc đó (lên cấp → pendingLevelUps++, chết → hp=0 + 'playerDied').
// update(dt) tất định với dt cố định: RNG có seed (mulberry32), không dùng Date/Math.random trong update.
// Vòng nóng mutate tại chỗ + pool nội bộ (ngoại lệ có chủ đích của quy tắc immutability, SPEC §2).
(function (Game) {
  'use strict';

  var CFG, X;                         // CONFIG, CONFIG.core
  var state = null, hash = null;
  var Z, B, P, O, CN;                 // alias tới state.zombies/bullets/particles/xpOrbs/coins
  var zombiePool = [], bulletPool = [], particlePool = [], orbPool = [], coinPool = [];
  var shotPool = [];
  var SS;                             // alias tới state.skillShots (các hệ khác do js/el-*.js sở hữu mảng state của chúng)
  var tp = { x: 0, y: 0 };            // scratch: con trỏ đã kẹp trong tầm
  var NO_WEAPON = Object.freeze({ element: '' });
  var MODS = [], SHOT_UPDATE = {}, WEAPON_FIRE = {}, CTX = {};   // module nguyên tố (js/el-*.js) đăng ký qua Core.registerElement
  var boltPool = [], BL, shotSeq = 0, warnedMissing = {};
  var weaponKill = false, kDm = 1, kF = 1, kDur = false;   // v22: hệ số cấp skill/relic của lần tung hiện tại (vận chiêu R lưu vào channel để finisher dùng lại)             // v22: đang xử lý đòn đánh vũ khí (relic Hút máu chỉ tính kết liễu bằng vũ khí)
  var KEYS = ['Q', 'E', 'R', 'F'];     // v22: ô F = ô kỹ năng thứ 4 (thẻ kỹ năng lên cấp); bỏ cơ chế đổi bộ A/B
  var near2 = [];                     // scratch riêng cho blast() (không đè `near` đang được duyệt)
  var zombieCap = 0, maxR = 0;
  var nextId = 1, died = false, healEmit = 0;   // healEmit: máu đã hồi mà chưa báo bằng event playerHeal
  var near = [], candI = [], candT = [];        // scratch, không giữ qua các lời gọi
  var mulOut = { hp: 1, spd: 1, dmg: 1 };       // scratch hệ số wave

  // ---------------------------------------------------------------- tiện ích
  var seedState = 1;
  function rnd() {                              // mulberry32
    seedState = (seedState + 0x6D2B79F5) | 0;
    var t = Math.imul(seedState ^ (seedState >>> 15), 1 | seedState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rndRange(a, b) { return a + (b - a) * rnd(); }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function emit(name, payload) { Game.Events.emit(name, payload); }

  // Lưới băm: ô (cx,cy) → bucket qua khoá băm (toạ độ bất kỳ, kể cả âm — bản đồ vô tận). Va chạm khoá chỉ thêm ứng viên (người gọi luôn kiểm tra chính xác);
  // query dùng stamp để mỗi bucket chỉ duyệt 1 lần (không trùng id). Vùng truy vấn quá lớn → quét toàn bộ bucket.
  var HASH_SIZE = 8192;
  function Hash(w, h, cell, maxItems) {                       // w, h giữ lại cho tương thích chữ ký cũ (không dùng)
    this.cell = cell;
    this.head = new Int32Array(HASH_SIZE).fill(-1);
    this.next = new Int32Array(maxItems);
    this.stamp = new Int32Array(HASH_SIZE);
    this.qid = 0;
  }
  Hash.prototype.clear = function () { this.head.fill(-1); };
  Hash.prototype.insert = function (id, x, y) {
    var cx = Math.floor(x / this.cell), cy = Math.floor(y / this.cell);
    var c = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & (HASH_SIZE - 1);
    this.next[id] = this.head[c];
    this.head[c] = id;
  };
  // Điền `out` bằng id của các ô giao với hộp bao của hình tròn; người gọi tự kiểm tra chính xác.
  Hash.prototype.query = function (x, y, r, out) {
    out.length = 0;
    var cell = this.cell, i, c;
    var x0 = Math.floor((x - r) / cell), x1 = Math.floor((x + r) / cell), y0 = Math.floor((y - r) / cell), y1 = Math.floor((y + r) / cell);
    if ((x1 - x0 + 1) * (y1 - y0 + 1) >= HASH_SIZE) {         // vùng khổng lồ: duyệt mọi bucket 1 lần
      for (c = 0; c < HASH_SIZE; c++) for (i = this.head[c]; i !== -1; i = this.next[i]) out.push(i);
      return out;
    }
    var q = ++this.qid;
    for (var cy = y0; cy <= y1; cy++) {
      for (var cx = x0; cx <= x1; cx++) {
        c = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & (HASH_SIZE - 1);
        if (this.stamp[c] === q) continue;
        this.stamp[c] = q;
        for (i = this.head[c]; i !== -1; i = this.next[i]) out.push(i);
      }
    }
    return out;
  };

  // ---------------------------------------------------------------- khởi tạo
  function init() {
    if (hash) return;                           // idempotent
    CFG = Game.CONFIG; X = CFG.core;
    zombieCap = CFG.waves.maxAlive + X.zombiePoolExtra;
    maxR = 0;
    for (var k in CFG.zombies) maxR = Math.max(maxR, CFG.zombies[k].r);
    for (k in CFG.bosses || {}) maxR = Math.max(maxR, CFG.bosses[k].r);
    for (k in CFG.minibosses || {}) maxR = Math.max(maxR, CFG.minibosses[k].r);
    hash = new Hash(CFG.world.w, CFG.world.h, CFG.grid.cellSize, zombieCap);
    FAR2 = CFG.waves.farDist * CFG.waves.farDist;
    CTX.CFG = CFG; CTX.X = X; CTX.hash = hash; CTX.maxR = maxR;   // module nguyên tố đọc lúc gọi (không cache lúc đăng ký)
  }

  function recycle(live, pool) { while (live.length) pool.push(live.pop()); }

  // loadout {weapon,Q,E,R}: luôn qua normalizeLoadout (dữ liệu từ localStorage có thể rác).
  // seed tuỳ chọn (test/replay); mặc định ngẫu nhiên mỗi ván.
  // opts (v21): { meta: Game.Meta.bonuses(), training: { id, wave }, unlocked: [elementId…] }. Mọi trường tuỳ chọn.
  function newGame(loadout, seed, opts) {
    init();
    var ld = normalizeLoadout(loadout), meta = metaDefaults(opts && opts.meta);
    if (state) {
      recycle(state.zombies, zombiePool); recycle(state.bullets, bulletPool);
      recycle(state.particles, particlePool); recycle(state.xpOrbs, orbPool); recycle(state.coins, coinPool);
      recycle(state.skillShots, shotPool); recycle(state.bolts, boltPool);
    }
    seedState = seed === undefined ? (Math.random() * 4294967296) >>> 0 : seed | 0;
    nextId = 1; died = false; healEmit = 0;
    var pc = CFG.player, wc = CFG.weapon, cx = CFG.world.w / 2, cy = CFG.world.h / 2, maxHp = pc.maxHp + meta.hpBonus;
    state = Game.state = {
      status: 'menu', time: 0, tick: 0, score: 0, kills: 0, wave: 0, waveKills: 0, waveTarget: 0, meta: meta, training: opts && opts.training || null,
      unlocked: opts && opts.unlocked || null, runKeys: 0, runStones: 0, speedMul: 1,                 // v21: chỉ tiêu wave · skill tree · phòng tập · hệ đã mở · chìa/linh thạch nhặt trong ván
      waveTime: 0, bossAlive: false,                       // v8: giây đã qua trong wave hiện tại; wave boss chỉ qua khi boss chết       // tick: số step đã chạy (nội bộ, dùng làm mốc "mỗi step 1 lần")
      level: 1, xp: 0, xpToNext: xpForLevel(1), pendingLevelUps: (opts && opts.training) ? CFG.training.levelUps : 0,
      barrier: null, relicFx: null, relics: [], relicRt: [], relicGoldMul: 1, relicRerolls: 0, relicUsed: {},   // v22: hàng rào boss {x,y,r} · relic mang · hiệu ứng gộp
      stats: { usedSkillIds: [], usedElements: [], skillsAtOnce: 0, frozenAtOnce: 0, soundHits: 0, holyFull: false, crystalBossKill: false, idle25: false, _active: false, _casts: [] },
      shake: 0,
      input: { moveX: 0, moveY: 0, aimX: cx, aimY: cy, firing: false, dash: false,
               skillQ: false, skillE: false, skillR: false },
      camera: { x: cx, y: cy, prevX: cx, prevY: cy },
      player: {
        x: cx, y: cy, prevX: cx, prevY: cy, vx: 0, vy: 0,        // vx,vy: nội bộ (quán tính)
        size: pc.size, hp: maxHp, maxHp: maxHp, speed: pc.speed * meta.speedMul,
        invuln: 0, aimAngle: 0, squash: 0, fireCooldown: 0,
        dashTime: -1,                                            // -1 = rảnh (≤ -iframeExtra: hết miễn thương)
        dashCooldown: 0, dashDirX: 0, dashDirY: 0,
        loadout: ld, weaponId: ld.weapon,
        channel: null,                                           // { key, id, time, max, x, y, radius } khi đang vận chiêu (R), ngược lại null
        charging: null,                                          // { key, id, t, max } khi đang gồng giữ phím (E gió), ngược lại null
        slowTime: 0, slowMul: 1, hasteTime: 0, hasteMul: 1,      // người chơi bị chậm / được tăng tốc (§13.2)
        buff: null,                                              // v18: { time, dmgMul, takenMul, speedMul, dashCdMul, prio } | null
        weaponMode: 0, weaponCharge: 0,                          // v14: mode vũ khí (chuột phải) · số giây đang gồng vũ khí
        shield: 0, noFire: 0, noSkill: 0, regenStall: 0, jump: null,                        // v9: bất tử do kỹ năng (giây) · cấm bắn (giây) · đang nhảy {fromX,..,t,airTime,index,done}
        skills: buildSkills(ld), skillPts: 0, skillLv: { Q: 0, E: 0, R: 0, F: 0 },   // cast theo id kỹ năng · v22: điểm skill + cấp 0..4 mỗi ô (+5% sát thương, +5% AOE/thời gian mỗi cấp)
        stats: { fireRate: wc.fireRate, damage: wc.damage * meta.dmgMul, bulletSpeed: wc.bulletSpeed, pierce: wc.pierce,
                 multishot: wc.multishot, magnetRadius: pc.magnetRadius, regen: pc.regen,
                 dashCooldown: CFG.dash.cooldown, cooldownMul: 1, durationMul: 1, areaMul: 1,
                 critChance: CFG.crit.chance, critMin: CFG.crit.min, critMax: CFG.crit.max },
        upgrades: {}
      },
      zombies: [], bullets: [], particles: [], xpOrbs: [], coins: [], runCoins: 0, skillShots: [], bolts: [],
      decoys: [], charmedCount: 0, magnetAll: 0                // v18: mồi nhử · số zombie đang bị mê hoặc · giây còn lại của Nam châm hòm thính
    };
    Z = state.zombies; B = state.bullets; P = state.particles; O = state.xpOrbs; CN = state.coins;
    SS = state.skillShots; BL = state.bolts;
    CTX.state = state;
    for (var mi = 0; mi < MODS.length; mi++) if (MODS[mi].reset) MODS[mi].reset(state);   // mỗi module tạo/dọn mảng state của nó
    if (CTX.relicInit) CTX.relicInit(state, opts || {});       // v22: relic mang (opts.relics) áp chỉ số đầu ván (js/core-relics.js)
    return state;
  }

  function buildSkills(ld) {
    var out = {};
    for (var i = 0; i < KEYS.length; i++) {
      var id = ld[KEYS[i]], def = CFG.skills[id];                   // Q2/E2: ld không có khoá → ô trống
      if (def && !CASTERS[id] && !warnedMissing[id]) {          // quên thẻ <script> js/el-*.js (nạp sau core.js) → kỹ năng im lặng không chạy
        warnedMissing[id] = true;
        console.error('[Game.Core] kỹ năng "' + id + '" chưa có module cài đặt — kiểm tra index.html đã nạp đủ js/el-*.js (fire, water, leaf, wind, lightning, earth, sound, ice, plasma, crystal, gravity, light, dark, phoenix, dragon, angel) sau core.js');
      }
      out[KEYS[i]] = { id: def ? id : null, name: def ? def.name : '', element: def ? def.element : '', type: def ? def.type : '',
                       cooldown: 0, cooldownMax: def ? def.cooldown : 0, active: 0, window: 0 };   // window: giây còn lại để bấm lại (tái kích hoạt); đang mở thì hồi chiêu đứng
    }
    return out;
  }

  // Skill tree (Game.Meta.bonuses()) → số mặc định an toàn khi thiếu.
  function metaDefaults(m) {
    m = m || {};
    return { dmgMul: m.dmgMul || 1, hpBonus: m.hpBonus || 0, expMul: m.expMul || 1, coinMul: m.coinMul || 1, healOnLevel: m.healOnLevel || 0, coinOnHit: m.coinOnHit || 0,
             speedMul: m.speedMul || 1, rerolls: m.rerolls || 0, bossDmgMul: m.bossDmgMul || 1, startSkill: !!m.startSkill, crateBonus: m.crateBonus || 0 };
  }

  // ---------------------------------------------------------------- luật trang bị (SPEC §11.1)
  function has(obj, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(obj, k); }

  // vũ khí → chỉ ô 'weapon'; skill type Q/E → ô Q hoặc E; type R → chỉ ô R. Mọi input lạ → false.
  function canEquip(id, slot) {
    init();
    if (slot === 'weapon') return has(CFG.weapons, id);
    if (!has(CFG.skills, id)) return false;
    var type = CFG.skills[id].type;
    if (slot === 'Q' || slot === 'E') return type === 'Q' || type === 'E';
    return slot === 'R' && (type === 'R' || type === 'Q' || type === 'E');     // v9: ô R nhận cả skill Q/E
  }

  // → {weapon,Q,E,R} hợp lệ, luôn là object mới. Ô sai/thiếu → CONFIG.loadout; Q và E không trùng nhau.
  function normalizeLoadout(l) {
    init();
    var src = l !== null && typeof l === 'object' && !Array.isArray(l) ? l : {};
    var out = {}, def = CFG.loadout, slots = ['weapon', 'Q', 'E', 'R'], i, id;
    for (i = 0; i < slots.length; i++) {
      id = has(src, slots[i]) ? src[slots[i]] : undefined;
      out[slots[i]] = canEquip(id, slots[i]) ? id : def[slots[i]];
    }
    if (out.E === out.Q) {                                    // không trùng: ô E lùi về mặc định, rồi tới skill Q/E đầu tiên khác
      var cand = [def.E];
      for (id in CFG.skills) cand.push(id);
      for (i = 0; i < cand.length; i++) {
        if (cand[i] !== out.Q && canEquip(cand[i], 'E')) { out.E = cand[i]; break; }
      }
    }
    if (out.R === out.Q || out.R === out.E) out.R = def.R;     // v9: skill Q/E đặt ở ô R không được trùng ô Q/E (def.R luôn type R)
    return out;
  }

  function xpForLevel(level) { return Math.round(CFG.xp.base * Math.pow(level, CFG.xp.exp)); }

  // ---------------------------------------------------------------- spawn / remove (API công khai)
  function waveMuls(n) {
    var W = CFG.waves;
    var lf = W.lateFrom || 12, g = n <= lf ? Math.pow(W.growth, n - 1) : Math.pow(W.growth, lf - 1) * Math.pow(W.lateGrowth || W.growth, n - lf);   // v22b: sau wave 12 máu ×1.055/wave                        // v21: máu & sát thương ×growth (1.04) mỗi wave; tốc chạy +speedGrowth/wave (trần speedMulMax)
    mulOut.hp = g; mulOut.dmg = Math.pow(W.dmgGrowth || W.growth, n - 1);   // v22: sát thương zombie +2%/wave (máu vẫn ×growth)
    mulOut.spd = Math.min(W.speedMulMax, 1 + W.speedGrowth * (n - 1));
    return mulOut;
  }

  function makeZombie() {
    return { id: 0, type: '', x: 0, y: 0, prevX: 0, prevY: 0, r: 0, hp: 0, maxHp: 0, speed: 0, damage: 0,
             color: '', xp: 0, score: 0, hitFlash: 0, squash: 0, vx: 0, vy: 0, burnTime: 0, burnDps: 0,
             slow: 0, slowTime: 0,                                // làm chậm (0..1) + giây còn lại
             stunTime: 0,                                         // choáng: > 0 → không di chuyển, không gây sát thương chạm
             chill: 0, chillTime: 0, frozenTime: 0, markTime: 0, liftTime: 0, liftMax: 0, _iceSlow: false, dazzleTime: 0, stopTime: 0, ticks: 0, tickTime: 0, storedDmg: 0,
             acidTime: 0, acidDps: 0, vulnTime: 0, vulnMul: 1, charmed: false, _tgt: null, _ct: 0, _cc: 0,
             ai: null, ctl: false, immune: false, big: false, bossId: '', noCount: false, scale: 1, noContact: false, empT: 0, flying: false, hidden: false, absorb: null,   // v21: AI quái đặc biệt, điều khiển riêng, bất tử (Wizard), miniboss/boss, không tính vào chỉ tiêu wave   // v18: acid, dễ tổn thương, mê hoặc   // v9: lạnh, đóng băng, dấu, bị nhấc
             mass: 1, _dead: false, _novaId: 0, _wallId: 0, _pz: -1,   // _pz: step gần nhất đã chịu độc       // _novaId/_wallId: sóng R / tường E gần nhất đã trúng (mỗi cái 1 lần)
             _orbT: new Float64Array(X.orbHitSlots).fill(-1e9) };   // lần cuối mỗi cầu quay đánh zombie này
  }

  function spawnZombie(type, x, y) {
    var def = CFG.zombies[type];
    if (!def || Z.length >= zombieCap) return null;           // hết pool → bỏ qua
    var n = Math.max(1, state.wave), W = CFG.waves, m = waveMuls(n);
    var z = zombiePool.pop() || makeZombie();
    z.id = nextId++; z.type = type;
    z.x = z.prevX = x; z.y = z.prevY = y;
    z.r = def.r; z.color = def.color;
    z.maxHp = z.hp = def.hp * m.hp * W.difficulty;
    z.speed = def.speed * m.spd; z.damage = def.damage * m.dmg;
    z.xp = def.xp; z.score = def.score;
    z.hitFlash = 0; z.squash = 0; z.vx = 0; z.vy = 0; z.burnTime = 0; z.burnDps = 0;
    z.slow = 0; z.slowTime = 0; z.stunTime = 0;
    z.chill = 0; z.chillTime = 0; z.frozenTime = 0; z.markTime = 0; z.liftTime = 0; z.liftMax = 0; z._iceSlow = false; z.dazzleTime = 0; z.stopTime = 0; z.ticks = 0; z.tickTime = 0; z.storedDmg = 0;
    z.acidTime = 0; z.acidDps = 0; z.vulnTime = 0; z.vulnMul = 1; z.charmed = false; z._tgt = null; z._ct = 0; z._cc = 0;
    z.ai = null; z.ctl = false; z.immune = false; z.big = false; z.bossId = ''; z.noCount = false; z.scale = m.dmg;
    z.noContact = false; z.empT = 0; z.flying = false; z.hidden = false; z.absorb = null;
    z._orbT.fill(-1e9); z._novaId = 0; z._wallId = 0; z._pz = -1;
    z.mass = (def.r * def.r) / 196; z._dead = false;          // r=14 → khối lượng 1
    Z.push(z);
    return z;
  }

  // Swap-pop. KHÔNG gọi giữa chừng update (làm lệch chỉ số trong spatial hash).
  function removeZombie(index) {
    var z = Z[index], last = Z.pop();
    if (index < Z.length) Z[index] = last;
    z._dead = true;                                           // đạn lá còn giữ tham chiếu sẽ thấy mục tiêu đã mất (spawnZombie đặt lại false)
    zombiePool.push(z);
  }

  // Mọi đạn (orb thường + lá) đi qua đây. Field riêng: hits (id đã trúng), fx (hiệu ứng trúng đòn), _target/_homeR/_retry (lá).
  function acquireBullet(x, y, angle, speed, r, damage, pierce) {
    if (B.length >= CFG.pools.bullets) return null;
    var b = bulletPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0, r: 0, damage: 0, pierce: 0, life: 0, hits: [],
                                  kind: 'orb', targetId: 0, turnRate: 0, scale: 1, fx: NO_WEAPON, _target: null, _homeR: 0, _retry: 0,
                                  fall: 0, _fallV: 0, _speed: 0 };           // fall: giây rơi còn lại (> 0 = lá đang rơi, chưa va chạm/nhắm)
    b.x = b.prevX = x; b.y = b.prevY = y;
    b.vx = Math.cos(angle) * speed; b.vy = Math.sin(angle) * speed;
    b.r = r; b.damage = damage; b.pierce = pierce; b.life = CFG.weapon.bulletLife;
    b.hits.length = 0;                                        // id zombie đã trúng (xuyên không trúng 2 lần)
    b.kind = 'orb'; b.targetId = 0; b.turnRate = 0; b.scale = 1; b.fx = NO_WEAPON; b._target = null; b._homeR = 0; b._retry = 0;
    b.fall = 0; b._fallV = 0; b._speed = 0;
    B.push(b);
    return b;
  }

  // Đạn orb; hiệu ứng trúng đòn + chỉ số riêng (damageMul, speedMul, bulletScale) theo vũ khí đang đeo.
  function spawnBullet(x, y, angle) {
    var st = state.player.stats, wd = CFG.weapons[state.player.weaponId] || NO_WEAPON, sc = wd.bulletScale || 1;
    var dmg = st.damage * (wd.damageMul || 1) , pierce = wd.pierceAll ? 1e9 : (wd.basePierce || 0), spd = st.bulletSpeed * (wd.speedMul || 1);
    if (wd.pierceAs === 'damage') dmg *= 1 + 0.2 * st.pierce;                 // v14: Xuyên → +20% sát thương
    else if (!wd.pierceAs || wd.pierceAs === 'pierce') pierce += st.pierce;
    var b = acquireBullet(x, y, angle, spd, CFG.weapon.bulletRadius * sc, dmg, pierce);
    if (b) { b.fx = wd; b.scale = sc; if (wd.bulletKind) b.kind = wd.bulletKind; if (wd.range) b.life = wd.range / spd; }
    return b;
  }

  // Lá tự nhắm (vũ khí Cành cây ma thuật + lá của Đại thụ). scale 1 = cỡ thường; target có thể null (tự tìm sau).
  function spawnLeaf(x, y, angle, speed, damage, pierce, scale, target, turnRate, homeR) {
    var b = acquireBullet(x, y, angle, speed, CFG.weapon.bulletRadius * scale, damage, pierce);
    if (!b) return null;
    b.kind = 'leaf'; b.scale = scale; b.turnRate = turnRate; b._homeR = homeR;
    b._target = target || null; b.targetId = target ? target.id : 0;
    return b;
  }

  // v17: Game.lowFx (điện thoại; main đặt TRƯỚC khi init, đọc lúc chạy) → số hạt ×0.5 và tối đa LOW_FX_PARTICLES hạt sống:
  // đầy thì tái dùng hạt theo con trỏ vòng (xấp xỉ "cắt hạt cũ nhất", O(1)), không cấp thêm.
  var LOW_FX_PARTICLES = 300, LOW_FX_KILL_PARTICLES = 5, lowCursor = 0;
  function spawnParticles(x, y, color, count, speed) {
    var life = CFG.fx.particleLife, low = !!Game.lowFx, cap = low ? Math.min(LOW_FX_PARTICLES, CFG.pools.particles) : CFG.pools.particles;
    if (low) count = Math.round(count * 0.5);
    for (var i = 0; i < count; i++) {
      var p;
      if (P.length >= cap) {
        if (!low) return;
        lowCursor = (lowCursor + 1) % P.length;
        p = P[lowCursor];
      } else {
        p = particlePool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 0, color: '' };
        P.push(p);
      }
      var a = rnd() * 6.2831853, sp = speed * rndRange(0.4, 1);
      p.x = p.prevX = x; p.y = p.prevY = y;
      p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp;
      p.life = p.maxLife = life * rndRange(0.6, 1);
      p.size = rndRange(2, 5); p.color = color;
    }
  }


  function spawnXpOrb(x, y, value) {
    if (O.length >= CFG.pools.xpOrbs) { addXp(value); return; }   // pool đầy: trả XP thẳng, không mất
    var o = orbPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, value: 0, r: 0, vx: 0, vy: 0, pulled: false };
    var a = rnd() * 6.2831853, sp = rndRange(30, 80);
    o.x = o.prevX = x; o.y = o.prevY = y; o.vx = Math.cos(a) * sp; o.vy = Math.sin(a) * sp;
    o.value = value; o.pulled = false;
    o.r = CFG.xp.orbRadius * (value >= 10 ? 1.6 : value >= 3 ? 1.25 : 1);
    O.push(o);
  }

  // Xu: zombie chết rơi theo coins.dropChance[type] (≥ 1 = chắc chắn, không tốn RNG); boss rơi 1 đồng to giá bossValue.
  function dropCoin(z) {
    var C = CFG.coins, chance = C.dropChance[z.type] || 0;
    if (chance <= 0 || (chance < 1 && rnd() >= chance)) return;
    var boss = z.type === 'boss', value = boss ? C.bossValue : C.value;
    if (CN.length >= CFG.pools.coins) { state.runCoins += value; emit('coinPicked', { value: value }); return; }   // pool đầy: nhặt thẳng, không mất
    var c = coinPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, value: 0, r: 0, vx: 0, vy: 0, pulled: false };
    var a = rnd() * 6.2831853, sp = rndRange(30, 80);
    c.x = c.prevX = z.x; c.y = c.prevY = z.y; c.vx = Math.cos(a) * sp; c.vy = Math.sin(a) * sp;
    c.value = value; c.pulled = false; c.r = boss ? C.radius * 2 : C.radius;
    CN.push(c);
  }

  function addXp(v) {
    var s = state;
    s.xp += v * s.meta.expMul;                                // skill tree: +% EXP nhận
    while (s.xp >= s.xpToNext) {
      s.xp -= s.xpToNext;
      s.level++;
      if (s.meta.healOnLevel) healPlayer(s.player.maxHp * s.meta.healOnLevel);   // skill tree: hồi % máu khi lên cấp
      s.xpToNext = xpForLevel(s.level);
      s.pendingLevelUps++;
      emit('levelUp', { level: s.level });
    }
  }

  // ---------------------------------------------------------------- update
  function savePrev() {
    var s = state, p = s.player, c = s.camera, i, e;
    p.prevX = p.x; p.prevY = p.y; c.prevX = c.x; c.prevY = c.y;
    for (i = 0; i < Z.length; i++) { e = Z[i]; e.prevX = e.x; e.prevY = e.y; }
    for (i = 0; i < B.length; i++) { e = B[i]; e.prevX = e.x; e.prevY = e.y; }
    for (i = 0; i < P.length; i++) { e = P[i]; e.prevX = e.x; e.prevY = e.y; }
    for (i = 0; i < O.length; i++) { e = O[i]; e.prevX = e.x; e.prevY = e.y; }
    for (i = 0; i < CN.length; i++) { e = CN[i]; e.prevX = e.x; e.prevY = e.y; }
    for (i = 0; i < SS.length; i++) { e = SS[i]; e.prevX = e.x; e.prevY = e.y; }
    for (i = 0; i < MODS.length; i++) if (MODS[i].savePrev) MODS[i].savePrev(s);
  }

  function bossExists() {
    for (var i = 0; i < Z.length; i++) if (!Z[i]._dead && Z[i].type === 'boss') return true;
    return false;
  }

  function updatePlayer(dt) {
    var p = state.player, inp = state.input, D = CFG.dash;
    var mx = inp.moveX || 0, my = inp.moveY || 0, len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }

    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    if (p.jump) {                                             // đang nhảy (Trọng lực R): bay parabol do Render vẽ; không lái, không dash; module xử lý lúc đáp
      var j = p.jump;
      j.t = Math.min(j.airTime, j.t + dt);
      p.x = j.fromX + (j.toX - j.fromX) * (j.t / j.airTime); p.y = j.fromY + (j.toY - j.fromY) * (j.t / j.airTime);
      p.vx = 0; p.vy = 0;
      if (j.t >= j.airTime) j.done = true;
      return;
    }
    if (inp.dash && p.dashCooldown <= 0 && p.dashTime <= 0 && !p.channel) {   // hướng = đang đi, đứng yên thì theo nòng; vận chiêu thì không dash
      var dl = Math.hypot(mx, my);
      // aimAngle chỉ được cập nhật SAU bước di chuyển, nên tính lại từ input hiện tại
      var ang = Math.atan2(inp.aimY - p.y, inp.aimX - p.x);
      p.dashDirX = dl > 1e-3 ? mx / dl : Math.cos(ang);
      p.dashDirY = dl > 1e-3 ? my / dl : Math.sin(ang);
      p.dashTime = D.duration;
      p.dashCooldown = p.stats.dashCooldown * (p.buff ? p.buff.dashCdMul : 1);
      emit('playerDash', { dirX: p.dashDirX, dirY: p.dashDirY });
    }

    if (p.channel && !p.channel.mobile) {                     // vận chiêu R: đứng yên (vx,vy về 0), vẫn nhận sát thương
      p.vx = 0; p.vy = 0;
    } else if (p.dashTime > 0) {                              // đang dash: giữ vận tốc dash, không lái
      p.vx = p.dashDirX * D.speed; p.vy = p.dashDirY * D.speed;
    } else {                                                  // v → vận tốc đích theo hàm mũ: hết dash thì hoà dần về tốc độ đi bộ
      var damp = Math.exp(-X.friction * dt);
      var spd = p.speed * (p.buff ? p.buff.speedMul : 1) * (p.slowTime > 0 ? p.slowMul : 1) * (p.hasteTime > 0 ? p.hasteMul : 1) * (p.charging || (p.channel && p.channel.mobile) ? (state.relicFx && state.relicFx.chargeSlow ? 1 - state.relicFx.chargeSlow : CFG.charge.moveMul) : 1) * (p.weaponCharge > 0 && inp.firing ? 1 - (state.relicFx && state.relicFx.chargeSlow !== undefined ? Math.min(CFG.weapons[p.weaponId].chargeSlow || 0, state.relicFx.chargeSlow) : (CFG.weapons[p.weaponId].chargeSlow || 0)) : 1);   // v21: gồng Cung thiên sứ mode 1 chậm 40%
      p.vx = p.vx * damp + mx * spd * (1 - damp);
      p.vy = p.vy * damp + my * spd * (1 - damp);
    }
    p.x += p.vx * dt; p.y += p.vy * dt;                       // v21: bản đồ vô tận — không còn tường

    if (p.dashTime > -D.iframeExtra) {                        // dashTime chạy qua 0 xuống -iframeExtra (cửa sổ miễn thương), rồi về -1
      p.dashTime -= dt;
      if (p.dashTime <= -D.iframeExtra) p.dashTime = -1;
    }
  }

  // Zombie gần CON TRỎ nhất, trong `range` quanh người chơi (lúc bắn: duyệt tuyến tính, 1 lần/phát).
  function cursorTarget(range) {
    var p = state.player, inp = state.input, best = null, bd = Infinity, r2 = range * range;
    for (var i = 0; i < Z.length; i++) {
      var z = Z[i], dx = z.x - p.x, dy = z.y - p.y;
      if (z._dead || dx * dx + dy * dy > r2) continue;
      var cx = z.x - inp.aimX, cy = z.y - inp.aimY, d = cx * cx + cy * cy;
      if (d < bd) { bd = d; best = z; }
    }
    return best;
  }

  // Bắn: phát thường (đạn qua spawnBullet / custom của module), hoặc vũ khí gồng (wd.chargeable, hoặc wd.chargeMode == weaponMode):
  // giữ firing = gồng, nhả (hoặc đủ maxHold) = bắn với số giây đã gồng. Gồng vũ khí KHÔNG làm chậm người chơi.
  // multishotAs/pierceAs ≠ mặc định: Core không nhân đạn — module/spawnBullet tự diễn giải st.multishot/st.pierce.
  // v24b: input.fireAim {x,y} (auto trên máy tính) → vũ khí nhắm vào đó; kỹ năng vẫn dùng aimX/aimY (chuột). Đổi tạm trong lúc bắn để mọi module vũ khí thấy cùng một hướng.
  function updateShooting(dt) {
    var inp = state.input, fa = inp.fireAim, mx = inp.aimX, my = inp.aimY;
    if (fa) { inp.aimX = fa.x; inp.aimY = fa.y; }
    try { updateShootingInner(dt); } finally { if (fa) { inp.aimX = mx; inp.aimY = my; } }
  }
  function updateShootingInner(dt) {
    var p = state.player, inp = state.input, st = p.stats;
    var wd = CFG.weapons[p.weaponId] || NO_WEAPON, leaf = !!wd.homingRange, custom = WEAPON_FIRE[p.weaponId];
    if (inp.toggleMode) {                                     // chuột phải (main đặt, Core tiêu thụ): đổi mode của vũ khí có `modes`
      inp.toggleMode = false;
      if (wd.modes > 1) { p.weaponMode = (p.weaponMode + 1) % wd.modes; p.weaponCharge = 0; emit('weaponMode', { mode: p.weaponMode }); }
    }
    var canFire = !p.channel && !p.charging && !p.jump && !(p.noFire > 0);   // không bắn khi vận chiêu / gồng kỹ năng / nhảy
    p.aimAngle = Math.atan2(inp.aimY - p.y, inp.aimX - p.x);
    p.fireCooldown -= dt;
    var rateMul = wd.fireRateMuls ? wd.fireRateMuls[p.weaponMode] : (wd.fireRateMul || 1);
    var chargeable = custom && (wd.chargeable || (wd.chargeMode !== undefined && wd.chargeMode === p.weaponMode)), charge = 0;
    if (chargeable) {
      if (p.fireCooldown >= 0 || !canFire) { p.weaponCharge = 0; return; }
      if (inp.firing) {
        p.weaponCharge = Math.min(wd.maxHold, p.weaponCharge + dt);
        if (p.weaponCharge < wd.maxHold) return;              // chưa đầy: tiếp tục gồng
      } else if (p.weaponCharge <= 0) return;
      charge = p.weaponCharge; p.weaponCharge = 0;
    } else {
      p.weaponCharge = 0;
      if (p.fireCooldown >= 0) return;
      if (!inp.firing || !canFire) { if (p.fireCooldown < 0) p.fireCooldown = 0; return; }
    }
    var shot = true, dm = wd.damageMul || 1, wm = (CTX.relicSkillMul ? CTX.relicSkillMul(p.weaponId, wd) : 1) * (CFG.balance[p.weaponId] || 1);
    st.damage *= wm; weaponKill = true;                       // v22: relic hệ / Aura / Job application nhân tạm vào sát thương gốc trong lúc bắn (cả đạn thường lẫn vũ khí riêng)
    try {
    if (custom) {
      rebuildHash();                                          // phase bắn chạy TRƯỚC phase kỹ năng: dựng lại hash để custom (dao găm, vuốt rồng) truy vấn đúng
      shot = custom(p, wd, st, charge);                       // vũ khí không đạn / gồng: false = không có mục tiêu → không bắn
    } else {
      var bundled = wd.multishotAs && wd.multishotAs !== 'shots';   // Đa nòng không thêm viên (làm việc khác) → 1 viên
      var n = bundled ? 1 : st.multishot, step = CFG.weapon.spreadDeg * Math.PI / 180, muzzle = p.size / 2 + 4;
      var per = wd.shards || 1;                                // Tinh thể kỳ lạ: nhiều mảnh xoè hình quạt (xem bên dưới)
      var tgt = leaf ? cursorTarget(wd.homingRange) : null;   // lá: zombie gần con trỏ nhất trong tầm; không có → bay về con trỏ
      var base = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : p.aimAngle;
      if (per > 1 && !leaf) {                                 // v12: tổng = shards + (multishot − 1), xoè đều, mỗi viên cách shardStepDeg
        var total = per + n - 1, ss = (wd.shardStepDeg || 8) * Math.PI / 180;
        for (var sj = 0; sj < total; sj++) {
          var sa = base + (sj - (total - 1) / 2) * ss;
          spawnBullet(p.x + Math.cos(sa) * muzzle, p.y + Math.sin(sa) * muzzle, sa);
        }
        n = 0;
      }
      for (var k = 0; k < n; k++) {
        var a = base + (k - (n - 1) / 2) * step, mx = p.x + Math.cos(a) * muzzle, my = p.y + Math.sin(a) * muzzle;
        if (!leaf) { spawnBullet(mx, my, a); continue; }
        spawnLeaf(mx, my, a, st.bulletSpeed, st.damage * dm, st.pierce, 1, tgt, wd.turnRate, wd.homingRange);
        if (rnd() < wd.extraChance) {                         // thêm lá nhỏ bay theo ngay sau, cùng mục tiêu
          spawnLeaf(mx - Math.cos(a) * 10, my - Math.sin(a) * 10, a + rndRange(-0.1, 0.1), st.bulletSpeed,
                    st.damage * dm * wd.extraDamageMul, st.pierce, wd.extraScale, tgt, wd.turnRate, wd.homingRange);
        }
      }
    }
    } finally { st.damage /= wm; weaponKill = false; }
    if (shot) {
      p.squash = Math.max(p.squash, CFG.fx.squashAmount * 0.5);
      p.vx -= Math.cos(p.aimAngle) * X.recoil; p.vy -= Math.sin(p.aimAngle) * X.recoil;
      p.fireCooldown += 1 / (st.fireRate * rateMul);          // giữ phần dư dưới 1 step
      emit('shoot', { element: wd.element });
    }
    if (p.fireCooldown < 0) p.fireCooldown = 0;
  }


  // ---------------------------------------------------------------- thiêu đốt + kỹ năng (SPEC §9)
  // dmgMul = stats.damage / weapon.damage: nhân vào MỌI sát thương kỹ năng và burnDps.
  function dmgMul() { return state.player.stats.damage / CFG.weapon.damage; }

  // Tia sét chỉ để Render vẽ (zíc-zắc). strike(): báo cho Audio.
  function addBolt(x1, y1, x2, y2, life, width, style) {      // style: 'lightning'|'plasma'|'crystal'|'whip'
    if (BL.length >= CFG.pools.bolts) return null;
    var b = boltPool.pop() || { x1: 0, y1: 0, x2: 0, y2: 0, life: 0, maxLife: 0, width: 0, style: 'lightning' };
    b.x1 = x1; b.y1 = y1; b.x2 = x2; b.y2 = y2; b.life = b.maxLife = life; b.width = width; b.style = style || 'lightning';
    BL.push(b);
    return b;
  }
  function strike(x, y) { emit('lightningStrike', { x: x, y: y }); }
  function updateBolts(dt) {
    for (var i = BL.length - 1; i >= 0; i--) {
      var b = BL[i];
      b.life -= dt;
      if (b.life > 0) continue;
      var last = BL.pop();
      if (i < BL.length) BL[i] = last;
      boltPool.push(b);
    }
  }

  // Sát thương theo thời gian (dps·dt) có tính Chói lóa; chết → killZombie. Không flash/event.
  function dot(z, dmg) {
    if (takeDmg(z, dmg)) killZombie(z);
  }

  function rebuildHash() {                                    // vị trí đầu step; hashPad bù phần dịch chuyển
    hash.clear();
    for (var i = 0; i < Z.length; i++) hash.insert(i, Z[i].x, Z[i].y);
  }

  function compactDead() {                                    // dọn xác (lùi để swap-pop an toàn)
    for (var i = Z.length - 1; i >= 0; i--) if (Z[i]._dead) removeZombie(i);
  }

  // Sát thương kỹ năng lên 1 zombie. Cố ý KHÔNG emit zombieHit (nova có thể trúng 300 con → bão event).
  // v16: mọi sát thương lên zombie qua đây — nhân Chói lóa (+20%); đang Ngưng đọng thời gian (state.timeStop) thì chỉ TÍCH LUỸ vào z.storedDmg
  // (zombie không chết giữa chừng), trả true nếu hp ≤ 0.
  function takeDmg(z, d, noAcid) {                            // noAcid: độc acid không tự nhân +15% lên chính nó
    if (z.immune) return false;                               // v21: bất tử (Wizard, Magician, sâu chui đất…): không nhận sát thương
    var tm = 1;                                               // v18: Chói lóa / dễ tổn thương / acid — không cộng dồn, lấy lớn nhất
    if (z.dazzleTime > 0) tm = CFG.dazzle.dmgMul;
    if (z.vulnTime > 0 && z.vulnMul > tm) tm = z.vulnMul;
    if (!noAcid && z.acidTime > 0 && CFG.acid.vuln > tm) tm = CFG.acid.vuln;
    d *= tm;
    if (z.absorb) d = z.absorb(z, d);                         // v21: boss có giáp (Last Warrior) — hàm hấp thụ đặt trên zombie, trả sát thương còn lại xuống máu
    if (z.ticks > 0) d *= 1 + CFG.weapons.clockHand.stackDmg * z.ticks;   // Kim đồng hồ: +5% sát thương nhận mỗi cộng dồn
    if (z.big) d *= state.meta.bossDmgMul;                    // skill tree: +% sát thương lên boss/miniboss
    if (state.timeStop) { z.storedDmg += d; return false; }
    z.hp -= d;
    return z.hp <= 0;
  }

  // Hết Ngưng đọng: áp 1 lần lượng sát thương đã tích × mul.
  function releaseStored(z, mul) {
    var d = z.storedDmg * mul;
    z.storedDmg = 0;
    if (!(d > 0)) return;
    z.hp -= d; z.hitFlash = CFG.fx.hitFlash; z.squash = CFG.fx.squashAmount;
    if (z.hp <= 0) killZombie(z);
  }

  // Skill tree "Đánh trúng có 3% rơi thêm 1 xu": gọi mỗi đòn trúng (đạn / sát thương kỹ năng). Không tốn RNG khi chưa có nút.
  function hitCoin() {
    if (state.meta.coinOnHit && rnd() < state.meta.coinOnHit) { state.runCoins += 1; emit('coinPicked', { value: 1 }); }
  }

  // v22 (mục 37): chí mạng — mỗi đòn trúng (đạn / sát thương kỹ năng) có critChance (gốc 4%) nhân ×critMin..critMax. Không áp cho sát thương theo thời gian (dot/burn/acid).
  function critDmg(z, d) {
    var st = state.player.stats;
    if (st.critChance > 0 && rnd() < st.critChance) {
      var m = st.critMin + rnd() * (st.critMax - st.critMin);
      emit('zombieCrit', { x: z.x, y: z.y, mult: m, damage: d * m });
      return d * m;
    }
    return d;
  }

  function skillDamage(z, dmg, fromX, fromY, knock) {
    var dead = takeDmg(z, critDmg(z, dmg));
    hitCoin();
    z.hitFlash = CFG.fx.hitFlash; z.squash = CFG.fx.squashAmount;
    if (knock && z.stopTime <= 0) {
      var dx = z.x - fromX, dy = z.y - fromY, d = Math.hypot(dx, dy) || 1, k = knock / z.mass;
      z.vx += (dx / d) * k; z.vy += (dy / d) * k;
    }
    if (dead) killZombie(z);
  }

  // Vụ nổ tròn qua spatial hash: sát thương + (tuỳ chọn) burn + đẩy lùi. Trả về số zombie bị trúng.
  function blast(x, y, radius, dmg, burnDps, burnT, knock) {
    var hits = 0;
    hash.query(x, y, radius + maxR + X.hashPad, near2);
    for (var k = 0; k < near2.length; k++) {
      var z = Z[near2[k]];
      if (z._dead) continue;
      var dx = z.x - x, dy = z.y - y, rr = radius + z.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      if (burnT > 0) CTX.applyBurn(z, burnDps, burnT);
      skillDamage(z, dmg, x, y, knock);
      hits++;
    }
    return hits;
  }

  // Quả bay của kỹ năng (skillShots): kind 'meteor' | 'seed' | 'gas'; xuất phát từ người chơi theo góc a.
  // Quả bay trống (module nguyên tố tự điền x,y,prevX,prevY,...). hits: id zombie đã trúng (lốc xuyên); tx,ty,t,flightTime,sx,sy: tảng đá.
  function newShot(kind, id) {
    if (SS.length >= CFG.pools.skillShots) return null;
    var m = shotPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0, r: 0, traveled: 0, kind: '', defId: '', mul: 1,
                                hits: [], tx: 0, ty: 0, t: 0, flightTime: 0, sx: 0, sy: 0, scale: 1, area: 1, dur: 1 };
    m.area = state.player.stats.areaMul; m.dur = state.player.stats.durationMul;   // v13: chốt hệ số lúc tung
    m.scale = 1; m.vx = 0; m.vy = 0; m.r = 0; m.traveled = 0; m.kind = kind; m.defId = id; m.mul = dmgMul();
    m.hits.length = 0; m.tx = m.ty = m.t = m.flightTime = m.sx = m.sy = 0;
    SS.push(m);
    return m;
  }

  function pushShot(kind, id, def, a) {
    var m = newShot(kind, id);
    if (!m) return null;
    var p = state.player, c = Math.cos(a), s = Math.sin(a), off = p.size / 2 + def.radius;
    m.x = m.prevX = p.x + c * off; m.y = m.prevY = p.y + s * off;
    m.vx = c * def.speed; m.vy = s * def.speed; m.r = def.radius;
    return m;
  }

  function removeShot(i) {
    var m = SS[i], last = SS.pop();
    if (i < SS.length) SS[i] = last;
    shotPool.push(m);
  }

  function aimAngleNow() { var p = state.player, inp = state.input; return Math.atan2(inp.aimY - p.y, inp.aimX - p.x); }

  // ---------------------------------------------------------------- hệ Lá (SPEC §12)
  // Zombie gần (x,y) nhất trong `range` (spatial hash); bỏ qua zombie đã chết và (nếu có b) zombie lá b đã trúng.
  function nearestZombie(x, y, range, b) {
    hash.query(x, y, range, near);
    var best = null, bd = range * range;
    for (var k = 0; k < near.length; k++) {
      var z = Z[near[k]];
      if (z._dead || (b && b.hits.indexOf(z.id) !== -1)) continue;
      var dx = z.x - x, dy = z.y - y, d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = z; }
    }
    return best;
  }

  function launchLeaf(b) {
    var z = nearestZombie(b.x, b.y, b._homeR, b), a = z ? Math.atan2(z.y - b.y, z.x - b.x) : Math.PI / 2;
    b.vx = Math.cos(a) * b._speed; b.vy = Math.sin(a) * b._speed;
    b._target = z; b.targetId = z ? z.id : 0; b._retry = 0;
  }

  // Lá xoay vận tốc dần về mục tiêu (≤ turnRate rad/s). Mất mục tiêu → zombie gần nhất trong _homeR; không có → bay thẳng.
  function steerLeaf(b, dt) {
    var z = b._target;
    if (z && (z._dead || z.id !== b.targetId)) { z = null; b._target = null; b.targetId = 0; }   // chết / object đã tái dùng
    if (!z) {
      b._retry -= dt;
      if (b._retry > 0) return;
      z = nearestZombie(b.x, b.y, b._homeR, b);
      if (!z) { b._retry = X.leafRetry; return; }
      b._target = z; b.targetId = z.id;
    }
    var cur = Math.atan2(b.vy, b.vx), d = Math.atan2(z.y - b.y, z.x - b.x) - cur, lim = b.turnRate * dt;
    d -= 6.2831853 * Math.round(d / 6.2831853);               // góc ngắn nhất
    d = d > lim ? lim : d < -lim ? -lim : d;
    var sp = Math.hypot(b.vx, b.vy);
    b.vx = Math.cos(cur + d) * sp; b.vy = Math.sin(cur + d) * sp;
  }

  // Thiên thạch / hạt mầm / quả ga: quét đoạn prev→cur vs zombie (hash), nổ ở zombie đầu tiên / hết range / chạm biên.
  function updateSkillShots(dt) {
    var reach = maxR + X.hashPad, i, k;
    for (i = SS.length - 1; i >= 0; i--) {
      var m = SS[i], def = CFG.skills[m.defId], hit = false, su = SHOT_UPDATE[m.kind];
      if (su) { if (su(m, def, dt)) removeShot(i); continue; }      // quả bay riêng của module (lốc xuyên, tảng đá vòng cung)
      m.x += m.vx * dt; m.y += m.vy * dt; m.traveled += def.speed * dt;
      if (m.traveled >= def.range) {
        hit = true;
      } else {
        var sx = m.x - m.prevX, sy = m.y - m.prevY, len2 = sx * sx + sy * sy, bt = 2;
        hash.query((m.x + m.prevX) / 2, (m.y + m.prevY) / 2, Math.sqrt(len2) / 2 + m.r + reach, near);
        for (k = 0; k < near.length; k++) {
          var z = Z[near[k]];
          if (z._dead) continue;
          var t = len2 > 0 ? ((z.x - m.prevX) * sx + (z.y - m.prevY) * sy) / len2 : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          var dx = z.x - (m.prevX + sx * t), dy = z.y - (m.prevY + sy * t), rr = z.r + m.r;
          if (dx * dx + dy * dy < rr * rr && t < bt) bt = t;
        }
        if (bt <= 1) { m.x = m.prevX + sx * bt; m.y = m.prevY + sy * bt; hit = true; }
      }
      if (hit) {
        EXPLODE[m.kind](m, def);
        var last = SS.pop();
        if (i < SS.length) SS[i] = last;
        shotPool.push(m);
      }
    }
  }

  // R pha 1 — vận chiêu (lửa & nước): đứng yên, không bắn/dash, KHÔNG miễn thương. Hết castTime → FINISHERS[id].
  // (x, y, radius) = mục tiêu chốt lúc nhấn: người chơi (Hoả ngục) hoặc con trỏ đã kẹp tầm (Vòi rồng).
  // mobile = true (lưỡi kiếm pha lê): vẫn đi được (× charge.moveMul) nhưng không bắn; thời gian = def.castTime || def.windup.
  function beginChannel(key, slot, def, x, y, invulnerable, mobile) {
    var p = state.player, t = def.castTime || def.windup;
    var st = p.stats;                                         // v13: radius đã nhân areaMul; area/dur chốt lúc tung cho finisher
    p.channel = { key: key, id: slot.id, time: t, max: t, x: x, y: y, radius: (def.radius || 0) * st.areaMul, invulnerable: !!invulnerable, mobile: !!mobile,
                  area: st.areaMul, dur: st.durationMul, kDm: kDm, kF: kF, kDur: kDur };
    if (p.dashTime > 0) p.dashTime = -1;                      // đang dash thì dừng (mất miễn thương của dash)
    if (!mobile) { p.vx = 0; p.vy = 0; }
  }

  // ---------------------------------------------------------------- hệ Nước (SPEC §11.2)
  // Con trỏ (toạ độ thế giới) kẹp trong `range` quanh người chơi và trong world → tp.
  function aimPoint(range) {
    var p = state.player, inp = state.input, dx = inp.aimX - p.x, dy = inp.aimY - p.y, d = Math.hypot(dx, dy);
    if (d > range) { dx *= range / d; dy *= range / d; }
    tp.x = p.x + dx; tp.y = p.y + dy;
    return tp;
  }

  // Cho hệ đạn của địch (sau này): vòng tròn (x,y,r) có chạm tường nào không.
  function blocksAt(x, y, r) {
    if (!state) return false;
    for (var mi = 0; mi < MODS.length; mi++) if (MODS[mi].blocks && MODS[mi].blocks(x, y, r)) return true;   // tường đất, trụ đất
    return false;
  }

  var EXPLODE = {};                                           // theo skillShot.kind: module đăng ký qua mod.explodes
  var CASTERS = {};                                           // id kỹ năng → hàm tung (module đăng ký qua mod.casters)
  var REENTER = {};                                           // id kỹ năng → hàm khi bấm lại trong slot.window (mod.reenter)
  var FINISHERS = {};                                         // hết vận chiêu R → hàm thả (mod.finishers)

  function castSkill(key) {
    var p = state.player, slot = p.skills[key], cast = slot.id && CASTERS[slot.id];
    if (state.player.jump || state.player.noSkill > 0) return;   // đang nhảy / khiên cấp tốc: không tung kỹ năng
    if (slot.window > 0 && REENTER[slot.id]) {                // v14: bấm lại trong cửa sổ (Đuôi rồng nhảy, ...) — không tốn hồi chiêu mới
      slot.window = 0;
      REENTER[slot.id](slot, CFG.skills[slot.id], key);
      return;
    }
    if (!cast || slot.cooldown > 0) { if (slot.id) emit('skillNotReady', { key: key }); return; }   // ô F trống: im lặng
    var def = CFG.skills[slot.id];
    if (def.chargeable) {                                     // gồng: bắt đầu khi nhấn, tung khi nhả (hoặc hết maxHold)
      if (p.charging) return;
      p.charging = { key: key, id: slot.id, t: 0, max: def.maxHold };
      emit('skillCharge', { key: key, id: slot.id });
      return;
    }
    fireSkill(key, slot, def, 0);
  }

  // Tung thật sự: hồi chiêu tính từ lúc tung (gồng: từ lúc nhả). charge = số giây đã gồng.
  // v26: cấp skill (+4%/cấp sát thương, +3%/cấp AOE hoặc thời gian) + relic hệ/loại chiêu nhân TẠM vào stats trong lúc module đọc (chia ngược sau — buff đặt trong lúc tung vẫn giữ).
  function isDurationSkill(def) { return !!(def.duration || def.lingerTime || def.zoneTime); }
  function fireSkill(key, slot, def, charge) {
    var p = state.player, st = p.stats;
    slot.cooldownMax = def.cooldown * st.cooldownMul;
    slot.cooldown = slot.cooldownMax;
    if (def.duration) slot.active = def.duration * st.durationMul;   // UI: viền sáng khi kỹ năng có thời gian hiệu lực đang chạy
    noteSkillUse(slot.id, def);
    emit('skillCast', { key: key, id: slot.id, x: p.x, y: p.y });
    var lv = p.skillLv[key] | 0, f = 1 + 0.03 * lv, rm = (CTX.relicSkillMul ? CTX.relicSkillMul(slot.id, def) : 1) * (CFG.balance[slot.id] || 1), dm = (1 + 0.04 * lv) * rm, dur = isDurationSkill(def);
    st.damage *= dm; if (lv) { if (dur) st.durationMul *= f; else st.areaMul *= f; }
    kDm = dm; kF = lv ? f : 1; kDur = dur;
    try { CASTERS[slot.id](slot, def, key, charge); }
    finally { st.damage /= dm; if (lv) { if (dur) st.durationMul /= f; else st.areaMul /= f; } kDm = 1; kF = 1; }
    if (def.castHeal) healPlayer(def.castHeal);   // v24b: một số chiêu hồi máu khi tung (CONFIG.skills[id].castHeal)
  }

  // Thống kê thành tựu (§27.6): id chiêu đã dùng, hệ đã dùng, số chiêu khác nhau trong 10s gần nhất.
  function noteSkillUse(id, def) {
    var S = state.stats, c = S._casts, t = state.time, i;
    if (S.usedSkillIds.indexOf(id) === -1) S.usedSkillIds.push(id);
    if (def.element && S.usedElements.indexOf(def.element) === -1) S.usedElements.push(def.element);
    c.push({ t: t, id: id });
    while (c.length && c[0].t < t - 10) c.shift();
    var seen = [];
    for (i = 0; i < c.length; i++) if (seen.indexOf(c[i].id) === -1) seen.push(c[i].id);
    if (seen.length > S.skillsAtOnce) S.skillsAtOnce = seen.length;
  }

  // Điểm skill (§27: mục 34, 35): nâng 1 cấp cho ô key (Q/E/R/F), tối đa 4. Trả true nếu thành công. addSkillPoint: bỏ qua nâng cấp → +1 điểm.
  function upgradeSkill(key) {
    var p = state && state.player, slot = p && p.skills[key];
    if (!slot || !slot.id || p.skillPts <= 0 || (p.skillLv[key] | 0) >= 4) return false;
    p.skillPts--; p.skillLv[key]++;
    emit('skillUpgraded', { key: key, level: p.skillLv[key] });
    return true;
  }
  function addSkillPoint(n) {
    if (!state) return;
    state.player.skillPts += n === undefined ? 1 : n;
    emit('skillPoint', { points: state.player.skillPts });
  }

  function updateCharging(dt) {
    var p = state.player, c = p.charging;
    if (!c) return;
    c.t += dt;
    if (state.input['hold' + c.key] && c.t < c.max) return;   // vẫn giữ phím (holdQ/holdE/holdR/holdF) và chưa quá maxHold
    p.charging = null;
    fireSkill(c.key, p.skills[c.key], CFG.skills[c.id], Math.min(c.t, c.max));
  }

  function updateSkills(dt) {
    var p = state.player, inp = state.input, i;
    for (i = 0; i < KEYS.length; i++) {
      var slot = p.skills[KEYS[i]];
      if (slot.window > 0) slot.window = Math.max(0, slot.window - dt);   // đang trong cửa sổ bấm lại: hồi chiêu chưa chạy
      else slot.cooldown = Math.max(0, slot.cooldown - dt);
      slot.active = Math.max(0, slot.active - dt);
    }
    if (p.channel) {                                          // hết vận chiêu → thả sóng nổ ngay tại vị trí hiện tại
      p.channel.time -= dt;
      if (p.channel.invulnerable) p.shield = Math.max(p.shield, 0.1);   // bất tử suốt lúc vận (Render: viền vàng)
      if (p.channel.time <= 0) {
        var ch = p.channel;
        p.channel = null;
        var cst = p.stats, cdm = ch.kDm || 1, cf = ch.kF || 1;       // áp lại hệ số cấp skill/relic cho finisher
        cst.damage *= cdm; if (cf !== 1) { if (ch.kDur) cst.durationMul *= cf; else cst.areaMul *= cf; }
        try { FINISHERS[ch.id](ch, CFG.skills[ch.id]); }
        finally { cst.damage /= cdm; if (cf !== 1) { if (ch.kDur) cst.durationMul /= cf; else cst.areaMul /= cf; } }
      }
    }
    rebuildHash();                                            // zombie đứng yên trong cả phase kỹ năng (xác chỉ đánh dấu _dead)
    updateCharging(dt);
    if (inp.skillQ) castSkill('Q');
    if (inp.skillE) castSkill('E');
    if (inp.skillR) castSkill('R');
    if (inp.skillF) castSkill('F');
    for (i = 0; i < MODS.length; i++) if (MODS[i].early) MODS[i].early(dt);     // trước quả bay (chuỗi hạt mầm)
    updateSkillShots(dt);
    for (i = 0; i < MODS.length; i++) if (MODS[i].update) MODS[i].update(dt);   // mọi hệ nguyên tố (js/el-*.js)
  }

  function updateBurn(dt) {                                   // trạng thái theo thời gian: làm chậm + thiêu đốt
    var frozenN = 0;
    for (var i = 0; i < Z.length; i++) {
      var z = Z[i];
      if (z._dead) continue;
      if (z.frozenTime > 0) frozenN++;
      if (z.slowTime > 0) { z.slowTime -= dt; if (z.slowTime <= 0) { z.slowTime = 0; z.slow = 0; z._iceSlow = false; } }
      if (z.stunTime > 0) z.stunTime = Math.max(0, z.stunTime - dt);
      if (z.frozenTime > 0) z.frozenTime = Math.max(0, z.frozenTime - dt);
      if (z.markTime > 0) z.markTime = Math.max(0, z.markTime - dt);
      if (z.liftTime > 0) z.liftTime = Math.max(0, z.liftTime - dt);
      if (z.dazzleTime > 0) z.dazzleTime = Math.max(0, z.dazzleTime - dt);
      if (z.stopTime > 0) z.stopTime = Math.max(0, z.stopTime - dt);
      if (z.empT > 0) z.empT = Math.max(0, z.empT - dt);
      if (z.tickTime > 0) { z.tickTime -= dt; if (z.tickTime <= 0) { z.tickTime = 0; z.ticks = 0; } }
      if (z.vulnTime > 0) { z.vulnTime = Math.max(0, z.vulnTime - dt); if (z.vulnTime === 0) z.vulnMul = 1; }
      if (z.acidTime > 0) {                                   // v18: độc acid (dps cố định lúc nhiễm), thân hoá xanh
        z.acidTime = Math.max(0, z.acidTime - dt);
        if (takeDmg(z, z.acidDps * dt, true)) { killZombie(z); continue; }
        if (z.acidTime === 0) z.acidDps = 0;
      }
      if (z.chill > 0) { z.chillTime += dt; if (z.chillTime > CFG.ice.chillDecay) z.chill = 0; }
      if (z.burnTime <= 0) continue;
      var burnDead = takeDmg(z, z.burnDps * dt);              // không zombieHit, không hitFlash
      z.burnTime -= dt;
      if (z.burnTime <= 0) { z.burnTime = 0; z.burnDps = 0; }
      if (burnDead) killZombie(z);                            // chết vì cháy vẫn tính kill/score/XP
    }
    if (frozenN > state.stats.frozenAtOnce) state.stats.frozenAtOnce = frozenN;
    compactDead();                                            // gom cả xác do kỹ năng; hash sẽ dựng lại ở updateZombies
  }

  // Zombie đuổi + knockback, rồi đẩy nhau (mỗi cặp 1 lần, zombie nặng bị đẩy ít hơn).
  var FAR2 = 0;                                               // (waves.farDist)² — gán ở init
  function relocate(a, p) {
    var ang = Math.atan2(a.y - p.y, a.x - p.x), R = CFG.waves.spawnRadius + 120;
    a.x = a.prevX = p.x + Math.cos(ang) * R; a.y = a.prevY = p.y + Math.sin(ang) * R;
    a.vx = 0; a.vy = 0;
  }

  function updateZombies(dt) {
    var p = state.player, i, j, k, a, b;
    var kd = Math.exp(-X.knockDecay * dt);
    rebuildHash();
    var DCY = state.decoys;
    for (i = 0; i < Z.length; i++) {
      a = Z[i];
      if (a._cc > 0) a._cc -= dt;                             // hồi đòn cắn của zombie mê hoặc / bị mê hoặc
      var tx = p.x, ty = p.y, hasT = true;                    // mục tiêu đuổi: người chơi, hoặc mồi nhử gần nhất trong decoy.range, hoặc (mê hoặc) zombie gần nhất
      if (a.charmed) { var ct = charmTarget(a, dt); hasT = !!ct; if (ct) { tx = ct.x; ty = ct.y; } }
      else if (DCY.length) {
        var bd = CFG.decoy.range * CFG.decoy.range;
        for (k = 0; k < DCY.length; k++) {
          var ddx2 = DCY[k].x - a.x, ddy2 = DCY[k].y - a.y, dd2 = ddx2 * ddx2 + ddy2 * ddy2;
          if (dd2 < bd) { bd = dd2; tx = DCY[k].x; ty = DCY[k].y; }
        }
      }
      var dx = tx - a.x, dy = ty - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (a.stopTime > 0) continue;                           // v16: ngưng đọng — đứng im hoàn toàn (không knockback, không bị đẩy)
      var sp = a.stunTime > 0 || !hasT ? 0 : a.speed * (1 - a.slow);   // choáng: đứng im (vẫn bị đẩy bởi knockback); làm chậm
      if (a.ctl) { a.vx *= kd; a.vy *= kd; continue; }        // v21: quái điều khiển riêng (boss, miniboss, bay…) — module tự đặt vị trí
      a.x += (dx / d) * sp * dt + a.vx * dt;
      a.y += (dy / d) * sp * dt + a.vy * dt;
      a.vx *= kd; a.vy *= kd;
      if (dx * dx + dy * dy > FAR2 && !a.big) relocate(a, p);    // bản đồ vô tận: quái bị bỏ lại quá xa → đưa về vòng sinh quanh người chơi
    }
    if (state.charmedCount > 0) charmBites();
    var reach = maxR + X.hashPad, str = CFG.separation.strength;
    for (i = 0; i < Z.length; i++) {
      a = Z[i];
      hash.query(a.x, a.y, a.r + reach, near);
      for (k = 0; k < near.length; k++) {
        j = near[k];
        if (j <= i || a.stopTime > 0 || Z[j].stopTime > 0 || a.flying || Z[j].flying) continue;
        b = Z[j];
        var ex = b.x - a.x, ey = b.y - a.y, rr = (a.r + b.r) * X.overlap, d2 = ex * ex + ey * ey;
        if (d2 >= rr * rr) continue;
        var dist = Math.sqrt(d2), nx, ny;
        if (dist < 1e-4) { var ang = i * 2.39996 + j; nx = Math.cos(ang); ny = Math.sin(ang); dist = 0; }
        else { nx = ex / dist; ny = ey / dist; }
        var push = (rr - dist) * str, wa = b.mass / (a.mass + b.mass);
        a.x -= nx * push * wa; a.y -= ny * push * wa;
        b.x += nx * push * (1 - wa); b.y += ny * push * (1 - wa);
      }
    }
  }

  // ---------------------------------------------------------------- v18: mê hoặc, mồi nhử, buff, ghi đè kỹ năng
  // Mục tiêu của zombie mê hoặc: zombie sống, chưa bị mê hoặc, gần nhất (quét tuyến tính, chọn lại mỗi charm.retarget giây); cắn nếu chạm (mỗi charm.interval).
  function charmTarget(a, dt) {
    var t = a._tgt;
    a._ct -= dt;
    if (!t || t._dead || t.charmed || a._ct <= 0) {
      var best = null, bd = Infinity;
      for (var i = 0; i < Z.length; i++) {
        var q = Z[i];
        if (q === a || q._dead || q.charmed) continue;
        var dx = q.x - a.x, dy = q.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; best = q; }
      }
      t = a._tgt = best; a._ct = CFG.charm.retarget;
    }
    if (t && a._cc <= 0) {
      var ex = t.x - a.x, ey = t.y - a.y, rr = a.r + t.r + 3;
      if (ex * ex + ey * ey <= rr * rr) {
        a._cc = CFG.charm.interval;
        t.hitFlash = CFG.fx.hitFlash;
        if (takeDmg(t, a.damage)) killZombie(t);
      }
    }
    return t;
  }

  // Zombie thường đang chạm zombie mê hoặc thì cắn nó (mỗi charm.interval giây, damage của chúng). Dùng hash đầu step.
  function charmBites() {
    var reach = maxR + X.hashPad;
    for (var i = 0; i < Z.length; i++) {
      var c = Z[i];
      if (!c.charmed || c._dead) continue;
      hash.query(c.x, c.y, c.r + reach, near2);
      for (var k = 0; k < near2.length && !c._dead; k++) {
        var n = Z[near2[k]];
        if (!n || n === c || n._dead || n.charmed || n._cc > 0) continue;
        var dx = n.x - c.x, dy = n.y - c.y, rr = n.r + c.r + 3;
        if (dx * dx + dy * dy > rr * rr) continue;
        n._cc = CFG.charm.interval;
        c.hitFlash = CFG.fx.hitFlash;
        if (takeDmg(c, n.damage)) killZombie(c);
      }
    }
  }

  // Mê hoặc: đổi phe tới khi chết. Boss không bị; tối đa charm.max con cùng lúc. Trả true nếu thành công.
  function charm(z) {
    if (z._dead || z.charmed || z.type === 'boss' || state.charmedCount >= CFG.charm.max) return false;
    z.charmed = true; z._tgt = null; z._ct = 0; z._cc = 0;
    state.charmedCount++;
    return true;
  }

  // Mồi nhử: zombie (chưa mê hoặc) trong decoy.range tính từ chính nó nhắm tới mồi gần nhất thay vì người chơi. Module tự cập nhật x,y và gọi removeDecoy.
  var decoySeq = 0;
  function addDecoy(x, y) {
    if (state.decoys.length >= CFG.decoy.max) return null;
    var d = { x: x, y: y, id: ++decoySeq };
    state.decoys.push(d);
    return d;
  }
  function removeDecoy(d) {
    var i = state.decoys.indexOf(d);
    if (i !== -1) state.decoys.splice(i, 1);
  }

  // Kết liễu zombie không phải boss (emit zombieKilled như thường). Trả false với boss / đã chết.
  function execute(z) {
    if (z._dead || z.type === 'boss' || z.big || z.immune) return false;
    if (state.timeStop) { z.storedDmg = Math.max(z.storedDmg, z.hp * 2); return true; }   // đang Ngưng đọng: hoãn — chết khi thời gian chạy lại (tích × mul ≥ hp)
    emit('zombieExecuted', { x: z.x, y: z.y, type: z.type });   // Render: hiệu ứng "tíc" vàng
    killZombie(z);
    return true;
  }

  // Buff người chơi: Core nhân dmgMul vào stats.damage (hoàn lại khi hết), takenMul vào sát thương nhận, speedMul vào tốc chạy, dashCdMul vào hồi dash.
  // prio: buff mới chỉ thay buff đang chạy nếu prio ≥ prio cũ (mặc định 1). Gọi lại cùng prio = làm mới thời gian/chỉ số. Trả true nếu áp dụng.
  function setBuff(b) {
    var p = state.player, prio = b.prio || 1;
    if (p.buff && prio < p.buff.prio) return false;
    if (p.buff) p.stats.damage /= p.buff.dmgMul;
    p.buff = { time: b.time, dmgMul: b.dmgMul || 1, takenMul: b.takenMul || 1, speedMul: b.speedMul || 1, dashCdMul: b.dashCdMul || 1, prio: prio };
    p.stats.damage *= p.buff.dmgMul;
    return true;
  }
  function clearBuff() {
    var p = state.player;
    if (!p.buff) return;
    p.stats.damage /= p.buff.dmgMul;
    p.buff = null;
  }

  // Ghi đè kỹ năng ô key (Q/E/R): player.skills[key].id/name/element/type đổi theo skillId (HUD/icon đọc); skillId = null trả lại kỹ năng gốc
  // (cùng hồi chiêu đang chạy). Kỹ năng ghi đè không có hồi chiêu riêng (cooldown 0 lúc bật).
  function overrideSkill(key, skillId) {
    var slot = state.player.skills[key];
    if (!slot) return false;
    if (skillId === null || skillId === undefined) {
      if (!slot.base) return false;
      var b = slot.base;
      slot.id = b.id; slot.name = b.name; slot.element = b.element; slot.type = b.type; slot.cooldown = b.cooldown; slot.cooldownMax = b.cooldownMax; slot.window = b.window;
      slot.base = null; slot.override = null;
      return true;
    }
    var def = CFG.skills[skillId];
    if (!def || !CASTERS[skillId]) return false;
    if (!slot.base) slot.base = { id: slot.id, name: slot.name, element: slot.element, type: slot.type, cooldown: slot.cooldown, cooldownMax: slot.cooldownMax, window: slot.window };
    slot.id = skillId; slot.name = def.name; slot.element = def.element; slot.type = def.type; slot.cooldown = 0; slot.cooldownMax = 0; slot.window = 0; slot.override = skillId;
    return true;
  }

  // Đặt kỹ năng Q/E vào ô key (Q, E, F) — dùng cho thẻ kỹ năng khi lên cấp. Hồi chiêu ô về 0. Trả true nếu thành công.
  function equipSkill(key, skillId) {
    var slot = state.player.skills[key], def = CFG.skills[skillId];
    if (!slot || key === 'R' || !def || !CASTERS[skillId] || (def.type !== 'Q' && def.type !== 'E')) return false;
    if (slot.id !== skillId && state.player.skillLv) state.player.skillLv[key] = 0;   // v24b: đổi chiêu → ô về cấp 0
    slot.id = skillId; slot.name = def.name; slot.element = def.element; slot.type = def.type;
    slot.cooldown = 0; slot.cooldownMax = def.cooldown * state.player.stats.cooldownMul; slot.active = 0; slot.window = 0; slot.base = null; slot.override = null;
    return true;
  }

  // Tung kỹ năng của hệ khác bằng logic của module đó, KHÔNG tính hồi chiêu ô (Hỗn mang). Kỹ năng gồng coi như gồng đầy. Phát skillCast {key,id,x,y}.
  var dummySlots = {};
  function castSkillAs(skillId, key) {
    var def = CFG.skills[skillId], cast = CASTERS[skillId];
    if (!def || !cast) return false;
    var slot = dummySlots[skillId] || (dummySlots[skillId] = { id: skillId, name: def.name, element: def.element, type: def.type, cooldown: 0, cooldownMax: def.cooldown, active: 0, window: 0 });
    var p = state.player;
    emit('skillCast', { key: key, id: skillId, x: p.x, y: p.y });
    cast(slot, def, key, def.chargeable ? def.chargeTime : 0);
    return true;
  }

  function killZombie(z) {
    if (z._dead) return;                                      // an toàn khi nhiều đường cùng kết liễu 1 zombie (execute + đạn)
    z._dead = true;
    state.kills++;
    state.score += z.score;
    if (z.xp > 0) spawnXpOrb(z.x, z.y, z.xp);
    dropCoin(z);
    spawnParticles(z.x, z.y, z.color, Game.lowFx ? LOW_FX_KILL_PARTICLES : CFG.fx.killParticles, CFG.fx.particleSpeed);
    if (weaponKill && CTX.relicKill) CTX.relicKill(z);
    if (z.charmed) state.charmedCount = Math.max(0, state.charmedCount - 1);
    if (z.acidTime > 0 && CTX.acidSpread) CTX.acidSpread(z.x, z.y);   // chết khi nhiễm acid → để lại vũng
    if (!z.noCount && !z.big) state.waveKills++;              // v21: chỉ tiêu qua wave (đếm zombie thường; boss/miniboss không đếm)
    emit('zombieKilled', { zombie: z });                      // z còn nguyên dữ liệu; chỉ trả pool cuối phase. Boss/miniboss/quái đặc biệt xử lý ở js/enemies.js, js/bosses.js
  }

  // Đạn quét đoạn (prev→cur) vs vòng tròn zombie qua spatial hash; trúng gần nhất trước, xuyên theo b.pierce.
  function updateBullets(dt) {
    var fx = CFG.fx, reach = maxR + X.hashPad, i, k;
    weaponKill = true;
    for (i = B.length - 1; i >= 0; i--) {                     // lùi: swap-pop an toàn
      var b = B[i], wd = b.fx;                                // wd: hiệu ứng trúng đòn gắn vào chính viên đạn lúc bắn
      if (b.fall > 0) {
        b.fall -= dt; b.life -= dt;
        if (b.fall > 0) {                                     // đang rơi: đung đưa ngang, KHÔNG va chạm, KHÔNG nhắm
          b.vx = Math.sin(b.fall * 18) * 40; b.vy = b._fallV;
          b.x += b.vx * dt; b.y += b.vy * dt;
          continue;
        }
        launchLeaf(b);                                        // hết pha rơi: chọn zombie gần nhất rồi tự nhắm như cũ
      }
      if (b.kind === 'leaf' || b.kind === 'feather') steerLeaf(b, dt);
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0) { removeBullet(i); continue; }
      var sx = b.x - b.prevX, sy = b.y - b.prevY, len2 = sx * sx + sy * sy;
      hash.query((b.x + b.prevX) / 2, (b.y + b.prevY) / 2, Math.sqrt(len2) / 2 + b.r + reach, near);
      candI.length = 0; candT.length = 0;
      for (k = 0; k < near.length; k++) {
        var z = Z[near[k]];
        if (z._dead || b.hits.indexOf(z.id) !== -1) continue;
        var t = len2 > 0 ? ((z.x - b.prevX) * sx + (z.y - b.prevY) * sy) / len2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        var dx = z.x - (b.prevX + sx * t), dy = z.y - (b.prevY + sy * t), rr = z.r + b.r;
        if (dx * dx + dy * dy >= rr * rr) continue;
        var m = candT.length;                                 // chèn có thứ tự theo t (danh sách rất nhỏ)
        candI.push(near[k]); candT.push(t);
        while (m > 0 && candT[m - 1] > t) { candT[m] = candT[m - 1]; candI[m] = candI[m - 1]; m--; }
        candT[m] = t; candI[m] = near[k];
      }
      for (k = 0; k < candI.length; k++) {
        var h = Z[candI[k]], sp = Math.hypot(b.vx, b.vy) || 1, kn = (wd.knockback || CFG.weapon.knockback) * X.knockMul / h.mass;
        b.hits.push(h.id);
        var hDead = takeDmg(h, critDmg(h, b.damage));
        hitCoin();
        if (wd.burnDps) CTX.applyBurn(h, wd.burnDps * dmgMul(), wd.burnTime);   // cầu lửa: trúng là cháy
        if (wd.slow) CTX.applySlow(h, wd.slow, wd.slowTime);                    // cầu nước: trúng là chậm
        if (wd.stackMax) {                                    // Kim đồng hồ (v21): +1 cộng dồn (≤ stackMax), hiệu ứng stackTime s, mỗi lần trúng cộng thêm stackTime (trần stackCap)
          if (h.ticks < wd.stackMax) h.ticks++;
          h.tickTime = Math.min(wd.stackCap, (h.tickTime > 0 ? h.tickTime : 0) + wd.stackTime);
        }
        if (wd.chill) { h._iceSlow = true; CTX.addChill(h, wd.chill); }         // cầu tuyết: +1 lạnh
        if (wd.splashRadius) CTX.splash(h, b.damage * wd.splashMul, wd.splashRadius);   // đũa chỉ huy: nổ nhỏ lan
        h.hitFlash = fx.hitFlash; h.squash = fx.squashAmount;
        if (h.stopTime <= 0) { h.vx += (b.vx / sp) * kn; h.vy += (b.vy / sp) * kn; }   // zombie ngưng đọng không bị hất
        spawnParticles(b.prevX + sx * candT[k], b.prevY + sy * candT[k], h.color, fx.hitParticles, fx.particleSpeed * 0.6);
        emit('zombieHit', { zombie: h });
        if (hDead) killZombie(h);
        if (b.targetId === h.id) { b._target = null; b.targetId = 0; }   // lá xuyên qua: chọn mục tiêu mới
        if (!wd.pierceAll && b.pierce-- <= 0) { removeBullet(i); break; }
      }
    }
    weaponKill = false;
    compactDead();                                            // dọn xác sau khi mọi đạn đã xử lý
  }

  function removeBullet(i) {
    var b = B[i], last = B.pop();
    if (i < B.length) B[i] = last;
    bulletPool.push(b);
  }

  // Tròn (zombie) vs vuông (người chơi): điểm gần nhất trên hình vuông. Duyệt tuyến tính (≤ ~460, rẻ, và
  // không phụ thuộc chỉ số hash đã bị dọn xác làm lệch).
  // v21: sát thương lên người chơi từ MỌI nguồn (chạm, nổ, đạn, tia…) đi qua đây. amount đã nhân sẵn hệ số wave; Core nhân buff.takenMul.
  // Bất tử (trả false, không trừ máu): sau đòn trúng (invuln), dash (đang lướt), shield, nhảy, kênh bất tử. opts.dot = true: sát thương liên tục (vùng ô nhiễm…) — bỏ qua
  // invuln sau-đòn-trúng và KHÔNG kích hoạt bất tử 2s. opts.knockX/knockY: đẩy người chơi (px/s). Trả true nếu đã trừ máu.
  var _noOpts = {};
  function isPlayerInvincible(p) {
    return (p.dashTime > 0 || (p.dashTime < 0 && p.dashTime > -CFG.dash.iframeExtra)) || p.shield > 0 || p.jump || (p.channel && p.channel.invulnerable) || p.hp <= 0;   // v21: dash chỉ bất tử TRONG lúc lướt
  }
  function hurtPlayer(amount, opts) {
    var p = state.player;
    opts = opts || _noOpts;
    if (isPlayerInvincible(p) || (!opts.dot && p.invuln > 0)) return false;
    if (!isFinite(amount)) return false;                  // chặn NaN lan vào hp (dmg hỏng từ config/AI)
    var dmg = amount * (p.buff ? p.buff.takenMul : 1);
    if (CTX.relicHurt) dmg = CTX.relicHurt(dmg, opts);       // v22: giáp/áo/mũ relic giảm theo nguồn
    p.hp = Math.max(0, p.hp - dmg); p.regenStall = 4;      // v22b: ngừng hồi tự nhiên 4s
    if (p.hp <= 0 && CTX.relicRevive && CTX.relicRevive()) return true;   // Đàn thiên thần
    if (!opts.dot) {
      p.invuln = CFG.player.invuln;
      p.squash = CFG.fx.squashAmount;
      state.shake = Math.max(state.shake, CFG.fx.shakeOnHurt);
      if (isFinite(opts.knockX) && isFinite(opts.knockY)) { p.vx += opts.knockX; p.vy += opts.knockY; }
      emit('playerHurt', { damage: dmg, hp: p.hp, source: opts.source || 'hit' });
    }
    if (p.hp <= 0 && !died) { died = true; emit('playerDied', {}); }
    return true;
  }

  // Tròn (zombie) vs vuông (người chơi): điểm gần nhất trên hình vuông. Duyệt tuyến tính (≤ ~200 zombie, rẻ).
  function updateContact() {
    var p = state.player;
    if (p.invuln > 0 || isPlayerInvincible(p)) return;
    var h = p.size / 2, reach = h * 1.42 + maxR;
    for (var i = 0; i < Z.length; i++) {
      var z = Z[i], ddx = z.x - p.x, ddy = z.y - p.y;
      if (z._dead || z.charmed || z.stunTime > 0 || z.stopTime > 0 || z.noContact || ddx * ddx + ddy * ddy > (reach + z.r) * (reach + z.r)) continue;   // zombie choáng không gây sát thương chạm
      var cx = clamp(z.x, p.x - h, p.x + h), cy = clamp(z.y, p.y - h, p.y + h);
      var dx = z.x - cx, dy = z.y - cy, r = z.r * X.contactScale;
      if (dx * dx + dy * dy >= r * r) continue;
      var d = Math.hypot(ddx, ddy) || 1;
      hurtPlayer(CFG.zombies[z.type].damage * z.scale * (z.empT > 0 ? 1.3 : 1), { source: 'contact', knockX: -(ddx / d) * X.hurtKnock, knockY: -(ddy / d) * X.hurtKnock });
      return;
    }
  }

  function updateOrbs(dt) {
    var p = state.player, pc = CFG.player, mag = p.stats.magnetRadius, mag2 = mag * mag;
    var pick2 = pc.pickupRadius * pc.pickupRadius, pd = Math.exp(-6 * dt);
    for (var i = O.length - 1; i >= 0; i--) {
      var o = O[i], dx = p.x - o.x, dy = p.y - o.y, d2 = dx * dx + dy * dy;
      if (!o.pulled && (d2 < mag2 || state.magnetAll > 0)) o.pulled = true;   // đã bị hút thì hút tới cùng (hòm Nam châm: hút hết)
      if (o.pulled) {
        var d = Math.sqrt(d2) || 1, ms = state.magnetAll > 0 ? Math.max(pc.magnetSpeed, d / Math.max(0.05, state.magnetAll)) : pc.magnetSpeed;
        o.vx = (dx / d) * ms; o.vy = (dy / d) * ms;
      } else { o.vx *= pd; o.vy *= pd; }
      o.x += o.vx * dt; o.y += o.vy * dt;
      dx = p.x - o.x; dy = p.y - o.y;
      if (dx * dx + dy * dy <= pick2) {
        var last = O.pop();
        if (i < O.length) O[i] = last;
        orbPool.push(o);
        addXp(o.value);
      }
    }
  }

  // Xu: hút/nhặt y hệt XP (magnetRadius, pickupRadius); nhặt → runCoins += value, emit coinPicked.
  function updateCoins(dt) {
    var p = state.player, pc = CFG.player, mag = p.stats.magnetRadius, mag2 = mag * mag;
    var pick2 = pc.pickupRadius * pc.pickupRadius, pd = Math.exp(-6 * dt);
    for (var i = CN.length - 1; i >= 0; i--) {
      var o = CN[i], dx = p.x - o.x, dy = p.y - o.y, d2 = dx * dx + dy * dy;
      if (!o.pulled && (d2 < mag2 || state.magnetAll > 0)) o.pulled = true;
      if (o.pulled) {
        var d = Math.sqrt(d2) || 1, ms = state.magnetAll > 0 ? Math.max(pc.magnetSpeed, d / Math.max(0.05, state.magnetAll)) : pc.magnetSpeed;
        o.vx = (dx / d) * ms; o.vy = (dy / d) * ms;
      } else { o.vx *= pd; o.vy *= pd; }
      o.x += o.vx * dt; o.y += o.vy * dt;
      dx = p.x - o.x; dy = p.y - o.y;
      if (dx * dx + dy * dy <= pick2) {
        var last = CN.pop();
        if (i < CN.length) CN[i] = last;
        coinPool.push(o);
        state.runCoins += o.value;
        emit('coinPicked', { value: o.value });
      }
    }
  }

  function updateParticles(dt) {
    var drag = Math.exp(-4 * dt);
    for (var i = P.length - 1; i >= 0; i--) {
      var q = P[i];
      q.life -= dt;
      if (q.life <= 0) {
        var last = P.pop();
        if (i < P.length) P[i] = last;
        particlePool.push(q);
        continue;
      }
      q.vx *= drag; q.vy *= drag;
      q.x += q.vx * dt; q.y += q.vy * dt;
    }
  }

  // v22 (mục 8): hàng rào tròn {x,y,r} quanh sân boss — người chơi không thể ra ngoài (kể cả dash / dịch chuyển / nhảy).
  function clampToBarrier(e) {
    var b = state.barrier, dx = e.x - b.x, dy = e.y - b.y, d = Math.hypot(dx, dy), lim = b.r - (e.size ? e.size / 2 : e.r || 0);
    if (d <= lim || d < 1e-6) return;
    e.x = b.x + (dx / d) * lim; e.y = b.y + (dy / d) * lim;
    if (e.vx !== undefined) {                                 // triệt thành phần vận tốc hướng ra ngoài
      var vn = (e.vx * dx + e.vy * dy) / d;
      if (vn > 0) { e.vx -= (dx / d) * vn; e.vy -= (dy / d) * vn; }
    }
  }
  function setBarrier(x, y, r) { state.barrier = x === null || x === undefined ? null : { x: x, y: y, r: r }; emit('barrier', { barrier: state.barrier }); }

  // Thành tựu "đứng yên 25s lúc bắt đầu": không di chuyển / bắn / dash / dùng chiêu trong 25s đầu.
  function trackIdle() {
    var s = state, S = s.stats, inp = s.input;
    if (s.time >= 25 || S.idle25 || S._active) { if (s.time >= 25 && !S._active) S.idle25 = true; return; }
    if (inp.moveX || inp.moveY || inp.firing || inp.dash || inp.skillQ || inp.skillE || inp.skillR || inp.skillF) S._active = true;
  }

  // v22b (§28.1): hồi máu theo thời gian — stats.regen máu/giây (gốc 0.2 + nâng cấp Hồi phục), ngừng 4s sau mỗi lần mất máu, ×0.5 trong wave boss,
  // không hồi khi bất tử/vận chiêu/nhảy.
  function updateRegen(dt) {
    var s = state, p = s.player;
    if (p.regenStall > 0) { p.regenStall = Math.max(0, p.regenStall - dt); return; }
    if (!(p.stats.regen > 0) || isPlayerInvincible(p) || p.channel) return;
    healPlayer(p.stats.regen * (s.bossAlive ? 0.5 : 1) * dt);
  }

  // v22b (§28.3): hạt XP/xu ở quá xa (> farDist) bị gộp: giá trị trả thẳng cho người chơi; mỗi loại tối đa ORB_CAP hạt (hạt cũ nhất gộp vào hạt kế).
  var ORB_CAP = 300;
  function cullFar(dt) {
    if (state.tick % 30 !== 0) return;
    var p = state.player, i, o, far2 = FAR2;
    for (i = O.length - 1; i >= 0; i--) {
      o = O[i];
      if ((o.x - p.x) * (o.x - p.x) + (o.y - p.y) * (o.y - p.y) > far2) { var v = o.value; O[i] = O[O.length - 1]; O.pop(); orbPool.push(o); addXp(v); }
    }
    while (O.length > ORB_CAP) { o = O.shift(); O[0].value += o.value; O[0].r = CFG.xp.orbRadius * (O[0].value >= 10 ? 1.6 : O[0].value >= 3 ? 1.25 : 1); orbPool.push(o); }
    for (i = CN.length - 1; i >= 0; i--) {
      o = CN[i];
      if ((o.x - p.x) * (o.x - p.x) + (o.y - p.y) * (o.y - p.y) > far2) { state.runCoins += o.value; emit('coinPicked', { value: o.value }); CN[i] = CN[CN.length - 1]; CN.pop(); coinPool.push(o); }
    }
    while (CN.length > ORB_CAP) { o = CN.shift(); CN[0].value += o.value; coinPool.push(o); }
  }

  function update(dt) {
    var s = state;
    if (!s || s.player.hp <= 0) return;
    var p = s.player, fx = CFG.fx, i;
    s.tick++;
    if (p.buff && (p.buff.time -= dt) <= 0) clearBuff();
    if (s.magnetAll > 0) s.magnetAll = Math.max(0, s.magnetAll - dt);
    savePrev();
    CTX.updateWaves(dt);
    updatePlayer(dt);
    updateShooting(dt);
    updateSkills(dt);
    updateBurn(dt);
    updateZombies(dt);
    for (i = 0; i < MODS.length; i++) if (MODS[i].collide) MODS[i].collide();   // vật cản của module (tường đất, trụ đất)
    updateBullets(dt);
    updateContact();
    updateOrbs(dt);
    updateCoins(dt);
    updateParticles(dt);
    updateBolts(dt);
    if (s.barrier) clampToBarrier(p);                         // v22: hàng rào boss — chặn cả dash / dịch chuyển (kẹp sau mọi chuyển động trong step)
    if (CTX.relicUpdate) CTX.relicUpdate(dt);
    trackIdle();

    var c = s.camera, k = 1 - Math.exp(-X.cameraLerp * dt);       // camera bám người chơi (không kẹp theo bản đồ)
    c.x += (p.x - c.x) * k;
    c.y += (p.y - c.y) * k;

    // v21: không còn hồi máu tự nhiên — chỉ hồi qua chiêu thức, hòm thính, Băng gạc, skill tree (healPlayer)
    var sd = Math.exp(-fx.squashDecay * dt);
    p.squash = p.squash < 0.001 ? 0 : p.squash * sd;
    updateRegen(dt); cullFar(dt);
    p.invuln = Math.max(0, p.invuln - dt); p.shield = Math.max(0, p.shield - dt); p.noFire = Math.max(0, p.noFire - dt);
    p.slowTime = Math.max(0, p.slowTime - dt); p.hasteTime = Math.max(0, p.hasteTime - dt);
    for (i = 0; i < Z.length; i++) {
      var z = Z[i];
      z.hitFlash = Math.max(0, z.hitFlash - dt);
      z.squash = z.squash < 0.001 ? 0 : z.squash * sd;
    }
    s.shake = Math.max(0, s.shake - fx.shakeDecay * dt);
  }

  // v14: mọi hồi máu đi qua đây — cộng và kẹp maxHp, trả về lượng máu thực sự hồi. Event playerHeal {amount} gộp: chỉ phát khi đã
  // tích ≥ HEAL_EMIT máu (hồi liên tục theo dt không bắn event mỗi step). Đầy máu / đã chết thì bỏ qua.
  var HEAL_EMIT = 2;
  function healPlayer(amount) {
    var p = state.player;
    if (p.hp <= 0 || p.hp >= p.maxHp || !(amount > 0)) { if (p.hp >= p.maxHp) healEmit = 0; return 0; }
    var g = Math.min(amount, p.maxHp - p.hp);
    p.hp += g; healEmit += g;
    if (healEmit >= HEAL_EMIT || p.hp >= p.maxHp) { emit('playerHeal', { amount: healEmit }); healEmit = 0; }
    return g;
  }

  // ---------------------------------------------------------------- cổng cho module nguyên tố (js/el-*.js)
  // mod = { reset(s), savePrev(s), update(dt), collide(), blocks(x,y,r)→bool, casters:{id:fn(slot,def,key,charge)},
  //         shots:{kind:fn(m,def,dt)→true khi xong}, weapons:{id:fn(p,wd,st)→true nếu đã bắn}, finishers:{id:fn(channel,def)},
//         explodes:{kind:fn(m,def)} (quả bay thẳng của Core), early(dt) (trước updateSkillShots) }
  CTX.emit = emit; CTX.rnd = rnd; CTX.rndRange = rndRange; CTX.clamp = clamp;
  CTX.killZombie = killZombie; CTX.releaseStored = releaseStored;
  CTX.hurtPlayer = hurtPlayer; CTX.isPlayerInvincible = isPlayerInvincible; CTX.execute = execute; CTX.charm = charm; CTX.decoy = addDecoy; CTX.removeDecoy = removeDecoy; CTX.setBuff = setBuff; CTX.clearBuff = clearBuff;
  CTX.equipSkill = equipSkill; CTX.hasCaster = function (id) { return !!CASTERS[id]; }; CTX.overrideSkill = overrideSkill; CTX.castSkillAs = castSkillAs; CTX.dot = dot; CTX.skillDamage = skillDamage; CTX.blast = blast;
  CTX.dmgMul = dmgMul; CTX.aimPoint = aimPoint; CTX.aimAngleNow = aimAngleNow; CTX.cursorTarget = cursorTarget;
  CTX.newShot = newShot; CTX.pushShot = pushShot; CTX.spawnParticles = spawnParticles;
  CTX.addBolt = addBolt; CTX.strike = strike; CTX.nearestZombie = nearestZombie;
  CTX.dur = function (v) { return v * state.player.stats.durationMul; };   // v13: hệ số upgrade (lấy lúc tung chiêu)
  CTX.area = function (v) { return v * state.player.stats.areaMul; };
  CTX.acquireBullet = acquireBullet; CTX.critDmg = critDmg; CTX.setBarrier = setBarrier; CTX.clampToBarrier = clampToBarrier; CTX.noteSkillUse = noteSkillUse;
  CTX.spawnLeaf = spawnLeaf; CTX.beginChannel = beginChannel; CTX.heal = healPlayer; CTX.healPlayer = healPlayer; CTX.spawnBullet = spawnBullet; CTX.bossExists = bossExists; CTX.spawnZombie = spawnZombie;
  // applyStun/applySlow/applyBurn/slowPlayer/hastePlayer/freeze/addChill/iceSlow/splash/inShape/zombiesInShape/emitShape/startJump/warp
  //   do js/core-effects.js gắn vào CTX; updateWaves + Game.Core.rollUpgrades/applyUpgrade do js/core-progress.js.

  function registerElement(mod) {
    var k;
    MODS.push(mod);
    if (mod.casters) for (k in mod.casters) CASTERS[k] = mod.casters[k];
    if (mod.shots) for (k in mod.shots) SHOT_UPDATE[k] = mod.shots[k];
    if (mod.weapons) for (k in mod.weapons) WEAPON_FIRE[k] = mod.weapons[k];
    if (mod.finishers) for (k in mod.finishers) FINISHERS[k] = mod.finishers[k];   // hết vận chiêu R: fn(channel, def)
    if (mod.reenter) for (k in mod.reenter) REENTER[k] = mod.reenter[k];
    if (mod.explodes) for (k in mod.explodes) EXPLODE[k] = mod.explodes[k];       // quả bay thẳng nổ: fn(m, def)
    if (mod.init) mod.init(CTX);
    if (state && mod.reset) mod.reset(state);                 // đăng ký sau newGame: dựng state ngay
  }

  Game.Core = {
    registerElement: registerElement,
    init: init, newGame: newGame, update: update,
    canEquip: canEquip, normalizeLoadout: normalizeLoadout, blocksAt: blocksAt,
    upgradeSkill: upgradeSkill, addSkillPoint: addSkillPoint,   // v22: điểm skill (nút ^ / Shift+phím gọi upgradeSkill(key); bỏ qua nâng cấp gọi addSkillPoint())
    spawnZombie: spawnZombie, removeZombie: removeZombie, spawnBullet: spawnBullet,
    spawnParticles: spawnParticles, spawnXpOrb: spawnXpOrb, xpForLevel: xpForLevel,
    SpatialHash: Hash                                         // phụ: để test thuần; không thuộc hợp đồng SPEC
  };
})(window.Game);
