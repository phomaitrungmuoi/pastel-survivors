window.Game = window.Game || {};

// bosses.js — 8 boss (SPEC §26.7) + thanh máu + phần thưởng + phòng tập (§26.8). Nạp SAU enemies.js.
//   tomato · magician · witch · lastWarrior · prismWeaver · twinXP · mirrorQueen · stormKite.  Mọi chiêu có BÁO TRƯỚC (vòng / đường mờ) để né bằng dash.
//   Tấn công dùng hạ tầng của enemies.js: ctx.enemyShot / addBeam / addBlast / addHazard — sát thương người chơi luôn qua ctx.hurtPlayer.
// State: bossBar {name,id,hp,maxHp,armor,maxArmor,extra} | null · bossBars [{name,hp,maxHp,reviveIn}] (chỉ Twin XP; còn lại rỗng) ·
//   telegraphs [{kind:'cone'|'line'|'circle',x,y,angle,len,w,arc,r,t,dur}] (vẽ báo trước) · guns [{x,y,angle,t,fireAt,lock,fired}] (súng Prism Weaver) · windPull {x,y,t,max} | null (Storm Kite).
// Zombie boss: z.big = 2, z.bossId, z.ai (trạng thái), z.mirror (bản gương). Event: bossSpawned {zombie,id,name} · bossDefeated {wave,id,name,x,y,training} · bossLaser (enemies.js) ·
//   mirrorSwap {} · mirrorShatter {x,y} · magicianPillar {x,y} · twinRevive {x,y} · bossRage {id}.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement || !Game.Events) throw new Error('bosses.js phải nạp sau core.js / enemies.js');

  var CFG = Game.CONFIG, ctx;
  var BOSS_IDS = ['tomato', 'magician', 'witch', 'lastWarrior', 'prismWeaver', 'twinXP', 'mirrorQueen', 'stormKite'];
  var TL = null, GN = null;
  var twin = null;                                           // theo dõi Twin XP { worms: [{z,id,maxHp,x,y,dead,reviveAt}], … }
  var mirrors = null;                                        // theo dõi Mirror Queen { queen, queenId, slots: [{z,id,respawn}] }
  var magic = null;                                          // { boss, pillar, pillarId }
  var TWO_PI = 6.2831853;

  function aim(z, p) { return Math.atan2(p.y - z.y, p.x - z.x); }
  function lerpTo(z, tx, ty, speed, dt) { ctx.moveToward(z, tx, ty, speed, dt); }

  function telegraph(kind, x, y, angle, len, w, arc, r, dur) {
    var o = { kind: kind, x: x, y: y, angle: angle, len: len, w: w, arc: arc, r: r, t: 0, dur: dur };
    TL.push(o);
    return o;
  }

  // ---------------------------------------------------------------- sinh boss
  function pickBossId(n) {
    if (n === 5) return 'tomato';                            // wave 5 luôn là Tomato
    var rep = CFG.bosses.tomato.repeatChance;
    if (ctx.rnd() < rep) return 'tomato';
    var others = BOSS_IDS.filter(function (id) { return id !== 'tomato'; });
    return others[Math.floor(ctx.rnd() * others.length)];
  }

  function spawnPos(i) {
    var p = ctx.state.player, a = ctx.rnd() * TWO_PI + (i || 0) * 2.4, R = ctx.state.barrier ? CFG.barrier.radius * 0.72 : CFG.waves.spawnRadius - 60;   // v22: boss xuất hiện bên trong hàng rào
    return { x: p.x + Math.cos(a) * R, y: p.y + Math.sin(a) * R };
  }

  function makeBoss(id, pos, idx) {
    var z = ctx.spawnSpecial('bs_' + id, pos.x, pos.y, true);
    if (!z) return null;
    z.big = 2; z.bossId = id; z.ai = { k: id, cd: 1.5, state: 'idle', t: 0, idx: idx || 0 };
    return z;
  }

  function spawnBoss(id) {
    var s = ctx.state, D = CFG.bosses[id], z, pos;
    s.bossAlive = true;
    ctx.setBarrier(s.player.x, s.player.y, CFG.barrier.radius);   // v22 (mục 8): hàng rào giới hạn sân người chơi & boss, chặn cả dash / dịch chuyển
    pos = spawnPos(0);
    if (id === 'twinXP') {
      twin = { worms: [] };
      for (var i = 0; i < 2; i++) {
        var q = spawnPos(i * 2.2); z = makeBoss(id, q, i);
        if (z) twin.worms.push({ z: z, id: z.id, maxHp: z.maxHp, x: q.x, y: q.y, dead: false, reviveAt: 0 });
      }
      z = twin.worms[0] && twin.worms[0].z;
    } else {
      z = makeBoss(id, pos, 0);
      if (z && id === 'magician') { z.immune = true; z.ctl = true; z.noContact = true; z.ai.lives = D.lives; z.ai.phase = 'lasers'; z.ai.n = 0; z.ai.k = 'magician'; z.ai.cdt = 0; z.ai.pillar = null; magic = { boss: z }; }
      if (z && id === 'lastWarrior') { var a = z.ai; a.maxArmor = z.maxHp * D.armorFrac; a.armor = a.maxArmor; a.rage = false; a.baseSpeed = z.speed; z.absorb = absorbWarrior; }
      if (z && id === 'prismWeaver') z.ctl = true;
      if (z && id === 'stormKite') { z.ctl = true; z.flying = true; z.noContact = true; z.ai.a = ctx.rnd() * TWO_PI; }
      if (z && id === 'mirrorQueen') spawnMirrors(z, D);
    }
    if (!z) { s.bossAlive = false; ctx.setBarrier(null); return null; }
    ctx.emit('bossSpawned', { zombie: z, id: id, name: D.name });
    return z;
  }

  function spawnBossForWave(n) { return spawnBoss(pickBossId(n)); }

  // Phòng tập: vào thẳng trận boss/miniboss đã chọn ở wave đã chọn.
  function startTraining(t) {
    var s = ctx.state;
    s.wave = Math.max(1, t.wave | 0 || 5); s.waveKills = 0; s.waveTarget = 1; s.bossWave = true;
    ctx.emit('waveStart', { wave: s.wave, isBoss: !!CFG.bosses[t.id], training: true });
    if (CFG.bosses[t.id]) spawnBoss(t.id); else if (CFG.minibosses[t.id]) { s.bossAlive = true; ctx.spawnMiniById(t.id); }
  }

  // ---------------------------------------------------------------- Last Warrior: giáp
  function absorbWarrior(z, d) {
    var a = z.ai, D = CFG.bosses.lastWarrior;
    if (a.armor <= 0) return d;
    d *= 1 - D.armorReduce;                                  // còn giáp: giảm 25% sát thương; sát thương trừ giáp trước
    a.armor -= d;
    if (a.armor > 0) return 0;
    var over = -a.armor;
    a.armor = 0; a.rage = true; z.speed = a.baseSpeed * D.rageSpeed;
    ctx.emit('bossRage', { id: 'lastWarrior' });
    return over;
  }

  // ---------------------------------------------------------------- AI từng boss
  function tickTomato(z, p, dt) {
    var a = z.ai, D = CFG.bosses.tomato, ang = aim(z, p), d = Math.hypot(p.x - z.x, p.y - z.y);
    if (a.state === 'idle') {                                // đuổi chậm (chase mặc định của Core), tới hạn thì báo trước rồi húc / nhảy dậm
      a.cd -= dt;
      if (a.cd <= 0 && d < 900) {
        z.ctl = true;
        if (ctx.rnd() < D.slamChance) { a.state = 'slam'; a.t = D.slamWarn; ctx.addBlast(z.x, z.y, D.slamR, D.slamWarn, D.slamDmg * z.scale, D.slamKnock, 'blast'); }   // v26: nhảy tại chỗ, đáp xuống gây sát thương vòng tròn
        else { a.state = 'wind'; a.t = D.windup; a.ang = ang; telegraph('line', z.x, z.y, ang, D.chargeDist, z.r * 1.6, 0, 0, D.windup); }
      }
    } else if (a.state === 'slam') {                         // đứng yên nhún lên trong lúc vòng báo trước đầy
      a.t -= dt; z.hop = Math.sin(Math.PI * Math.max(0, 1 - a.t / D.slamWarn)) * 60;
      if (a.t <= 0) { z.hop = 0; a.state = 'idle'; a.cd = D.cooldown; z.ctl = false; ctx.emit('skillExplosion', { kind: 'tomatoSlam', x: z.x, y: z.y, radius: D.slamR }); }
    } else if (a.state === 'wind') {
      a.t -= dt;
      if (a.t <= 0) { a.state = 'dash'; a.left = D.chargeDist; a.hit = false; }
    } else {
      var st = Math.min(D.chargeSpeed * dt, a.left);
      z.x += Math.cos(a.ang) * st; z.y += Math.sin(a.ang) * st; a.left -= st;
      if (!a.hit && ctx.playerInCircle(z.x, z.y, z.r)) {
        a.hit = true;
        ctx.hurtPlayer(D.chargeDmg * z.scale, { source: 'charge', knockX: Math.cos(a.ang) * D.knock, knockY: Math.sin(a.ang) * D.knock });
      }
      if (a.left <= 0) { a.state = 'idle'; a.cd = D.cooldown; z.ctl = false; }
    }
  }

  function magicianN(z) { return 8 + Math.floor(ctx.state.wave / 10) + (CFG.bosses.magician.lives - z.ai.lives); }   // v26: dễ hơn (trước 14 + wave/5)

  function tickMagician(z, p, dt) {
    var a = z.ai, D = CFG.bosses.magician, s = ctx.state, n = magicianN(z), ang;
    a.cdt -= dt;
    if (a.phase === 'wait') return;                           // đứng im tới khi trụ máu vỡ
    if (a.cdt > 0) return;
    if (a.phase === 'lasers') {                               // n tia laze, mỗi giây 1 tia từ góc ngẫu nhiên ngoài màn hình, tồn tại 7s
      ang = ctx.rnd() * TWO_PI;
      var ox = p.x + Math.cos(ang) * 900, oy = p.y + Math.sin(ang) * 900;
      ctx.addBeam(ox, oy, ang + Math.PI, 1900, D.laserW, D.laserWarn, D.laserLife, D.laserDmg * z.scale, 'magician');
      a.n++; a.cdt = 1;
      if (a.n >= n) { a.phase = 'rings'; a.n = 0; }
    } else if (a.phase === 'rings') {                         // n+5 vòng tròn lớn, mỗi giây 1 vòng tại vị trí người chơi, nổ sau 1s
      ctx.addBlast(p.x, p.y, D.ringR, D.ringWarn, D.ringDmg * z.scale, 0, 'ring');
      a.n++; a.cdt = 1;
      if (a.n >= n) { a.phase = 'bombs'; a.n = 0; a.cdt = 1.2; }
    } else if (a.phase === 'bombs') {                         // n quả bom (cách 0.35s), nổ r 80 + đẩy lùi
      var jx = (ctx.rnd() * 2 - 1) * 60, jy = (ctx.rnd() * 2 - 1) * 60;
      ctx.addBlast(p.x + jx, p.y + jy, D.bombR, 0.9, D.bombDmg * z.scale, D.bombKnock, 'bomb');
      a.n++; a.cdt = D.bombEvery;
      if (a.n >= n) { a.phase = 'pillar'; a.cdt = 1.2; }
    } else if (a.phase === 'pillar') {                        // tạo trụ máu; boss bất động tới khi trụ vỡ
      var pa = ctx.rnd() * TWO_PI, pil = ctx.spawnSpecial('pillar', z.x + Math.cos(pa) * 170, z.y + Math.sin(pa) * 170, true);
      if (pil) { pil.ctl = true; pil.noContact = true; pil.bossId = 'magicianPillar'; a.pillar = pil; a.pillarId = pil.id; ctx.emit('magicianPillar', { x: pil.x, y: pil.y }); }
      a.phase = 'wait';
    }
  }

  function tickWitch(z, p, dt) {
    var a = z.ai, D = CFG.bosses.witch, d = Math.hypot(p.x - z.x, p.y - z.y), i;
    if (d > 420) ctx.chaseStep(z, p, dt);                     // đuổi tới tầm 420 rồi đứng ném
    else if (d < 300) ctx.moveToward(z, z.x - (p.x - z.x), z.y - (p.y - z.y), z.speed, dt);
    if (a.pend && a.pend.length) {                            // chai độc đang bay: rơi → vùng độc lớn
      for (i = a.pend.length - 1; i >= 0; i--) {
        var b = a.pend[i]; b.t -= dt;
        if (b.t <= 0) { ctx.addHazard(b.x, b.y, D.poolR, D.poolTime, D.poolDps * z.scale, 'witchPoison', { buff: true, heal: D.poolHeal }); a.pend.splice(i, 1); }
      }
    }
    if (a.rain && a.rain.left > 0) {                          // mưa sao băng LẦN LƯỢT (cách meteorGap giây)
      a.rain.t -= dt;
      if (a.rain.t <= 0) {
        a.rain.t = D.meteorGap; a.rain.left--;
        var ra = ctx.rnd() * TWO_PI, rd = Math.sqrt(ctx.rnd()) * 460;
        ctx.addBlast(p.x + Math.cos(ra) * rd, p.y + Math.sin(ra) * rd, D.meteorR, D.meteorWarn, D.meteorDmg * z.scale, 0, 'meteor');
      }
    }
    a.cd -= dt;
    if (a.cd > 0) return;
    a.cd = D.every;
    var skill = Math.floor(ctx.rnd() * 3), w = ctx.state.wave;
    if (skill === 0) {                                        // 7 chai độc ra mọi phía
      a.pend = a.pend || [];
      for (i = 0; i < D.bottles; i++) {
        var ba = ctx.rnd() * TWO_PI, bd = 200 + ctx.rnd() * 320, bx = z.x + Math.cos(ba) * bd, by = z.y + Math.sin(ba) * bd;
        a.pend.push({ x: bx, y: by, t: 0.8 });
        ctx.addBlast(bx, by, 30, 0.8, 0, 0, 'bottle');
      }
    } else if (skill === 1) {                                 // hồi sinh max(1, wave − floor(wave/5) − 5) zombie hồng
      var n = 2 * Math.max(1, w - Math.floor(w / 5) - 5) + 3, br = ctx.state.barrier;   // v22: gấp đôi + 3, ở vị trí ngẫu nhiên trong sân
      for (i = 0; i < n; i++) {
        var ca = ctx.rnd() * TWO_PI, cr = Math.sqrt(ctx.rnd()) * (br ? br.r * 0.85 : 520), cx = (br ? br.x : p.x) + Math.cos(ca) * cr, cy = (br ? br.y : p.y) + Math.sin(ca) * cr;
        ctx.queueSpawn('normal', cx, cy, true);
      }
    } else {                                                  // mưa sao băng: max(1, wave − 9) viên
      a.rain = { left: Math.max(1, w - 9), t: 0 };
    }
  }

  function tickWarrior(z, p, dt) {
    var a = z.ai, D = CFG.bosses.lastWarrior, ang = aim(z, p), rm = a.rage ? D.rageDmg : 1;
    if (a.state === 'idle') {
      a.cd -= dt * (a.rage ? 1.3 : 1);
      if (a.cd <= 0) {
        var pick = Math.floor(ctx.rnd() * 3);
        a.skill = pick; a.state = 'wind'; z.ctl = true; a.ang = ang;
        if (pick === 0) { a.t = 0.6; telegraph('cone', z.x, z.y, ang, 520, 0, D.waveSpreadDeg * 2 * Math.PI / 180, 0, a.t); }
        else if (pick === 1) { a.t = 0.6; telegraph('line', z.x, z.y, ang, D.dashDist, z.r * 1.4, 0, 0, a.t); }
        else { a.t = D.swordWarn; a.swords = D.swordCount; a.swordT = 0; }   // v26: rơi lần lượt swordCount thanh kiếm vào chỗ người chơi
      }
    } else if (a.state === 'wind') {
      a.t -= dt;
      if (a.skill === 2 && a.swords > 0) {
        a.swordT -= dt;
        if (a.swordT <= 0) { a.swordT = D.swordGap; a.swords--; ctx.addBlast(p.x, p.y, D.swordR, D.swordWarn, D.swordDmg * z.scale * rm, 0, 'bigSword'); }
        a.t = Math.max(a.t, 0.01);
        if (a.swords <= 0) a.t = D.swordWarn;                 // đứng chờ thanh cuối rơi xong
      }
      if (a.t <= 0) {
        if (a.skill === 0) {                                  // 3 sóng kiếm khổng lồ hình quạt
          for (var i = -1; i <= 1; i++) ctx.enemyShot(z.x, z.y, a.ang + i * D.waveSpreadDeg * Math.PI / 180, D.waveSpeed, D.waveR, D.waveDmg * z.scale * rm, 'swordWave', 1.7, { arcDeg: 44, pierce: true });
          a.state = 'idle'; a.cd = D.every; z.ctl = false;
        } else if (a.skill === 1) { a.state = 'dash'; a.left = D.dashDist; a.hit = false; }
        else { a.state = 'idle'; a.cd = D.every; z.ctl = false; }
      }
    } else if (a.state === 'dash') {                          // lao nhanh về phía trước; trúng → đẩy lùi xa + sát thương
      var st = Math.min(D.dashSpeed * (a.rage ? 1.2 : 1) * dt, a.left);
      z.x += Math.cos(a.ang) * st; z.y += Math.sin(a.ang) * st; a.left -= st;
      if (!a.hit && ctx.playerInCircle(z.x, z.y, z.r)) {
        a.hit = true;
        ctx.hurtPlayer(D.dashDmg * z.scale * rm, { source: 'dash', knockX: Math.cos(a.ang) * D.dashKnock, knockY: Math.sin(a.ang) * D.dashKnock });
      }
      if (a.left <= 0) { a.state = 'idle'; a.cd = D.every; z.ctl = false; }
    }
  }

  function tickPrism(z, p, dt) {
    var a = z.ai, D = CFG.bosses.prismWeaver, d = Math.hypot(p.x - z.x, p.y - z.y), ang = aim(z, p), i;
    if (d > D.keep + 60) ctx.chaseStep(z, p, dt); else if (d < D.keep - 60) ctx.moveToward(z, z.x - (p.x - z.x), z.y - (p.y - z.y), z.speed, dt);
    if (a.layers && a.layers.left > 0) {                      // ma trận đạn: layers lớp, mỗi lớp perLayer viên xoè quạt
      a.layers.t -= dt;
      if (a.layers.t <= 0) {
        a.layers.t = D.layerGap; a.layers.left--;
        for (i = 0; i < D.perLayer; i++) {
          var f = D.perLayer > 1 ? i / (D.perLayer - 1) - 0.5 : 0;
          ctx.enemyShot(z.x, z.y, a.layers.ang + f * D.fanDeg * Math.PI / 180, D.matrixSpeed, 7, D.matrixDmg * z.scale, 'matrix', D.matrixLife);
        }
      }
    }
    if (a.rain && a.rain.left > 0) {                          // mưa đạn rơi ngẫu nhiên quanh người chơi trong rainTime giây
      a.rain.left -= dt; a.rain.t -= dt;
      while (a.rain.t <= 0) {
        a.rain.t += D.rainEvery;
        var ra = ctx.rnd() * TWO_PI, rd = Math.sqrt(ctx.rnd()) * 480;
        ctx.addBlast(p.x + Math.cos(ra) * rd, p.y + Math.sin(ra) * rd, D.rainR, D.rainWarn, D.rainDmg * z.scale, 0, 'bulletRain');
      }
    }
    a.cd -= dt;
    if (a.cd > 0) return;
    a.cd = D.every;
    var skill = Math.floor(ctx.rnd() * 3);
    if (skill === 0) a.layers = { left: D.layers, t: 0, ang: ang };
    else if (skill === 1) {                                   // 6 súng quanh người chơi, ngắm laze, mỗi súng bắn 1 lần sau 2–5s
      for (i = 0; i < D.guns; i++) {
        var ga = i * TWO_PI / D.guns + ctx.rnd() * 0.4;
        GN.push({ x: p.x + Math.cos(ga) * 360, y: p.y + Math.sin(ga) * 360, angle: ga + Math.PI, t: 0, fireAt: D.gunMin + ctx.rnd() * (D.gunMax - D.gunMin), lock: D.gunLock, fired: false, boss: z.id, scale: z.scale });
      }
    } else a.rain = { left: D.rainTime, t: 0 };
  }

  function updateGuns(dt, p) {
    var D = CFG.bosses.prismWeaver;
    for (var i = GN.length - 1; i >= 0; i--) {
      var g = GN[i];
      g.t += dt;
      if (!g.fired && g.t < g.fireAt - g.lock) g.angle = Math.atan2(p.y - g.y, p.x - g.x);       // ngắm bám người chơi, khoá hướng ở lock giây cuối
      if (!g.fired && g.t >= g.fireAt) { g.fired = true; ctx.enemyShot(g.x, g.y, g.angle, D.gunSpeed, 8, D.gunDmg * g.scale, 'gunShot', 1.4); }
      if (g.t >= g.fireAt + 0.4) GN.splice(i, 1);
    }
  }

  // Twin XP: 2 sâu, mỗi con 1 trong 2 chiêu: chui xuống đất rồi trồi lên dưới người chơi / ném đá làm chậm 80%.
  function tickTwin(z, p, dt) {
    var a = z.ai, D = CFG.bosses.twinXP;
    if (a.state === 'idle') {
      a.cd -= dt;
      if (a.cd <= 0) {
        if (ctx.rnd() < 0.5) { a.state = 'burrow'; a.t = D.burrow; z.immune = true; z.noContact = true; z.hidden = true; z.ctl = true; }
        else { ctx.enemyShot(z.x, z.y, aim(z, p), D.rockSpeed, 24, D.rockDmg * z.scale, 'rock', 2.2, { slowMul: D.rockSlow, slowTime: D.rockSlowTime }); a.cd = D.every; }
      }
    } else if (a.state === 'burrow') {                        // ngầm: lướt về phía người chơi, rồi báo vòng trồi lên
      ctx.moveToward(z, p.x, p.y, 300, dt);
      a.t -= dt;
      if (a.t <= 0) { a.state = 'pop'; a.t = D.popWarn; a.px = p.x; a.py = p.y; ctx.addBlast(a.px, a.py, D.popR, D.popWarn, D.popDmg * z.scale, D.popKnock, 'wormPop'); }
    } else if (a.state === 'pop') {
      a.t -= dt;
      if (a.t <= 0) { z.x = a.px; z.y = a.py; z.immune = false; z.noContact = false; z.hidden = false; z.ctl = false; a.state = 'idle'; a.cd = D.every; }
    }
  }

  // Mirror Queen: 1 thật + 3 gương (hp 1: trúng đòn vỡ, hiện lại sau mirrorRespawn giây). Chiêu: mảnh gương (cả 4 bắn), đổi chỗ, vòng mảnh có khe hở.
  function spawnMirrors(queen, D) {
    mirrors = { queen: queen, queenId: queen.id, slots: [] };
    for (var i = 0; i < D.mirrors; i++) {
      var a = (i + 1) * 1.57 + ctx.rnd() * 0.5, m = ctx.spawnSpecial('mirror', queen.x + Math.cos(a) * 140, queen.y + Math.sin(a) * 140, true);
      if (m) { m.mirror = true; m.bossId = 'mirrorQueen'; m.noContact = true; mirrors.slots.push({ z: m, id: m.id, respawn: 0 }); }
    }
  }

  function aliveMirrors() {
    var out = [];
    if (!mirrors) return out;
    for (var i = 0; i < mirrors.slots.length; i++) { var sl = mirrors.slots[i]; if (sl.z && !sl.z._dead && sl.z.id === sl.id) out.push(sl.z); }
    return out;
  }

  function tickMirror(z, p, dt) {
    var a = z.ai, D = CFG.bosses.mirrorQueen, i, sl;
    for (i = 0; i < mirrors.slots.length; i++) {              // gương vỡ hiện lại sau 6s
      sl = mirrors.slots[i];
      if (sl.respawn > 0) {
        sl.respawn -= dt;
        if (sl.respawn <= 0) {
          var m = ctx.spawnSpecial('mirror', z.x + (ctx.rnd() * 2 - 1) * 120, z.y + (ctx.rnd() * 2 - 1) * 120, true);
          if (m) { m.mirror = true; m.bossId = 'mirrorQueen'; m.noContact = true; sl.z = m; sl.id = m.id; } else sl.respawn = 0.5;
        }
      }
    }
    if (a.glow > 0) a.glow -= dt;
    a.cd -= dt;
    if (a.cd > 0) return;
    a.cd = D.every;
    var skill = Math.floor(ctx.rnd() * 4), ms = aliveMirrors(), all = [z].concat(ms);
    if (skill === 0) {                                        // cả bản thật lẫn gương bắn quạt 3 mảnh gương
      for (i = 0; i < all.length; i++) {
        var ang = aim(all[i], p);
        for (var f = -1; f <= 1; f++) ctx.enemyShot(all[i].x, all[i].y, ang + f * 0.2, D.shardSpeed, 8, D.shardDmg * z.scale, 'shard', D.shardLife);
      }
    } else if (skill === 1) {                                 // đổi chỗ xoay vòng giữa thật và gương (loé sáng)
      if (all.length > 1) {
        var px = [], py = [];
        for (i = 0; i < all.length; i++) { px.push(all[i].x); py.push(all[i].y); }
        for (i = 0; i < all.length; i++) { var j = (i + 1) % all.length; all[i].x = px[j]; all[i].y = py[j]; all[i].prevX = px[j]; all[i].prevY = py[j]; }
        a.glow = D.swapGlow;
        ctx.emit('mirrorSwap', {});
      }
    } else if (skill === 3) {                                 // v26: Tia phản chiếu — thật + mọi gương ngắm laze vào người chơi, khoá hướng rồi bắn
      for (i = 0; i < all.length; i++) ctx.addBeam(all[i].x, all[i].y, aim(all[i], p), D.beamLen, D.beamW, D.beamWarn, D.beamLife, D.beamDmg * z.scale, 'mirror', { track: true, lockAt: D.beamWarn - 0.3, owner: all[i] });
    } else {                                                  // vòng 24 mảnh lan ra có khe hở để luồn qua / dash
      var gap = Math.floor(ctx.rnd() * D.ringShards);
      for (i = 0; i < D.ringShards; i++) {
        var rel = (i - gap + D.ringShards) % D.ringShards;
        if (rel < D.ringGap) continue;
        ctx.enemyShot(z.x, z.y, i * TWO_PI / D.ringShards, D.ringSpeed, 9, D.ringDmg * z.scale, 'shard', 5);
      }
    }
  }

  // Storm Kite: bay quanh người chơi; gió kéo / lưới sét / lốc xoáy.
  function tickKite(z, p, dt) {
    var a = z.ai, D = CFG.bosses.stormKite, s = ctx.state, i;
    a.a += D.orbitSpeed * dt;
    ctx.moveToward(z, p.x + Math.cos(a.a) * D.orbit, p.y + Math.sin(a.a) * D.orbit, D.speed * 2.2, dt);
    if (a.pull > 0) {                                         // gió kéo người chơi về phía diều (chống lại bằng chạy / dash)
      a.pull -= dt;
      var dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy) || 1;
      p.x += dx / d * D.pull * dt; p.y += dy / d * D.pull * dt;
      s.windPull = s.windPull || { x: 0, y: 0, t: 0, max: 0 };
      s.windPull.x = z.x; s.windPull.y = z.y; s.windPull.t = D.pullTime - a.pull; s.windPull.max = D.pullTime;
      if (a.pull <= 0) s.windPull = null;
    }
    a.cd -= dt;
    if (a.cd > 0) return;
    a.cd = D.every;
    var skill = Math.floor(ctx.rnd() * 3);
    if (skill === 0) a.pull = D.pullTime;
    else if (skill === 1) {                                   // lưới sét: lanes làn thẳng báo trước 1s rồi sét đánh dọc làn
      var base = ctx.rnd() * Math.PI;
      for (i = 0; i < D.lanes; i++) {
        var la = base + (ctx.rnd() - 0.5) * 1.4, off = (ctx.rnd() * 2 - 1) * 280, nx = -Math.sin(la), ny = Math.cos(la);
        var cx = p.x + nx * off, cy = p.y + ny * off;
        ctx.addBeam(cx - Math.cos(la) * 900, cy - Math.sin(la) * 900, la, 1800, D.laneW, D.laneWarn, D.laneLife, D.laneDmg * z.scale, 'lightning');
      }
    } else {                                                  // v26: thả tornadoes lốc cùng lúc, toả quanh diều
      for (i = 0; i < D.tornadoes; i++) { var ta = a.a + i * TWO_PI / D.tornadoes; ctx.addHazard(z.x + Math.cos(ta) * 90, z.y + Math.sin(ta) * 90, D.tornadoR, D.tornadoTime, D.tornadoDps * z.scale, 'tornado', { chase: D.tornadoSpeed }); }
    }
  }

  var TICK = { tomato: tickTomato, magician: tickMagician, witch: tickWitch, lastWarrior: tickWarrior, prismWeaver: tickPrism, twinXP: tickTwin, mirrorQueen: tickMirror, stormKite: tickKite };

  // ---------------------------------------------------------------- thanh máu
  function barFor(z, name) {
    var a = z.ai || {};
    return { name: name, id: z.bossId, hp: Math.max(0, z.hp), maxHp: z.maxHp, armor: a.armor > 0 ? a.armor : 0, maxArmor: a.maxArmor || 0, extra: null };
  }

  function updateBars() {
    var s = ctx.state, Z = s.zombies, i, z, bar = null;
    s.bossBars.length = 0;
    if (twin && s.bossAlive) {
      for (i = 0; i < twin.worms.length; i++) {
        var w = twin.worms[i], alive = !w.dead && w.z && !w.z._dead && w.z.id === w.id;
        s.bossBars.push({ name: 'Twin XP ' + (i + 1), hp: alive ? Math.max(0, w.z.hp) : 0, maxHp: w.maxHp, reviveIn: w.dead ? Math.max(0, w.reviveAt - s.time) : null });
      }
      s.bossBar = s.bossBars.length ? s.bossBars[0] : null;
      return;
    }
    for (i = 0; i < Z.length; i++) {
      z = Z[i];
      if (z._dead || z.big !== 2) continue;
      var D = CFG.bosses[z.bossId];
      if (z.bossId === 'magician') {
        var pil = z.ai.pillar && !z.ai.pillar._dead && z.ai.pillar.id === z.ai.pillarId ? z.ai.pillar : null;
        bar = { name: D.name, id: 'magician', hp: z.ai.lives, maxHp: D.lives, armor: 0, maxArmor: 0, extra: { pillar: pil ? { hp: Math.max(0, pil.hp), maxHp: pil.maxHp } : null } };
      } else bar = barFor(z, D.name);
      break;
    }
    s.bossBar = bar;
  }

  // ---------------------------------------------------------------- cái chết & phần thưởng
  function defeat(z) {
    var s = ctx.state, D = CFG.bosses[z.bossId];
    s.bossAlive = false;
    ctx.setBarrier(null);
    if (!s.training) { s.runStones += 2; s.runKeys += 1; }
    ctx.emit('bossDefeated', { wave: s.wave, id: z.bossId, name: D.name, x: z.x, y: z.y, training: !!s.training });
  }

  function anyBossAlive() {
    var Z = ctx.state.zombies;
    for (var i = 0; i < Z.length; i++) if (!Z[i]._dead && Z[i].big === 2) return true;
    return false;
  }

  function onKilled(e) {
    if (!ctx || !ctx.state) return;
    var z = e.zombie, s = ctx.state, i;
    if (z.bossId === 'magicianPillar' || z.type === 'pillar') {                // trụ máu vỡ → Magician mất 1 máu, lặp quy trình
      if (!magic || !magic.boss || magic.boss._dead) return;
      var b = magic.boss, a = b.ai;
      if (a.pillar !== z) return;
      a.pillar = null; a.lives--;
      if (a.lives <= 0) { b.immune = false; ctx.killZombie(b); }
      else { a.phase = 'lasers'; a.n = 0; a.cdt = 1.5; }
      return;
    }
    if (z.mirror) {                                                            // gương vỡ
      if (!mirrors) return;
      for (i = 0; i < mirrors.slots.length; i++) if (mirrors.slots[i].z === z) { mirrors.slots[i].respawn = CFG.bosses.mirrorQueen.mirrorRespawn; ctx.emit('mirrorShatter', { x: z.x, y: z.y }); }
      return;
    }
    if (z.big !== 2) return;
    if (z.bossId === 'twinXP' && twin) {
      var me = null, other = null;
      for (i = 0; i < twin.worms.length; i++) { if (twin.worms[i].id === z.id) me = twin.worms[i]; else other = twin.worms[i]; }
      if (!me) return;
      me.dead = true; me.x = z.x; me.y = z.y;
      if (other && other.dead) { twin = null; defeat(z); return; }              // hạ con thứ hai trong thời hạn → thắng
      me.reviveAt = s.time + CFG.bosses.twinXP.reviveWindow;
      return;
    }
    if (z.bossId === 'mirrorQueen' && mirrors) {                               // Queen chết → mọi gương tan
      var Z = s.zombies;
      for (i = 0; i < Z.length; i++) if (!Z[i]._dead && Z[i].mirror) { Z[i].xp = 0; ctx.killZombie(Z[i]); }
      mirrors = null;
    }
    if (z.bossId === 'magician') magic = null;
    defeat(z);
  }

  Game.Events.on('zombieKilled', onKilled);

  Game.Core.registerElement({
    init: function (c) { ctx = c; c.spawnBossForWave = spawnBossForWave; c.spawnBoss = spawnBoss; c.startTraining = startTraining; },
    reset: function (s) {
      s.bossBar = null; s.bossBars = []; s.telegraphs = TL = []; s.guns = GN = []; s.windPull = null; s.bossWave = false;
      twin = null; mirrors = null; magic = null;
    },
    update: function (dt) {
      var s = ctx.state, Z = s.zombies, p = s.player, i, z;
      for (i = 0; i < TL.length; i++) TL[i].t += dt;
      for (i = TL.length - 1; i >= 0; i--) if (TL[i].t >= TL[i].dur) TL.splice(i, 1);
      if (GN.length) updateGuns(dt, p);
      for (i = 0; i < Z.length; i++) {
        z = Z[i];
        if (z._dead || z.big !== 2 || !z.ai || z.stopTime > 0) continue;
        if (z.stunTime > 0 && z.ai.state !== 'dash') continue;                // choáng: boss khựng (trừ khi đang lao)
        var f = TICK[z.bossId];
        if (f) f(z, p, dt);
        if (s.barrier) ctx.clampToBarrier(z);                                  // v22: boss không ra khỏi hàng rào
      }
      if (twin && s.bossAlive) {                                              // Twin XP: hết thời hạn mà con kia chưa chết → hồi sinh 75% máu
        for (i = 0; i < twin.worms.length; i++) {
          var w = twin.worms[i];
          if (w.dead && s.time >= w.reviveAt) {
            var zz = ctx.spawnSpecial('bs_twinXP', w.x, w.y, true);
            if (zz) {
              zz.big = 2; zz.bossId = 'twinXP'; zz.ai = { k: 'twinXP', cd: 1.2, state: 'idle', t: 0, idx: i };
              zz.hp = zz.maxHp * CFG.bosses.twinXP.reviveHp; w.z = zz; w.id = zz.id; w.dead = false; w.maxHp = zz.maxHp;
              ctx.emit('twinRevive', { x: w.x, y: w.y });
            } else w.reviveAt = s.time + 0.5;
          }
        }
      }
      updateBars();
    }
  });
})(window.Game);
