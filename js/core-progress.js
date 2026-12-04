window.Game = window.Game || {};

// core-progress.js — tiến trình ván: wave/spawn + nâng cấp (tách từ core.js, KHÔNG đổi hành vi). Nạp SAU core.js, TRƯỚC js/el-*.js.
//   Core gọi ctx.updateWaves(dt) mỗi step; Game.Core.rollUpgrades / applyUpgrade được gắn vào Game.Core ở đây (SPEC §3.2).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('core-progress.js phải nạp sau core.js');

  var ctx;
  var spawnTimer = 0;                               // giây tới lần spawn thường kế tiếp
  var pt = { x: 0, y: 0 };                          // scratch điểm spawn

  // ---------------------------------------------------------------- nâng cấp + thẻ kỹ năng (v21)
  var SKILL_CARD_CHANCE = 0;                                // v26: không còn thẻ kỹ năng trong trận (kỹ năng chỉ xếp ở màn Trang bị)
  var SLOT_KEYS = ['Q', 'E', 'R', 'F'];

  // Kỹ năng Q/E thuộc hệ đã mở (state.unlocked; null = mọi hệ), có module cài đặt, KHÁC mọi kỹ năng đang mang.
  function skillCandidates() {
    var s = ctx.state, p = s.player, held = {}, out = [], k, id;
    for (k = 0; k < SLOT_KEYS.length; k++) { var sl = p.skills[SLOT_KEYS[k]]; if (sl && sl.id) held[sl.id] = true; }
    for (id in ctx.CFG.skills) {
      var d = ctx.CFG.skills[id];
      if ((d.type !== 'Q' && d.type !== 'E') || held[id] || !ctx.hasCaster(id)) continue;
      if (s.unlocked && s.unlocked.indexOf(d.element) === -1) continue;
      out.push(id);
    }
    return out;
  }

  function skillCard(id) {
    var d = ctx.CFG.skills[id];
    return { id: 'skill:' + id, kind: 'skill', skillId: id, name: d.name, desc: d.desc, element: d.element, type: d.type, stack: 1 };
  }

  // rollUpgrades(n, { skillsOnly }): n thẻ khác nhau; thẻ kỹ năng có xác suất 25% mỗi thẻ (skillsOnly: toàn thẻ kỹ năng).
  function rollUpgrades(n, opts) {
    var ups = ctx.CFG.upgrades, taken = ctx.state.player.upgrades, pool = [], out = [], i, only = !!(opts && opts.skillsOnly);
    var cands = skillCandidates();
    for (i = 0; i < ups.length; i++) {
      if (ups[i].id !== 'heal' && (taken[ups[i].id] || 0) < ups[i].max) pool.push(ups[i]);
    }
    while (out.length < n) {                                  // Fisher–Yates từng phần bằng RNG có seed
      var wantSkill = cands.length > 0 && (only || ctx.rnd() < SKILL_CARD_CHANCE);
      if (wantSkill) { out.push(skillCard(cands.splice(Math.floor(ctx.rnd() * cands.length), 1)[0])); continue; }
      if (!pool.length || only) break;
      var u = pool.splice(Math.floor(ctx.rnd() * pool.length), 1)[0];
      out.push({ id: u.id, name: u.name, desc: u.desc, stack: (taken[u.id] || 0) + 1 });
    }
    if (out.length < n && !only) {                            // thiếu → bù bằng heal (id không trùng ⇒ tối đa 1)
      for (i = 0; i < ups.length; i++) {
        if (ups[i].id === 'heal') {
          out.push({ id: 'heal', name: ups[i].name, desc: ups[i].desc, stack: (taken.heal || 0) + 1 });
        }
      }
    }
    return out;
  }

  // applyUpgrade(id, slotKey?): thẻ kỹ năng 'skill:<id>' → đặt vào slotKey (Q/E/F), hoặc ô F nếu còn trống; F đã có kỹ năng mà không có slotKey → false.
  function applyUpgrade(id, slotKey) {
    var ups = ctx.CFG.upgrades, def = null, p = ctx.state.player, st = p.stats;
    if (typeof id === 'string' && id.indexOf('skill:') === 0) {
      var key = slotKey || (!p.skills.F.id ? 'F' : null);
      return key ? ctx.equipSkill(key, id.slice(6)) : false;
    }
    for (var i = 0; i < ups.length; i++) if (ups[i].id === id) { def = ups[i]; break; }
    if (!def || (p.upgrades[id] || 0) >= def.max) return false;
    switch (id) {
      case 'fireRate':  st.fireRate *= def.mul; break;
      case 'damage':    st.damage *= def.mul; break;
      case 'pierce':    st.pierce += def.add; break;
      case 'multishot': st.multishot += def.add; break;
      case 'moveSpeed': p.speed *= def.mul; break;
      case 'skillDuration': st.durationMul *= def.mul; break;
      case 'skillArea': st.areaMul *= def.mul; break;
      case 'regen':     st.regen += def.add; break;                       // v22b: +0.1 máu/giây mỗi cấp
      case 'cooldown':  st.cooldownMul *= def.mul; break;             // hồi chiêu kỹ năng, áp từ lần tung kế tiếp
      case 'heal':      ctx.healPlayer(def.add); break;
      default: return false;
    }
    p.upgrades[id] = (p.upgrades[id] || 0) + 1;
    return true;
  }

  // ---------------------------------------------------------------- wave theo số quái (v21)
  // Wave thường cần hạ killBase + killPerWave·wave zombie; wave boss (5, 10, 15…) qua khi hạ boss và KHÔNG sinh zombie thường. Tối đa waves.maxAlive zombie
  // sống (không tính boss/miniboss). Điểm sinh: vòng spawnRadius quanh người chơi (bản đồ vô tận — không kẹp).
  function spawnPoint(angle) {
    var p = ctx.state.player, R = ctx.CFG.waves.spawnRadius;
    pt.x = p.x + Math.cos(angle) * R; pt.y = p.y + Math.sin(angle) * R;
    return pt;
  }

  function pickType(n, counts) {
    var W = ctx.CFG.waves, w = [1, 0, 0, 0, 0, 0, 0], ids = ['normal', 'fast', 'tank', 'bomber', 'spitter', 'toxic', 'greenGiant'];
    if (n >= W.fastFromWave) w[1] = Math.min(W.fastWeightMax, W.fastWeightPerWave * (n - 1));
    if (n >= W.tankFromWave) w[2] = Math.min(W.tankWeightMax, W.tankWeightPerWave * (n - 2));
    if (n >= W.bomberFrom) w[3] = W.bomberWeight;
    if (n >= W.spitterFrom && counts.spitter < W.spitterMax) w[4] = W.spitterWeight;
    if (n >= W.toxicFrom) w[5] = W.toxicWeight;
    if (n >= W.giantFrom) w[6] = W.giantWeight;
    var sum = 0, i;
    for (i = 0; i < w.length; i++) sum += w[i];
    var r = ctx.rnd() * sum;
    for (i = 0; i < w.length; i++) { if (r < w[i]) return ids[i]; r -= w[i]; }
    return 'normal';
  }

  var counts = { alive: 0, spitter: 0 };
  function countAlive() {
    var Z = ctx.state.zombies;
    counts.alive = 0; counts.spitter = 0;
    for (var i = 0; i < Z.length; i++) { var z = Z[i]; if (z._dead || z.big) continue; counts.alive++; if (z.type === 'spitter') counts.spitter++; }
  }

  function bossAlive() {
    var Z = ctx.state.zombies;
    for (var i = 0; i < Z.length; i++) if (!Z[i]._dead && Z[i].big === 2) return true;   // big: 1 = miniboss, 2 = boss
    return false;
  }

  function startWave(n) {
    var s = ctx.state, W = ctx.CFG.waves;
    s.wave = n; s.waveTime = 0; s.waveKills = 0;
    var isBoss = n % W.bossEvery === 0;
    s.bossWave = isBoss;
    s.waveTarget = isBoss ? 1 : W.killBase + W.killPerWave * n;
    ctx.emit('waveStart', { wave: n, isBoss: isBoss });
    if (ctx.relicWave) ctx.relicWave(n);                      // relic Sách: mỗi wave +1 thuộc tính ngẫu nhiên
    if (isBoss) {
      s.bossAlive = true;
      if (ctx.spawnBossForWave) ctx.spawnBossForWave(n);
      else { var q = spawnPoint(ctx.rnd() * 6.2831853); var b = ctx.spawnZombie('boss', q.x, q.y); s.bossAlive = !!b; if (b) { b.big = 2; ctx.emit('bossSpawned', { zombie: b, name: 'Boss' }); } }
    } else {
      s.bossAlive = false;
      if (ctx.spawnMiniboss && (n === W.minibossFirst || (n > W.minibossFirst && (n - W.minibossFirst) % W.minibossEvery === 0))) ctx.spawnMiniboss(n);
    }
  }

  function updateWaves(dt) {
    var s = ctx.state, W = ctx.CFG.waves;
    s.time += dt;                                             // đồng hồ HUD + điểm theo giây: luôn chạy
    s.score += ctx.CFG.score.perSecond * dt;
    s.waveTime += dt;
    if (s.training) { if (!s.trainingStarted) { s.trainingStarted = true; if (ctx.startTraining) ctx.startTraining(s.training); } return; }   // phòng tập: không wave, không sinh quái thường
    if (s.wave === 0) startWave(1);
    else if (s.bossWave ? !(s.bossAlive && bossAlive()) : s.waveKills >= s.waveTarget) { s.bossAlive = false; startWave(s.wave + 1); }
    if (s.bossWave || s.timeStop) return;                     // wave boss: không sinh zombie; Ngưng đọng thời gian: tạm dừng sinh quái thường
    var n = s.wave;
    spawnTimer -= dt;
    if (spawnTimer > 0) return;
    spawnTimer += Math.max(W.spawnIntervalMin, W.spawnInterval * Math.pow(W.spawnIntervalDecay, n - 1)) / W.difficulty;
    if (spawnTimer < 0) spawnTimer = 0;
    countAlive();
    if (counts.alive >= W.maxAlive) return;
    var group = W.groupBase + Math.floor((n - 1) / W.groupPerWaves), base = ctx.rnd() * 6.2831853;
    for (var i = 0; i < group && counts.alive < W.maxAlive; i++) {
      var type = pickType(n, counts), q2 = spawnPoint(base + ctx.rndRange(-0.3, 0.3));
      if (ctx.spawnZombie(type, q2.x, q2.y)) { counts.alive++; if (type === 'spitter') counts.spitter++; }
    }
  }

  // v14: kind của thẻ Đa nòng / Xuyên theo vũ khí đang cầm ('area'|'range'|'damage'|'chains'|'bolts'|'rain') hoặc null (mặc định → dùng desc gốc).
  function upgradeKind(id) {
    var s = Game.state, wd = s && ctx.CFG.weapons[s.player.weaponId];
    var k = !wd ? null : id === 'multishot' ? wd.multishotAs : id === 'pierce' ? wd.pierceAs : null;
    return k && ctx.CFG.upgradeDesc[k] && ctx.CFG.upgradeDesc[k][id] ? k : null;
  }

  Game.Core.upgradeKind = upgradeKind;
  Game.Core.rollUpgrades = rollUpgrades;
  Game.Core.applyUpgrade = applyUpgrade;
  // ---------------------------------------------------------------- hòm thính (v18)
  // Mỗi crate.interval (± jitter, lần đầu sau crate.first) một hòm rơi dù xuống chỗ ngẫu nhiên cách người chơi minDist..maxDist (trong sân): rơi `fall` giây
  // rồi nằm tối đa `life` giây. Tối đa 1 hòm. Chạm (≤ size/2 + pickRadius) → mở: magnet (hút mọi XP/xu), meat (hồi máu), coins (+xu vào runCoins).
  var crateTimer = 0, cratePool = [];
  function crateDelay() { var C = ctx.CFG.crate; return C.interval + (ctx.rnd() * 2 - 1) * C.jitter; }

  // v21: mỗi đợt rơi 1–3 hòm (+crateBonus từ skill tree) ở vị trí KHÁC nhau (cách nhau ≥ crate.spread).
  function spawnCrate(forceN) {                               // forceN: relic Đồng hồ thông minh gọi đúng n hòm
    var C = ctx.CFG.crate, s = ctx.state, p = s.player, n = forceN || C.countMin + Math.floor(ctx.rnd() * (C.countMax - C.countMin + 1)) + s.meta.crateBonus, placed = [];
    for (var k = 0; k < n; k++) {
      var x = 0, y = 0, ok = false;
      for (var tries = 0; tries < 8 && !ok; tries++) {
        var a = ctx.rnd() * 6.2831853, d = C.minDist + ctx.rnd() * (C.maxDist - C.minDist);
        x = p.x + Math.cos(a) * d; y = p.y + Math.sin(a) * d; ok = true;
        for (var j = 0; j < placed.length; j++) if (Math.hypot(placed[j].x - x, placed[j].y - y) < C.spread) { ok = false; break; }
      }
      var o = cratePool.pop() || { x: 0, y: 0, t: 0, fall: 0, life: 0 };
      o.x = x; o.y = y; o.t = 0; o.fall = C.fall; o.life = C.life;
      s.crates.push(o); placed.push(o);
      ctx.emit('crateSpawned', { x: o.x, y: o.y, count: n });
    }
  }

  function openCrate(o) {
    var C = ctx.CFG.crate, s = ctx.state, r = ctx.rnd(), reward;
    if (r < C.rewards.magnet) { reward = 'magnet'; s.magnetAll = C.magnetTime; }
    else if (r < C.rewards.magnet + C.rewards.meat) { reward = 'meat'; ctx.healPlayer(C.meatHeal); }
    else { reward = 'coins'; s.runCoins += C.coinValue; ctx.emit('coinPicked', { value: C.coinValue }); }
    ctx.emit('crateOpened', { x: o.x, y: o.y, reward: reward });
  }

  function updateCrates(dt) {
    var s = ctx.state, C = ctx.CFG.crate, CR = s.crates, p = s.player, i;
    crateTimer -= dt;
    if (crateTimer <= 0) { crateTimer = crateDelay(); if (!CR.length && !s.bossAlive) spawnCrate(); }   // v22: đang đánh boss không rơi hòm thính
    for (i = CR.length - 1; i >= 0; i--) {
      var o = CR[i];
      o.t += dt;
      if (o.t < o.fall) continue;                              // còn đang rơi
      o.life -= dt;
      var dx = p.x - o.x, dy = p.y - o.y, rr = p.size / 2 + C.pickRadius;
      var picked = p.hp > 0 && dx * dx + dy * dy <= rr * rr;
      if (picked) openCrate(o);
      if (picked || o.life <= 0) { var last = CR.pop(); if (i < CR.length) CR[i] = last; cratePool.push(o); }
    }
  }

  Game.Core.registerElement({
    init: function (c) { ctx = c; c.updateWaves = updateWaves; c.spawnCratesNow = spawnCrate; },
    reset: function (s) {
      spawnTimer = 0;
      var CR = s.crates;
      s.crates = [];                                           // state.crates [{x,y,t,fall,life}]
      if (CR) while (CR.length) cratePool.push(CR.pop());
      crateTimer = ctx.CFG.crate.first;
    },
    update: updateCrates
  });
})(window.Game);
