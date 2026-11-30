window.Game = window.Game || {};

// el-space.js — hệ Không gian (SPEC §26.13). Nạp SAU el-slime.js; đăng ký vào Core.registerElement, dùng ctx của Core.
//   Vũ khí Đũa cắt không gian (riftWand, tự xử lý): cầu bay theo con trỏ, xuyên zombie (passMul × sát thương, mỗi con 1 lần),
//     đi `range` rồi NEO `anchorTime` giây. Tối đa maxOrbs cầu neo: cầu thứ 5 làm cầu neo lâu nhất biến mất.
//     Từ minZone cầu neo trở lên → vùng đa giác (thứ tự theo góc quanh tâm) gây zoneDps × dmgMul/s cho zombie trong vùng.
//   Q Nổ không gian (spaceBurst, v24): 1 khối vuông lớn (size) bay travel px về con trỏ, xuyên mọi zombie (damage, mỗi con 1 lần);
//     hết đường tách 2 khối vuông nhỏ (splitSize) bay vuông góc sang 2 bên splitTravel px (splitDamage).
//   E Ô không gian (spaceTiles): trong duration giây, mỗi interval một ô vuông size tại vị trí ngẫu nhiên trong màn hình (v22: ngẫu nhiên, không ưu tiên zombie;
//     ô tồn tại life giây; zombie trong ô LÚC ô xuất hiện nhận damage + choáng stun.
//   R Hộp không gian (spaceBox): hộp vuông size tại con trỏ: zombie trong hộp ngưng đọng suốt slashTime; slashes nhát chém ngẫu nhiên
//     xuyên hộp (slashDamage); hết slashTime hộp nổ blastDamage cho zombie trong hộp.
// State (Render đọc, không dùng chung với Hỗn loạn):
//   spaceOrbs [{x,y,prevX,prevY,dx,dy,speed,travelled,travel,phase:'fly'|'anchor',life,hits,dmg,src:'wand'}]
//   spaceBlocks [{x,y,prevX,prevY,dx,dy,ang,size,half,travelled,travel,big,t}]  (khối vuông của Q)
//   spaceZones [{kind:'poly',pts,cx,cy,R,t,life,dps}]  (tam giác của Bùng nổ; đa giác của Đũa khi ≥ minZone cầu neo)
//   spaceTiles [{x,y,size,t,life}]
//   spaceBox {x,y,size,half,t,slashTime,slashes,k,slashDmg,blastDmg} | null
// Kind skillExplosion: 'spaceTile' · 'spaceBox'. Nhát chém vẽ bằng ctx.emitShape('rect').
// Số tự thêm (không có trong config): tầm con trỏ của Hộp không gian 600, bán kính va chạm cầu 14, độ dày nhát chém 16,
//   khung nhìn chọn vị trí ô 640×360 quanh người chơi, chờ 0.5s để nối tam giác. Báo Dev nếu muốn đưa vào config.
(function (Game) {
  'use strict';
  if (!Game.Core || !Game.Core.registerElement) throw new Error('el-space.js phải nạp sau core.js');

  var ctx;
  var ORB_R = 14, SLASH_W = 16, BOX_RANGE = 600, VIEW_HALF_W = 640, VIEW_HALF_H = 360;
  var ORB_MAX = 24, ZONE_MAX = 40, TILE_MAX = 40, TILE_INTERVAL = 0.5;   // v22: ít ô hơn (mục 25)
  var buf = [];
  var tileCast = null;      // { t, life, next, interval, def } của Ô không gian đang chạy

  function removeAt(arr, i) {
    var last = arr.pop();
    if (i < arr.length) arr[i] = last;
  }

  function savePrev(s) {
    var i, list = s.spaceOrbs;
    for (i = 0; i < list.length; i++) { list[i].prevX = list[i].x; list[i].prevY = list[i].y; }
    list = s.spaceBlocks;
    for (i = 0; i < list.length; i++) { list[i].prevX = list[i].x; list[i].prevY = list[i].y; }
  }

  function anchoredOrbs() {
    return ctx.state.spaceOrbs.filter(function (o) { return o.phase === 'anchor'; });
  }

  // ---------------------------------------------------------------- Đũa cắt không gian (weapon)
  function fireWand(p, wd, st) {
    var s = ctx.state, a = ctx.aimAngleNow(), anchors = anchoredOrbs();
    if (anchors.length >= wd.maxOrbs) {                                   // quả neo lâu nhất biến mất
      var oldest = anchors[0];
      for (var i = 1; i < anchors.length; i++) if (anchors[i].life < oldest.life) oldest = anchors[i];
      removeAt(s.spaceOrbs, s.spaceOrbs.indexOf(oldest));
    }
    if (s.spaceOrbs.length >= ORB_MAX) return false;
    s.spaceOrbs.push({
      x: p.x, y: p.y, prevX: p.x, prevY: p.y, dx: Math.cos(a), dy: Math.sin(a), speed: wd.speed,
      travelled: 0, travel: wd.range, phase: 'fly', life: ctx.dur(wd.anchorTime), hits: [],
      dmg: st.damage * wd.damageMul * wd.passMul, src: 'wand'
    });
    return true;
  }

  // Cầu bay: gây sát thương khi lướt qua (mỗi zombie 1 lần), tới tầm thì neo.
  function updateOrbs(dt) {
    var list = ctx.state.spaceOrbs, i, k;
    for (i = list.length - 1; i >= 0; i--) {
      var o = list[i];
      if (o.phase === 'anchor') {
        o.life -= dt;
        if (o.life <= 0) removeAt(list, i);
        continue;
      }
      var step = o.speed * dt;
      o.x += o.dx * step; o.y += o.dy * step; o.travelled += step;
      if (o.dmg > 0) {
        ctx.zombiesInCircle(o.x, o.y, ORB_R, buf);
        for (k = 0; k < buf.length; k++) {
          var z = buf[k];
          if (z._dead || o.hits.indexOf(z.id) !== -1) continue;
          o.hits.push(z.id);
          ctx.skillDamage(z, o.dmg, o.x, o.y, 0);
        }
      }
      if (o.travelled >= o.travel) { o.phase = 'anchor'; }
    }
  }

  // Vùng đa giác từ cầu neo của Đũa (≥ minZone): luôn dựng lại theo vị trí hiện tại.
  function rebuildWandZone(s) {
    var zones = s.spaceZones, i;
    for (i = zones.length - 1; i >= 0; i--) if (zones[i].kind === 'poly') removeAt(zones, i);
    var wd = ctx.CFG.weapons.riftWand, anchors = anchoredOrbs();
    if (anchors.length < wd.minZone) return;
    pushZone(s, 'poly', orderByAngle(anchors, centroid(anchors)), Infinity, wd.zoneDps * ctx.dmgMul());
  }

  // ---------------------------------------------------------------- Bùng nổ không gian (Q)
  // v24: 1 khối vuông lớn bay thẳng về con trỏ xuyên mọi zombie (mỗi con 1 lần); hết đường tách 2 khối nhỏ bay vuông góc sang 2 bên.
  function pushBlock(s, x, y, dx, dy, def, size, travel, dmg, big) {
    if (s.spaceBlocks.length >= ORB_MAX) return;
    s.spaceBlocks.push({ x: x, y: y, prevX: x, prevY: y, dx: dx, dy: dy, ang: Math.atan2(dy, dx), speed: def.speed || 650,
      travelled: 0, travel: travel, size: size, half: size / 2, hits: [], dmg: dmg, big: big, t: 0 });
  }

  function castBurst(slot, def) {
    var s = ctx.state, p = s.player, a = ctx.aimAngleNow();
    pushBlock(s, p.x, p.y, Math.cos(a), Math.sin(a), def, ctx.area(def.size), def.travel, def.damage * ctx.dmgMul(), true);
  }

  function updateBlocks(dt) {
    var s = ctx.state, list = s.spaceBlocks, i, k;
    for (i = list.length - 1; i >= 0; i--) {
      var o = list[i], step = o.speed * dt;
      o.t += dt; o.x += o.dx * step; o.y += o.dy * step; o.travelled += step;
      ctx.zombiesInShape('square', o.x, o.y, o.ang, o.half, 0, buf);
      for (k = 0; k < buf.length; k++) {
        var z = buf[k];
        if (z._dead || o.hits.indexOf(z.id) !== -1) continue;
        o.hits.push(z.id);
        ctx.skillDamage(z, o.dmg, o.x, o.y, 0);
      }
      if (o.travelled < o.travel) continue;
      removeAt(list, i);
      if (!o.big) continue;
      var def = ctx.CFG.skills.spaceBurst, sz = ctx.area(def.splitSize), dmg = def.splitDamage * ctx.dmgMul();
      pushBlock(s, o.x, o.y, -o.dy, o.dx, def, sz, def.splitTravel, dmg, false);
      pushBlock(s, o.x, o.y, o.dy, -o.dx, def, sz, def.splitTravel, dmg, false);
      ctx.spawnParticles(o.x, o.y, ctx.CFG.colors.space, 14, 240);
    }
  }

  // ---------------------------------------------------------------- Vùng (tam giác / đa giác) và sát thương
  function centroid(list) {
    var x = 0, y = 0;
    for (var i = 0; i < list.length; i++) { x += list[i].x; y += list[i].y; }
    return { x: x / list.length, y: y / list.length };
  }

  function orderByAngle(list, c) {
    return list.slice().sort(function (a, b) {
      return Math.atan2(a.y - c.y, a.x - c.x) - Math.atan2(b.y - c.y, b.x - c.x);
    });
  }

  function pushZone(s, kind, pts, life, dps) {
    if (s.spaceZones.length >= ZONE_MAX) return;
    var c = centroid(pts), R = 0, i;
    for (i = 0; i < pts.length; i++) R = Math.max(R, Math.hypot(pts[i].x - c.x, pts[i].y - c.y));
    s.spaceZones.push({ kind: kind, pts: pts, cx: c.x, cy: c.y, R: R, t: 0, life: life, dps: dps });
  }

  function insidePoly(x, y, pts) {
    var inside = false;
    for (var i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      var a = pts[i], b = pts[j];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }

  function updateZones(dt) {
    var zones = ctx.state.spaceZones, i, k;
    for (i = zones.length - 1; i >= 0; i--) {
      var Z = zones[i];
      Z.t += dt;
      if (Z.t >= Z.life) { removeAt(zones, i); continue; }
      ctx.zombiesInCircle(Z.cx, Z.cy, Z.R, buf);
      for (k = 0; k < buf.length; k++) {
        var z = buf[k];
        if (z._dead || !insidePoly(z.x, z.y, Z.pts)) continue;
        ctx.dot(z, Z.dps * dt);
      }
    }
  }

  // ---------------------------------------------------------------- Ô không gian (E)
  function castTiles(slot, def) {
    tileCast = { t: 0, life: ctx.dur(def.duration), next: 0, interval: Math.max(def.interval || 0, TILE_INTERVAL), def: def };
  }

  // v22: ô ngẫu nhiên trong khung nhìn, không ưu tiên zombie (mục 25).
  function spawnTile(def) {
    var s = ctx.state, p = s.player, mul = ctx.dmgMul(), i;
    var x = p.x + (ctx.rnd() - 0.5) * 2 * VIEW_HALF_W, y = p.y + (ctx.rnd() - 0.5) * 2 * VIEW_HALF_H;
    var size = ctx.area(def.size), half = size / 2;
    if (s.spaceTiles.length < TILE_MAX) s.spaceTiles.push({ x: x, y: y, size: size, t: 0, life: ctx.dur(def.life) });
    ctx.zombiesInShape('square', x, y, 0, half, 0, buf);                  // lúc ô xuất hiện
    for (i = 0; i < buf.length; i++) {
      ctx.skillDamage(buf[i], def.damage * mul, x, y, 0);
      ctx.applyStun(buf[i], def.stun);
    }
    ctx.emit('skillExplosion', { kind: 'spaceTile', x: x, y: y, radius: half });
  }

  function updateTiles(dt) {
    var s = ctx.state, T = tileCast, i;
    if (T) {
      T.t += dt;
      while (T.t < T.life && T.t >= T.next) { spawnTile(T.def); T.next += T.interval; }
      if (T.t >= T.life) tileCast = null;
    }
    for (i = s.spaceTiles.length - 1; i >= 0; i--) {
      s.spaceTiles[i].t += dt;
      if (s.spaceTiles[i].t >= s.spaceTiles[i].life) removeAt(s.spaceTiles, i);
    }
  }

  // ---------------------------------------------------------------- Hộp không gian (R)
  function castBox(slot, def) {
    var s = ctx.state, c = ctx.aimPoint(BOX_RANGE), size = ctx.area(def.size), mul = ctx.dmgMul();
    s.spaceBox = { x: c.x, y: c.y, size: size, half: size / 2, t: 0, slashTime: def.slashTime, slashes: def.slashes,
      k: 0, slashDmg: def.slashDamage * mul, blastDmg: def.blastDamage * mul };
  }

  function slashBox(B) {
    var ang = ctx.rnd() * Math.PI, px = B.x + (ctx.rnd() - 0.5) * B.size, py = B.y + (ctx.rnd() - 0.5) * B.size;
    var len = B.size * 1.5, sx = px - Math.cos(ang) * len / 2, sy = py - Math.sin(ang) * len / 2, i;
    ctx.zombiesInShape('rect', sx, sy, ang, len, SLASH_W, buf);
    for (i = 0; i < buf.length; i++) ctx.skillDamage(buf[i], B.slashDmg, px, py, 0);
    ctx.emitShape('rect', sx, sy, ang, len, SLASH_W, {});
  }

  function updateBox(dt) {
    var s = ctx.state, B = s.spaceBox, i;
    if (!B) return;
    B.t += dt;
    ctx.zombiesInShape('square', B.x, B.y, 0, B.half, 0, buf);            // ngưng đọng: zombie trong hộp
    for (i = 0; i < buf.length; i++) ctx.applyTimeStop(buf[i], 0.1);
    while (B.k < B.slashes && B.t >= (B.k + 1) * B.slashTime / B.slashes) { slashBox(B); B.k++; }
    if (B.t < B.slashTime) return;
    ctx.zombiesInShape('square', B.x, B.y, 0, B.half, 0, buf);
    for (i = 0; i < buf.length; i++) ctx.skillDamage(buf[i], B.blastDmg, B.x, B.y, 0);
    ctx.spawnParticles(B.x, B.y, ctx.CFG.colors.space, 24, 320);
    ctx.state.shake = Math.max(ctx.state.shake, 9);
    ctx.emit('skillExplosion', { kind: 'spaceBox', x: B.x, y: B.y, radius: B.half });
    s.spaceBox = null;
  }

  // ---------------------------------------------------------------- Đăng ký
  Game.Core.registerElement({
    init: function (c) { ctx = c; },
    reset: function (s) {
      s.spaceOrbs = []; s.spaceBlocks = []; s.spaceZones = []; s.spaceTiles = []; s.spaceBox = null;
      tileCast = null;
    },
    savePrev: savePrev,
    update: function (dt) {
      updateOrbs(dt); updateBlocks(dt); rebuildWandZone(ctx.state); updateZones(dt); updateTiles(dt); updateBox(dt);
    },
    casters: { spaceBurst: castBurst, spaceTiles: castTiles, spaceBox: castBox },
    weapons: { riftWand: fireWand }
  });
})(window.Game);
