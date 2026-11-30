window.Game = window.Game || {};

// enemies.js — quái đặc biệt + hạ tầng tấn công của quái/miniboss/boss (SPEC §26.5, §26.6). Nạp SAU core-progress.js, TRƯỚC js/bosses.js và el-*.js.
//   Hạ tầng (ctx.* cho bosses.js): enemyShot (đạn) · addBeam (laze/tia, có báo trước, có thể bám chủ) · addBlast (vòng báo trước rồi nổ) · addHazard (vùng hại liên tục,
//   có thể đuổi theo, có thể buff zombie) · playerInCircle/playerInRect · queueSpawn · spawnSpecial.
//   Quái: bomber (Quái bom) · spitter (Quái bắn xa) · toxic (Quái độc) · greenGiant (Khổng lồ xanh).  Miniboss: warden · hunk · eyesOfFear · giant · wizard.
// State: enemyShots [{x,y,prevX,prevY,vx,vy,r,dmg,kind,life,angle,arcDeg}], beams [{x,y,angle,len,w,t,warn,life,dmg,kind,active}], blasts [{x,y,r,t,warn,dmg,knock,kind,done}],
//   hazards [{x,y,r,life,maxLife,dps,kind}]. Events: enemyShot {kind,x,y} · enemyBlast {x,y,r,kind} · bomberFuse {zombie} · bomberExplode {x,y,r} · bossLaser {x,y,angle} ·
//   minibossDefeated {id,name,x,y}.  Sát thương lên người chơi LUÔN qua ctx.hurtPlayer (dash né được, bất tử 2s sau trúng; vùng hại dùng {dot:true}).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('enemies.js phải nạp sau core.js');

  var CFG = Game.CONFIG, ctx;
  var ES = null, BM = null, BS = null, HZ = null;
  var esPool = [], bmPool = [], bsPool = [], hzPool = [], spawnQ = [], buf = [];
  var MB_KEYS = ['warden', 'hunk', 'eyesOfFear', 'giant', 'wizard'];

  // Loại zombie 'mb_<id>' (miniboss) và 'bs_<id>' (boss) được suy ra từ CONFIG.minibosses / CONFIG.bosses để spawnZombie dùng chung.
  function registerTypes() {
    var k, d;
    for (k in CFG.minibosses) { d = CFG.minibosses[k]; CFG.zombies['mb_' + k] = { r: d.r, color: d.color, speed: d.speed, hp: d.hp, damage: d.damage, xp: d.xp, score: d.score }; }
    for (k in CFG.bosses) { d = CFG.bosses[k]; CFG.zombies['bs_' + k] = { r: d.r, color: d.color, speed: d.speed, hp: d.hp, damage: d.damage, xp: d.xp, score: d.score }; }
  }
  registerTypes();

  function recycle(live, pool) { while (live && live.length) pool.push(live.pop()); }
  function removeAt(arr, i, pool) { var o = arr[i], last = arr.pop(); if (i < arr.length) arr[i] = last; pool.push(o); }

  // ---------------------------------------------------------------- phát hiện người chơi trong hình
  function playerInCircle(x, y, r) {
    var p = ctx.state.player, dx = p.x - x, dy = p.y - y, rr = r + p.size * 0.45;
    return dx * dx + dy * dy <= rr * rr;
  }
  function playerInRect(x, y, angle, len, w) {                  // hình chữ nhật bắt đầu tại (x,y), dài len theo angle, rộng w (căn giữa)
    var p = ctx.state.player, c = Math.cos(angle), s = Math.sin(angle), dx = p.x - x, dy = p.y - y, u = dx * c + dy * s, v = -dx * s + dy * c, m = p.size * 0.45;
    return u >= -m && u <= len + m && Math.abs(v) <= w / 2 + m;
  }

  // ---------------------------------------------------------------- đạn quái
  // opts: { slowMul, slowTime (làm chậm người chơi khi trúng), knock (px/s đẩy), angleDeg (cung — Render), pierce (không biến mất khi trúng) }.
  function enemyShot(x, y, angle, speed, r, dmg, kind, life, opts) {
    if (ES.length >= CFG.pools.enemyShots) return null;
    var o = esPool.pop() || { x: 0, y: 0, prevX: 0, prevY: 0, vx: 0, vy: 0, r: 0, dmg: 0, kind: '', life: 0, angle: 0, arcDeg: 0, slowMul: 0, slowTime: 0, knock: 0, pierce: false };
    o.x = o.prevX = x; o.y = o.prevY = y; o.vx = Math.cos(angle) * speed; o.vy = Math.sin(angle) * speed; o.r = r; o.dmg = dmg; o.kind = kind; o.life = life; o.angle = angle;
    o.arcDeg = opts && opts.arcDeg || 0; o.slowMul = opts && opts.slowMul || 0; o.slowTime = opts && opts.slowTime || 0; o.knock = opts && opts.knock || 0; o.pierce = !!(opts && opts.pierce);
    ES.push(o);
    ctx.emit('enemyShot', { kind: kind, x: x, y: y });
    return o;
  }

  function updateShots(dt) {
    var p = ctx.state.player;
    for (var i = ES.length - 1; i >= 0; i--) {
      var o = ES[i];
      o.prevX = o.x; o.prevY = o.y;
      o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt;
      if (o.life <= 0) { removeAt(ES, i, esPool); continue; }
      var sx = o.x - o.prevX, sy = o.y - o.prevY, l2 = sx * sx + sy * sy, t = l2 > 0 ? ((p.x - o.prevX) * sx + (p.y - o.prevY) * sy) / l2 : 0;   // điểm gần người chơi nhất trên đoạn quét
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var dx = p.x - (o.prevX + sx * t), dy = p.y - (o.prevY + sy * t), rr = o.r + p.size * 0.45;
      if (dx * dx + dy * dy > rr * rr) continue;
      var sp = Math.hypot(o.vx, o.vy) || 1;
      if (ctx.hurtPlayer(o.dmg, { source: 'shot', knockX: o.knock ? o.vx / sp * o.knock : 0, knockY: o.knock ? o.vy / sp * o.knock : 0 })) {
        if (o.slowMul) ctx.slowPlayer(o.slowMul, o.slowTime);
        if (!o.pierce) removeAt(ES, i, esPool);
      }                                                          // không trúng được (đang bất tử / dash): đạn bay xuyên qua
    }
  }

  // ---------------------------------------------------------------- tia / laze
  // Báo trước `warn` giây (đường mảnh), rồi hoạt động `life` giây gây `dmg` khi chạm (bất tử 2s như thường). track: trong lockAt giây đầu tia bám người chơi (rồi khoá hướng).
  // owner: tia theo vị trí chủ và biến mất khi chủ chết.
  function addBeam(x, y, angle, len, w, warn, life, dmg, kind, opts) {
    if (BM.length >= CFG.pools.beams) return null;
    var o = bmPool.pop() || { x: 0, y: 0, angle: 0, len: 0, w: 0, t: 0, warn: 0, life: 0, dmg: 0, kind: '', active: false, track: false, lockAt: 0, owner: null, ownerId: 0, fired: false };
    o.x = x; o.y = y; o.angle = angle; o.len = len; o.w = w; o.t = 0; o.warn = warn; o.life = life; o.dmg = dmg; o.kind = kind; o.active = false; o.fired = false;
    o.track = !!(opts && opts.track); o.lockAt = opts && opts.lockAt || 0; o.owner = opts && opts.owner || null; o.ownerId = o.owner ? o.owner.id : 0;
    BM.push(o);
    return o;
  }

  function updateBeams(dt) {
    var p = ctx.state.player;
    for (var i = BM.length - 1; i >= 0; i--) {
      var o = BM[i];
      if (o.owner && (o.owner._dead || o.owner.id !== o.ownerId)) { removeAt(BM, i, bmPool); continue; }
      o.t += dt;
      if (o.owner) { o.x = o.owner.x; o.y = o.owner.y; }
      if (o.track && o.t < o.lockAt) o.angle = Math.atan2(p.y - o.y, p.x - o.x);
      if (o.t >= o.warn && !o.active) { o.active = true; ctx.emit('bossLaser', { x: o.x, y: o.y, angle: o.angle, kind: o.kind }); }
      if (o.active && playerInRect(o.x, o.y, o.angle, o.len, o.w)) ctx.hurtPlayer(o.dmg, { source: 'beam' });
      if (o.t >= o.warn + o.life) removeAt(BM, i, bmPool);
    }
  }

  // ---------------------------------------------------------------- vòng báo trước rồi nổ
  function addBlast(x, y, r, warn, dmg, knock, kind) {
    if (BS.length >= CFG.pools.blasts) return null;
    var o = bsPool.pop() || { x: 0, y: 0, r: 0, t: 0, warn: 0, dmg: 0, knock: 0, kind: '', done: false };
    o.x = x; o.y = y; o.r = r; o.t = 0; o.warn = warn; o.dmg = dmg; o.knock = knock || 0; o.kind = kind || 'blast'; o.done = false;
    BS.push(o);
    return o;
  }

  function updateBlasts(dt) {
    var p = ctx.state.player;
    for (var i = BS.length - 1; i >= 0; i--) {
      var o = BS[i];
      o.t += dt;
      if (!o.done && o.t >= o.warn) {
        o.done = true;
        if (playerInCircle(o.x, o.y, o.r)) {
          var dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1;
          ctx.hurtPlayer(o.dmg, { source: 'blast', knockX: dx / d * (o.knock || 0), knockY: dy / d * (o.knock || 0) });
        }
        ctx.state.shake = Math.max(ctx.state.shake, 5);
        ctx.emit('enemyBlast', { x: o.x, y: o.y, r: o.r, kind: o.kind });
      }
      if (o.t >= o.warn + 0.3) removeAt(BS, i, bsPool);          // giữ thêm 0.3s cho Render vẽ vụ nổ
    }
  }

  // ---------------------------------------------------------------- vùng hại liên tục (ô nhiễm, vũng độc, lốc xoáy)
  // opts: { chase: tốc độ đuổi người chơi, buff: true (vùng Witch: zombie trong vùng hồi máu + sát thương +30%), heal: tỉ lệ maxHp/giây }.
  function addHazard(x, y, r, life, dps, kind, opts) {
    if (HZ.length >= CFG.pools.hazards) return null;
    var o = hzPool.pop() || { x: 0, y: 0, r: 0, life: 0, maxLife: 0, dps: 0, kind: '', chase: 0, buff: false, heal: 0, boost: 0 };
    o.x = x; o.y = y; o.r = r; o.life = o.maxLife = life; o.dps = dps; o.kind = kind;
    o.chase = opts && opts.chase || 0; o.buff = !!(opts && opts.buff); o.heal = opts && opts.heal || 0;
    HZ.push(o);
    return o;
  }

  function updateHazards(dt) {
    var p = ctx.state.player;
    for (var i = HZ.length - 1; i >= 0; i--) {
      var o = HZ[i];
      o.life -= dt;
      if (o.life <= 0) { removeAt(HZ, i, hzPool); continue; }
      if (o.chase) {
        var dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 1, st = Math.min(o.chase * dt, d);
        o.x += dx / d * st; o.y += dy / d * st;
      }
      if (o.dps > 0 && playerInCircle(o.x, o.y, o.r)) ctx.hurtPlayer(o.dps * dt, { dot: true, source: o.kind });
      if (o.buff) {
        ctx.zombiesInCircle(o.x, o.y, o.r, buf);
        for (var k = 0; k < buf.length; k++) {
          var z = buf[k];
          if (z.bossId === 'witch') continue;
          z.hp = Math.min(z.maxHp, z.hp + z.maxHp * o.heal * dt);
          z.empT = 0.5;                                          // +30% sát thương chạm (core)
        }
      }
    }
  }

  // ---------------------------------------------------------------- sinh quái đặc biệt (hàng đợi, xử lý ở bước kế để không đụng hash giữa phase)
  function queueSpawn(type, x, y, noCount) { spawnQ.push({ type: type, x: x, y: y, noCount: !!noCount }); }

  function initAI(z) {
    var t = z.type;
    if (t === 'bomber') z.ai = { k: 'bomber', fuse: -1, done: false };
    else if (t === 'spitter') { z.ai = { k: 'spitter', cd: 0.8 + ctx.rnd() * 1.8 }; z.ctl = true; }
    else if (t.indexOf('mb_') === 0) {
      var id = t.slice(3), d = CFG.minibosses[id];
      z.big = 1; z.bossId = id; z.ai = { k: 'mb_' + id, cd: d.every ? d.every * (0.5 + ctx.rnd() * 0.3) : 0, wind: 0, burst: 0, shotT: 0, charge: 0, a: ctx.rnd() * 6.2831853, group: [] };
      if (id === 'eyesOfFear') { z.ctl = true; z.flying = true; }
      if (id === 'wizard') z.ctl = true;
    }
  }

  function spawnSpecial(type, x, y, noCount) {
    var z = (rawSpawn || ctx.spawnZombie)(type, x, y);
    if (!z) return null;
    if (noCount) z.noCount = true;
    initAI(z);
    return z;
  }

  // Core.spawnZombie công khai cũng khởi tạo AI cho loại đặc biệt (wave spawn, test…): bọc lại.
  var rawSpawn = null;
  function wrapSpawn() {
    if (ctx.spawnZombie.__wrapped) return;
    var raw = rawSpawn = ctx.spawnZombie;
    var w = function (type, x, y) { var z = raw(type, x, y); if (z && !z.ai) initAI(z); return z; };
    w.__wrapped = true;
    ctx.spawnZombie = w; Game.Core.spawnZombie = w;
  }

  // ---------------------------------------------------------------- AI quái
  function chaseStep(z, p, dt, mul) {                          // đuổi người chơi theo tốc độ (cho quái ctl)
    var dx = p.x - z.x, dy = p.y - z.y, d = Math.hypot(dx, dy) || 1, sp = z.speed * (1 - z.slow) * (mul || 1) * dt;
    z.x += dx / d * sp; z.y += dy / d * sp;
  }
  function moveToward(z, tx, ty, speed, dt) {
    var dx = tx - z.x, dy = ty - z.y, d = Math.hypot(dx, dy);
    if (d > 1) { var st = Math.min(speed * (1 - z.slow) * dt, d); z.x += dx / d * st; z.y += dy / d * st; }
  }

  function bomberExplode(z) {
    var D = CFG.zombies.bomber, p = ctx.state.player;
    z.ai.done = true;
    if (playerInCircle(z.x, z.y, D.blastR)) {
      var dx = p.x - z.x, dy = p.y - z.y, d = Math.hypot(dx, dy) || 1;
      ctx.hurtPlayer(D.blastDmg * z.scale, { source: 'explode', knockX: dx / d * 500, knockY: dy / d * 500 });
    }
    ctx.state.shake = Math.max(ctx.state.shake, 6);
    ctx.spawnParticles(z.x, z.y, '#F8B97A', 16, 260);
    ctx.emit('bomberExplode', { x: z.x, y: z.y, r: D.blastR });
  }

  function tickBomber(z, p, dt) {
    var D = CFG.zombies.bomber, a = z.ai;
    if (a.done || z._dead) return;
    if (a.fuse < 0) {
      var dx = p.x - z.x, dy = p.y - z.y;
      if (z.stunTime <= 0 && dx * dx + dy * dy <= D.fuseDist * D.fuseDist) { a.fuse = D.fuseTime; ctx.emit('bomberFuse', { zombie: z }); }
      return;
    }
    z.stunTime = Math.max(z.stunTime, 0.05);                    // đứng im khi châm ngòi
    a.fuse -= dt;
    if (a.fuse <= 0) { bomberExplode(z); ctx.killZombie(z); }
  }

  function tickSpitter(z, p, dt) {
    var D = CFG.zombies.spitter, a = z.ai;
    if (z.stunTime > 0 || z.stopTime > 0) return;
    var dx = p.x - z.x, dy = p.y - z.y, d = Math.hypot(dx, dy) || 1;
    if (d > D.keepMax) moveToward(z, p.x, p.y, z.speed, dt);
    else if (d < D.keepMin) moveToward(z, z.x - dx / d * 100, z.y - dy / d * 100, z.speed * 1.2, dt);
    a.cd -= dt;
    if (a.cd <= 0 && d < 700) {
      a.cd = D.shotEvery;
      enemyShot(z.x, z.y, Math.atan2(dy, dx), D.shotSpeed, D.shotR, D.shotDmg * z.scale, 'spit', D.shotLife);
    }
  }

  // ---------------------------------------------------------------- AI miniboss
  function tickMini(z, p, dt) {
    var a = z.ai, id = z.bossId, D = CFG.minibosses[id], dx = p.x - z.x, dy = p.y - z.y, d = Math.hypot(dx, dy) || 1, ang = Math.atan2(dy, dx);
    if (z.stunTime > 0 || z.stopTime > 0) return;
    switch (id) {
      case 'warden':                                             // sóng âm mỗi `every` giây (báo trước windup)
        if (a.wind > 0) { a.wind -= dt; if (a.wind <= 0) enemyShot(z.x, z.y, ang, D.shotSpeed, D.shotR, D.shotDmg * z.scale, 'soundwave', D.shotRange / D.shotSpeed, { arcDeg: D.arcDeg }); }
        else { a.cd -= dt; if (a.cd <= 0 && d < 900) { a.cd = D.every; a.wind = D.windup; } }
        break;
      case 'hunk':                                               // xả loạt đạn burst giây, rate viên/giây, lệch ±spreadDeg
        if (a.burst > 0) {
          a.burst -= dt; a.shotT -= dt; z.ctl = true;
          while (a.shotT <= 0) {
            a.shotT += 1 / D.rate;
            var jit = (ctx.rnd() * 2 - 1) * D.spreadDeg * Math.PI / 180;
            enemyShot(z.x, z.y, ang + jit, D.shotSpeed, D.shotR, D.shotDmg * z.scale, 'bullet', D.shotLife);
          }
          if (a.burst <= 0) { z.ctl = false; a.cd = D.every; }
        } else { a.cd -= dt; if (a.cd <= 0 && d < 800) { a.burst = D.burst; a.shotT = 0; } }
        break;
      case 'eyesOfFear':                                         // bay lượn quanh người chơi, mỗi `every` giây tích 1s rồi laze
        a.a += 0.45 * dt;
        if (a.charge > 0) { a.charge -= dt; }
        else {
          moveToward(z, p.x + Math.cos(a.a) * D.hover, p.y + Math.sin(a.a) * D.hover, 150, dt);
          a.cd -= dt;
          if (a.cd <= 0) { a.cd = D.every; a.charge = D.charge; addBeam(z.x, z.y, ang, D.beamLen, D.beamW, D.charge, D.beamLife, D.beamDmg * z.scale, 'eye', { track: true, lockAt: D.lockAt, owner: z }); }
        }
        break;
      case 'wizard':                                             // giữ khoảng cách; mỗi `every` giây cho frac số zombie bất tử (đổi nhóm)
        if (d > D.keep + 40) moveToward(z, p.x, p.y, z.speed, dt);
        else if (d < D.keep - 40) moveToward(z, z.x - dx / d * 100, z.y - dy / d * 100, z.speed, dt);
        a.cd -= dt;
        if (a.cd <= 0) { a.cd = D.every; wizardPick(z, D); }
        break;
      default: break;                                            // giant: chỉ đuổi (mặc định)
    }
  }

  function wizardClear(a) {
    for (var i = 0; i < a.group.length; i++) { var g = a.group[i]; if (g.z.id === g.id) g.z.immune = false; }
    a.group.length = 0;
  }

  function wizardPick(z, D) {
    var a = z.ai, Z = ctx.state.zombies, cand = [], i;
    wizardClear(a);
    for (i = 0; i < Z.length; i++) if (!Z[i]._dead && !Z[i].big && Z[i].type !== 'pillar' && !Z[i].immune) cand.push(Z[i]);
    var n = Math.floor(cand.length * D.frac);
    for (i = 0; i < n; i++) {                                    // Fisher–Yates từng phần
      var j = i + Math.floor(ctx.rnd() * (cand.length - i)), t = cand[i]; cand[i] = cand[j]; cand[j] = t;
      cand[i].immune = true;
      a.group.push({ z: cand[i], id: cand[i].id });
    }
  }

  // ---------------------------------------------------------------- cái chết
  function minibossRewards(z, id) {
    var s = ctx.state;
    if (!s.training) s.runStones += 1;
    ctx.emit('minibossDefeated', { id: id, name: CFG.minibosses[id].name, x: z.x, y: z.y, training: !!s.training });
  }

  function onKilled(e) {
    if (!ctx || !ctx.state) return;
    var z = e.zombie, t = z.type;
    if (t === 'bomber') { if (z.ai && z.ai.fuse >= 0 && !z.ai.done) bomberExplode(z); return; }
    if (t === 'toxic') { var D = CFG.zombies.toxic; addHazard(z.x, z.y, D.poolR, D.poolTime, D.poolDps * z.scale, 'toxic'); return; }
    if (t === 'greenGiant') { for (var i = 0; i < CFG.zombies.greenGiant.kids; i++) { var a = i * 2.0944 + ctx.rnd(); queueSpawn('normal', z.x + Math.cos(a) * 36, z.y + Math.sin(a) * 36, false); } return; }
    if (t.indexOf('mb_') === 0) {
      var id = z.bossId;
      if (id === 'giant') for (var k = 0; k < CFG.minibosses.giant.kids; k++) { var b = k * 1.0472 + ctx.rnd(); queueSpawn('greenGiant', z.x + Math.cos(b) * 60, z.y + Math.sin(b) * 60, false); }
      if (id === 'wizard') wizardClear(z.ai);
      minibossRewards(z, id);
    }
  }

  // ---------------------------------------------------------------- miniboss: chọn & sinh (Core gọi ctx.spawnMiniboss ở wave 3, 8, 13…)
  function spawnMini(id) {
    var p = ctx.state.player, a = ctx.rnd() * 6.2831853, R = CFG.waves.spawnRadius;
    var z = spawnSpecial('mb_' + id, p.x + Math.cos(a) * R, p.y + Math.sin(a) * R, true);
    return z;
  }

  function spawnMiniboss(n) {
    var id = MB_KEYS[Math.floor(ctx.rnd() * MB_KEYS.length)];
    return spawnMini(id);
  }

  Game.Events.on('zombieKilled', onKilled);

  Game.Core.registerElement({
    init: function (c) {
      ctx = c; wrapSpawn();
      c.enemyShot = enemyShot; c.addBeam = addBeam; c.addBlast = addBlast; c.addHazard = addHazard; c.playerInCircle = playerInCircle; c.playerInRect = playerInRect;
      c.queueSpawn = queueSpawn; c.spawnSpecial = spawnSpecial; c.spawnMiniboss = spawnMiniboss; c.spawnMiniById = spawnMini; c.moveToward = moveToward; c.chaseStep = chaseStep;
    },
    reset: function (s) {
      recycle(ES, esPool); recycle(BM, bmPool); recycle(BS, bsPool); recycle(HZ, hzPool); spawnQ.length = 0;
      s.enemyShots = ES = []; s.beams = BM = []; s.blasts = BS = []; s.hazards = HZ = [];
    },
    savePrev: function () {},
    update: function (dt) {
      var s = ctx.state, Z = s.zombies, p = s.player, i;
      while (spawnQ.length) { var q = spawnQ.shift(); spawnSpecial(q.type, q.x, q.y, q.noCount); }
      for (i = 0; i < Z.length; i++) {
        var z = Z[i];
        if (z._dead || !z.ai) continue;
        switch (z.ai.k) {
          case 'bomber': tickBomber(z, p, dt); break;
          case 'spitter': tickSpitter(z, p, dt); break;
          default: if (z.big === 1) tickMini(z, p, dt);
        }
      }
      updateShots(dt); updateBeams(dt); updateBlasts(dt); updateHazards(dt);
    }
  });
})(window.Game);
