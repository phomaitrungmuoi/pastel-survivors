/* render.js — Model B: vẽ canvas theo phong cách flat pastel (hình phẳng, viền mực, vùng = vòng chấm).
 * Chỉ ĐỌC Game.state. Hiệu ứng phụ (hạt, vòng sóng, mảnh vỡ) nằm trong pool riêng của Render,
 * kích hoạt bằng Game.Events — không ghi vào state. Màu/viền đọc từ Game.CONFIG (colors, style).
 * Ghi chú: file vượt ngưỡng 800 dòng mềm là ngoại lệ có chủ đích — một pipeline vẽ duy nhất dùng chung
 * ctx/camera/palette; tách file sẽ cần đổi index.html (ngoài phạm vi Model B). */
window.Game = window.Game || {};
(function (Game) {
  'use strict';

  // Nạp render-elements.js ngay sau file này (hình các hệ Gió/Điện/Đất); file đó tự bỏ qua nếu đã nạp
  (function () {
    var cs = document.currentScript;
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements) {
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements10) {    // v22c: hệ Slime
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements10.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements9) {     // v22c: Vũ trụ, Dung nham (Eruption), Thiên nhiên
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements9.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements8) {     // v22: hàng rào boss, 5 hệ mới, lưỡi hái ném, liên kết, số crit
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements8.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements7) {     // quái/miniboss/boss mới, đạn quái, vùng hại, bóng, Slime, Không gian
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements7.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements6) {     // Ác quỷ, Kiếm, Công nghệ
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements6.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderAccessories) {   // phụ kiện trang trí
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-accessories.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements5) {     // Acid, Hỗn loạn, Ảo ảnh, clockwork
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements5.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements4) {     // Long hồn + hệ Thời gian
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements4.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements3) {     // 5 hệ Ánh sáng/Bóng tối/Phượng hoàng/Rồng/Thiên thần
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements3.js') + '"><\/script>');
    }
    if (cs && cs.src && document.readyState === 'loading' && !Game.RenderElements2) {     // 5 hệ mới (Âm thanh/Băng/Plasma/Pha lê/Trọng lực)
      document.write('<script src="' + cs.src.replace(/render\.js(\?.*)?$/, 'render-elements2.js') + '"><\/script>');
    }
  })();

  var TAU = Math.PI * 2;
  var GRID = 40;             // khoảng cách chấm lưới nền (px thế giới)
  var FX_MAX = 640;          // số slot hiệu ứng phụ (vòng tròn, không cấp phát lại)
  var EMBER_BUDGET = 5;      // tối đa đốm lửa sinh ra mỗi frame
  var TILT_MAX = 8 * Math.PI / 180;
  var NO_DASH = [];
  var COIN_DASH = [1, 2.4];  // vòng chấm li ti trong đồng xu XP
  var DROP_BUDGET = 4;       // tối đa giọt nước sinh ra mỗi frame (zombie bị chậm)
  var WALL_SEG = 14;         // số đoạn khi vẽ tường nước cong
  var COL_MAX = 4, COL_LIFE = 0.55;   // pool cột nước của vòi rồng

  // ---- trạng thái module ----
  var CFG, VIEW, WORLD, P;   // P = bảng màu/kiểu đã gộp (CONFIG + mặc định)
  var canvas, ctx;
  var scale = 1, dpr = 1;
  var camX = 0, camY = 0, drawn = false;   // camera đã dùng ở frame vừa vẽ
  var lastNow = 0, rdt = 0, fxDt = 0;
  var bodyAngle = 0, bodyInit = false;
  var hurt = 0, bossWarn = 0, ambient = 0;
  var emberBudget = 0, emberRate = 0, burnCount = 0, burnPrev = 0;
  var wPal = null;           // bảng màu theo nguyên tố của vũ khí đang đeo
  var K = null, RE = null, RE2 = null, RE3 = null, RE4 = null, RE5 = null, RE6 = null, RE7 = null, RE8 = null, RE9 = null, RE10 = null;
  var waterLv = 1;           // mức nước hiển thị của thân người chơi (lerp)
  var PI_ = Math.PI;
  var BODY_R = 3;            // bo góc thân người chơi (vuông hơn)
  var skinId, skinFill = '#A8E6CF', skinStroke = '#3E3A55', skinDull = '#A8E6CF';   // bộ dụng cụ chia sẻ + phần mở rộng hình các hệ Gió/Điện/Đất
  var gridFill = null;       // màu chấm lưới (đổi khi sàn điện bật)
  var slowCount = 0, slowPrev = 0, dropBudget = 0, dropRate = 0, bubbleBudget = 0;
  var colX = new Float32Array(COL_MAX), colY = new Float32Array(COL_MAX), colR = new Float32Array(COL_MAX);
  var colAge = new Float32Array(COL_MAX).fill(COL_LIFE);   // tuổi >= COL_LIFE = ô trống
  var areaDash = [2, 7];
  var offs = [], resizeBound = false;
  var palette = [];          // màu hạt, lấy từ CONFIG

  // ---- pool hiệu ứng phụ (SoA) ----
  var fxX = new Float32Array(FX_MAX), fxY = new Float32Array(FX_MAX);
  var fxVX = new Float32Array(FX_MAX), fxVY = new Float32Array(FX_MAX);
  var fxLife = new Float32Array(FX_MAX), fxMax = new Float32Array(FX_MAX);
  var fxSize = new Float32Array(FX_MAX);
  // 0 vòng nhỏ, 1 chấm rơi, 2 vòng chấm lan, 3 tia sáng, 4 đốm lửa, 5 vòng mực + fill, 6 mảnh vỡ chấm
  var fxKind = new Uint8Array(FX_MAX);
  var fxColor = new Array(FX_MAX);
  var fxHead = 0;

  // ================= tiện ích =================
  function mixHex(h, tr, tg, tb, t) {      // trộn màu hex về phía (tr,tg,tb); dùng cho màu suy ra
    if (typeof h !== 'string' || h.charAt(0) !== '#' || h.length !== 7) return h;
    var r = parseInt(h.substr(1, 2), 16), g = parseInt(h.substr(3, 2), 16), b = parseInt(h.substr(5, 2), 16);
    return 'rgb(' + Math.round(r + (tr - r) * t) + ',' + Math.round(g + (tg - g) * t) + ',' + Math.round(b + (tb - b) * t) + ')';
  }
  function rrect(x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  // Vòng tròn nét chấm (vùng ảnh hưởng / tầm đánh)
  function dotRing(x, y, r, alpha, width, offset) {
    ctx.globalAlpha = alpha; ctx.strokeStyle = P.inkSoft; ctx.lineWidth = width; ctx.lineCap = 'round';
    ctx.setLineDash(areaDash); ctx.lineDashOffset = offset || 0;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
    ctx.setLineDash(NO_DASH);
  }

  // ================= hiệu ứng phụ =================
  function addFx(kind, x, y, vx, vy, life, size, color) {
    var i = fxHead;
    fxHead = (fxHead + 1) % FX_MAX;
    fxKind[i] = kind; fxX[i] = x; fxY[i] = y; fxVX[i] = vx; fxVY[i] = vy;
    fxLife[i] = life; fxMax[i] = life; fxSize[i] = size; fxColor[i] = color;
  }
  // Tung chấm/vòng nhỏ phẳng quanh (x, y); alt = màu phụ → chỉ dùng color + alt
  function burst(x, y, color, count, speed, spread, alt) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * TAU, sp = speed * (0.35 + Math.random() * 0.65);
      var col = alt ? (i % 3 === 0 ? alt : color) : (i % 3 === 0 ? color : palette[(Math.random() * palette.length) | 0]);
      addFx(i & 1, x + Math.cos(a) * spread * Math.random(), y + Math.sin(a) * spread * Math.random(),
        Math.cos(a) * sp, Math.sin(a) * sp - 40, 0.5 + Math.random() * 0.5, 2.5 + Math.random() * 3, col);
    }
  }
  // Đốm lửa nhỏ bay lên, có ngân sách mỗi frame để không tràn pool
  function ember(x, y, spread) {
    if (emberBudget <= 0) return;
    emberBudget--;
    addFx(4, x + (Math.random() - 0.5) * spread, y + (Math.random() - 0.3) * spread * 0.5,
      (Math.random() - 0.5) * 16, -(38 + Math.random() * 46), 0.35 + Math.random() * 0.3,
      2 + Math.random() * 1.8, Math.random() < 0.5 ? P.fire : P.fireEdge);
  }
  function fireBurst(x, y, count, speed, spread) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * TAU, sp = speed * (0.3 + Math.random() * 0.7);
      addFx(4, x + Math.cos(a) * spread * Math.random(), y + Math.sin(a) * spread * Math.random(),
        Math.cos(a) * sp, Math.sin(a) * sp, 0.45 + Math.random() * 0.5, 2.5 + Math.random() * 3.5,
        i % 3 === 0 ? P.fireCore : (i % 3 === 1 ? P.fire : P.fireEdge));
    }
  }
  // Mảnh vỡ chấm bay ra cùng mặt sóng nổ (không giảm tốc, mờ dần cuối đời)
  function debris(x, y, count, speed) {
    for (var i = 0; i < count; i++) {
      var a = (i / count) * TAU + Math.random() * 0.2, sp = speed * (0.7 + Math.random() * 0.4);
      addFx(6, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 0.7 + Math.random() * 0.35, 3 + Math.random() * 3,
        i % 2 ? P.fire : P.ink);
    }
  }
  function updateFx(dt) {
    if (dt <= 0) return;
    for (var i = 0; i < FX_MAX; i++) {
      if (fxLife[i] <= 0) continue;
      fxLife[i] -= dt;
      var k = fxKind[i];
      if (k === 2 || k === 3 || k === 5) continue;
      fxX[i] += fxVX[i] * dt; fxY[i] += fxVY[i] * dt;
      if (k === 0) { fxVX[i] *= 0.96; fxVY[i] = fxVY[i] * 0.96 - 22 * dt; }         // vòng nhỏ nổi lên
      else if (k === 4) { fxVX[i] *= 0.97; fxVY[i] = fxVY[i] * 0.97 - 14 * dt; }      // đốm lửa
      else if (k === 1) { fxVX[i] *= 0.985; fxVY[i] += 340 * dt; }                    // chấm rơi
      else if (k === 7) { fxVX[i] *= 0.97; fxVY[i] *= 0.97; }                         // dấu + bay lên
      else if (k === 8) { fxVX[i] *= 0.95; fxVY[i] *= 0.95; }                         // mầm lá bung
    }
  }
  function drawFx() {
    for (var i = 0; i < FX_MAX; i++) {
      var life = fxLife[i];
      if (life <= 0) continue;
      var k = fxKind[i], x = fxX[i], y = fxY[i], s = fxSize[i];
      var mg = (k === 2 || k === 5 || k === 3) ? s + 60 : 260;
      if (x < camX - VIEW.w / 2 - mg || x > camX + VIEW.w / 2 + mg ||
          y < camY - VIEW.h / 2 - mg || y > camY + VIEW.h / 2 + mg) continue;
      var f = life / fxMax[i];               // 1 → 0
      if (k === 0) {                         // vòng nhỏ: fill phẳng + viền mực mảnh
        ctx.globalAlpha = Math.min(1, f * 2);
        ctx.fillStyle = fxColor[i]; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); ctx.stroke();
      } else if (k === 1 || k === 4 || k === 6) {   // chấm phẳng
        ctx.globalAlpha = Math.min(1, f * (k === 4 ? 1.6 : 2));
        ctx.fillStyle = fxColor[i];
        ctx.beginPath(); ctx.arc(x, y, s * (k === 4 ? 0.4 + 0.6 * f : 1), 0, TAU); ctx.fill();
      } else if (k === 2) {                  // vòng chấm lan ra
        dotRing(x, y, s * (1 - f * f), f, 2.2, 0);
      } else if (k === 5) {                  // vòng mực + fill nhạt mờ dần
        var rr = s * (1 - f * f);
        ctx.globalAlpha = 0.2 * f; ctx.fillStyle = fxColor[i];
        ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
        ctx.globalAlpha = f; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline + 2.5 * f;
        ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.stroke();
      } else if (k === 7) {                  // dấu + xanh (hồi máu) viền mực
        ctx.globalAlpha = Math.min(1, f * 2); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x - s, y); ctx.lineTo(x + s, y); ctx.moveTo(x, y - s); ctx.lineTo(x, y + s);
        ctx.strokeStyle = P.ink; ctx.lineWidth = 5.5; ctx.stroke();
        ctx.strokeStyle = fxColor[i]; ctx.lineWidth = 3; ctx.stroke();
      } else if (k === 8) {                  // mầm lá nhỏ bung ra, mũi lá theo hướng bay
        ctx.globalAlpha = Math.min(1, f * 2); ctx.fillStyle = fxColor[i]; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
        ctx.beginPath(); leafPath(x, y, Math.atan2(fxVY[i], fxVX[i]), s); ctx.fill(); ctx.stroke();
      } else {                               // tia sáng ngắn ở nòng
        ctx.globalAlpha = f; ctx.fillStyle = fxColor[i]; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, s * f, 0, TAU); ctx.fill(); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // ================= lắng nghe sự kiện =================
  function bindEvents() {
    var E = Game.Events;
    if (!E) return;
    offs.forEach(function (off) { off(); });
    offs.length = 0;
    offs.push(E.on('zombieKilled', function (e) {
      var z = e && e.zombie; if (!z) return;
      var big = z.type === 'boss';
      burst(z.x, z.y, z.color, big ? 46 : (z.r >= 20 ? 18 : 9), big ? 340 : 210, z.r * 0.6, P.inkSoft);
      if (big) addFx(2, z.x, z.y, 0, 0, 0.8, 190, P.ink);
    }));
    offs.push(E.on('playerHurt', function (e) {
      hurt = 1;
      var p = Game.state && Game.state.player; if (!p) return;
      var f = p.maxHp > 0 ? Math.max(0, Math.min(1, (e && typeof e.hp === 'number' ? e.hp : p.hp) / p.maxHp)) : 0;
      burst(p.x, p.y + p.size / 2 - f * p.size, skinFill, 16, 190, 5, P.ink);      // bắn tung từ mặt nước
    }));
    offs.push(E.on('shoot', function (e) {
      var p = Game.state && Game.state.player; if (!p) return;
      var d = p.size / 2 + 12, pal = (e && P.pal[e.element]) || wPal || P.pal.fire;
      addFx(3, p.x + Math.cos(p.aimAngle) * d, p.y + Math.sin(p.aimAngle) * d, 0, 0, 0.08, 9, pal.core);
    }));
    offs.push(E.on('levelUp', function () {
      var p = Game.state && Game.state.player; if (!p) return;
      addFx(2, p.x, p.y, 0, 0, 0.55, 90, P.ink);
      addFx(2, p.x, p.y, 0, 0, 0.85, 150, P.ink);
      burst(p.x, p.y, P.player, 22, 260, 10, P.ink);
    }));
    offs.push(E.on('bossSpawned', function (e) {
      bossWarn = 1.3;
      var z = e && e.zombie; if (!z) return;
      addFx(2, z.x, z.y, 0, 0, 0.9, 230, P.ink);
    }));
    offs.push(E.on('playerDied', function () {
      var p = Game.state && Game.state.player; if (!p) return;
      burst(p.x, p.y, P.player, 40, 320, 12, P.ink);
      addFx(2, p.x, p.y, 0, 0, 0.9, 170, P.ink);
    }));
    offs.push(E.on('playerHeal', function (e) {         // dấu + xanh bay lên từ người chơi; hồi đủ 1 phần máu thì to hơn
      var p = Game.state && Game.state.player; if (!p) return;
      if (e && e.amount >= 10) {                          // máu 100: hồi từ 10 trở lên mới làm hiệu ứng to
        addFx(2, p.x, p.y, 0, 0, 0.6, 70, P.ink);
        addFx(5, p.x, p.y, 0, 0, 0.5, 45, P.leaf);
        for (var j = 0; j < 8; j++) {
          addFx(7, p.x + (Math.random() - 0.5) * p.size * 2, p.y - p.size * 0.3 + Math.random() * 8,
            (Math.random() - 0.5) * 30, -(45 + Math.random() * 35), 1 + Math.random() * 0.3, 6 + Math.random() * 3, P.leaf);
        }
        burst(p.x, p.y, P.leaf, 14, 130, 14, P.leafEdge);
        return;
      }
      for (var i = 0; i < 4; i++) {
        addFx(7, p.x + (Math.random() - 0.5) * p.size * 1.4, p.y - p.size * 0.3 + Math.random() * 6,
          (Math.random() - 0.5) * 16, -(38 + Math.random() * 26), 0.8 + Math.random() * 0.3, 4 + Math.random() * 3, P.leaf);
      }
      burst(p.x, p.y, P.leaf, 8, 90, 10, P.leafEdge);
    }));
    offs.push(E.on('skillCast', function (e) {
      var p = Game.state && Game.state.player; if (!e || !p) return;
      var id = e.id || (p.loadout && p.loadout[e.key]) || (CFG.loadout && CFG.loadout[e.key]);
      if (id === 'fireOrbit') {                          // vòng lửa bật lên quanh người chơi
        addFx(2, p.x, p.y, 0, 0, 0.5, 140, P.ink);
        fireBurst(p.x, p.y, 14, 190, 14);
      } else if (id === 'fireMeteor') {
        var d = p.size / 2 + 14;
        addFx(3, p.x + Math.cos(p.aimAngle) * d, p.y + Math.sin(p.aimAngle) * d, 0, 0, 0.14, 17, P.fireCore);
      } else if (id === 'seedBurst' || id === 'toxicGas') {   // tia sáng ở nòng khi bắn hạt / ném ga
        var dd = p.size / 2 + 12;
        addFx(3, p.x + Math.cos(p.aimAngle) * dd, p.y + Math.sin(p.aimAngle) * dd, 0, 0, 0.12, 12, id === 'toxicGas' ? P.poison : P.leafCore);
      } else if (id === 'ancientTree') {                 // cây đại thụ mọc: vòng chấm + mầm bung
        var tx = e.x !== undefined ? e.x : p.x, ty = e.y !== undefined ? e.y : p.y;
        addFx(2, tx, ty, 0, 0, 0.5, 80, P.ink);
        sprouts(tx, ty - 20, 12, 150);
      } else if (id === 'waterWall') {                   // tường nước dâng lên trước mặt
        var wx = p.x + Math.cos(p.aimAngle) * 60, wy = p.y + Math.sin(p.aimAngle) * 60;
        addFx(2, wx, wy, 0, 0, 0.45, 80, P.ink);
        burst(wx, wy, P.water, 14, 180, 30, P.waterEdge);
      }                                                  // xoáy nước / R: vẽ theo state.vortexes / player.channel
    }));
    offs.push(E.on('skillExplosion', function (e) {
      if (!e) return;
      var r = e.radius || 90;
      if (e.kind !== 'slimeSplash') {                    // v25: mọi vụ nổ chiêu có chớp trắng + sóng xung kích mực lan nhanh (nhìn có lực hơn)
        addFx(3, e.x, e.y, 0, 0, 0.14, Math.min(70, r * 0.35), '#FFFFFF');
        addFx(2, e.x, e.y, 0, 0, 0.28, r * 1.3, P.ink);
      }
      if (e.kind === 'nova') {                           // sóng vẽ theo state.novas; ở đây chỉ thêm mảnh vỡ
        addFx(3, e.x, e.y, 0, 0, 0.3, r * 0.3, P.fireCore);
        debris(e.x, e.y, 44, r / (e.duration || 0.8));
        fireBurst(e.x, e.y, 24, 320, r * 0.2);
      } else if (e.kind === 'seed') {                    // nổ hạt: vòng chấm nhỏ + mầm bung
        addFx(2, e.x, e.y, 0, 0, 0.4, r, P.ink);
        addFx(5, e.x, e.y, 0, 0, 0.4, r * 0.8, P.leaf);
        sprouts(e.x, e.y, 9, 170);
      } else if (e.kind === 'gas') {                     // quả ga nổ: bong bóng độc phình ra
        addFx(5, e.x, e.y, 0, 0, 0.5, r * 0.9, P.poison);
        addFx(2, e.x, e.y, 0, 0, 0.5, r, P.ink);
        burst(e.x, e.y, P.poison, 14, 140, r * 0.4, P.leafEdge);
      } else if (e.kind === 'vortex') {                  // xoáy nước: vòng khép xong, nước bắn lên
        addFx(5, e.x, e.y, 0, 0, 0.5, r, P.water);
        addFx(2, e.x, e.y, 0, 0, 0.45, r * 1.15, P.ink);
        burst(e.x, e.y, P.water, 18, 220, r * 0.3, P.waterEdge);
      } else if (e.kind === 'spout') {                   // vòi rồng: cột nước giáng xuống + sóng, vũng vẽ theo state.puddles
        addColumn(e.x, e.y, r);
        addFx(5, e.x, e.y, 0, 0, 0.7, r * 1.05, P.water);
        addFx(5, e.x, e.y, 0, 0, 0.5, r * 0.6, P.waterCore);
        addFx(2, e.x, e.y, 0, 0, 0.8, r * 1.2, P.ink);
        burst(e.x, e.y, P.water, 40, 380, r * 0.5, P.waterEdge);
      } else if (e.kind === 'meteor') {                  // thiên thạch nổ (kind của module khác vẽ ở render-elements*.js, không rơi vào đây)
        addFx(5, e.x, e.y, 0, 0, 0.5, r, P.fire);
        addFx(2, e.x, e.y, 0, 0, 0.45, r * 1.15, P.ink);
        addFx(3, e.x, e.y, 0, 0, 0.2, r * 0.45, P.fireCore);
        fireBurst(e.x, e.y, 18, 300, r * 0.4);
      }
    }));
  }

  // ================= nền =================
  function drawBackground() {              // lưới chấm lát vô tận theo camera (không còn tường / viền thế giới)
    var left = camX - VIEW.w / 2, top = camY - VIEW.h / 2, m = 24, right = left + VIEW.w, bottom = top + VIEW.h, x, y;
    var xa = Math.ceil((left - m) / GRID) * GRID, ya = Math.ceil((top - m) / GRID) * GRID;
    ctx.fillStyle = gridFill || P.grid;
    ctx.beginPath();
    for (x = xa; x <= right + m; x += GRID) for (y = ya; y <= bottom + m; y += GRID) { ctx.moveTo(x + 1.7, y); ctx.arc(x, y, 1.7, 0, TAU); }
    ctx.fill();
  }
  function drawShadows(state, alpha) {     // bóng ellipse rất nhẹ, gom một path
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    var i, n, x, y, r, zs = state.zombies, p = state.player;
    ctx.fillStyle = P.shadow;
    ctx.beginPath();
    for (i = 0, n = zs.length; i < n; i++) {
      var z = zs[i]; r = z.r;
      x = z.prevX + (z.x - z.prevX) * alpha; y = z.prevY + (z.y - z.prevY) * alpha;
      if (x < cl - r || x > cr + r || y < ct - r || y > cb + r) continue;
      ctx.moveTo(x + r * 0.9, y + r * 0.8);
      ctx.ellipse(x, y + r * 0.8, r * 0.9, r * 0.28, 0, 0, TAU);
    }
    x = p.prevX + (p.x - p.prevX) * alpha; y = p.prevY + (p.y - p.prevY) * alpha;
    var sj = 1;                                       // đang nhảy: bóng nhỏ lại khi người chơi lên cao
    if (p.jump && p.jump.airTime > 0) { var ju = Math.min(1, Math.max(0, p.jump.t / p.jump.airTime)); sj = 1 - 0.4 * 4 * ju * (1 - ju); }
    ctx.moveTo(x + p.size * 0.7 * sj, y + p.size * 0.55);
    ctx.ellipse(x, y + p.size * 0.55, p.size * 0.7 * sj, p.size * 0.22 * sj, 0, 0, TAU);
    ctx.fill();
  }

  function drawFireZones(state, t) {       // vùng lửa: fill rất nhạt lập loè + vòng chấm, mờ dần ở 1s cuối
    var zs = state.fireZones, n = zs ? zs.length : 0, i, z, fade;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    for (i = 0; i < n; i++) {
      z = zs[i];
      if (z.x < cl - z.r || z.x > cr + z.r || z.y < ct - z.r || z.y > cb + z.r) continue;
      fade = z.life < 1 ? Math.max(0, z.life) : 1;
      // biển lửa bán kính lớn (Hoả ngục): nhạt hơn và mờ dần theo life để không che kín sân
      ctx.globalAlpha = fade * (z.r > 250 ? 0.7 : 1) * (z.maxLife > 2 ? 0.45 + 0.55 * Math.min(1, z.life / z.maxLife) : 1) * (0.85 + 0.15 * Math.sin(t * 9 + z.x * 0.05));
      ctx.fillStyle = P.fireZone;
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, TAU); ctx.fill();
      dotRing(z.x, z.y, z.r, fade * 0.9, 2.2, -t * 14);
      if (emberBudget > 0 && Math.random() < emberRate * 2 * fade) {
        var a = Math.random() * TAU, d = z.r * Math.sqrt(Math.random());
        ember(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d, 4);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Sóng nổ R: r hiện tại khớp vùng sát thương. Vòng mực dày + vòng chấm + fill cam nhạt mờ dần
  function drawNovas(state) {
    var ns = state.novas, n = ns ? ns.length : 0, i, o, f, d;
    for (i = 0; i < n; i++) {
      o = ns[i];
      if (!(o.r > 0)) continue;
      d = o.duration > 0 ? o.duration : 0.8;
      f = 1 - Math.min(1, o.t / d);                      // 1 → 0 theo thời gian lan
      ctx.fillStyle = P.fire; ctx.globalAlpha = 0.08 + 0.2 * f;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
      dotRing(o.x, o.y, o.r * 0.78, 0.35 + 0.5 * f, 2.4, 0);
      dotRing(o.x, o.y, o.maxR, 0.2 + 0.5 * f, 2.2, 0);   // tầm đánh cuối cùng
      ctx.globalAlpha = 0.45 + 0.55 * f; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 2.6; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function drawCoins(state, alpha, t) {    // xu: đồng vàng đang lật (bề ngang co giãn), viền mực, vạch giữa
    var cs = state.coins, n = cs ? cs.length : 0, i, c, x, y, r, w, ph;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    if (!n) return;
    ctx.lineCap = 'round';
    for (var pass = 0; pass < 2; pass++) {
      if (pass === 0) { ctx.fillStyle = P.coin; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.2; }
      else { ctx.strokeStyle = P.coinEdge; ctx.lineWidth = 1.6; }
      ctx.beginPath();
      for (i = 0; i < n; i++) {
        c = cs[i];
        x = c.prevX + (c.x - c.prevX) * alpha; y = c.prevY + (c.y - c.prevY) * alpha + Math.sin(t * 4 + c.x * 0.05) * 1.5;
        if (x < cl - 20 || x > cr + 20 || y < ct - 20 || y > cb + 20) continue;
        r = (c.r || 6) * (c.value >= 10 ? 2.2 : 1.35) + 1;
        ph = t * 5 + c.x * 0.07 + c.y * 0.05; w = r * (0.18 + 0.82 * Math.abs(Math.cos(ph)));
        if (pass === 0) { ctx.moveTo(x + w, y); ctx.ellipse(x, y, w, r, 0, 0, TAU); }
        else if (w > r * 0.4) { ctx.moveTo(x, y - r * 0.5); ctx.lineTo(x, y + r * 0.5); }
      }
      if (pass === 0) { ctx.fill(); ctx.stroke(); } else ctx.stroke();
    }
  }

  function drawOrbs(state, alpha, t) {     // XP: hình thoi nhỏ xanh trời viền mực, xoay (bóp ngang) + chấm lấp lánh; không mặt
    var os = state.xpOrbs, n = os.length, i, o, x, y, s, w, ph;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    if (!n) return;
    if (!P.xpCore) P.xpCore = mixHex(P.xp, 255, 255, 255, 0.7);
    ctx.lineJoin = 'round';
    for (var pass = 0; pass < 3; pass++) {
      if (pass === 0) { ctx.fillStyle = P.xp; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; }
      else if (pass === 1) { ctx.fillStyle = P.xpCore; }
      else { ctx.fillStyle = P.xpCore; ctx.strokeStyle = P.ink; ctx.lineWidth = 1; }
      ctx.beginPath();
      for (i = 0; i < n; i++) {
        o = os[i];
        ph = t * 2.2 + o.x * 0.05 + o.y * 0.03;
        x = o.prevX + (o.x - o.prevX) * alpha;
        y = o.prevY + (o.y - o.prevY) * alpha + Math.sin(t * 4 + o.x * 0.05) * 2;
        if (x < cl - 14 || x > cr + 14 || y < ct - 14 || y > cb + 14) continue;
        s = o.r * 1.5 + 3; w = s * (0.62 + 0.28 * Math.cos(ph));       // bóp ngang theo pha = xoay chậm
        if (pass === 0) {
          ctx.moveTo(x, y - s); ctx.lineTo(x + w, y); ctx.lineTo(x, y + s); ctx.lineTo(x - w, y); ctx.closePath();
        } else if (pass === 1) {
          ctx.moveTo(x, y - s * 0.62); ctx.lineTo(x + w * 0.1, y - s * 0.1); ctx.lineTo(x - w * 0.55, y); ctx.lineTo(x - w * 0.1, y - s * 0.1); ctx.closePath();
        } else if (Math.sin(ph * 1.7) > 0.86) {                          // lấp lánh: sao 4 cánh nhỏ ở góc trên phải
          var sx = x + w * 0.9, sy = y - s * 0.9, q = 3 + 2 * Math.sin(ph * 1.7);
          ctx.moveTo(sx, sy - q); ctx.lineTo(sx + q * 0.3, sy - q * 0.3); ctx.lineTo(sx + q, sy); ctx.lineTo(sx + q * 0.3, sy + q * 0.3);
          ctx.lineTo(sx, sy + q); ctx.lineTo(sx - q * 0.3, sy + q * 0.3); ctx.lineTo(sx - q, sy); ctx.lineTo(sx - q * 0.3, sy - q * 0.3); ctx.closePath();
        }
      }
      if (pass === 0) { ctx.fill(); ctx.stroke(); } else if (pass === 1) ctx.fill(); else { ctx.fill(); ctx.stroke(); }
    }
  }

  // ================= HỆ LÁ =================
  function leafPath(x, y, ang, L) {        // thêm hình lá (2 cung) vào path hiện tại; mũi lá ở phía trước theo ang
    var c = Math.cos(ang), s = Math.sin(ang), W = L * 0.6, ox = c * L * 0.1, oy = s * L * 0.1;
    ctx.moveTo(x + c * L, y + s * L);
    ctx.quadraticCurveTo(x - s * W + ox, y + c * W + oy, x - c * L, y - s * L);
    ctx.quadraticCurveTo(x + s * W + ox, y - c * W + oy, x + c * L, y + s * L);
  }
  function sprouts(x, y, count, speed) {   // mầm lá bung ra
    for (var i = 0; i < count; i++) {
      var a = Math.random() * TAU, sp = speed * (0.4 + Math.random() * 0.6);
      addFx(8, x, y, Math.cos(a) * sp, Math.sin(a) * sp - 20, 0.6 + Math.random() * 0.3, 4 + Math.random() * 3,
        i % 2 ? P.leaf : P.leafEdge);
    }
  }
  function bubble(x, y) {                  // bong bóng độc nổi lên chậm (ngân sách mỗi frame)
    if (bubbleBudget <= 0) return;
    bubbleBudget--;
    addFx(0, x, y, (Math.random() - 0.5) * 6, -8 - Math.random() * 6, 1.1 + Math.random() * 0.6, 3 + Math.random() * 3, P.poison);
  }

  // Lá tự nhắm (đạn kind 'leaf'): hình lá viền mực, xoay theo hướng bay, cỡ theo scale.
  // Lá của cây đại thụ đang rơi (fall > 0): xoay lắc lư rơi xuống, chưa có vệt đuôi.
  function leafAng(b, t, i) { return b.fall > 0 ? 1.4 + Math.sin(t * 7 + i * 1.7) * 0.9 : Math.atan2(b.vy, b.vx); }
  function drawLeaves(state, alpha, t) {
    var bs = state.bullets, n = bs.length, i, b, x, y, L, any = false, ang;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    ctx.strokeStyle = P.leafEdge; ctx.lineCap = 'round'; ctx.lineWidth = 3; ctx.globalAlpha = 0.45;
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind !== 'leaf') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      any = true;
      if (b.fall > 0) continue;
      ctx.moveTo(x - b.vx * 0.035, y - b.vy * 0.035); ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
    if (!any) return;
    ctx.fillStyle = P.leaf; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind !== 'leaf') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      leafPath(x, y, leafAng(b, t, i), (b.r || 5) * 2.4 * (b.scale || 1));
    }
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = P.leafEdge; ctx.lineWidth = 1;   // gân lá
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind !== 'leaf') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      ang = leafAng(b, t, i); L = (b.r || 5) * 2.4 * (b.scale || 1);
      ctx.moveTo(x - Math.cos(ang) * L, y - Math.sin(ang) * L); ctx.lineTo(x + Math.cos(ang) * L * 0.7, y + Math.sin(ang) * L * 0.7);
    }
    ctx.stroke();
  }

  // Vùng độc: fill nhạt + vòng chấm + bong bóng nổi lên chậm, mờ dần ở 1.5s cuối đời
  function drawPoisonZones(state, t) {
    var zs = state.poisonZones, n = zs ? zs.length : 0, i, z, fade;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    for (i = 0; i < n; i++) {
      z = zs[i];
      if (z.x < cl - z.r || z.x > cr + z.r || z.y < ct - z.r || z.y > cb + z.r) continue;
      fade = z.life < 1.5 ? Math.max(0, z.life / 1.5) : 1;
      ctx.globalAlpha = fade * (0.85 + 0.15 * Math.sin(t * 5 + z.x * 0.05)); ctx.fillStyle = P.poisonZone;
      ctx.beginPath(); ctx.arc(z.x, z.y, z.r, 0, TAU); ctx.fill();
      dotRing(z.x, z.y, z.r, fade * 0.9, 2.2, t * 10);
      if (bubbleBudget > 0 && Math.random() < 0.12 * Math.min(3, fxDt * 60) * fade) {
        var a = Math.random() * TAU, d = z.r * 0.9 * Math.sqrt(Math.random());
        bubble(z.x + Math.cos(a) * d, z.y + Math.sin(a) * d);
      }
    }
    ctx.globalAlpha = 1;
  }

  // Cây đại thụ: thân + tán tròn flat viền mực; mọc lên khi xuất hiện, lắc nhẹ, héo/thu nhỏ trong 0.5s cuối
  function drawTrees(state, t) {
    var ts = state.trees, n = ts ? ts.length : 0, i, o, age, g, wi, sc, sway, def, rng;
    def = CFG.skills && CFG.skills.ancientTree; rng = def && def.leafRange;
    for (i = 0; i < n; i++) {
      o = ts[i];
      if (o.x < camX - VIEW.w / 2 - 80 || o.x > camX + VIEW.w / 2 + 80 || o.y < camY - VIEW.h / 2 - 120 || o.y > camY + VIEW.h / 2 + 80) continue;
      age = (o.maxLife || 9) - o.life;
      g = Math.min(1, age / 0.4); g = 1 + 2.7 * Math.pow(g - 1, 3) + 1.7 * Math.pow(g - 1, 2);   // easeOutBack: mọc lên
      wi = o.life < 0.5 ? Math.max(0, o.life / 0.5) : 1;                                        // héo trong 0.5s cuối
      sc = Math.max(0, g) * (0.35 + 0.65 * wi); sway = Math.sin(t * 2 + o.x * 0.1) * 0.04 * wi;
      if (rng) dotRing(o.x, o.y, rng, 0.22 * wi, 2, 0);                                         // tầm bắn lá (rất nhạt)
      ctx.fillStyle = P.shadow;
      ctx.beginPath(); ctx.ellipse(o.x, o.y + 2, 30 * sc, 9 * sc, 0, 0, TAU); ctx.fill();
      ctx.save();
      ctx.translate(o.x, o.y); ctx.scale(sc, sc); ctx.rotate(sway); ctx.globalAlpha = 0.5 + 0.5 * wi;
      ctx.fillStyle = P.trunk; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; ctx.lineJoin = 'round';
      ctx.beginPath(); rrect(-7, -34, 14, 36, 4); ctx.fill(); ctx.stroke();                      // thân
      ctx.fillStyle = wi < 1 ? P.leafCore : P.leaf;                                              // tán nhạt đi khi héo
      ctx.beginPath(); ctx.arc(-18, -44, 17, 0, TAU); ctx.moveTo(34, -44); ctx.arc(18, -44, 17, 0, TAU);
      ctx.moveTo(18, -62); ctx.arc(0, -62, 18, 0, TAU); ctx.moveTo(24, -50); ctx.arc(0, -50, 24, 0, TAU);
      ctx.lineWidth = P.outline * 2; ctx.stroke(); ctx.fill();    // viền dày rồi tô đè → chỉ còn viền ngoài của cả tán
      ctx.fillStyle = P.leafCore; ctx.globalAlpha *= 0.7;                                        // mảng sáng trên tán
      ctx.beginPath(); ctx.arc(-6, -66, 7, 0, TAU); ctx.moveTo(14, -52); ctx.arc(10, -52, 4, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // ================= HỆ NƯỚC =================
  function drop(x, y, spread) {            // giọt nước rơi từ zombie bị chậm (ngân sách mỗi frame)
    if (dropBudget <= 0) return;
    dropBudget--;
    addFx(1, x + (Math.random() - 0.5) * spread * 1.4, y - spread * 0.2, (Math.random() - 0.5) * 20,
      -30 - Math.random() * 20, 0.45 + Math.random() * 0.25, 2 + Math.random() * 1.2, P.waterEdge);
  }
  function addColumn(x, y, r) {            // cột nước giáng xuống (vòi rồng), pool 4 slot
    var k = 0, i;
    for (i = 0; i < COL_MAX; i++) { if (colAge[i] >= COL_LIFE) { k = i; break; } if (colAge[i] > colAge[k]) k = i; }
    colX[k] = x; colY[k] = y; colR[k] = r; colAge[k] = 0;
  }
  function updateColumns(dt) { for (var i = 0; i < COL_MAX; i++) if (colAge[i] < COL_LIFE) colAge[i] += dt; }
  function drawColumns() {
    for (var i = 0; i < COL_MAX; i++) {
      var a = colAge[i];
      if (a >= COL_LIFE) continue;
      var slam = 0.14, e = Math.min(1, a / slam), fade = a > slam ? 1 - (a - slam) / (COL_LIFE - slam) : 1;
      var x = colX[i], y = colY[i], w = Math.max(18, colR[i] * 0.4) * (1 - 0.45 * (1 - fade));
      var yb = y - 560 * (1 - e * e);                  // đáy cột rơi từ trên xuống mặt đất
      ctx.globalAlpha = fade; ctx.fillStyle = P.water; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
      ctx.fillRect(x - w, yb - 700, 2 * w, 700);
      ctx.beginPath(); ctx.moveTo(x - w, yb - 700); ctx.lineTo(x - w, yb); ctx.moveTo(x + w, yb - 700); ctx.lineTo(x + w, yb);
      ctx.stroke();
      ctx.fillStyle = P.waterCore; ctx.fillRect(x - w * 0.35, yb - 700, w * 0.35, 700);
      if (e >= 1) {                                    // bắn tung toé dưới chân cột
        ctx.fillStyle = P.waterCore;
        ctx.beginPath(); ctx.ellipse(x, y, w * (1.6 + 1.6 * (1 - fade)), w * 0.6, 0, 0, TAU); ctx.fill(); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawPuddles(state, t) {         // vũng nước: fill nhạt + gợn sóng, mờ dần ở 1.2s cuối
    var ps = state.puddles, n = ps ? ps.length : 0, i, q, fade;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    for (i = 0; i < n; i++) {
      q = ps[i];
      if (q.x < cl - q.r || q.x > cr + q.r || q.y < ct - q.r || q.y > cb + q.r) continue;
      fade = q.life < 1.2 ? Math.max(0, q.life / 1.2) : 1;
      ctx.globalAlpha = fade; ctx.fillStyle = P.waterZone;
      ctx.beginPath(); ctx.ellipse(q.x, q.y, q.r, q.r * 0.85, 0, 0, TAU); ctx.fill();
      ctx.globalAlpha = fade * (0.5 + 0.3 * Math.sin(t * 3 + q.x)); ctx.strokeStyle = P.waterEdge; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(q.x, q.y, q.r * (0.5 + 0.12 * Math.sin(t * 2 + q.y)), q.r * 0.42, 0, 0, TAU); ctx.stroke();
      dotRing(q.x, q.y, q.r, fade * 0.8, 2, 0);
    }
    ctx.globalAlpha = 1;
  }

  function drawVortexes(state, t) {        // xoáy nước: pha closing vẽ cung khép 0→360°, pha pulling vẽ xoáy xoay
    var vs = state.vortexes, n = vs ? vs.length : 0, i, j, k, o, prog, f, a, rr;
    for (i = 0; i < n; i++) {
      o = vs[i];
      if (o.phase === 'closing') {
        prog = Math.min(1, o.t / (o.closeTime || 0.5));
        ctx.globalAlpha = 0.05 + 0.1 * prog; ctx.fillStyle = P.water;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
        dotRing(o.x, o.y, o.r, 0.5, 2.2, 0);
        ctx.globalAlpha = 1; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 2; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r, -Math.PI / 2, -Math.PI / 2 + TAU * prog); ctx.stroke();
        ctx.globalAlpha = 0.8; ctx.strokeStyle = P.waterEdge; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 0.82, -Math.PI / 2, -Math.PI / 2 + TAU * prog); ctx.stroke();
      } else {
        ctx.globalAlpha = 1; ctx.fillStyle = P.waterZone;
        ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
        dotRing(o.x, o.y, o.r, 0.8, 2.4, 0);
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (j = 0; j < 2; j++) {                      // lượt 0: nét nước dày, lượt 1: nét mực mảnh
          ctx.globalAlpha = j ? 0.9 : 0.85; ctx.strokeStyle = j ? P.ink : P.water; ctx.lineWidth = j ? P.outline : 5;
          ctx.beginPath();
          for (k = 0; k < 3; k++) {
            for (a = 0; a <= 18; a++) {
              f = a / 18; rr = o.r * (1 - 0.88 * f);
              var ang = -t * 4 + k * TAU / 3 + f * 2.2;
              if (a) ctx.lineTo(o.x + Math.cos(ang) * rr, o.y + Math.sin(ang) * rr);
              else ctx.moveTo(o.x + Math.cos(ang) * rr, o.y + Math.sin(ang) * rr);
            }
          }
          ctx.stroke();
        }
        ctx.globalAlpha = 1; ctx.fillStyle = P.ink;
        ctx.beginPath(); ctx.arc(o.x, o.y, 3, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function frac(v) { return v - Math.floor(v); }
  // Tường nước cong: forming mọc dần từ giữa ra hai đầu; moving có vệt đuôi và bọt
  function drawWalls(state, alpha, t) {
    var ws = state.walls, n = ws ? ws.length : 0, i, j, w, x, y, v, u, hw, th, cu, vm, prog, moving, len;
    for (i = 0; i < n; i++) {
      w = ws[i];
      x = w.prevX !== undefined ? w.prevX + (w.x - w.prevX) * alpha : w.x;
      y = w.prevY !== undefined ? w.prevY + (w.y - w.prevY) * alpha : w.y;
      hw = w.halfWidth; th = w.thickness; cu = w.curve;
      if (Math.abs(x - camX) > VIEW.w / 2 + hw + 150 || Math.abs(y - camY) > VIEW.h / 2 + hw + 150) continue;
      moving = w.phase === 'moving';
      prog = moving ? 1 : Math.min(1, w.t / (w.formTime || 0.5));
      vm = hw * prog;
      ctx.save();
      ctx.translate(x, y); ctx.rotate(w.dir);          // trục x = hướng tường (u), trục y = ngang tường (v)
      if (moving) {                                    // vệt đuôi phía sau
        ctx.globalAlpha = 0.5; ctx.strokeStyle = P.water; ctx.lineWidth = 3; ctx.lineCap = 'round';
        ctx.beginPath();
        for (j = 0; j < 6; j++) {
          v = hw * (-0.85 + 1.7 * j / 5); u = cu * (1 - (v / hw) * (v / hw)) - th;
          len = (28 + 46 * frac(Math.sin(j * 12.9898) * 43758.5453)) * (0.7 + 0.3 * Math.sin(t * 9 + j));
          ctx.moveTo(u, v); ctx.lineTo(u - len, v);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 0.92; ctx.fillStyle = P.water; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; ctx.lineJoin = 'round';
      ctx.beginPath();
      for (j = 0; j <= WALL_SEG; j++) {                // mặt trước cong lồi
        v = -vm + 2 * vm * j / WALL_SEG; u = cu * (1 - (v / hw) * (v / hw));
        if (j) ctx.lineTo(u, v); else ctx.moveTo(u, v);
      }
      for (j = WALL_SEG; j >= 0; j--) {                // mặt sau
        v = -vm + 2 * vm * j / WALL_SEG; ctx.lineTo(cu * (1 - (v / hw) * (v / hw)) - th, v);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = P.waterCore; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath();                                 // sọc sáng giữa thân tường
      for (j = 0; j <= WALL_SEG; j++) {
        v = -vm * 0.8 + 1.6 * vm * j / WALL_SEG; u = cu * (1 - (v / hw) * (v / hw)) - th * 0.4;
        if (j) ctx.lineTo(u, v); else ctx.moveTo(u, v);
      }
      ctx.stroke();
      if (moving) {                                    // bọt ở mặt trước
        ctx.globalAlpha = 1; ctx.fillStyle = P.waterCore; ctx.strokeStyle = P.ink; ctx.lineWidth = 1;
        ctx.beginPath();
        for (j = 0; j < 7; j++) {
          v = hw * (-0.9 + 1.8 * j / 6) + Math.sin(t * 5 + j) * 4;
          u = cu * (1 - (v / hw) * (v / hw)) + 4 * Math.sin(t * 7 + j * 2);
          len = 2.2 + 1.6 * frac(Math.sin(j * 78.233) * 43758.5453);
          ctx.moveTo(u + len, v); ctx.arc(u, v, len, 0, TAU);
        }
        ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawZombies(state, alpha, t, ppx, ppy) {
    var zs = state.zombies, n = zs.length, i;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    var amt = CFG.fx.squashAmount || 0.25;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (i = 0; i < n; i++) {
      var z = zs[i], r = z.r;
      var x = z.prevX + (z.x - z.prevX) * alpha, y = z.prevY + (z.y - z.prevY) * alpha;
      if (x < cl - r - 6 || x > cr + r + 6 || y < ct - r - 20 || y > cb + r + 6) continue;
      if (z.liftTime > 0) {                                                   // hất tung: bay theo cung sin, bóng ở mặt đất
        y -= z.liftMax > 0 ? 34 * Math.sin(Math.PI * (1 - Math.min(1, z.liftTime / z.liftMax))) : 26 * Math.min(1, z.liftTime / 0.06);
      }
      if (z.hop > 0) y -= z.hop;                                              // v26: boss nhảy tại chỗ (Tomato)
      if (z.hidden) { ctx.globalAlpha = 0.5; ctx.fillStyle = '#B79F86'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.ellipse(x, y + r * 0.5, r * 0.9, r * 0.32, 0, 0, TAU); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1; continue; }     // chui xuống đất: chỉ còn đống đất
      var sq = (z.squash > 0 ? Math.min(1, z.squash) * amt : 0) + Math.sin(t * 9 + (z.id | 0) * 1.7) * 0.045;
      var rx = r * (1 + sq), ry = r * (1 - sq);
      ctx.fillStyle = z.hitFlash > 0 ? P.flash : z.color;
      ctx.strokeStyle = P.ink; ctx.lineWidth = r >= 40 ? P.outline * 1.6 : P.outline;
      ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill(); ctx.stroke();
      if (z.burnTime > 0) {                              // đang cháy: ám màu lửa phẳng + đốm lửa
        burnCount++;
        ctx.globalAlpha = 0.3 + 0.1 * Math.sin(t * 14 + (z.id | 0));
        ctx.fillStyle = P.fire;
        ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
        if (emberBudget > 0 && Math.random() < emberRate) ember(x, y - ry * 0.5, r);
      }
      if (z.slow > 0) {                                  // bị chậm: phủ xanh nước + vòng nước + giọt rơi
        slowCount++;
        ctx.globalAlpha = 0.28; ctx.fillStyle = P.water;
        ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill();
        ctx.globalAlpha = 0.9; ctx.strokeStyle = P.waterEdge; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(x, y, rx + 3, ry + 3, 0, 0, TAU); ctx.stroke();
        ctx.globalAlpha = 1; ctx.strokeStyle = P.ink;
        if (dropBudget > 0 && Math.random() < dropRate) drop(x, y, r);
      }
      if (z.stunTime > 0) {                              // choáng: 3 chấm sao xoay trên đầu
        ctx.fillStyle = P.boltCore; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (var si = 0; si < 3; si++) {
          var sa = t * 6 + si * TAU / 3, sx = x + Math.cos(sa) * r * 0.7, sy = y - ry - 4 + Math.sin(sa) * 3.5;
          ctx.moveTo(sx + 3, sy); ctx.arc(sx, sy, 3, 0, TAU);
        }
        ctx.fill(); ctx.stroke();
      }
      if (RE2 && (z.chill > 0 || z.frozenTime > 0 || z.markTime > 0 || z.dazzleTime > 0)) RE2.drawZombie(z, x, y, rx, ry, t);
      if (z.immune) { ctx.strokeStyle = P.badge; ctx.lineWidth = 2.4; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.ellipse(x, y, rx + 4, ry + 4, 0, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }     // bất tử (Wizard): viền vàng
      if (RE4 && z.stopTime > 0) RE4.drawZombie(z, x, y, rx, ry, t);
      if (RE5 && (z.acidTime > 0 || z.charmed || z.vulnTime > 0)) RE5.drawZombie(z, x, y, rx, ry, t);   // acid xanh · mê hoặc · dễ tổn thương          // ngưng đọng: xám nhạt + mặt đồng hồ
      if (RE7 && RE7.look(z, x, y, rx, ry, t, ppx, ppy)) continue;             // quái/miniboss/boss mới: mặt + phụ kiện riêng
      // mặt: chấm mắt mực nhìn về phía người chơi, miệng cong
      var dx = ppx - x, dy = ppy - y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      var lx = dx / d * r * 0.1, ly = dy / d * r * 0.08;
      var ex = rx * 0.32, ey = y - ry * 0.06 + ly, er = Math.max(1.6, r * 0.15);
      ctx.fillStyle = P.ink;
      ctx.beginPath();
      ctx.moveTo(x - ex + lx + er, ey); ctx.arc(x - ex + lx, ey, er, 0, TAU);
      ctx.moveTo(x + ex + lx + er, ey); ctx.arc(x + ex + lx, ey, er, 0, TAU);
      ctx.fill();
      if (r >= 11) {                                     // má hồng + miệng cười nhỏ, tỉ lệ theo cỡ
        ctx.globalAlpha = 0.4; ctx.fillStyle = '#FF9AA8';
        ctx.beginPath();
        ctx.moveTo(x - rx * 0.58 + er * 1.1, y + ry * 0.2); ctx.ellipse(x - rx * 0.58, y + ry * 0.2, er * 1.1, er * 0.7, 0, 0, TAU);
        ctx.moveTo(x + rx * 0.58 + er * 1.1, y + ry * 0.2); ctx.ellipse(x + rx * 0.58, y + ry * 0.2, er * 1.1, er * 0.7, 0, 0, TAU);
        ctx.fill(); ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(1.2, r * 0.07);
        ctx.beginPath(); ctx.arc(x + lx * 0.6, y + ry * 0.22, r * 0.14, 0.12 * Math.PI, 0.88 * Math.PI); ctx.stroke();
      }
      if (z.type === 'tank') {                           // lông mày cau có
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x - ex - er * 1.7 + lx, ey - er * 2.3); ctx.lineTo(x - ex + er * 1.5 + lx, ey - er * 1.5);
        ctx.moveTo(x + ex + er * 1.7 + lx, ey - er * 2.3); ctx.lineTo(x + ex - er * 1.5 + lx, ey - er * 1.5);
        ctx.stroke();
      } else if (z.type === 'boss') {                    // vương miện vàng viền mực
        var base = y - ry * 0.9, w = rx * 0.62, h = r * 0.42;
        ctx.fillStyle = P.badge; ctx.lineWidth = P.outline * 1.4;
        ctx.beginPath();
        ctx.moveTo(x - w, base + 3); ctx.lineTo(x - w * 1.05, base - h);
        ctx.lineTo(x - w * 0.5, base - h * 0.45); ctx.lineTo(x, base - h * 1.2);
        ctx.lineTo(x + w * 0.5, base - h * 0.45); ctx.lineTo(x + w * 1.05, base - h);
        ctx.lineTo(x + w, base + 3); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }

  // Đạn thường = cầu lửa nhỏ phẳng: thân fire viền mực, lõi fireCore, vệt đuôi mảnh
  function drawBullets(state, alpha) {
    var bs = state.bullets, n = bs.length, i, b, x, y;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    if (!n) return;
    if (wPal === P.pal.earth && RE) { RE.drawBricks(state, alpha); return; }
    if (RE2 && RE2.drawBullets(state, alpha, wPal)) return;
    if (RE3 && RE3.drawBullets(state, alpha, wPal)) return;
    if (RE4 && RE4.drawBullets(state, alpha, wPal)) return;
    if (RE5 && RE5.drawBullets(state, alpha, wPal)) return;
    if (RE6 && RE6.drawBullets(state, alpha, wPal)) return;
    if (RE8 && RE8.drawBullets(state, alpha, wPal)) return;
    if (RE7 && RE7.drawBullets(state, alpha, wPal)) return;                  // nốt nhạc / mảnh pha lê / plasma / tuyết   // vũ khí hệ Đất: viên gạch
    ctx.strokeStyle = wPal.edge; ctx.lineCap = 'round'; ctx.lineWidth = 4; ctx.globalAlpha = 0.5;
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      ctx.moveTo(x - b.vx * 0.04, y - b.vy * 0.04); ctx.lineTo(x, y);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = wPal.main; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      ctx.moveTo(x + b.r * 1.2, y); ctx.arc(x, y, b.r * 1.2, 0, TAU);
    }
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = wPal.core;
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (x < cl - 40 || x > cr + 40 || y < ct - 40 || y > cb + 40) continue;
      ctx.moveTo(x + b.r * 0.5, y); ctx.arc(x, y, b.r * 0.5, 0, TAU);
    }
    ctx.fill();
  }

  function drawSkillShots(state, alpha, t) {   // thiên thạch đang bay: cầu to, vệt chấm giảm dần
    var ss = state.skillShots, n = ss ? ss.length : 0, i, k, s, x, y, r, sp, ux, uy, fl;
    for (i = 0; i < n; i++) {
      s = ss[i]; r = s.r || 14;
      x = s.prevX + (s.x - s.prevX) * alpha; y = s.prevY + (s.y - s.prevY) * alpha;
      if (s.kind === 'gale' || s.kind === 'boulder') continue;      // do render-elements.js vẽ
      if (s.kind === 'soundOrb' || s.kind === 'snowflake' || s.kind === 'plasmaOrb' || s.kind === 'gravOrb') continue;   // render-elements2.js
      if ((RE3 && RE3.owns(s.kind)) || (RE5 && RE5.owns(s.kind))) continue;                                                                              // render-elements3.js
      if (s.kind === 'seed') {                           // hạt mầm: chấm xanh nhỏ viền mực + mầm nhỏ
        ctx.fillStyle = P.leaf; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
        ctx.beginPath(); ctx.arc(x, y, Math.min(r, 7), 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = P.leafCore;
        ctx.beginPath(); ctx.arc(x - 1.5, y - 1.5, 2, 0, TAU); ctx.fill();
        continue;
      }
      if (s.kind === 'gas') {                            // quả ga: quả cầu độc lắc lư
        var wob = 1 + 0.1 * Math.sin(t * 14 + i * 2);
        ctx.fillStyle = P.poison; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
        ctx.beginPath(); ctx.ellipse(x, y, r * wob, r / wob, Math.sin(t * 6 + i) * 0.5, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = P.leafCore; ctx.globalAlpha = 0.7;
        ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.25, 0, TAU); ctx.fill();
        ctx.globalAlpha = 1;
        continue;
      }
      sp = Math.sqrt(s.vx * s.vx + s.vy * s.vy) || 1; ux = s.vx / sp; uy = s.vy / sp;
      ctx.fillStyle = P.fire;
      for (k = 1; k <= 4; k++) {
        ctx.globalAlpha = 0.55 - 0.12 * k;
        ctx.beginPath(); ctx.arc(x - ux * r * 1.1 * k, y - uy * r * 1.1 * k, r * (1 - 0.2 * k), 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
      fl = 1 + 0.06 * Math.sin(t * 30 + i);
      ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4;
      ctx.beginPath(); ctx.arc(x, y, r * 1.1 * fl, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = P.fireCore;
      ctx.beginPath(); ctx.arc(x, y, r * 0.55 * fl, 0, TAU); ctx.fill();
      ember(x - ux * r, y - uy * r, r);
    }
  }

  function drawOrbiters(state, alpha, ppx, ppy) {   // vòng lửa E: vòng chấm quỹ đạo + cầu lửa + vệt cung
    var os = state.orbiters, n = os ? os.length : 0, i, o, x, y, dx, dy, dist, a, s, p = state.player;
    if (!n) return;
    o = os[0]; dx = o.x - p.x; dy = o.y - p.y;
    dotRing(ppx, ppy, Math.sqrt(dx * dx + dy * dy), 0.85, 2.2, 0);
    ctx.globalAlpha = 0.5; ctx.strokeStyle = P.fire; ctx.lineCap = 'round';
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      o = os[i];
      x = o.prevX + (o.x - o.prevX) * alpha; y = o.prevY + (o.y - o.prevY) * alpha;
      dx = x - ppx; dy = y - ppy; dist = Math.sqrt(dx * dx + dy * dy); a = Math.atan2(dy, dx);
      s = ((o.prevX - p.prevX) * (o.y - p.y) - (o.prevY - p.prevY) * (o.x - p.x)) > 0 ? -1 : 1;   // chiều quay
      ctx.lineWidth = o.r * 1.3;
      ctx.moveTo(ppx + Math.cos(a - s * 0.5) * dist, ppy + Math.sin(a - s * 0.5) * dist);
      ctx.arc(ppx, ppy, dist, a - s * 0.5, a, s < 0);
    }
    ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = P.fire; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline;
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      o = os[i];
      x = o.prevX + (o.x - o.prevX) * alpha; y = o.prevY + (o.y - o.prevY) * alpha;
      ctx.moveTo(x + o.r * 1.15, y); ctx.arc(x, y, o.r * 1.15, 0, TAU);
    }
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = P.fireCore;
    ctx.beginPath();
    for (i = 0; i < n; i++) {
      o = os[i];
      x = o.prevX + (o.x - o.prevX) * alpha; y = o.prevY + (o.y - o.prevY) * alpha;
      ctx.moveTo(x + o.r * 0.5, y); ctx.arc(x, y, o.r * 0.5, 0, TAU);
    }
    ctx.fill();
    if (emberBudget > 0 && Math.random() < emberRate * 3) { o = os[(Math.random() * n) | 0]; ember(o.x, o.y, o.r); }
  }

  // ---- người chơi ----
  function drawGhost(x, y, ang, size, a) {          // bóng mờ khi dash
    var h = size / 2;
    ctx.save();
    ctx.translate(x, y); ctx.rotate(ang); ctx.scale(1.3, 0.88);
    ctx.globalAlpha = a; ctx.fillStyle = skinFill; ctx.strokeStyle = skinStroke; ctx.lineWidth = P.strokeW;
    ctx.beginPath(); rrect(-h, -h, size, size, BODY_R); ctx.fill(); ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function bodyPath(shp, h, grow) {                // v23: thân theo player.shape (square | circle | triangle | pentagon | hexagon)
    var n = shp === 'triangle' ? 3 : shp === 'pentagon' ? 5 : shp === 'hexagon' ? 6 : 0, k, a, R;
    ctx.beginPath();
    if (shp === 'circle') { ctx.arc(0, 0, h * 1.08 + grow, 0, TAU); return; }
    if (!n) { rrect(-h - grow, -h - grow, 2 * (h + grow), 2 * (h + grow), BODY_R + grow * 0.75); return; }
    R = h * (n === 3 ? 1.32 : 1.15) + grow * 1.2;
    for (k = 0; k < n; k++) { a = -Math.PI / 2 + k * TAU / n; if (k) ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R); else ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R); }
    ctx.closePath();
  }
  function drawPlayer(p, alpha, t) {
    var x = p.prevX + (p.x - p.prevX) * alpha, y = p.prevY + (p.y - p.prevY) * alpha;
    var size = p.size, h = size / 2, sw = P.strokeW, i;
    var speed = p.speed || 1, vx = p.vx || 0, vy = p.vy || 0;
    var run = Math.min(1, Math.sqrt(vx * vx + vy * vy) / speed);
    var dashing = p.dashTime > 0;
    var sq = Math.min(1, Math.max(0, p.squash)) * (CFG.fx.squashAmount || 0.25);
    var ch = p.channel, cp = (ch && ch.max > 0) ? Math.min(1, Math.max(0, 1 - ch.time / ch.max)) : 0;

    if (!bodyInit) { bodyAngle = p.aimAngle; bodyInit = true; }
    bodyAngle += Math.atan2(Math.sin(p.aimAngle - bodyAngle), Math.cos(p.aimAngle - bodyAngle)) *
      (1 - Math.exp(-rdt * 30));                    // hướng ngắm hiển thị: lerp theo đường góc ngắn nhất
    var tilt = Math.max(-1, Math.min(1, vx / speed)) * TILT_MAX;
    var stretch = dashing ? 0.3 : Math.min(0.1, run * 0.07);
    var bob = run > 0.05 ? -Math.abs(Math.sin(t * 13)) * 2.4 * run : Math.sin(t * 3) * 0.8;
    var jp = p.jump, shield = p.shield > 0;
    if (p.skinId !== skinId) {                      // màu theo skin (CONFIG.skins[].color/stroke), không có thì colors.player
      skinId = p.skinId; skinFill = P.player; skinStroke = P.ink;
      var sks = CFG.skins, si;
      for (si = 0; sks && si < sks.length; si++) if (sks[si].id === skinId) { skinFill = sks[si].color || P.player; skinStroke = sks[si].stroke || P.ink; break; }
      skinDull = mixHex(skinFill, 130, 128, 150, 0.35);
    }
    if (jp && jp.airTime > 0) {                     // Trọng lực R: nhảy theo parabol, bóng ở lại mặt đất
      var ju = Math.min(1, Math.max(0, jp.t / jp.airTime));
      bob = -72 * 4 * ju * (1 - ju);
    }

    if (dashing) {                                  // vệt bóng khi dash
      var dx = p.dashDirX || 0, dy = p.dashDirY || 0;
      if (dx === 0 && dy === 0) { var vl = Math.sqrt(vx * vx + vy * vy) || 1; dx = vx / vl; dy = vy / vl; }
      var da = Math.atan2(dy, dx);
      for (i = 3; i >= 1; i--) drawGhost(x - dx * i * 13, y - dy * i * 13, da, size, 0.42 - i * 0.11);
    } else if (p.hasteTime > 0 && run > 0.2) {      // được tăng tốc: vệt mờ phía sau
      var hl = Math.sqrt(vx * vx + vy * vy) || 1, hx = vx / hl, hy = vy / hl, ha = Math.atan2(hy, hx);
      for (i = 2; i >= 1; i--) drawGhost(x - hx * i * 11, y - hy * i * 11, ha, size, 0.26 - i * 0.08);
    }
    if (p.dashCooldown > 0) {                       // vòng hồi dash dưới chân: nền chấm + cung mực
      var cdMax = (p.stats && p.stats.dashCooldown) || (CFG.dash && CFG.dash.cooldown) || 1;
      var prog = 1 - Math.min(1, p.dashCooldown / cdMax);
      ctx.save();
      ctx.translate(x, y + h + 5); ctx.scale(1, 0.37);
      dotRing(0, 0, h * 1.15, 0.8, 4, 0);
      ctx.strokeStyle = P.ink; ctx.lineWidth = 3.6; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(0, 0, h * 1.15, -Math.PI / 2, -Math.PI / 2 + TAU * prog); ctx.stroke();
      ctx.restore(); ctx.globalAlpha = 1;
    }
    if (cp > 0) {                                   // R vận chiêu
      var cid = ch.id || (p.loadout && p.loadout[ch.key]) || (CFG.loadout && CFG.loadout[ch.key]);
      var nv = CFG.skills && CFG.skills[cid], cpal = P.pal[(nv && nv.element) || 'fire'] || P.pal.fire;
      if (nv && nv.element === 'water' && ch.radius > 0) {     // vòi rồng: vòng mục tiêu chấm co lại tại con trỏ
        var tr = ch.radius, rs = tr * (1 + 0.7 * (1 - cp) * (1 - cp));
        ctx.globalAlpha = 0.08 + 0.14 * cp; ctx.fillStyle = cpal.main;
        ctx.beginPath(); ctx.arc(ch.x, ch.y, tr, 0, TAU); ctx.fill();
        dotRing(ch.x, ch.y, tr, 0.55, 2.2, 0);
        dotRing(ch.x, ch.y, rs, 0.95, 2.6, t * 24);
      } else if (!(nv && (nv.element === 'sound' || nv.id === 'crystalBlade' || cid === 'crystalBlade'))) {            // hoả ngục: vòng chấm co dần quanh người chơi (Âm R do render-elements2 vẽ)
        var r0 = ((nv && nv.radius) || 384) * 0.4, r1 = h * 1.5;
        var rr = r1 + (r0 - r1) * (1 - cp) * (1 - cp);
        ctx.globalAlpha = 0.12 + 0.18 * cp; ctx.fillStyle = cpal.main;
        ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
        dotRing(x, y, rr, 0.9, 2.4, t * 20);
        dotRing(x, y, rr * 0.6 + h * 0.5, 0.5 * cp, 2, -t * 12);
      }
      ctx.globalAlpha = 1;
    }

    var flash = !dashing && p.invuln > (CFG.player.invuln - 0.12);
    var base = (!dashing && !flash && !shield && p.invuln > 0) ? 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(t * 16)) : 1;
    var lvTarget = p.maxHp > 0 ? Math.max(0, Math.min(1, p.hp / p.maxHp)) : 0;       // mức nước = hp / maxHp
    waterLv += (lvTarget - waterLv) * (1 - Math.exp(-rdt * 9));
    var aimLocal = bodyAngle - tilt, puff = 1 + cp * 0.14;

    ctx.save();
    ctx.translate(x + (cp ? Math.sin(t * 70) * 1.6 * cp : 0), y + bob + (cp ? Math.cos(t * 83) * 1.2 * cp : 0));
    ctx.rotate(tilt);
    if (cp) ctx.scale(puff, puff);                  // phồng nhẹ khi vận chiêu
    if (stretch > 0.004) {                          // co giãn dọc hướng chạy / dash
      var va = Math.atan2(vy, vx) - tilt;
      ctx.rotate(va); ctx.scale(1 + stretch, 1 - stretch * 0.9); ctx.rotate(-va);
    }
    ctx.rotate(aimLocal); ctx.scale(1 + sq, 1 - sq); ctx.rotate(-aimLocal);   // squash dọc hướng ngắm
    ctx.lineJoin = 'round';

    if (Game.RenderAccessories && Game.RenderAccessories.drawBack && p.accessories) Game.RenderAccessories.drawBack(ctx, p, x, y + bob, size, bodyAngle);   // đồ lưng: sau thân
    ctx.globalAlpha = base;                         // vũ khí đang cầm (theo weaponId), phía sau thân
    ctx.save();
    ctx.rotate(aimLocal);
    if (RE3) RE3.drawWeapon(p, h, sq, t);
    else { ctx.fillStyle = wPal.main; ctx.strokeStyle = P.ink; ctx.lineWidth = sw; ctx.beginPath(); rrect(h - 4 - sq * 12, -3.5, 14, 7, 2); ctx.fill(); ctx.stroke(); }
    ctx.restore();

    // thân: khung mờ (phần đã mất) → phần còn lại → đường chia mảnh, cắt theo hình bo góc
    var shp = p.shape || 'square', ext = shp === 'square' ? h : h * 1.32;
    bodyPath(shp, h, 0);
    ctx.globalAlpha = base * 0.18; ctx.fillStyle = skinFill; ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = flash ? P.flash : (p.slowTime > 0 ? skinDull : skinFill);
    var wy = ext - waterLv * 2 * ext;                    // mặt nước: phần dưới đặc, phần trên mờ
    ctx.globalAlpha = base * 0.35; ctx.fillRect(-ext, -ext, 2 * ext, 2 * ext);
    ctx.globalAlpha = base;
    ctx.beginPath(); ctx.moveTo(-ext, ext);
    ctx.lineTo(-ext, wy);
    for (i = 1; i <= 6; i++) ctx.lineTo(-ext + 2 * ext * i / 6, wy + (waterLv > 0.02 && waterLv < 0.98 ? Math.sin(t * 5 + i * 1.7) * 1.4 : 0));
    ctx.lineTo(ext, ext); ctx.closePath(); ctx.fill();
    if (waterLv > 0.02 && waterLv < 0.98) {         // đường mặt nước mảnh
      ctx.globalAlpha = base * 0.45; ctx.strokeStyle = skinStroke; ctx.lineWidth = sw * 0.8;
      ctx.beginPath(); ctx.moveTo(-ext, wy); ctx.lineTo(ext, wy); ctx.stroke();
    }
    ctx.restore();
    ctx.globalAlpha = base; ctx.strokeStyle = skinStroke; ctx.lineWidth = sw * 1.25;
    bodyPath(shp, h, 0); ctx.stroke();
    if (shield) {                                   // bất tử do kỹ năng: viền vàng nhạt, không nhấp nháy
      ctx.globalAlpha = 0.18; ctx.fillStyle = P.shield;
      bodyPath(shp, h, 4); ctx.fill();
      ctx.globalAlpha = 0.95; ctx.strokeStyle = P.shield; ctx.lineWidth = 3.4; ctx.stroke();
      ctx.globalAlpha = base;
    }

    ctx.rotate(aimLocal);                           // mắt chấm mực, theo hướng ngắm
    ctx.fillStyle = P.ink;
    ctx.beginPath();
    ctx.moveTo(h * 0.4 + 2.5, -h * 0.36); ctx.arc(h * 0.4, -h * 0.36, 2.5, 0, TAU);
    ctx.moveTo(h * 0.4 + 2.5, h * 0.36); ctx.arc(h * 0.4, h * 0.36, 2.5, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
    var RA = Game.RenderAccessories;                // phụ kiện (mũ, kính…): vẽ ngay sau thân; bob = nâng khi chạy/nhảy
    if (RA && RA.draw && p.accessories) RA.draw(ctx, p, x, y + bob, size, bodyAngle);
  }

  function drawParticles(state, alpha) {           // hạt của Core: chấm phẳng
    var ps = state.particles, n = ps.length, i, q, x, y, f;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    for (i = 0; i < n; i++) {
      q = ps[i];
      x = q.prevX + (q.x - q.prevX) * alpha; y = q.prevY + (q.y - q.prevY) * alpha;
      if (x < cl - 20 || x > cr + 20 || y < ct - 20 || y > cb + 20) continue;
      f = q.maxLife > 0 ? q.life / q.maxLife : 0;
      if (f <= 0) continue;
      ctx.globalAlpha = f > 0.5 ? 1 : f * 2;
      ctx.fillStyle = q.color;
      ctx.beginPath(); ctx.arc(x, y, Math.max(0.5, q.size * (0.4 + 0.6 * f)), 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawBars(state, alpha) {                // thanh máu tank/boss khi bị thương
    var zs = state.zombies, n = zs.length, i;
    var cl = camX - VIEW.w / 2, cr = camX + VIEW.w / 2, ct = camY - VIEW.h / 2, cb = camY + VIEW.h / 2;
    for (i = 0; i < n; i++) {
      var z = zs[i];
      if ((z.type !== 'tank' && z.type !== 'boss') || z.hp >= z.maxHp || z.hp <= 0) continue;
      var r = z.r, boss = z.type === 'boss';
      var x = z.prevX + (z.x - z.prevX) * alpha, y = z.prevY + (z.y - z.prevY) * alpha;
      if (x < cl - r || x > cr + r || y < ct - r - 30 || y > cb + r) continue;
      var w = boss ? r * 2.4 : r * 2, hh = boss ? 9 : 6;
      var bx = x - w / 2, by = y - r - (boss ? 30 : 14);
      ctx.fillStyle = P.barBg; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.2;
      ctx.beginPath(); rrect(bx, by, w, hh, hh / 2); ctx.fill();
      ctx.fillStyle = P.hpBar;
      ctx.beginPath(); rrect(bx, by, Math.max(hh, w * (z.hp / z.maxHp)), hh, hh / 2); ctx.fill();
      ctx.beginPath(); rrect(bx, by, w, hh, hh / 2); ctx.stroke();
    }
  }

  function drawReticle(state) {                    // tâm ngắm: vòng mực mảnh + chấm
    var inp = state.input, p = state.player;
    if (state.status !== 'playing' || !inp) return;
    var r = 11 + Math.min(1, p.squash) * 6;
    ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(inp.aimX, inp.aimY, r, 0, TAU);
    ctx.moveTo(inp.aimX - r - 5, inp.aimY); ctx.lineTo(inp.aimX - r + 3, inp.aimY);
    ctx.moveTo(inp.aimX + r - 3, inp.aimY); ctx.lineTo(inp.aimX + r + 5, inp.aimY);
    ctx.moveTo(inp.aimX, inp.aimY - r - 5); ctx.lineTo(inp.aimX, inp.aimY - r + 3);
    ctx.moveTo(inp.aimX, inp.aimY + r - 3); ctx.lineTo(inp.aimX, inp.aimY + r + 5);
    ctx.stroke();
    ctx.fillStyle = wPal.main;
    ctx.beginPath(); ctx.arc(inp.aimX, inp.aimY, 2.4, 0, TAU); ctx.fill();
  }

  function crateBox(x, y, s, a) {                   // hòm gỗ pastel viền mực: nắp, thanh ngang, chốt
    ctx.globalAlpha = a; ctx.lineJoin = 'round'; ctx.fillStyle = '#E8C9A0'; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.5;
    ctx.beginPath(); rrect(x - 12 * s, y - 20 * s, 24 * s, 20 * s, 3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#D9B07C'; ctx.beginPath(); rrect(x - 12 * s, y - 20 * s, 24 * s, 6 * s, 3); ctx.fill(); ctx.stroke();
    ctx.lineWidth = P.outline; ctx.beginPath(); ctx.moveTo(x, y - 14 * s); ctx.lineTo(x, y); ctx.moveTo(x - 12 * s, y - 8 * s); ctx.lineTo(x + 12 * s, y - 8 * s); ctx.stroke();
    ctx.fillStyle = P.badge; ctx.beginPath(); ctx.arc(x, y - 8 * s, 2.6 * s, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  function drawCrates(state, t) {                   // hòm thính: rơi dù (bóng to dần) → nằm chờ (nhấp nháy khi sắp biến mất); ngoài màn hình → mũi tên ở mép
    var cs = state.crates, n = cs ? cs.length : 0, i, c, u, x, y, h, a, k, dx, dy, tt, ex, ey, ang;
    var L = camX - VIEW.w / 2, R = camX + VIEW.w / 2, T = camY - VIEW.h / 2, B = camY + VIEW.h / 2;
    for (i = 0; i < n; i++) {
      c = cs[i]; x = c.x; y = c.y;
      if (x > L - 40 && x < R + 40 && y > T - 80 && y < B + 40) {
        u = c.fall > 0 ? Math.min(1, c.t / c.fall) : 1;
        ctx.globalAlpha = 0.1 + 0.2 * u; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(x, y, 16 * (0.4 + 0.6 * u), 6 * (0.4 + 0.6 * u), 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
        h = u < 1 ? (1 - u) * 360 : 0; a = (u >= 1 && c.life < 5) ? (Math.sin(t * 14) > 0 ? 1 : 0.4) : 1;
        if (u >= 1) { dotRing(x, y - 10, 26 + 3 * Math.sin(t * 4), 0.5, 2, -t * 10); ctx.globalAlpha = 1; }
        crateBox(x, y - h - (u >= 1 ? Math.abs(Math.sin(t * 3)) * 2 : 0), 1, a);
        if (u < 1) {                                // dù: nửa vòng tròn + dây
          var py = y - h - 20, pr = 26; ctx.globalAlpha = 1; ctx.fillStyle = P.hpBar; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; ctx.lineJoin = 'round';
          ctx.beginPath(); ctx.arc(x, py - 22, pr, PI_, 0); ctx.quadraticCurveTo(x, py - 14, x - pr, py - 22); ctx.fill(); ctx.stroke();
          ctx.fillStyle = P.badge; ctx.beginPath(); ctx.arc(x, py - 22, pr, PI_ * 1.33, PI_ * 1.67); ctx.lineTo(x, py - 22); ctx.fill();
          ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x - pr, py - 22); ctx.lineTo(x - 10, py + 0); ctx.moveTo(x + pr, py - 22); ctx.lineTo(x + 10, py + 0); ctx.moveTo(x, py - 14); ctx.lineTo(x, py); ctx.stroke();
        }
      } else {                                      // mũi tên chỉ hướng ở mép màn hình
        dx = x - camX; dy = y - camY;
        tt = Math.min((VIEW.w / 2 - 30) / (Math.abs(dx) || 1), (VIEW.h / 2 - 30) / (Math.abs(dy) || 1));
        ex = camX + dx * tt; ey = camY + dy * tt; ang = Math.atan2(dy, dx);
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 6); ctx.fillStyle = P.badge; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.5; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(ex + Math.cos(ang) * 16, ey + Math.sin(ang) * 16); ctx.lineTo(ex + Math.cos(ang + 2.4) * 14, ey + Math.sin(ang + 2.4) * 14);
        ctx.lineTo(ex + Math.cos(ang - 2.4) * 14, ey + Math.sin(ang - 2.4) * 14); ctx.closePath(); ctx.fill(); ctx.stroke();
        crateBox(ex - Math.cos(ang) * 22, ey - Math.sin(ang) * 22 + 10, 0.6, ctx.globalAlpha);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawTouchAim(state, p, alpha) {          // cảm ứng: đang kéo nhắm kỹ năng → đường chấm từ người chơi tới điểm nhắm + vòng
    var I = Game.Input;
    if (!Game.isTouch || !I || typeof I.isTouchAiming !== 'function' || !I.isTouchAiming() || !state.input) return;
    var x = p.prevX + (p.x - p.prevX) * alpha, y = p.prevY + (p.y - p.prevY) * alpha, ax = state.input.aimX, ay = state.input.aimY;
    if (typeof ax !== 'number' || typeof ay !== 'number') return;
    var ta = I.getTouchAim && I.getTouchAim();
    if (ta && ta.range > 0) { ctx.globalAlpha = 0.35; dotRing(x, y, ta.range, 0.9, 2, 0); }   // v24b: vòng tầm tối đa của chiêu đang nhắm
    ctx.globalAlpha = 0.8; ctx.strokeStyle = P.ink; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.setLineDash(areaDash); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ax, ay); ctx.stroke(); ctx.setLineDash(NO_DASH);
    dotRing(ax, ay, 22, 0.9, 2.4, 0); ctx.globalAlpha = 0.9; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.arc(ax, ay, 3, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawFrames(state) {                     // khung viền phẳng: trúng đòn / máu thấp / boss xuất hiện
    var p = state.player, a = hurt * 0.6, frac = p.maxHp > 0 ? p.hp / p.maxHp : 1;
    if (state.status === 'playing' && frac < 0.3 && frac > 0) a = Math.max(a, 0.22 + 0.15 * Math.sin(state.time * 6));
    ctx.lineWidth = 12;
    if (a > 0.01) {
      ctx.globalAlpha = Math.min(1, a); ctx.strokeStyle = P.hpBar;
      ctx.strokeRect(6, 6, VIEW.w - 12, VIEW.h - 12);
    }
    if (p.buff && p.buff.time > 0 && (p.buff.prio === undefined || p.buff.prio >= 2)) {                // đang có buff (Hồi sinh…): viền đỏ nhịp thở quanh màn, mờ dần khi sắp hết
      ctx.globalAlpha = (0.35 + 0.15 * Math.sin(state.time * 5)) * Math.min(1, p.buff.time / 1.5); ctx.strokeStyle = '#E27A7A';
      ctx.strokeRect(6, 6, VIEW.w - 12, VIEW.h - 12);
    }
    if (bossWarn > 0) {
      ctx.globalAlpha = (0.5 + 0.5 * Math.sin(bossWarn * 16)) * Math.min(1, bossWarn * 2) * 0.7;
      ctx.strokeStyle = palette[3]; ctx.strokeRect(6, 6, VIEW.w - 12, VIEW.h - 12);
    }
    ctx.globalAlpha = 1;
  }

  // ================= API công khai =================
  function init(cv, c) {
    CFG = Game.CONFIG; VIEW = CFG.view; WORLD = CFG.world;
    var C = CFG.colors, Z = CFG.zombies, S = CFG.style || {};
    canvas = cv; ctx = c;
    areaDash = S.areaDash || [2, 7];
    P = {
      bg: C.bg, grid: C.grid, worldEdge: C.worldEdge,
      ink: C.ink || '#3E3A55', inkSoft: C.inkSoft || 'rgba(62,58,85,0.35)',
      player: C.player, bullet: C.bullet, xp: C.xp, shadow: C.shadow, text: C.text,
      hpBar: C.hpBar, barBg: C.barBg, badge: C.badge || '#F6DD8A', flash: '#FFFFFF',
      fire: C.fire || '#F4B183', fireCore: C.fireCore || '#FCE3BA',
      fireEdge: C.fireEdge || '#E98F6F', fireZone: C.fireZone || 'rgba(244,177,131,0.20)',
      wind: C.wind || '#BFE3DC', windEdge: C.windEdge || '#8CC7BC',
      bolt: C.bolt || '#F2E39B', boltCore: C.boltCore || '#FFF8D6',
      earth: C.earth || '#D9B99B', earthEdge: C.earthEdge || '#B38E6E',
      leaf: C.leaf || '#A8D5A2', leafCore: C.leafCore || '#DDF0D5', leafEdge: C.leafEdge || '#7BB874',
      poison: C.poison || '#C3D99A', poisonZone: C.poisonZone || 'rgba(180,210,140,0.25)', trunk: C.trunk || '#C9A98A',
      water: C.water || '#9CCBEA', waterCore: C.waterCore || '#D6ECF8',
      waterEdge: C.waterEdge || '#6FA9D6', waterZone: C.waterZone || 'rgba(156,203,234,0.25)',
      outline: S.outline || 1.5, strokeW: (CFG.player && CFG.player.strokeWidth) || S.outline || 1.5
    };
    P.windCore = C.windCore || mixHex(P.wind, 255, 255, 255, 0.65);          // màu lõi/viền thiếu trong config thì suy ra
    P.boltEdge = C.boltEdge || mixHex(P.bolt, 62, 58, 85, 0.3);
    P.earthCore = C.earthCore || mixHex(P.earth, 255, 255, 255, 0.5);
    P.playerDull = mixHex(P.player, 130, 128, 150, 0.35);                    // người chơi bị chậm: hơi xỉn màu
    skinId = '\u0000'; skinFill = P.player; skinStroke = P.ink; skinDull = P.playerDull;   // lần vẽ đầu sẽ tra lại skin
    P.pal = {                                            // bảng màu theo nguyên tố
      fire: { main: P.fire, core: P.fireCore, edge: P.fireEdge, zone: P.fireZone },
      water: { main: P.water, core: P.waterCore, edge: P.waterEdge, zone: P.waterZone },
      leaf: { main: P.leaf, core: P.leafCore, edge: P.leafEdge, zone: P.poisonZone },
      wind: { main: P.wind, core: P.windCore, edge: P.windEdge, zone: P.wind },
      lightning: { main: P.bolt, core: P.boltCore, edge: P.boltEdge, zone: P.bolt },
      earth: { main: P.earth, core: P.earthCore, edge: P.earthEdge, zone: P.earth }
    };
    var NEW_EL = { sound: '#F5B8D0', ice: '#BFDFF2', plasma: '#D7B4F3', crystal: '#B9E8E0', gravity: '#C9C3E6',
                  light: '#F8E9A8', dark: '#6B5B9A', phoenix: '#8FD0F0', dragon: '#F08A7C', angel: '#FBF3DC', time: '#A9D6CF',
                  acid: '#B6E36B', chaos: '#E58FB8', illusion: '#D9A7E8', demon: '#D9707F', sword: '#B8C7E0', tech: '#7EE0B5',
                  slime: '#8FE3C8', space: '#7C83E8',
                  soul: '#CFC3F2', aurora: '#9BE8D2', lava: '#F29B6B', nature: '#8FCB7A', cosmos: '#8E8BE0' };
    Object.keys(NEW_EL).forEach(function (n) {           // 5 hệ mới: main/core/edge (thiếu thì suy ra từ main)
      var ec = CFG.elements && CFG.elements[n], m = C[n] || (ec && ec.color) || NEW_EL[n];
      P[n] = m; P[n + 'Core'] = C[n + 'Core'] || mixHex(m, 255, 255, 255, 0.6); P[n + 'Edge'] = C[n + 'Edge'] || mixHex(m, 62, 58, 85, 0.35);
      P.pal[n] = { main: m, core: P[n + 'Core'], edge: P[n + 'Edge'], zone: m };
    });
    P.shield = C.shield || '#F6DD8A';
    P.timeAccent = C.timeAccent || '#E9C77B';
    P.coin = C.coin || '#F6D365'; P.coinEdge = C.coinEdge || '#C9A43E';
    wPal = P.pal.fire;
    palette = [Z.normal.color, Z.fast.color, Z.tank.color, Z.boss.color, C.player, C.fire || '#F4B183', C.xp];
    lastNow = performance.now();
    K = Game.RenderKit = {                               // bộ dụng cụ cho render-elements.js (ctx/camera cập nhật mỗi frame)
      P: P, CFG: CFG, VIEW: VIEW, WORLD: WORLD, ctx: ctx, camX: 0, camY: 0, fxDt: 0,
      mix: mixHex, rrect: rrect, dotRing: dotRing, addFx: addFx, burst: burst
    };
    RE = Game.RenderElements || null;
    if (RE) RE.init(K);
    RE2 = Game.RenderElements2 || null;
    if (RE2) RE2.init(K);
    RE3 = Game.RenderElements3 || null;
    if (RE3) RE3.init(K);
    RE4 = Game.RenderElements4 || null;
    if (RE4) RE4.init(K);
    RE5 = Game.RenderElements5 || null;
    if (RE5) RE5.init(K);
    RE6 = Game.RenderElements6 || null;
    if (RE6) RE6.init(K);
    RE7 = Game.RenderElements7 || null;
    if (RE7) RE7.init(K);
    RE8 = Game.RenderElements8 || null;
    if (RE8) RE8.init(K);
    RE9 = Game.RenderElements9 || null;
    if (RE9) RE9.init(K);
    RE10 = Game.RenderElements10 || null;
    if (RE10) RE10.init(K);
    bindEvents();
    if (!resizeBound) { window.addEventListener('resize', resize); resizeBound = true; }
    resize();
  }

  var baseW = 0, baseH = 0;
  var PORTRAIT_GAME = 0.5, PORTRAIT_VIEW_W = 720;
  function resize() {
    if (!canvas) return;
    if (!baseW) { baseW = VIEW.w; baseH = VIEW.h; }               // tầm nhìn cơ sở (1280×720) — mở rộng theo chiều dài của cửa sổ, không letterbox
    dpr = window.devicePixelRatio || 1;
    if (Game.isTouch) dpr = Math.min(dpr, 1.5);                 // điện thoại: giới hạn độ phân giải canvas cho mượt
    var iw = Math.max(1, window.innerWidth), ih = Math.max(1, window.innerHeight);
    // v26: điện thoại dọc — canvas chỉ chiếm nửa trên (PORTRAIT_GAME), nửa dưới là bảng điều khiển; tầm nhìn ngang PORTRAIT_VIEW_W đơn vị thế giới
    var portrait = !!Game.isTouch && ih > iw;
    document.body.classList.toggle('portrait', portrait);
    if (portrait) ih = Math.round(ih * PORTRAIT_GAME);
    document.documentElement.style.setProperty('--gh', ih + 'px');
    var aspect = iw / ih;
    if (portrait) { VIEW.w = PORTRAIT_VIEW_W; VIEW.h = PORTRAIT_VIEW_W / aspect; }
    else if (aspect >= baseW / baseH) { VIEW.h = baseH; VIEW.w = baseH * aspect; } else { VIEW.w = baseW; VIEW.h = baseW / aspect; }
    scale = ih / VIEW.h;
    canvas.style.width = iw + 'px';
    canvas.style.height = ih + 'px';
    canvas.width = Math.max(1, Math.round(iw * dpr));
    canvas.height = Math.max(1, Math.round(ih * dpr));
    document.documentElement.style.setProperty('--s', Math.max(0.62, Math.min(1.25, Math.min(iw / baseW, ih / baseH))).toFixed(3));  // hệ số co giãn UI
  }

  function screenToWorld(sx, sy, state) {
    var cx = drawn ? camX : (state && state.camera ? state.camera.x : VIEW.w / 2);
    var cy = drawn ? camY : (state && state.camera ? state.camera.y : VIEW.h / 2);
    return { x: cx + sx / scale - VIEW.w / 2, y: cy + sy / scale - VIEW.h / 2 };
  }

  function draw(state, c, alpha) {
    ctx = c || ctx;
    if (!ctx || !state) return;
    var now = performance.now();
    rdt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    var st = state.status;
    fxDt = (st === 'paused' || st === 'levelup') ? 0 : rdt;   // đóng băng hiệu ứng khi tạm dừng
    hurt = Math.max(0, hurt - fxDt * 3);
    bossWarn = Math.max(0, bossWarn - fxDt);
    emberBudget = EMBER_BUDGET; dropBudget = DROP_BUDGET; bubbleBudget = 3;
    dropRate = Math.min(0.15, DROP_BUDGET / Math.max(1, slowPrev)) * Math.min(3, fxDt * 60);
    slowPrev = slowCount; slowCount = 0;
    emberRate = Math.min(0.2, EMBER_BUDGET / Math.max(1, burnPrev)) * Math.min(3, fxDt * 60);
    burnPrev = burnCount; burnCount = 0;

    ctx.setTransform(canvas.width / VIEW.w, 0, 0, canvas.height / VIEW.h, 0, 0);
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    var p = state.player, cam = state.camera;
    if (!p || !cam) return;

    camX = cam.prevX + (cam.x - cam.prevX) * alpha;
    camY = cam.prevY + (cam.y - cam.prevY) * alpha;
    drawn = true;
    K.ctx = ctx; K.camX = camX; K.camY = camY; K.fxDt = fxDt;
    var t = state.time + alpha * CFG.STEP;
    var wd = CFG.weapons && CFG.weapons[p.weaponId];
    wPal = P.pal[wd ? wd.element : 'fire'] || P.pal.fire;

    if (st === 'menu') {                             // vòng nhỏ nổi lên ở nền menu
      ambient -= rdt;
      if (ambient <= 0) {
        ambient = 0.22;
        addFx(0, camX + (Math.random() - 0.5) * VIEW.w, camY + VIEW.h / 2 + 10, (Math.random() - 0.5) * 20,
          -(30 + Math.random() * 40), 4.5, 5 + Math.random() * 9, palette[(Math.random() * palette.length) | 0]);
      }
    }
    updateFx(fxDt);
    updateColumns(fxDt);

    gridFill = state.field ? (Math.sin(t * 28) > -0.2 ? P.boltEdge : P.bolt) : null;    // sàn điện: chấm lưới lập loè màu điện
    var sh = state.shake > 0 ? state.shake : 0;
    var ox = sh ? (Math.random() * 2 - 1) * sh : 0, oy = sh ? (Math.random() * 2 - 1) * sh : 0;
    var ppx = p.prevX + (p.x - p.prevX) * alpha, ppy = p.prevY + (p.y - p.prevY) * alpha;

    ctx.save();
    ctx.translate(VIEW.w / 2 - camX + ox, VIEW.h / 2 - camY + oy);
    drawBackground();
    drawShadows(state, alpha);
    drawFireZones(state, t);
    drawPuddles(state, t);
    drawPoisonZones(state, t);
    drawNovas(state);
    drawVortexes(state, t);
    if (RE) RE.drawGround(state, alpha, t);
    if (RE2) RE2.drawGround(state, alpha, t);
    if (RE3) RE3.drawGround(state, alpha, t);
    if (RE4) RE4.drawGround(state, alpha, t);
    if (RE5) RE5.drawGround(state, alpha, t);
    if (RE6) RE6.drawGround(state, alpha, t);
    if (RE7) RE7.drawGround(state, alpha, t);
    if (RE8) RE8.drawGround(state, alpha, t);
    if (RE9) RE9.drawGround(state, alpha, t);
    if (RE10) RE10.drawGround(state, alpha, t);
    drawOrbs(state, alpha, t);
    drawCoins(state, alpha, t);
    drawZombies(state, alpha, t, ppx, ppy);
    drawWalls(state, alpha, t);
    drawTrees(state, t);
    if (RE) RE.drawMid(state, alpha, t);
    if (RE2) RE2.drawMid(state, alpha, t);
    if (RE3) RE3.drawMid(state, alpha, t);
    if (RE4) RE4.drawMid(state, alpha, t);
    if (RE5) RE5.drawMid(state, alpha, t);
    if (RE6) RE6.drawMid(state, alpha, t);
    if (RE7) RE7.drawMid(state, alpha, t);
    if (RE8) RE8.drawMid(state, alpha, t);
    if (RE9) RE9.drawMid(state, alpha, t);
    if (RE10) RE10.drawMid(state, alpha, t);
    drawBullets(state, alpha);
    drawLeaves(state, alpha, t);
    drawSkillShots(state, alpha, t);
    drawPlayer(p, alpha, t);
    drawOrbiters(state, alpha, ppx, ppy);
    if (RE) RE.drawTop(state, alpha, t);
    if (RE2) RE2.drawTop(state, alpha, t);
    if (RE3) RE3.drawTop(state, alpha, t);
    if (RE4) RE4.drawTop(state, alpha, t);
    if (RE5) RE5.drawTop(state, alpha, t);
    if (RE6) RE6.drawTop(state, alpha, t);
    if (RE7) RE7.drawTop(state, alpha, t);
    if (RE8) RE8.drawTop(state, alpha, t);
    if (RE9) RE9.drawTop(state, alpha, t);
    if (RE10) RE10.drawTop(state, alpha, t);
    drawParticles(state, alpha);
    drawFx();
    drawColumns();
    drawBars(state, alpha);
    drawCrates(state, t);
    drawReticle(state);
    drawTouchAim(state, p, alpha);
    ctx.restore();

    drawFrames(state);
  }

  Game.Render = { init: init, resize: resize, screenToWorld: screenToWorld, draw: draw };
})(window.Game);
