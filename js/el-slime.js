window.Game = window.Game || {};

// el-slime.js — hệ Slime, làm lại v22c. Nạp SAU el-tech.js; đăng ký vào Core.registerElement, dùng ctx của Core.
// Bản sắc: nhầy = chậm + kéo + vũng + dễ vỡ.
//   (0) Quy tắc chung: zombie đứng trong BẤT KỲ vũng nhầy: bị chậm và nhận +15% sát thương (vulnerable, ctx.applyVulnerable);
//       zombie cố thoát khỏi vũng bị kéo nhẹ về tâm vũng. Tối đa POOL_CAP = 12 vũng cùng lúc (vũng cũ nhất biến mất trước).
//   (1) Súng nhầy (slimeGun): viên bắn thẳng; trúng → dính (chậm 30% 1.5s) rồi nảy tối đa 2 zombie gần nhất bằng dây nhầy;
//       lần nảy thứ 2 có 25% để lại vũng nhỏ r60 2.5s. Xuyên (st.pierce) → +1 lần nảy.
//   (2) Q Slime con (slimeMinions, cd 13 ở config): bắn 5 khối nhầy hình quạt ~50°; nổ khi chạm zombie hoặc hết tầm. Mỗi khối
//       nổ phóng 3 tia nước (chỉ trang trí) và tạo ĐÚNG 1 vũng r90 4s (chậm 50% + kéo về tâm); sát thương nổ nhỏ.
//   (3) E Bể nhầy (slimePool, cd 15 ở config): ném 1 cục nhầy lớn; zombie chạm cục bị dính và được mang theo đến cuối hành trình;
//       nổ phóng 4 tia rơi xuống hợp thành 1 vũng lớn r175 4s: kéo mạnh + chậm 60%, giữ chân 1s đầu.
//   (4) R Vua slime (slimeKing, cd 60 ở config): hoá slime khổng lồ 6s, giảm 30% sát thương nhận (buff takenMul 0.7);
//       nhảy mỗi 0.6s tới con trỏ; zombie quanh vua được kéo đi theo khi nhảy; mỗi lần đáp: sát thương + hất nhẹ + vũng r70 4s.
//
// Số liệu theo yêu cầu v22c nằm trong bảng SLIME bên dưới (không đọc config vì config slime chưa đồng bộ; Dev cập nhật config
// rồi có thể chuyển sang đọc). Chỉ các giá trị cooldown/duration/jumpRange lấy từ def của config.
//
// STATE (Render đọc; tên giữ như cũ để render-elements7/9 không gãy):
//   slimeShots   = viên Súng nhầy [{x,y,prevX,prevY,dx,dy,chain,target,hits,bounces,bounceRange,dmg,slow,slowTime,life}]
//                  (chain=false: bay thẳng; chain=true: dây nhầy bay tới zombie kế tiếp)
//   slimeMinions = khối Q [{x,y,prevX,prevY,sx,sy,tx,ty,jt,jumpTime,phase:'fly'|'boom',blastR,blastDmg,slow,idx}]
//                  (phase 'boom' chỉ tồn tại trong 1 bước rồi biến mất)
//   slimePools   = vũng + khối bay + tia: {x,y,prevX,prevY,r,phase:'fly'|'pool',t,flight,life,slow,dps,hold,pull,sx,sy,tx,ty,ball,ray,born}
//                  phase 'fly' = khối bay (ball = khối E, ray = tia trang trí không gây hiệu ứng); phase 'pool' = vũng thật (tối đa 12)
//   slimeKing    = {t,life,scale,nextJump,jumpEvery,def,lastBuff} | null
// Kind skillExplosion: 'slimeMinion' (khối Q nổ) · 'slimePool' (vũng hình thành) · 'slimeKing' (đáp). Vẽ tức thời: không dùng.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-slime.js phải nạp sau core.js');

  // ---- Số liệu chuẩn (yêu cầu v22c) ----
  var SLIME = {
    POOL_CAP: 12, VULN_MUL: 1.15, VULN_T: 0.2, POOL_DPS: 25,   // (0) vũng gây sát thương theo thời gian (dps)
    FIRE_RANGE: 600, SHOT_SPEED: 650, SHOT_LIFE: 3, HIT_R: 22, SHOT_MAX: 36, SPLASH_R: 45, SPLASH_MUL: 0.4,   // (1) bắn thẳng
    GUN_SLOW: 0.3, GUN_SLOW_T: 1.5, GUN_BOUNCES: 2, GUN_BOUNCE_R: 180,
    GUN_PUDDLE_R: 70, GUN_PUDDLE_T: 2.5, GUN_PUDDLE_P: 0.35,
    MIN_COUNT: 5, FAN_RAD: 50 * Math.PI / 180, MINION_TRAVEL: 260, MINION_SPEED: 520, MINION_HIT_R: 24, MINION_MAX: 12,
    MINION_BLAST_R: 60, MINION_BLAST_DMG: 150, MINION_REACH: 400, MINION_RAYS: 3, MINION_PUDDLE_R: 90, MINION_PUDDLE_T: 4,
    MINION_SLOW: 0.5, MINION_PULL: 120,                        // (2)
    BALL_SPEED_T: 0.5, BALL_R: 50, BALL_RANGE: 650,
    BALL_IMPACT: 50, BALL_RAYS: 4, BALL_PUDDLE_R: 175, BALL_PUDDLE_T: 4, BALL_SLOW: 0.6, BALL_PULL: 200, BALL_HOLD: 1,   // (3)
    KING_AIR: 0.35, KING_JUMP_RANGE: 260, KING_SLAM: 80, KING_KNOCK: 200, KING_PUDDLE_R: 70, KING_PUDDLE_T: 4, KING_TAKEN: 0.7, // (4)
    RAY_DIST: 150, RAY_FLIGHT: 0.35, PULL_EDGE: 0.7, PULL_EDGE_ORIG: 0.7
  };
  var ctx, buf = [], born = 0;

  function num(v, fb) { return typeof v === 'number' && isFinite(v) ? v : fb; }
  function removeAt(arr, i) { var last = arr.pop(); if (i < arr.length) arr[i] = last; }

  function prevAll(list) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) { list[i].prevX = list[i].x; list[i].prevY = list[i].y; }
  }

  function savePrev(s) {
    prevAll(s.slimeShots);
    prevAll(s.slimeMinions);
    prevAll(s.slimePools);
  }

  // (0) Vũng: giới hạn POOL_CAP, vũng cũ nhất biến mất trước. Khối bay / tia không tính vào giới hạn.
  function countPools() {
    var L = ctx.state.slimePools, n = 0;
    for (var i = 0; i < L.length; i++) if (L[i].phase === 'pool' && !L[i].ray) n++;
    return n;
  }

  function evictOldest() {
    var L = ctx.state.slimePools, idx = -1, i;
    for (i = 0; i < L.length; i++) {
      if (L[i].phase !== 'pool' || L[i].ray) continue;
      if (idx < 0 || L[i].born < L[idx].born) idx = i;
    }
    if (idx >= 0) removeAt(L, idx);
  }

  // Thêm vũng (flight = 0) hoặc khối bay (flight > 0). ball/ray đánh dấu loại đặc biệt.
  function addPool(x, y, r, life, slow, dps, hold, flight, pull, sx, sy, ball, ray) {
    var s = ctx.state, fx = sx === undefined ? x : sx, fy = sy === undefined ? y : sy;
    if (!ray && flight <= 0) { while (countPools() >= SLIME.POOL_CAP) evictOldest(); }
    var pool = { x: fx, y: fy, prevX: fx, prevY: fy, r: r, phase: flight > 0 ? 'fly' : 'pool', t: 0, flight: flight, life: life,
      slow: slow, dps: dps, hold: hold, pull: pull || 0, sx: fx, sy: fy, tx: x, ty: y, ball: !!ball, ray: !!ray, born: ++born };
    s.slimePools.push(pool);
    return pool;
  }

  // Kéo zombie về tâm khi đứng ngoài PULL_EDGE bán kính (không vượt tâm).
  function pullIn(z, cx, cy, r, step) {
    var dx = cx - z.x, dy = cy - z.y, d = Math.hypot(dx, dy);
    if (d < 1e-6 || d < r * SLIME.PULL_EDGE) return;
    var m = Math.min(step, d);
    z.x += dx / d * m; z.y += dy / d * m;
  }

  // Khối lớn dính zombie trong BALL_R: zombie đi cùng khối tới cuối hành trình.
  function dragZombies(dx, dy, cx, cy) {
    if (!dx && !dy) return;
    ctx.zombiesInCircle(cx, cy, SLIME.BALL_R, buf);
    for (var k = 0; k < buf.length; k++) { buf[k].x += dx; buf[k].y += dy; }
  }

  // Nổ: 1 vũng tại điểm nổ + `rays` tia trang trí (không tạo vũng khi rơi).
  function explodePuddle(x, y, r, t, slow, pull, hold, rays) {
    var k, a0 = ctx.rnd() * Math.PI * 2, a, R;
    addPool(x, y, r, t, slow, SLIME.POOL_DPS, hold || 0, 0, pull, x, y, false, false);
    for (k = 0; k < rays; k++) {
      a = a0 + k * 2 * Math.PI / rays;
      addPool(x + Math.cos(a) * SLIME.RAY_DIST, y + Math.sin(a) * SLIME.RAY_DIST, 0, 0, 0, 0, 0, SLIME.RAY_FLIGHT, 0, x, y, false, true);
    }
  }

  // ---------------------------------------------------------------- (1) Súng nhầy: bắn thẳng, dính, nảy bằng dây nhầy
  function retarget(m, range) {
    return ctx.nearestZombie(m.x, m.y, range, { hits: m.hits });
  }

  // v25: Đa nòng = thêm viên xoè quạt; mỗi lần trúng văng nhầy (SPLASH_R, SPLASH_MUL sát thương) quanh mục tiêu;
  // viên cuối của chuỗi có GUN_PUDDLE_P ra vũng nhỏ.
  function fireSlime(p, wd, st) {
    var s = ctx.state, a0 = ctx.aimAngleNow(), n = Math.max(1, st.multishot || 1), step = ctx.CFG.weapon.spreadDeg * Math.PI / 180, k, a;
    if (s.slimeShots.length >= SLIME.SHOT_MAX) return false;
    for (k = 0; k < n && s.slimeShots.length < SLIME.SHOT_MAX; k++) {
      a = a0 + (k - (n - 1) / 2) * step;
      s.slimeShots.push({
        x: p.x, y: p.y, prevX: p.x, prevY: p.y, dx: Math.cos(a), dy: Math.sin(a), chain: false, target: null, hits: [],
        bounces: num(wd.bounces, SLIME.GUN_BOUNCES) + st.pierce, bounceRange: num(wd.bounceRange, SLIME.GUN_BOUNCE_R),
        dmg: st.damage * wd.damageMul, slow: num(wd.slow, SLIME.GUN_SLOW), slowTime: num(wd.slowTime, SLIME.GUN_SLOW_T),
        life: SLIME.SHOT_LIFE
      });
    }
    return true;
  }

  function hitSlime(m, z) {
    var k, o;
    ctx.skillDamage(z, m.dmg, m.x, m.y, 0);
    ctx.applySlow(z, m.slow, m.slowTime);
    m.hits.push(z.id);
    ctx.zombiesInCircle(z.x, z.y, SLIME.SPLASH_R, buf);        // văng nhầy: zombie sát bên bị dính chậm + sát thương nhỏ
    for (k = 0; k < buf.length; k++) {
      o = buf[k];
      if (o === z || o._dead) continue;
      ctx.skillDamage(o, m.dmg * SLIME.SPLASH_MUL, z.x, z.y, 0);
      ctx.applySlow(o, m.slow, m.slowTime * 0.5);
    }
    ctx.emit('skillExplosion', { kind: 'slimeSplash', x: z.x, y: z.y, radius: SLIME.SPLASH_R });
    if (m.bounces <= 0 && ctx.rnd() < SLIME.GUN_PUDDLE_P) {   // viên cuối chuỗi: có thể ra vũng nhỏ
      addPool(z.x, z.y, SLIME.GUN_PUDDLE_R, SLIME.GUN_PUDDLE_T, m.slow, SLIME.POOL_DPS, 0, 0, 0, z.x, z.y, false, false);
    }
  }

  function updateShots(dt) {
    var list = ctx.state.slimeShots, i, m, t, k, step, dx, dy, d, next;
    for (i = list.length - 1; i >= 0; i--) {
      m = list[i];
      m.life -= dt;
      if (m.life <= 0) { removeAt(list, i); continue; }
      if (!m.chain) {                                          // bay thẳng tới zombie đầu tiên chạm
        step = SLIME.SHOT_SPEED * dt; m.x += m.dx * step; m.y += m.dy * step;
        ctx.zombiesInCircle(m.x, m.y, SLIME.HIT_R, buf);
        t = null;
        for (k = 0; k < buf.length && !t; k++) if (!buf[k]._dead && m.hits.indexOf(buf[k].id) < 0) t = buf[k];
        if (!t) continue;
        m.chain = true; hitSlime(m, t);
        if (m.bounces <= 0) { removeAt(list, i); continue; }
        m.bounces--;
        next = retarget(m, m.bounceRange);
        if (!next) { removeAt(list, i); continue; }
        m.target = next; m.x = t.x; m.y = t.y;
        continue;
      }
      t = m.target;                                            // dây nhầy: bay tới zombie kế tiếp
      if (!t || t._dead) {
        t = retarget(m, m.bounceRange);
        if (!t) { removeAt(list, i); continue; }
        m.target = t;
      }
      dx = t.x - m.x; dy = t.y - m.y; d = Math.hypot(dx, dy); step = SLIME.SHOT_SPEED * dt;
      if (d > step + t.r) { m.x += dx / d * step; m.y += dy / d * step; continue; }
      hitSlime(m, t);
      if (m.bounces <= 0) { removeAt(list, i); continue; }
      m.bounces--;
      next = retarget(m, m.bounceRange);
      if (!next) { removeAt(list, i); continue; }
      m.target = next; m.x = t.x; m.y = t.y;
    }
  }

  // ---------------------------------------------------------------- (2) Q Slime con: 5 khối quạt, nổ khi chạm hoặc hết tầm
  function explodeMinion(M) {
    ctx.blast(M.x, M.y, M.blastR, M.blastDmg, 0, 0, 0);
    ctx.emit('skillExplosion', { kind: 'slimeMinion', x: M.x, y: M.y, radius: M.blastR });
    explodePuddle(M.x, M.y, SLIME.MINION_PUDDLE_R, SLIME.MINION_PUDDLE_T, M.slow, SLIME.MINION_PULL, 0, SLIME.MINION_RAYS);
  }

  function castMinions(slot, def) {
    var s = ctx.state, p = s.player, a0 = ctx.aimAngleNow(), mul = ctx.dmgMul(), i, a, n = SLIME.MIN_COUNT;
    var zf = ctx.nearestZombie(p.x, p.y, SLIME.MINION_REACH, null), dist = SLIME.MINION_TRAVEL;
    if (zf) dist = Math.min(SLIME.MINION_REACH, Math.max(SLIME.MINION_TRAVEL, Math.hypot(zf.x - p.x, zf.y - p.y) + 20));
    for (i = 0; i < n && s.slimeMinions.length < SLIME.MINION_MAX; i++) {
      a = n > 1 ? a0 - SLIME.FAN_RAD / 2 + i * SLIME.FAN_RAD / (n - 1) : a0;
      s.slimeMinions.push({
        x: p.x, y: p.y, prevX: p.x, prevY: p.y, sx: p.x, sy: p.y,
        tx: p.x + Math.cos(a) * dist, ty: p.y + Math.sin(a) * dist, jt: 0,
        jumpTime: dist / SLIME.MINION_SPEED, phase: 'fly', blastR: ctx.area(num(def.blastRadius, SLIME.MINION_BLAST_R)),
        blastDmg: SLIME.MINION_BLAST_DMG * mul, slow: SLIME.MINION_SLOW, idx: i
      });
    }
  }

  function updateMinions(dt) {
    var list = ctx.state.slimeMinions, i, M, u, k, hit;
    for (i = list.length - 1; i >= 0; i--) {
      M = list[i];
      if (M.phase === 'boom') { explodeMinion(M); removeAt(list, i); continue; }
      M.jt += dt;
      u = Math.min(1, M.jt / M.jumpTime);
      M.x = M.sx + (M.tx - M.sx) * u; M.y = M.sy + (M.ty - M.sy) * u;
      ctx.zombiesInCircle(M.x, M.y, SLIME.MINION_HIT_R, buf);
      hit = false;
      for (k = 0; k < buf.length && !hit; k++) if (!buf[k]._dead) hit = true;
      if (hit || u >= 1) M.phase = 'boom';                     // chạm zombie hoặc hết tầm → nổ (ở bước sau)
    }
  }

  // ---------------------------------------------------------------- (3) E Bể nhầy: khối lớn dính zombie → 4 tia → 1 vũng lớn
  function castPool(slot, def) {
    var s = ctx.state, p = s.player, aim = ctx.aimPoint(num(def.range, SLIME.BALL_RANGE));
    addPool(aim.x, aim.y, SLIME.BALL_PUDDLE_R, 0, SLIME.BALL_SLOW, 0, SLIME.BALL_HOLD, num(def.flyTime, SLIME.BALL_SPEED_T), 0, p.x, p.y, true, false);
  }

  function updatePools(dt) {
    var list = ctx.state.slimePools, i, k, P, z, u, ox, oy;
    for (i = list.length - 1; i >= 0; i--) {
      P = list[i];
      P.t += dt;
      if (P.phase === 'fly') {
        u = Math.min(1, P.t / P.flight); ox = P.x; oy = P.y;
        P.x = P.sx + (P.tx - P.sx) * u; P.y = P.sy + (P.ty - P.sy) * u;
        if (P.ball) dragZombies(P.x - ox, P.y - oy, P.x, P.y);
        if (P.t < P.flight) continue;
        if (P.ray) { removeAt(list, i); continue; }            // tia rơi: chỉ trang trí, không tạo vũng
        if (P.ball) {                                          // khối lớn tới đích: nổ thành 1 vũng lớn + tia
          removeAt(list, i);
          ctx.blast(P.x, P.y, P.r, SLIME.BALL_IMPACT * ctx.dmgMul(), 0, 0, 0);   // va đập khi chạm đất
          explodePuddle(P.x, P.y, P.r, SLIME.BALL_PUDDLE_T, P.slow, SLIME.BALL_PULL, SLIME.BALL_HOLD, SLIME.BALL_RAYS);
          continue;
        }
        P.phase = 'pool'; P.t = 0; P.x = P.tx; P.y = P.ty;
        ctx.emit('skillExplosion', { kind: 'slimePool', x: P.x, y: P.y, radius: P.r });
      }
      if (P.t >= P.life) { removeAt(list, i); continue; }
      ctx.zombiesInCircle(P.x, P.y, P.r, buf);
      for (k = 0; k < buf.length; k++) {
        z = buf[k];
        if (z._dead) continue;
        ctx.applySlow(z, P.slow, 0.2);                         // (0) chậm
        if (ctx.applyVulnerable) ctx.applyVulnerable(z, SLIME.VULN_T, SLIME.VULN_MUL);   // (0) +15% sát thương
        if (P.dps > 0) ctx.dot(z, P.dps * dt);
        if (P.hold > 0 && P.t < P.hold) ctx.applyStun(z, 0.2);
        if (P.pull > 0) pullIn(z, P.x, P.y, P.r, P.pull * dt); // (0) kéo về tâm
      }
    }
  }

  // ---------------------------------------------------------------- (4) R Vua slime
  function castKing(slot, def) {
    var s = ctx.state, p = s.player, dur = ctx.dur(def.duration);
    if (s.slimeKing) return;
    s.slimeKing = { t: 0, life: dur, scale: def.scale, jumpEvery: num(def.jumpEvery, 0.6), nextJump: 0, def: def, lastBuff: 0 };
    if (ctx.setBuff) ctx.setBuff({ time: dur, takenMul: SLIME.KING_TAKEN, prio: 1 });   // giảm 30% sát thương nhận
    p.noFire = Math.max(p.noFire, dur);
  }

  function slamKing(K, p) {
    var def = K.def, mul = ctx.dmgMul(), r = ctx.area(num(def.slamRadius, 160));
    ctx.blast(p.x, p.y, r, SLIME.KING_SLAM * mul, 0, 0, SLIME.KING_KNOCK);   // sát thương + hất nhẹ
    addPool(p.x, p.y, ctx.area(SLIME.KING_PUDDLE_R), SLIME.KING_PUDDLE_T, num(def.puddleSlow, 0.4), 0, 0, 0, 0, p.x, p.y, false, false);   // vũng R: chỉ chậm, không dot (giữ R ≈ 800)   // vũng r70
    ctx.spawnParticles(p.x, p.y, ctx.CFG.colors.slime || '#A8E6CF', 22, 300);
    ctx.state.shake = Math.max(ctx.state.shake, 8);
    ctx.emit('skillExplosion', { kind: 'slimeKing', x: p.x, y: p.y, radius: r });
  }

  function updateKing(dt) {
    var s = ctx.state, K = s.slimeKing, p = s.player, i, dx, dy, aim;
    if (!K) return;
    if (p.jump && p.jump.owner === 'slime') {                  // khi nhảy: zombie quanh vua đi theo
      dx = p.x - p.prevX; dy = p.y - p.prevY;
      if (dx || dy) {
        ctx.zombiesInCircle(p.x, p.y, ctx.area(num(K.def.slamRadius, 160)), buf);
        for (i = 0; i < buf.length; i++) { buf[i].x += dx; buf[i].y += dy; }
      }
    }
    if (p.jump && p.jump.done && p.jump.owner === 'slime') { p.jump = null; slamKing(K, p); }
    K.t += dt;
    if (K.t >= K.life) { s.slimeKing = null; return; }
    if (!p.jump && K.t >= K.nextJump) {
      aim = ctx.aimPoint(SLIME.KING_JUMP_RANGE);
      ctx.startJump(aim.x, aim.y, SLIME.KING_AIR, 0, 'slime');
      K.nextJump = K.t + K.jumpEvery;
    }
    p.noFire = Math.max(p.noFire, 0.1);
  }

  // ---------------------------------------------------------------- Đăng ký
  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      s.slimeShots = []; s.slimeMinions = []; s.slimePools = []; s.slimeKing = null;
    },
    savePrev: savePrev,
    update: function (dt) {
      updateShots(dt); updateMinions(dt); updatePools(dt); updateKing(dt);
    },
    casters: { slimeMinions: castMinions, slimePool: castPool, slimeKing: castKing },
    weapons: { slimeGun: fireSlime }
  });
})(window.Game);
