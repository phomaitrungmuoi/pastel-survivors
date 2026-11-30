window.Game = window.Game || {};

// el-sword.js — hệ Kiếm (SPEC §24.7). Nạp SAU core.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Thánh kiếm (holySword): Core bắn 3 sóng kiếm (bulletKind 'swordWave') — không cần code ở đây.
//   Q Kiếm giáng (swordFall): mũi kiếm rơi xuống con trỏ, nổ; cắm lại stayTime giây thành vùng — đứng trong được buff nhẹ.
//   E Tinh kiếm (starSlash): lao tới con trỏ (bất tử), vẽ ngôi sao 5 cánh, quay về, tàn kiếm nổ.
//   R Vũ điệu kiếm (swordDance) — v20b: bất động + bất tử. Phase spin: 12 kiếm xoay quanh TÂM (dance.cx/cy) đuổi theo con trỏ
//     tối đa danceSpeed px/s, hất choáng + sát thương theo thời gian. Phase gather: 12 kiếm gộp về ĐIỂM NGẪU NHIÊN (dance.gx/gy)
//     trong bán kính gatherRadius quanh tâm, trong gatherT giây. Phase drop: từng thanh (mỗi dropInterval) bay về con trỏ hiện tại
//     với tốc flySpeed, tới nơi thì nổ dropRadius.
// State thêm (Render đọc):
//   swordFalls [{x,y,r,t,fall,landed,left,dmg,buff,refresh,buffRefresh,buffTime,inside}]
//   starSlash {ox,oy,cx,cy,t,fly,slash,back,cuts,cutsDone,radius,dmg} | null — ngôi sao vẽ khi t ≥ fly
//   dance {ox,oy,cx,cy,gx,gy,t,spinT,gatherT,dropInt,n,swords[{x,y,prevX,prevY,ang,phase,i,sx,sy}],dropsDone,total,ringR,orbitMin,orbitMax,
//          effR,dps,stun,dropR,dropDmg,range,phase:'spin'|'gather'|'drop'} | null
//   phase của từng kiếm: 'spin' → 'gather' → 'wait' (đã gộp, chờ tới lượt) → 'fly' (đang bay) → 'dropped'.
// Kind skillExplosion: 'swordFall' · 'star' · 'swordDrop'. Vẽ tức thời qua ctx.emitShape (cone/rect).
// v20/v20b: số liệu (bán kính, tốc độ đuổi, bán kính gộp, edge, tốc bay) đọc từ config.js (swordFall/starSlash/swordDance).
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-sword.js phải nạp sau core.js');

  var ctx;
  var FALL_MAX = 4;
  var DANCE_RANGE = 700;            // tầm chọn điểm con trỏ của vũ điệu (không có trong config.swordDance)
  var STAR_POINTS = 5, TWO_PI = Math.PI * 2;
  function num(v, fb) { return typeof v === 'number' && isFinite(v) ? v : fb; }
  var buf = [];

  function removeAt(arr, i) {
    var last = arr.pop();
    if (i < arr.length) arr[i] = last;
  }

  // Lưu vị trí trước khi update (Core gọi savePrev trước mỗi update): để Render nội suy.
  function savePrev(s) {
    var i, list = s.dance ? s.dance.swords : null;
    if (list) for (i = 0; i < list.length; i++) { list[i].prevX = list[i].x; list[i].prevY = list[i].y; }
  }

  // ---------------------------------------------------------------- Q Kiếm giáng
  function castFall(slot, def) {
    var s = ctx.state;
    if (s.swordFalls.length >= FALL_MAX) return;
    var c = ctx.aimPoint(def.range), cx = c.x, cy = c.y;
    s.swordFalls.push({
      x: cx, y: cy, r: ctx.area(num(def.radius, 262)), t: 0, fall: def.fallTime, landed: false,
      left: ctx.dur(def.stayTime), dmg: def.damage * ctx.dmgMul(),
      buff: def.buff, buffRefresh: def.buffRefresh, buffTime: def.buffTime,
      refresh: 0, inside: false
    });
  }

  function landFall(f) {
    var s = ctx.state;
    ctx.blast(f.x, f.y, f.r, f.dmg, 0, 0, 0);
    ctx.spawnParticles(f.x, f.y, ctx.CFG.colors.sword, 18, 280);
    s.shake = Math.max(s.shake, 7);
    ctx.emit('skillExplosion', { kind: 'swordFall', x: f.x, y: f.y, radius: f.r });
  }

  // Kiếm cắm: người chơi trong vùng nhận buff (làm mới mỗi buffRefresh); ra khỏi vùng thì bỏ buff của kiếm này.
  function updateFalls(dt) {
    var s = ctx.state, p = s.player, list = s.swordFalls;
    for (var i = list.length - 1; i >= 0; i--) {
      var f = list[i];
      if (!f.landed) {
        f.t += dt;
        if (f.t >= f.fall) { f.landed = true; landFall(f); }
        continue;
      }
      f.left -= dt;
      if (f.left <= 0) { removeAt(list, i); if (f.inside && p.buff && p.buff.prio === f.buff.prio) ctx.clearBuff(); continue; }
      var inside = Math.hypot(p.x - f.x, p.y - f.y) <= f.r;
      if (inside) {
        f.refresh -= dt;
        if (!f.inside || f.refresh <= 0) {
          ctx.setBuff({ time: f.buffTime, dmgMul: f.buff.dmgMul, takenMul: f.buff.takenMul, prio: f.buff.prio });
          f.refresh = f.buffRefresh;
        }
      } else if (f.inside && p.buff && p.buff.prio === f.buff.prio) {
        ctx.clearBuff();
      }
      f.inside = inside;
    }
  }

  // ---------------------------------------------------------------- E Tinh kiếm
  function castStar(slot, def) {
    var s = ctx.state, p = s.player;
    if (s.starSlash) return;
    var c = ctx.aimPoint(def.range), cx = c.x, cy = c.y;
    var total = def.flyTime + def.slashTime + def.backTime;
    s.starSlash = {
      ox: p.x, oy: p.y, cx: cx, cy: cy, t: 0, fly: def.flyTime, slash: def.slashTime, back: def.backTime,
      cuts: def.slashes, cutsDone: 0, radius: ctx.area(num(def.radius, 315)), dmg: def.damage * ctx.dmgMul()
    };
    p.shield = Math.max(p.shield, total);
    p.noFire = Math.max(p.noFire, total);
  }

  function vertex(S, k) {
    var ang = -Math.PI / 2 + k * TWO_PI / STAR_POINTS;
    return { x: S.cx + Math.cos(ang) * S.radius, y: S.cy + Math.sin(ang) * S.radius };
  }

  // Nhát k: đường nối đỉnh k với đỉnh k+2 (ngôi sao 5 cánh). Chỉ vẽ, không gây sát thương.
  function cutStar(S, k) {
    var a = vertex(S, k), b = vertex(S, (k + 2) % STAR_POINTS), dx = b.x - a.x, dy = b.y - a.y;
    ctx.emitShape('rect', a.x, a.y, Math.atan2(dy, dx), Math.hypot(dx, dy), 8, {});
  }

  function updateStar(dt) {
    var s = ctx.state, S = s.starSlash, p = s.player;
    if (!S) return;
    S.t += dt;
    var total = S.fly + S.slash + S.back;
    if (S.t < S.fly) {
      var u = S.t / S.fly;
      p.x = S.ox + (S.cx - S.ox) * u; p.y = S.oy + (S.cy - S.oy) * u;
    } else if (S.t < S.fly + S.slash) {
      p.x = S.cx; p.y = S.cy;
      var due = Math.min(S.cuts, Math.floor((S.t - S.fly) / (S.slash / S.cuts)) + 1);
      while (S.cutsDone < due) { cutStar(S, S.cutsDone); S.cutsDone++; }
    } else if (S.t < total) {
      var v = (S.t - S.fly - S.slash) / S.back;
      p.x = S.cx + (S.ox - S.cx) * v; p.y = S.cy + (S.oy - S.cy) * v;
    } else {
      ctx.zombiesInCircle(S.cx, S.cy, S.radius, buf);
      for (var i = 0; i < buf.length; i++) ctx.skillDamage(buf[i], S.dmg, S.cx, S.cy, 0);
      ctx.spawnParticles(S.cx, S.cy, ctx.CFG.colors.sword, 20, 300);
      ctx.emit('skillExplosion', { kind: 'star', x: S.cx, y: S.cy, radius: S.radius });
      p.x = S.ox; p.y = S.oy;
      s.starSlash = null;
    }
    p.vx = 0; p.vy = 0;
  }

  // ---------------------------------------------------------------- R Vũ điệu kiếm
  function castDance(slot, def) {
    var s = ctx.state, p = s.player;
    if (s.dance) return;
    var swords = [], i;
    for (i = 0; i < def.swords; i++) swords.push({ x: p.x, y: p.y, prevX: p.x, prevY: p.y, ang: TWO_PI * i / def.swords, phase: 'spin', i: i, sx: p.x, sy: p.y });
    var total = ctx.dur(def.time);
    s.dance = {
      ox: p.x, oy: p.y, cx: p.x, cy: p.y, gx: p.x, gy: p.y, t: 0, phase: 'spin',
      spinT: ctx.dur(def.spinTime), gatherT: def.gatherTime, dropInt: def.dropInterval, n: def.swords,
      swords: swords, dropsDone: 0, total: total, ringR: def.ringRadius, orbitMin: def.orbitMin, orbitMax: def.orbitMax,
      effR: ctx.area(def.effectRadius), dps: def.dps * ctx.dmgMul(), stun: def.stun,
      dropR: ctx.area(def.dropRadius), dropDmg: def.dropDamage * ctx.dmgMul(), range: def.range || DANCE_RANGE,
      followSpeed: num(def.followSpeed, 160), gatherRadius: num(def.gatherRadius, 220),
      flySpeed: num(def.flySpeed, 900)
    };
    p.shield = Math.max(p.shield, total);
    p.noFire = Math.max(p.noFire, total);
  }

  // Chốt điểm gộp ngẫu nhiên: đều trong đĩa bán kính gatherRadius quanh tâm, kẹp trong sân.
  function pickGatherPoint(D) {
    var a = ctx.rnd() * TWO_PI, r = D.gatherRadius * Math.sqrt(ctx.rnd());   // v21: bản đồ vô tận, không kẹp theo world
    D.gx = D.cx + Math.cos(a) * r;
    D.gy = D.cy + Math.sin(a) * r;
  }

  function updateDance(dt) {
    var s = ctx.state, D = s.dance, p = s.player;
    if (!D) return;
    D.t += dt;
    p.x = D.ox; p.y = D.oy; p.vx = 0; p.vy = 0;                      // bất động
    var c = ctx.aimPoint(D.range), tx = c.x, ty = c.y;                // copy ngay: aimPoint dùng chung một object
    // Tâm vòng đuổi con trỏ từ từ: tối đa danceSpeed px/s.
    var dx = tx - D.cx, dy = ty - D.cy, dd = Math.hypot(dx, dy), step = Math.min(D.followSpeed * dt, dd);
    if (dd > 1e-6) { D.cx += dx / dd * step; D.cy += dy / dd * step; }
    var gatherAt = D.spinT, dropAt = gatherAt + D.gatherT, i;
    if (D.t < gatherAt) {
      D.phase = 'spin';
      var omega = TWO_PI * 2 / D.spinT;                              // 2 vòng trong spinT
      for (i = 0; i < D.swords.length; i++) {
        var sw = D.swords[i], rad = D.orbitMin + (D.orbitMax - D.orbitMin) * (0.5 + 0.5 * Math.sin(1.3 * D.t + i * 0.9));
        var ang = sw.ang + omega * D.t;
        sw.x = D.cx + Math.cos(ang) * rad; sw.y = D.cy + Math.sin(ang) * rad;
      }
      ctx.zombiesInCircle(D.cx, D.cy, D.effR, buf);
      for (i = 0; i < buf.length; i++) {
        ctx.dot(buf[i], D.dps * dt);
        ctx.applyStun(buf[i], D.stun);
      }
      return;
    }
    if (D.phase === 'spin') {                                        // hết xoay: chốt điểm gộp, nhớ vị trí xuất phát
      D.phase = 'gather';
      pickGatherPoint(D);
      for (i = 0; i < D.swords.length; i++) { D.swords[i].sx = D.swords[i].x; D.swords[i].sy = D.swords[i].y; D.swords[i].phase = 'gather'; }
    }
    if (D.t < dropAt) {                                              // gom về điểm ngẫu nhiên trong gatherT
      var u = (D.t - gatherAt) / D.gatherT;
      for (i = 0; i < D.swords.length; i++) {
        var g0 = D.swords[i];
        g0.x = g0.sx + (D.gx - g0.sx) * u; g0.y = g0.sy + (D.gy - g0.sy) * u;
      }
      return;
    }
    D.phase = 'drop';
    for (i = 0; i < D.swords.length; i++) {                          // từng thanh: đợi tới lượt rồi bay về con trỏ hiện tại
      var g = D.swords[i];
      if (g.phase === 'dropped') continue;
      if (D.t < dropAt + i * D.dropInt) { g.phase = 'wait'; g.x = D.gx; g.y = D.gy; continue; }
      g.phase = 'fly';
      var fx = tx - g.x, fy = ty - g.y, fd = Math.hypot(fx, fy), fs = D.flySpeed * dt;
      if (fd <= fs) {                                                // tới nơi: nổ tại con trỏ
        g.x = tx; g.y = ty; g.phase = 'dropped';
        ctx.blast(tx, ty, D.dropR, D.dropDmg, 0, 0, 0);
        ctx.emit('skillExplosion', { kind: 'swordDrop', x: tx, y: ty, radius: D.dropR });
        D.dropsDone++;
      } else {
        g.x += fx / fd * fs; g.y += fy / fd * fs;
      }
    }
    if (D.dropsDone >= D.n || D.t >= D.total + 2) s.dance = null;
  }

  // ---------------------------------------------------------------- Đăng ký
  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      s.swordFalls = []; s.starSlash = null; s.dance = null;
    },
    savePrev: savePrev,
    update: function (dt) {
      updateFalls(dt); updateStar(dt); updateDance(dt);
    },
    casters: { swordFall: castFall, starSlash: castStar, swordDance: castDance }
  });
})(window.Game);
