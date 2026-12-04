/* render-elements7.js — Model B (v21): quái mới, 5 miniboss, 8 boss, đạn quái, vùng hại, bóng Đồng hồ cát, hệ Slime & Không gian — SPEC §26.5–26.7, §26.13.
 * Cùng kiểu render-elements3..6: init(kit), drawGround/drawMid/drawTop, drawBullets, owns(kind).
 * Thêm look(z, x, y, rx, ry, t, px, py): vẽ TOÀN BỘ mặt + phụ kiện cho zombie có kiểu riêng (trả true → render.js bỏ mặt mặc định).
 * Tên state của Slime/Không gian/boss do Dev & Audio đặt: sửa các bảng (HAZARD, ENEMY_SHOT, SLIME_ZONES, SLIME_UNITS, KIND_FX) khi có tên thật. Chỉ ĐỌC Game.state; không cấp phát mỗi frame. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';
  if (Game.RenderElements7) return;

  var TAU = Math.PI * 2, PI = Math.PI;
  var K, ctx, P, CFG;
  var offs = [];
  var DASH = [2, 7], NONE = [];
  var SLIME = '#8FE3C8', SPACE = '#7C83E8', STAR = '#FFFFFF';

  // kiểu quái → hàm vẽ (khớp theo chuỗi con của z.type, không phân biệt hoa thường; thứ tự quan trọng: 'green' trước 'giant')
  var LOOKS = [
    ['bomber', bomber], ['spitter', spitter], ['toxic', toxic], ['green', greenGiant],
    ['warden', warden], ['hunk', hunk], ['eye', eyes], ['wizard', wizard], ['giant', giant],
    ['pillar', pillar], ['tomato', tomato], ['magician', magician], ['witch', witch], ['warrior', lastWarrior], ['prism', prism], ['twin', twin], ['mirror', mirrorQueen], ['kite', kite]
  ];
  var lookCache = {};

  function clamp01(u) { return u < 0 ? 0 : (u > 1 ? 1 : u); }
  function frac(v) { return v - Math.floor(v); }
  function pal(el) { return P.pal[el] || P.pal.fire; }
  function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); }
  function onScreen(x, y, m) {
    return x > K.camX - K.VIEW.w / 2 - m && x < K.camX + K.VIEW.w / 2 + m && y > K.camY - K.VIEW.h / 2 - m && y < K.camY + K.VIEW.h / 2 + m;
  }
  function dashOn(on) { ctx.setLineDash(on ? DASH : NONE); }
  function lp(o, alpha, k) { var pk = 'prev' + k.toUpperCase(); return o[pk] !== undefined ? o[pk] + (o[k] - o[pk]) * alpha : o[k]; }
  function ring2(x, y, r, col, a, w) {
    ctx.globalAlpha = a; ctx.lineCap = 'round'; circle(x, y, r); ctx.strokeStyle = P.ink; ctx.lineWidth = w + 2.5; ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); ctx.globalAlpha = 1;
  }
  function typeFn(type) {
    if (typeof type !== 'string') return null;
    var f = lookCache[type];
    if (f !== undefined) return f;
    var s = type.toLowerCase(), i; f = null;
    for (i = 0; i < LOOKS.length; i++) if (s.indexOf(LOOKS[i][0]) >= 0) { f = LOOKS[i][1]; break; }
    lookCache[type] = f;
    return f;
  }
  function ink(w) { ctx.strokeStyle = P.ink; ctx.lineWidth = w || P.outline * 1.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; }
  function aimTo(x, y, px, py) { return Math.atan2(py - y, px - x); }
  function starPath(cx, cy, r) { var k, a, rr; for (k = 0; k < 10; k++) { a = -PI / 2 + k * PI / 5; rr = k & 1 ? r * 0.45 : r; if (k) ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); else ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } ctx.closePath(); }
  function star4(x, y, r) { ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.3, y - r * 0.3); ctx.lineTo(x + r, y); ctx.lineTo(x + r * 0.3, y + r * 0.3); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.3, y + r * 0.3); ctx.lineTo(x - r, y); ctx.lineTo(x - r * 0.3, y - r * 0.3); ctx.closePath(); }

  // ---------------- mặt mặc định + thành phần dùng chung ----------------
  function face(z, x, y, rx, ry, px, py, mood) {         // mắt nhìn về người chơi; mood: 'angry' | 'evil' | 'cute'
    var r = z.r, dx = px - x, dy = py - y, d = Math.sqrt(dx * dx + dy * dy) || 1, lx = dx / d * r * 0.1, ly = dy / d * r * 0.08;
    var ex = rx * 0.32, ey = y - ry * 0.06 + ly, er = Math.max(1.6, r * 0.14);
    ctx.fillStyle = P.ink; ctx.beginPath();
    ctx.moveTo(x - ex + lx + er, ey); ctx.arc(x - ex + lx, ey, er, 0, TAU); ctx.moveTo(x + ex + lx + er, ey); ctx.arc(x + ex + lx, ey, er, 0, TAU); ctx.fill();
    ink(Math.max(1.2, r * 0.07)); ctx.beginPath();
    if (mood === 'angry' || mood === 'evil') {
      ctx.moveTo(x - ex - er * 1.8 + lx, ey - er * 2.4); ctx.lineTo(x - ex + er * 1.6 + lx, ey - er * 1.5); ctx.moveTo(x + ex + er * 1.8 + lx, ey - er * 2.4); ctx.lineTo(x + ex - er * 1.6 + lx, ey - er * 1.5);
      ctx.moveTo(x - r * 0.18, y + ry * 0.38); ctx.lineTo(x + r * 0.18, y + ry * 0.38);
    } else { ctx.arc(x + lx * 0.6, y + ry * 0.22, r * 0.14, 0.12 * PI, 0.88 * PI); }
    ctx.stroke();
  }
  function hat(x, y, w, h, col, band) {                  // mũ nhọn: tam giác + vành
    ctx.fillStyle = col; ink(P.outline * 1.4);
    ctx.beginPath(); ctx.moveTo(x - w, y); ctx.lineTo(x, y - h); ctx.lineTo(x + w, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x, y, w * 1.25, w * 0.28, 0, 0, TAU); ctx.fill(); ctx.stroke();
    if (band) { ctx.fillStyle = band; ctx.beginPath(); ctx.rect(x - w * 0.55, y - h * 0.22, w * 1.1, h * 0.14); ctx.fill(); }
  }
  function horns(x, y, rx, ry, col) {
    var s; ctx.fillStyle = col; ink(P.outline * 1.4);
    for (s = -1; s <= 1; s += 2) { ctx.beginPath(); ctx.moveTo(x + s * rx * 0.55, y - ry * 0.72); ctx.quadraticCurveTo(x + s * rx * 1.05, y - ry * 0.9, x + s * rx * 0.9, y - ry * 1.5); ctx.quadraticCurveTo(x + s * rx * 0.62, y - ry * 1.05, x + s * rx * 0.28, y - ry * 0.88); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  }

  // ---------------- 4 quái mới ----------------
  function bomber(z, x, y, rx, ry, t, px, py) {          // quái bom: ngòi + tia lửa; kích hoạt → nháy trắng + vòng nổ r 90
    var armed = z.ai && z.ai.fuse >= 0 && !z.ai.done, bl = armed && Math.sin(t * 36) > 0;
    if (bl) { ctx.globalAlpha = 0.65; ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
    if (armed) { K.dotRing(x, y, 90, 0.6, 2.4, -t * 24); ctx.globalAlpha = 1; }
    face(z, x, y, rx, ry, px, py, armed ? 'angry' : 'cute');
    ink(2.4); ctx.beginPath(); ctx.moveTo(x, y - ry); ctx.quadraticCurveTo(x + rx * 0.3, y - ry * 1.35, x + rx * 0.1, y - ry * 1.6); ctx.stroke();
    ctx.fillStyle = Math.sin(t * 20) > 0 ? '#FFE08A' : '#F28B5B'; circle(x + rx * 0.1, y - ry * 1.62, 3.4); ctx.fill();
  }
  function spitter(z, x, y, rx, ry, t, px, py) {         // quái bắn xa: miệng tròn mở hướng người chơi
    var a = aimTo(x, y, px, py), c = Math.cos(a), s = Math.sin(a);
    face(z, x, y - ry * 0.12, rx, ry, px, py, 'cute');
    ctx.fillStyle = '#4A5A3C'; ink(1.4); circle(x + c * rx * 0.62, y + s * ry * 0.62 + ry * 0.12, Math.max(3.5, z.r * 0.3)); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#B6E36B'; circle(x + c * rx * 0.62, y + s * ry * 0.62 + ry * 0.12, Math.max(1.6, z.r * 0.14)); ctx.fill();
  }
  function toxic(z, x, y, rx, ry, t, px, py) {           // quái độc: đốm xanh, giọt rỉ
    var k, s;
    ctx.fillStyle = 'rgba(120,190,70,0.5)'; ctx.beginPath(); ctx.ellipse(x - rx * 0.35, y + ry * 0.2, rx * 0.3, ry * 0.22, 0.4, 0, TAU); ctx.ellipse(x + rx * 0.4, y - ry * 0.35, rx * 0.22, ry * 0.18, -0.3, 0, TAU); ctx.fill();
    face(z, x, y, rx, ry, px, py, 'evil');
    ctx.fillStyle = '#9ED94E'; ink(1);
    for (k = 0; k < 2; k++) { s = frac(t * 0.8 + k * 0.5 + (z.id | 0) * 0.13); circle(x + (k ? 0.45 : -0.4) * rx, y + ry * 0.7 + s * ry * 0.9, 2.6 * (1 - s) + 0.8); ctx.fill(); }
  }
  function greenGiant(z, x, y, rx, ry, t, px, py) {      // khổng lồ xanh: sừng cùn + mụn + lông mày dày
    horns(x, y, rx, ry, '#7FB06A');
    ctx.fillStyle = 'rgba(70,130,60,0.55)'; circle(x - rx * 0.45, y + ry * 0.3, z.r * 0.1); ctx.fill(); circle(x + rx * 0.5, y + ry * 0.1, z.r * 0.08); ctx.fill();
    face(z, x, y, rx, ry, px, py, 'angry');
  }

  // ---------------- 5 miniboss ----------------
  function warden(z, x, y, rx, ry, t, px, py) {          // loa phóng sóng âm hướng người chơi + 2 cung âm
    var a = aimTo(x, y, px, py), c = Math.cos(a), s = Math.sin(a), k, f;
    face(z, x, y, rx, ry, px, py, 'angry');
    ctx.save(); ctx.translate(x + c * rx * 0.9, y + s * ry * 0.9); ctx.rotate(a);
    ctx.fillStyle = '#F5B8D0'; ink(P.outline * 1.4); ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(z.r * 0.7, -z.r * 0.4); ctx.lineTo(z.r * 0.7, z.r * 0.4); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    for (k = 0; k < 2; k++) { f = frac(t * 1.4 + k * 0.5); ctx.globalAlpha = 1 - f; ink(2.4); ctx.strokeStyle = '#D98BAE'; ctx.beginPath(); ctx.arc(x, y, z.r * (1.2 + f * 0.9), a - 0.5, a + 0.5); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  function hunk(z, x, y, rx, ry, t, px, py) {            // khẩu 6 nòng: khối súng + 6 nòng tròn xoay hướng người chơi
    var a = aimTo(x, y, px, py), k, b, ph = t * (z.ai && z.ai.burst > 0 ? 18 : 3);
    face(z, x, y - ry * 0.1, rx, ry, px, py, 'angry');
    ctx.save(); ctx.translate(x, y + ry * 0.2); ctx.rotate(a);
    ctx.fillStyle = '#7A7490'; ink(P.outline * 1.4); ctx.beginPath(); K.rrect(rx * 0.4, -ry * 0.28, rx * 0.9, ry * 0.56, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#4A4560';
    for (k = 0; k < 6; k++) { b = ph + k * TAU / 6; circle(rx * 1.34, Math.sin(b) * ry * 0.2, ry * 0.07); ctx.fill(); }
    ctx.restore();
  }
  function eyes(z, x, y, rx, ry, t, px, py) {            // mắt khổng lồ: mống mắt theo người chơi; tích năng lượng → mống đỏ + tia báo
    var a = aimTo(x, y, px, py), charge = z.ai && z.ai.charge > 0, ix = x + Math.cos(a) * rx * 0.28, iy = y + Math.sin(a) * ry * 0.28;
    ctx.fillStyle = '#FFFFFF'; ink(P.outline * 1.6); ctx.beginPath(); ctx.ellipse(x, y, rx * 0.86, ry * 0.7, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = charge ? (Math.sin(t * 30) > 0 ? '#E8605F' : '#F4A0A0') : '#9C8CF0'; circle(ix, iy, rx * 0.34); ctx.fill(); ctx.stroke();
    ctx.fillStyle = P.ink; circle(ix, iy, rx * 0.15); ctx.fill(); ctx.fillStyle = '#FFFFFF'; circle(ix - rx * 0.08, iy - rx * 0.08, rx * 0.06); ctx.fill();
    ink(2); ctx.beginPath(); ctx.moveTo(x - rx * 0.9, y - ry * 0.55); ctx.quadraticCurveTo(x, y - ry * 1.05, x + rx * 0.9, y - ry * 0.55); ctx.stroke();
    if (charge) { ctx.globalAlpha = 0.35; ctx.strokeStyle = '#E8605F'; ctx.lineWidth = 2; dashOn(true); ctx.beginPath(); ctx.moveTo(ix, iy); ctx.lineTo(ix + Math.cos(a) * 900, iy + Math.sin(a) * 900); ctx.stroke(); dashOn(false); ctx.globalAlpha = 1; }
  }
  function giant(z, x, y, rx, ry, t, px, py) {           // trâu bò: sừng to + khuyên mũi
    horns(x, y, rx, ry, '#E8D8B8');
    face(z, x, y, rx, ry, px, py, 'angry');
    ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(x, y + ry * 0.55, z.r * 0.14, 0.1 * PI, 0.9 * PI); ctx.stroke();
  }
  function wizard(z, x, y, rx, ry, t, px, py) {          // phù thuỷ: mũ tím có sao, râu trắng, vòng lấp lánh vàng (đang ban bất tử)
    face(z, x, y + ry * 0.05, rx, ry, px, py, 'cute');
    ctx.fillStyle = '#FFFFFF'; ink(1.3); ctx.beginPath(); ctx.moveTo(x - rx * 0.55, y + ry * 0.4); ctx.quadraticCurveTo(x, y + ry * 1.3, x + rx * 0.55, y + ry * 0.4); ctx.quadraticCurveTo(x, y + ry * 0.75, x - rx * 0.55, y + ry * 0.4); ctx.fill(); ctx.stroke();
    hat(x, y - ry * 0.7, rx * 0.72, ry * 1.2, '#8E7AD8', '#F6DD8A');
    ctx.fillStyle = '#F6DD8A'; ctx.beginPath(); starPath(x - rx * 0.15, y - ry * 1.55, 5); ctx.fill();
    ctx.strokeStyle = '#F6DD8A'; ctx.lineWidth = 2; ctx.globalAlpha = 0.5 + 0.4 * Math.sin(t * 5); dashOn(true); ctx.lineDashOffset = -t * 20; circle(x, y, z.r * 1.5); ctx.stroke(); dashOn(false); ctx.globalAlpha = 1;
  }

  function pillar(z, x, y, rx, ry, t) {                  // trụ máu Magician: cột pha lê đỏ có trái tim phát sáng + thanh máu nhỏ
    var f = z.maxHp > 0 ? clamp01(z.hp / z.maxHp) : 1, w = rx * 0.85, h = ry * 2.2;
    ctx.globalAlpha = 0.25; ctx.fillStyle = P.ink; ctx.beginPath(); ctx.ellipse(x, y + ry * 0.9, rx, ry * 0.3, 0, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#E58FB8'; ink(P.outline * 1.6); ctx.beginPath(); ctx.moveTo(x - w * 0.6, y + ry * 0.9); ctx.lineTo(x - w, y - h * 0.15); ctx.lineTo(x, y - h * 0.5); ctx.lineTo(x + w, y - h * 0.15); ctx.lineTo(x + w * 0.6, y + ry * 0.9); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#F8D5E6'; ctx.beginPath(); ctx.moveTo(x - w * 0.5, y + ry * 0.7); ctx.lineTo(x - w * 0.8, y - h * 0.1); ctx.lineTo(x - w * 0.1, y - h * 0.4); ctx.lineTo(x - w * 0.1, y + ry * 0.7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#E8605F'; var hs = 1 + 0.12 * Math.sin(t * 8); ctx.beginPath(); ctx.moveTo(x, y + ry * 0.35 * hs); ctx.bezierCurveTo(x - rx * 0.6, y - ry * 0.2, x - rx * 0.3, y - ry * 0.7, x, y - ry * 0.25); ctx.bezierCurveTo(x + rx * 0.3, y - ry * 0.7, x + rx * 0.6, y - ry * 0.2, x, y + ry * 0.35 * hs); ctx.fill(); ink(1.4); ctx.stroke();
    ctx.fillStyle = P.barBg || 'rgba(0,0,0,0.15)'; ctx.fillRect(x - rx, y - h * 0.62, rx * 2, 5); ctx.fillStyle = '#E8605F'; ctx.fillRect(x - rx, y - h * 0.62, rx * 2 * f, 5); ink(1); ctx.strokeRect(x - rx, y - h * 0.62, rx * 2, 5);
  }

  // ---------------- 8 boss ----------------
  function tomato(z, x, y, rx, ry, t, px, py) {          // cà chua: lá cuống xanh + ánh bóng + mặt giận; húc → vệt tốc độ
    var k, a = aimTo(x, y, px, py), b, rr;
    ctx.globalAlpha = 0.35; ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.ellipse(x - rx * 0.4, y - ry * 0.45, rx * 0.2, ry * 0.12, -0.6, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
    face(z, x, y + ry * 0.1, rx, ry, px, py, 'angry');
    ctx.fillStyle = '#7FC079'; ink(P.outline * 1.4); ctx.beginPath();
    for (k = 0; k < 10; k++) { b = -PI / 2 + k * PI / 5; rr = k & 1 ? rx * 0.22 : rx * 0.55; if (k) ctx.lineTo(x + Math.cos(b) * rr, y - ry * 0.92 + Math.sin(b) * rr * 0.4); else ctx.moveTo(x + Math.cos(b) * rr, y - ry * 0.92 + Math.sin(b) * rr * 0.4); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (z.ai && (z.ai.state === 'dash' || z.ai.state === 'wind')) { ctx.globalAlpha = 0.5; ctx.strokeStyle = '#E98F6F'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); for (k = -1; k <= 1; k++) { ctx.moveTo(x - Math.cos(a) * z.r * 1.3 - Math.sin(a) * k * z.r * 0.5, y - Math.sin(a) * z.r * 1.3 + Math.cos(a) * k * z.r * 0.5); ctx.lineTo(x - Math.cos(a) * z.r * 2.2 - Math.sin(a) * k * z.r * 0.5, y - Math.sin(a) * z.r * 2.2 + Math.cos(a) * k * z.r * 0.5); } ctx.stroke(); ctx.globalAlpha = 1; }
  }
  function magician(z, x, y, rx, ry, t, px, py) {        // ảo thuật gia: mũ chóp + nơ + đũa phép
    face(z, x, y + ry * 0.1, rx, ry, px, py, 'cute');
    ctx.fillStyle = '#4A4560'; ink(P.outline * 1.4);
    ctx.beginPath(); ctx.ellipse(x, y - ry * 0.78, rx * 0.95, ry * 0.2, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); K.rrect(x - rx * 0.55, y - ry * 1.55, rx * 1.1, ry * 0.8, 4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#E58FB8'; ctx.beginPath(); ctx.rect(x - rx * 0.55, y - ry * 0.98, rx * 1.1, ry * 0.18); ctx.fill();
    ink(1.3); ctx.beginPath(); ctx.moveTo(x, y + ry * 0.62); ctx.lineTo(x - rx * 0.3, y + ry * 0.45); ctx.lineTo(x - rx * 0.3, y + ry * 0.82); ctx.closePath(); ctx.moveTo(x, y + ry * 0.62); ctx.lineTo(x + rx * 0.3, y + ry * 0.45); ctx.lineTo(x + rx * 0.3, y + ry * 0.82); ctx.closePath(); ctx.fill(); ctx.stroke();
    ink(3); ctx.beginPath(); ctx.moveTo(x + rx * 0.9, y + ry * 0.5); ctx.lineTo(x + rx * 1.5, y - ry * 0.2); ctx.stroke(); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#F6DD8A'; ctx.beginPath(); starPath(x + rx * 1.55, y - ry * 0.25 + Math.sin(t * 6) * 2, 5); ctx.fill();
  }
  function witch(z, x, y, rx, ry, t, px, py) {           // phù thuỷ: mũ nhọn tím đen có khoá + mũi nhọn
    face(z, x, y + ry * 0.08, rx, ry, px, py, 'evil');
    ctx.fillStyle = '#6B8F5A'; ink(1.3); ctx.beginPath(); ctx.moveTo(x - 3, y + ry * 0.05); ctx.lineTo(x + rx * 0.05, y + ry * 0.55); ctx.lineTo(x + 5, y + ry * 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();
    hat(x + rx * 0.05, y - ry * 0.66, rx * 0.8, ry * 1.45, '#5B4A7A', '#F6DD8A');
    ctx.fillStyle = '#F6DD8A'; ctx.beginPath(); ctx.rect(x + rx * 0.05 - rx * 0.2, y - ry * 0.95, rx * 0.4, ry * 0.2); ctx.fill(); ink(1.2); ctx.stroke();
  }
  function lastWarrior(z, x, y, rx, ry, t, px, py) {     // chiến binh cuối: mũ giáp + chùm lông + kiếm; còn giáp → vòng xanh; cuồng nộ → quầng đỏ
    var a = aimTo(x, y, px, py), armor = z.ai && z.ai.armor > 0, rage = z.ai && z.ai.rage;
    if (rage) { ctx.globalAlpha = 0.25 + 0.15 * Math.sin(t * 10); ctx.fillStyle = '#E8605F'; circle(x, y, z.r * 1.35); ctx.fill(); ctx.globalAlpha = 1; }
    if (armor) ring2(x, y, z.r * 1.12, '#8EC9F0', 0.85, 3);
    face(z, x, y + ry * 0.1, rx, ry, px, py, 'angry');
    ctx.fillStyle = '#B8C7E0'; ink(P.outline * 1.5); ctx.beginPath(); ctx.moveTo(x - rx * 0.95, y - ry * 0.05); ctx.quadraticCurveTo(x - rx * 0.95, y - ry * 1.25, x, y - ry * 1.25); ctx.quadraticCurveTo(x + rx * 0.95, y - ry * 1.25, x + rx * 0.95, y - ry * 0.05); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = P.ink; ctx.beginPath(); ctx.rect(x - rx * 0.6, y - ry * 0.35, rx * 1.2, ry * 0.16); ctx.fill();
    ctx.fillStyle = '#E07A7A'; ctx.beginPath(); ctx.moveTo(x, y - ry * 1.25); ctx.quadraticCurveTo(x + rx * 0.5, y - ry * 1.9, x + rx * 0.2, y - ry * 1.05); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.translate(x + Math.cos(a + 1.1) * rx * 0.95, y + Math.sin(a + 1.1) * ry * 0.95); ctx.rotate(a); ink(5); ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(z.r * 0.95, 0); ctx.stroke(); ctx.strokeStyle = '#E8EEF8'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.restore();
  }
  function prism(z, x, y, rx, ry, t, px, py) {           // lăng kính: mắt giữa + 6 mảnh lăng kính pastel xoay quanh
    var k, a, cx, cy, cols = ['#F5B8D0', '#BFDFF2', '#B9E8E0', '#F6DD8A', '#D7B4F3', '#F9C6A8'], a2;
    for (k = 0; k < 6; k++) {
      a = t * 1.1 + k * TAU / 6; cx = x + Math.cos(a) * z.r * 1.2; cy = y + Math.sin(a) * z.r * 1.2;
      ctx.fillStyle = cols[k]; ink(1.4); ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 11, cy + Math.sin(a) * 11); ctx.lineTo(cx + Math.cos(a + 2.1) * 8, cy + Math.sin(a + 2.1) * 8); ctx.lineTo(cx + Math.cos(a + 4.2) * 8, cy + Math.sin(a + 4.2) * 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#FFFFFF'; ink(P.outline * 1.5); ctx.beginPath(); ctx.ellipse(x, y, rx * 0.62, ry * 0.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    a2 = aimTo(x, y, px, py); ctx.fillStyle = '#D7B4F3'; circle(x + Math.cos(a2) * rx * 0.18, y + Math.sin(a2) * ry * 0.16, rx * 0.22); ctx.fill(); ctx.fillStyle = P.ink; circle(x + Math.cos(a2) * rx * 0.2, y + Math.sin(a2) * ry * 0.18, rx * 0.1); ctx.fill();
  }
  function twin(z, x, y, rx, ry, t, px, py) {            // sâu đôi: thân nhiều đốt đằng sau + mắt; chui đất → mờ
    var a = aimTo(x, y, px, py) + PI, k;
    if (z.hidden) ctx.globalAlpha = 0.3;
    for (k = 3; k >= 1; k--) { ctx.fillStyle = z.color || '#C9A98A'; ink(P.outline * 1.3); circle(x + Math.cos(a) * z.r * 0.95 * k + Math.sin(t * 5 + k) * 3, y + Math.sin(a) * z.r * 0.95 * k, z.r * (1 - 0.14 * k)); ctx.fill(); ctx.stroke(); }
    ctx.globalAlpha = 1; face(z, x, y, rx, ry, px, py, 'angry');
    ctx.fillStyle = '#F4A8C0'; ctx.beginPath(); ctx.ellipse(x, y - ry * 0.75, rx * 0.45, ry * 0.18, 0, 0, TAU); ctx.fill(); ink(1.2); ctx.stroke();
  }
  function mirrorQueen(z, x, y, rx, ry, t, px, py) {     // nữ hoàng gương: vương miện thuỷ tinh + vệt sáng chéo; bản thật lấp lánh nhẹ
    var real = !z.mirror;
    ctx.globalAlpha = 0.3; ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.moveTo(x - rx * 0.7, y - ry * 0.2); ctx.lineTo(x - rx * 0.35, y - ry * 0.7); ctx.lineTo(x - rx * 0.1, y - ry * 0.55); ctx.lineTo(x - rx * 0.45, y + ry * 0.05); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
    face(z, x, y + ry * 0.1, rx, ry, px, py, 'cute');
    ctx.fillStyle = '#CFE9F7'; ink(P.outline * 1.4); ctx.beginPath(); ctx.moveTo(x - rx * 0.7, y - ry * 0.75); ctx.lineTo(x - rx * 0.75, y - ry * 1.35); ctx.lineTo(x - rx * 0.3, y - ry * 1.0); ctx.lineTo(x, y - ry * 1.5); ctx.lineTo(x + rx * 0.3, y - ry * 1.0); ctx.lineTo(x + rx * 0.75, y - ry * 1.35); ctx.lineTo(x + rx * 0.7, y - ry * 0.75); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (real) { ctx.fillStyle = '#FFFFFF'; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 6); ctx.beginPath(); starPath(x + rx * 0.55, y - ry * 0.45, 5 + 2 * Math.sin(t * 6)); ctx.fill(); ctx.globalAlpha = 1; }
  }
  function kite(z, x, y, rx, ry, t, px, py) {            // diều bão: khung thoi + đuôi ruy băng gợn sóng
    var k, a = t * 2;
    ctx.fillStyle = '#9C8CF0'; ink(P.outline * 1.5); ctx.beginPath(); ctx.moveTo(x, y - ry * 1.3); ctx.lineTo(x + rx * 1.1, y); ctx.lineTo(x, y + ry * 1.3); ctx.lineTo(x - rx * 1.1, y); ctx.closePath(); ctx.globalAlpha = 0.9; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke();
    ctx.strokeStyle = '#E8E0FF'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x, y - ry * 1.3); ctx.lineTo(x, y + ry * 1.3); ctx.moveTo(x - rx * 1.1, y); ctx.lineTo(x + rx * 1.1, y); ctx.stroke();
    ink(4); ctx.beginPath(); ctx.moveTo(x, y + ry * 1.3); for (k = 1; k <= 6; k++) ctx.lineTo(x + Math.sin(a + k) * rx * 0.35, y + ry * 1.3 + k * ry * 0.3); ctx.stroke(); ctx.strokeStyle = '#F6DD8A'; ctx.lineWidth = 2; ctx.stroke();
    face(z, x, y, rx * 0.8, ry * 0.8, px, py, 'cute');
  }

  function look(z, x, y, rx, ry, t, px, py) {            // true = đã vẽ mặt + phụ kiện (render.js bỏ qua mặt mặc định)
    var f = typeFn(z.type);
    if (!f) return false;
    ctx = K.ctx;
    f(z, x, y, rx, ry, t, px, py);
    ctx.globalAlpha = 1; ctx.setLineDash(NONE);
    return true;
  }

  // ---------------- vùng hại (người chơi) ----------------
  var HAZARD = { toxic: ['rgba(160,210,90,0.22)', '#9ED94E'], poison: ['rgba(150,120,200,0.22)', '#9C8CF0'], witchPoison: ['rgba(150,110,200,0.28)', '#B58FE0'], tornado: ['rgba(200,200,230,0.2)', '#B9BDF5'], fire: ['rgba(240,150,120,0.22)', '#E98F6F'] };
  function drawHazards(state, t) {
    var hs = state.hazards, n = hs ? hs.length : 0, i, o, c, f, k, s, px, py;
    for (i = 0; i < n; i++) {
      o = hs[i];
      if (!o || !(o.r > 0) || !onScreen(o.x, o.y, o.r + 20)) continue;
      c = HAZARD[o.kind] || HAZARD.toxic; f = o.maxLife > 0 ? clamp01(Math.min(o.life / 0.6, (o.maxLife - o.life) / 0.2 + 0.3)) : 1;
      ctx.globalAlpha = f; ctx.fillStyle = c[0]; circle(o.x, o.y, o.r); ctx.fill();
      K.dotRing(o.x, o.y, o.r, 0.8 * f, 2.4, t * 10); ctx.globalAlpha = 1;
      if (o.kind === 'tornado') {                         // lốc xoáy: các cung xoáy ốc quay quanh tâm
        ctx.lineCap = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 5; for (k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(o.x, o.y, o.r * (0.35 + k * 0.28), t * (4 - k) + k * 2, t * (4 - k) + k * 2 + 2.4); ctx.stroke(); }
        ctx.strokeStyle = c[1]; ctx.lineWidth = 2.4; for (k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(o.x, o.y, o.r * (0.35 + k * 0.28), t * (4 - k) + k * 2, t * (4 - k) + k * 2 + 2.4); ctx.stroke(); }
        continue;
      }
      ctx.fillStyle = c[1]; ctx.strokeStyle = P.ink; ctx.lineWidth = 1;
      for (k = 0; k < 6; k++) { s = frac(t * 0.6 + k * 0.29 + i * 0.13); px = o.x + (frac(k * 0.618 + i * 0.31) * 2 - 1) * o.r * 0.7; py = o.y + (frac(k * 0.37 + i * 0.1) * 2 - 1) * o.r * 0.45 - s * 16; ctx.globalAlpha = 0.85 * f * (1 - s); circle(px, py, 2 + 3.5 * s); ctx.fill(); ctx.stroke(); }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- báo trước (telegraphs), tia (beams), vụ nổ báo trước (blasts), súng Prism, gió kéo ----------------
  var WARN = '#E8605F';
  function drawTelegraphs(state, t) {
    var ts = state.telegraphs, n = ts ? ts.length : 0, i, o, u;
    for (i = 0; i < n; i++) {
      o = ts[i]; if (!o) continue; u = o.dur > 0 ? clamp01(o.t / o.dur) : 1;
      ctx.globalAlpha = 1;
      if (o.kind === 'circle') {
        if (!onScreen(o.x, o.y, o.r + 20)) continue;
        ctx.globalAlpha = 0.08 + 0.12 * u; ctx.fillStyle = WARN; circle(o.x, o.y, o.r); ctx.fill(); ctx.globalAlpha = 1; K.dotRing(o.x, o.y, o.r, 0.8, 2.6, -t * 16); ring2(o.x, o.y, o.r * u, WARN, 0.5, 2);
      } else if (o.kind === 'line') {
        if (!onScreen(o.x + Math.cos(o.angle) * o.len / 2, o.y + Math.sin(o.angle) * o.len / 2, o.len)) continue;
        ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.angle);
        ctx.globalAlpha = 0.07 + 0.08 * u; ctx.fillStyle = WARN; ctx.fillRect(0, -o.w / 2, o.len, o.w);
        ctx.globalAlpha = 0.28; ctx.fillRect(0, -o.w / 2, o.len * u, o.w);
        ctx.globalAlpha = 0.85; dashOn(true); ctx.lineDashOffset = -t * 20; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.8; ctx.strokeRect(0, -o.w / 2, o.len, o.w); dashOn(false);
        ctx.restore();
      } else if (o.kind === 'cone') {
        var half = (o.arc || 0.9) / 2;
        if (!onScreen(o.x, o.y, o.len + 40)) continue;
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, o.len, o.angle - half, o.angle + half); ctx.closePath();
        ctx.globalAlpha = 0.07 + 0.08 * u; ctx.fillStyle = WARN; ctx.fill();
        ctx.globalAlpha = 0.85; dashOn(true); ctx.lineDashOffset = -t * 20; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.8; ctx.stroke(); dashOn(false);
        ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.arc(o.x, o.y, o.len * u, o.angle - half, o.angle + half); ctx.closePath(); ctx.globalAlpha = 0.26; ctx.fillStyle = WARN; ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  var BEAM = { eye: ['#C9B8EE', '#9C8CF0'], magician: ['#BFE3DC', '#7FC4B8'], lightning: ['#FFF3B0', '#F2D96B'], mirror: ['#F7F3FF', '#C7B8F0'] };
  function drawBeams(state, t) {
    var bs = state.beams, n = bs ? bs.length : 0, i, o, c, f, w, L;
    ctx.lineCap = 'round';
    for (i = 0; i < n; i++) {
      o = bs[i]; if (!o) continue;
      L = o.len; if (!onScreen(o.x + Math.cos(o.angle) * L / 2, o.y + Math.sin(o.angle) * L / 2, L)) continue;
      c = BEAM[o.kind] || BEAM.eye;
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.angle);
      if (!o.active) {                                     // báo trước: tia mảnh nhấp nháy (khoá hướng ở cuối) + khung chấm
        f = o.warn > 0 ? clamp01(o.t / o.warn) : 1;
        ctx.globalAlpha = 0.25 + 0.5 * f * (Math.sin(t * (14 + 30 * f)) > -0.3 ? 1 : 0.4); ctx.strokeStyle = c[1]; ctx.lineWidth = 2 + 2 * f; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(L, 0); ctx.stroke();
        ctx.globalAlpha = 0.5; dashOn(true); ctx.strokeStyle = P.ink; ctx.lineWidth = 1.4; ctx.strokeRect(0, -o.w / 2, L, o.w); dashOn(false);
      } else {                                             // đang bắn: dải sáng viền mực + lõi trắng, mờ ở cuối
        f = o.life > 0 ? clamp01(1 - (o.t - o.warn) / o.life) : 1; w = o.w * (0.85 + 0.15 * Math.sin(t * 50));
        ctx.globalAlpha = 0.45 * f + 0.2; ctx.fillStyle = c[0]; ctx.fillRect(0, -w * 0.75, L, w * 1.5);
        ctx.globalAlpha = Math.min(1, f * 1.4); ctx.strokeStyle = P.ink; ctx.lineWidth = 2.4; ctx.strokeRect(0, -w / 2, L, w); ctx.fillStyle = c[1]; ctx.fillRect(0, -w / 2, L, w); ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, -w * 0.18, L, w * 0.36);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  var BLAST = { ring: '#E8605F', bomb: '#4A4560', meteor: '#8EC9F0', bottle: '#9C8CF0', bigSword: '#B8C7E0', bulletRain: '#D7B4F3', wormPop: '#C9A98A', blast: '#E8605F' };
  function drawBlasts(state, t) {
    var bs = state.blasts, n = bs ? bs.length : 0, i, o, c, u, f, y;
    for (i = 0; i < n; i++) {
      o = bs[i]; if (!o || !onScreen(o.x, o.y, o.r + 40)) continue;
      c = BLAST[o.kind] || BLAST.blast;
      if (!o.done) {                                        // báo trước: vòng đích + đĩa đỏ nở dần + vật rơi từ trên cao
        u = o.warn > 0 ? clamp01(o.t / o.warn) : 1;
        ctx.globalAlpha = 0.07 + 0.13 * u; ctx.fillStyle = WARN; circle(o.x, o.y, o.r); ctx.fill(); ctx.globalAlpha = 1;
        K.dotRing(o.x, o.y, o.r, 0.85, 2.6, -t * 16); ring2(o.x, o.y, o.r * u, WARN, 0.5, 2);
        y = o.y - (1 - u * u) * 520;
        if (o.kind === 'meteor') { ctx.fillStyle = c; ink(P.outline * 1.5); ctx.beginPath(); starPath(o.x, y, Math.max(14, o.r * 0.35)); ctx.fill(); ctx.stroke(); }
        else if (o.kind === 'bigSword') { var sl = Math.max(110, o.r * 1.1); ctx.save(); ctx.translate(o.x, y - sl * 0.2); ctx.fillStyle = '#E8EEF8'; ink(P.outline * 1.5); ctx.beginPath(); ctx.moveTo(0, sl * 0.55); ctx.lineTo(-sl * 0.09, -sl * 0.25); ctx.lineTo(sl * 0.09, -sl * 0.25); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.strokeStyle = P.ink; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(-sl * 0.22, -sl * 0.25); ctx.lineTo(sl * 0.22, -sl * 0.25); ctx.moveTo(0, -sl * 0.25); ctx.lineTo(0, -sl * 0.55); ctx.stroke(); ctx.strokeStyle = '#E07A7A'; ctx.lineWidth = 3.4; ctx.stroke(); ctx.restore(); }
        else if (o.kind === 'bomb') { ctx.fillStyle = c; ink(P.outline * 1.4); circle(o.x, y, 11); ctx.fill(); ctx.stroke(); ctx.strokeStyle = '#F6DD8A'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(o.x, y - 11); ctx.lineTo(o.x + 3, y - 17); ctx.stroke(); }
        else if (o.kind === 'bulletRain') { ctx.strokeStyle = P.ink; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(o.x, y - 26); ctx.lineTo(o.x, y); ctx.stroke(); ctx.strokeStyle = c; ctx.lineWidth = 2.6; ctx.stroke(); }
        else if (o.kind === 'bottle') { ctx.fillStyle = c; ink(P.outline * 1.3); ctx.beginPath(); K.rrect(o.x - 6, y - 12, 12, 18, 4); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#E8D5FA'; ctx.beginPath(); ctx.rect(o.x - 3, y - 18, 6, 7); ctx.fill(); ctx.stroke(); }
      } else {                                               // vừa nổ: đĩa màu hệ mờ nhanh + vòng nở
        f = clamp01(1 - (o.t - o.warn) / 0.3);
        ctx.globalAlpha = 0.5 * f; ctx.fillStyle = c; circle(o.x, o.y, o.r * (1.05 - 0.1 * f)); ctx.fill(); ctx.globalAlpha = 1; ring2(o.x, o.y, o.r * (1.25 - 0.25 * f), c, f, 3);
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawGuns(state, alpha, t) {                       // súng Prism Weaver: khối súng + tia ngắm mảnh → khoá dày trước khi bắn 1 lần
    var gs = state.guns, n = gs ? gs.length : 0, i, o, locked, f, L = 1500;
    for (i = 0; i < n; i++) {
      o = gs[i]; if (!o || !onScreen(o.x, o.y, 80)) continue;
      locked = !o.fired && o.t >= o.fireAt - o.lock; f = o.lock > 0 ? clamp01((o.t - (o.fireAt - o.lock)) / o.lock) : 1;
      if (!o.fired) {
        ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.angle); ctx.lineCap = 'round';
        ctx.globalAlpha = locked ? 0.9 : 0.4; ctx.strokeStyle = locked ? WARN : '#F5B8D0'; ctx.lineWidth = locked ? 2.4 + 2 * f : 1.4;
        if (locked && Math.sin(t * 40) > 0) ctx.lineWidth += 1.5; ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(L, 0); ctx.stroke(); ctx.restore();
      }
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.angle); ctx.globalAlpha = o.fired ? 0.5 : 1; ctx.lineJoin = 'round';
      ctx.fillStyle = '#7A7490'; ink(P.outline * 1.5); ctx.beginPath(); K.rrect(-14, -11, 28, 22, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#4A4560'; ctx.beginPath(); K.rrect(12, -5, 20, 10, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = locked ? (Math.sin(t * 40) > 0 ? WARN : '#F4A0A0') : '#9EDCC4'; circle(-4, 0, 4); ctx.fill();
      if (o.fired && o.t - o.fireAt < 0.12) { ctx.fillStyle = '#FFF3B0'; ctx.beginPath(); starPath(38, 0, 12); ctx.fill(); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawWindPull(state, t) {                          // Storm Kite: các vệt gió cong cuốn từ người chơi về phía diều + vòng quanh người chơi
    var w = state.windPull, p = state.player;
    if (!w || !(w.max > 0)) return;
    var px = p.x, py = p.y, dx = w.x - px, dy = w.y - py, L = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / L, ny = dx / L, k, s, a, f = clamp01(Math.min(w.t / 0.3, (w.max - w.t) / 0.3 + 0.2));
    ctx.lineCap = 'round'; ctx.strokeStyle = '#B9BDF5';
    for (k = 0; k < 5; k++) {
      s = frac(t * 0.9 + k * 0.2); a = (k - 2) * 26;
      var x0 = px + dx * s * 0.8 + nx * a * Math.sin(s * PI), y0 = py + dy * s * 0.8 + ny * a * Math.sin(s * PI);
      ctx.globalAlpha = f * Math.sin(s * PI) * 0.9; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + dx / L * 40, y0 + dy / L * 40); ctx.stroke();
    }
    ring2(px, py, 40 + 6 * Math.sin(t * 8), '#B9BDF5', 0.5 * f, 2.4);
    ctx.globalAlpha = 1;
  }

  // ---------------- đạn quái ----------------
  var ENEMY_SHOT = {                                      // kind đạn quái → [màu, kiểu]
    spit: ['#B6E36B', 'blob'], acid: ['#B6E36B', 'blob'], wave: ['#F5B8D0', 'arc'], sonic: ['#F5B8D0', 'arc'], soundwave: ['#F5B8D0', 'arc'], swordWave: ['#B8C7E0', 'arc'], matrix: ['#E58FB8', 'dot'], gunShot: ['#F6DD8A', 'dot'], bullet: ['#F2A66B', 'dot'], mirror: ['#CFE9F7', 'shard'], shard: ['#CFE9F7', 'shard'],
    prism: ['#D7B4F3', 'dot'], rock: ['#B8A89A', 'rock'], bomb: ['#4A4560', 'bomb'], star: ['#F6DD8A', 'star'], sword: ['#B8C7E0', 'arc']
  };
  function drawEnemyShots(state, alpha, t) {
    var ss = state.enemyShots, n = ss ? ss.length : 0, i, o, x, y, d, r, a, c, k, aa, rr;
    for (i = 0; i < n; i++) {
      o = ss[i]; if (!o) continue;
      x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y'); r = o.r || 6;
      if (!onScreen(x, y, 40)) continue;
      d = ENEMY_SHOT[o.kind] || ['#E98F9B', 'dot']; a = Math.atan2(o.vy || 0, o.vx || 1); c = d[0];
      ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.fillStyle = c; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.3;
      if (d[1] === 'arc') {                               // cung sóng: bán kính theo r, độ mở theo arcDeg, mũi cung tại vị trí đạn
        var AR = Math.max(r * 2.2, 34), half = (o.arcDeg > 0 ? o.arcDeg : 50) * PI / 360, lw = Math.max(5, r * 0.45);
        ctx.beginPath(); ctx.arc(x - Math.cos(a) * AR, y - Math.sin(a) * AR, AR, a - half, a + half); ctx.strokeStyle = P.ink; ctx.lineWidth = lw + 3; ctx.stroke(); ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.stroke(); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = Math.max(1.4, lw * 0.25); ctx.stroke();
      }
      else if (d[1] === 'shard') { ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 2, y + Math.sin(a) * r * 2); ctx.lineTo(x - Math.sin(a) * r * 0.8, y + Math.cos(a) * r * 0.8); ctx.lineTo(x - Math.cos(a) * r * 1.2, y - Math.sin(a) * r * 1.2); ctx.lineTo(x + Math.sin(a) * r * 0.8, y - Math.cos(a) * r * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else if (d[1] === 'star') { ctx.beginPath(); starPath(x, y, r * 1.4); ctx.fill(); ctx.stroke(); }
      else if (d[1] === 'bomb') { circle(x, y, r * 1.1); ctx.fill(); ctx.stroke(); ctx.strokeStyle = '#F6DD8A'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y - r * 1.1); ctx.lineTo(x + 3, y - r * 1.6); ctx.stroke(); }
      else if (d[1] === 'rock') { ctx.beginPath(); for (k = 0; k < 7; k++) { aa = k * TAU / 7 + t; rr = r * (k & 1 ? 0.8 : 1.15); if (k) ctx.lineTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr); else ctx.moveTo(x + Math.cos(aa) * rr, y + Math.sin(aa) * rr); } ctx.closePath(); ctx.fill(); ctx.stroke(); }
      else {                                              // blob / dot: vệt ngắn + viên tròn viền mực + điểm sáng
        ctx.globalAlpha = 0.4; circle(x - Math.cos(a) * r, y - Math.sin(a) * r, r * 0.8); ctx.fill(); ctx.globalAlpha = 1;
        circle(x, y, r * (d[1] === 'blob' ? 1.2 + 0.1 * Math.sin(t * 12 + i) : 1)); ctx.fill(); ctx.stroke(); ctx.fillStyle = '#FFFFFF'; ctx.globalAlpha = 0.6; circle(x - r * 0.3, y - r * 0.3, r * 0.3); ctx.fill(); ctx.globalAlpha = 1;
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- bóng Đồng hồ cát: bóng người chơi mờ mỗi 1s (7 bóng), bóng cũ nhất = điểm quay về ----------------
  function drawShadows(state, alpha, t) {
    var sh = state.shadows, n = sh ? sh.length : 0, i, o, p = state.player, hh = p.size / 2, tp = pal('time'), oldest = -1, mx = -1;
    for (i = 0; i < n; i++) if (sh[i] && sh[i].age > mx) { mx = sh[i].age; oldest = i; }
    for (i = 0; i < n; i++) {
      o = sh[i]; if (!o || !onScreen(o.x, o.y, 40)) continue;
      ctx.globalAlpha = 0.18 + 0.3 * (1 - clamp01(o.age / 7.5)); ctx.fillStyle = tp.main; ctx.strokeStyle = P.ink; ctx.lineWidth = 1.5; ctx.lineJoin = 'round';
      ctx.beginPath(); K.rrect(o.x - hh, o.y - hh, p.size, p.size, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = P.ink; circle(o.x + hh * 0.4, o.y - hh * 0.36, 2.2); ctx.fill(); circle(o.x + hh * 0.4, o.y + hh * 0.36, 2.2); ctx.fill();
      if (i === oldest) { ring2(o.x, o.y, p.size * (0.9 + 0.12 * Math.sin(t * 6)), P.timeAccent, 0.9, 2.4); K.dotRing(o.x, o.y, p.size * 1.5, 0.6, 2, -t * 12); }
    }
    ctx.globalAlpha = 1;
  }

  // ---------------- Slime ----------------
  var SLIME_ZONES = ['slimePools', 'slimeGoo', 'slimePuddles'];                  // mảng vùng nhầy {x,y,r,life,maxLife}
  var SLIME_UNITS = ['slimeMinions', 'slimes'];                                  // slime con {x,y,prevX,prevY,r,hop}
  function blob(x, y, r, t, k, a) {
    var s = 1 + 0.08 * Math.sin(t * 9 + k);
    ctx.globalAlpha = a === undefined ? 1 : a; ctx.fillStyle = SLIME; ink(P.outline * 1.4);
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.12, r * s, r * 0.88 / s, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#C9F4E4'; ctx.beginPath(); ctx.ellipse(x - r * 0.3, y - r * 0.2, r * 0.25, r * 0.15, -0.5, 0, TAU); ctx.fill();
    ctx.fillStyle = P.ink; circle(x - r * 0.28, y + r * 0.05, Math.max(1.4, r * 0.1)); ctx.fill(); circle(x + r * 0.28, y + r * 0.05, Math.max(1.4, r * 0.1)); ctx.fill();
    ctx.globalAlpha = 1;
  }
  function drawSlime(state, alpha, t) {
    var zi, list, n, i, o, f, k, s, px, py, x, y, ui;
    for (zi = 0; zi < SLIME_ZONES.length; zi++) {
      list = state[SLIME_ZONES[zi]]; n = list ? list.length : 0;
      for (i = 0; i < n; i++) {
        o = list[i]; if (!o || !onScreen(o.x, o.y, o.r + 20)) continue;
        f = o.maxLife > 0 ? clamp01(Math.min(o.life / 0.5, (o.maxLife - o.life) / 0.25 + 0.3)) : 1;
        ctx.globalAlpha = 0.28 * f; ctx.fillStyle = SLIME; circle(o.x, o.y, o.r); ctx.fill(); ctx.globalAlpha = 1;
        ring2(o.x, o.y, o.r, '#5FC9A8', 0.7 * f, 2.2);
        for (k = 0; k < 5; k++) { s = frac(t * 0.5 + k * 0.31 + i * 0.1); px = o.x + (frac(k * 0.618 + i * 0.3) * 2 - 1) * o.r * 0.7; py = o.y + (frac(k * 0.37) * 2 - 1) * o.r * 0.4 - s * 12; ctx.globalAlpha = 0.8 * f * (1 - s); ctx.fillStyle = '#C9F4E4'; ctx.strokeStyle = P.ink; ctx.lineWidth = 1; circle(px, py, 2 + 4 * s); ctx.fill(); ctx.stroke(); }
      }
    }
    ctx.globalAlpha = 1;
    for (ui = 0; ui < SLIME_UNITS.length; ui++) {
      list = state[SLIME_UNITS[ui]]; n = list ? list.length : 0;
      for (i = 0; i < n; i++) { o = list[i]; if (!o) continue; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y'); if (onScreen(x, y, 40)) blob(x, y - (o.hop > 0 ? Math.sin(clamp01(o.hop) * PI) * 16 : 0), o.r || 12, t, i); }
    }
  }

  // ---------------- Không gian (không dùng chung state với Hỗn loạn) ----------------
  var polyBuf = [];
  function polyByAngle(orbs, out) {                       // sắp xếp theo góc quanh trọng tâm → đa giác không tự cắt
    var n = orbs.length, cx = 0, cy = 0, i, j, o, ao;
    for (i = 0; i < n; i++) { cx += orbs[i].x; cy += orbs[i].y; } cx /= n; cy /= n;
    for (i = 0; i < n; i++) out[i] = orbs[i];
    for (i = 1; i < n; i++) { o = out[i]; ao = Math.atan2(o.y - cy, o.x - cx); j = i - 1; while (j >= 0 && Math.atan2(out[j].y - cy, out[j].x - cx) > ao) { out[j + 1] = out[j]; j--; } out[j + 1] = o; }
    return n;
  }
  function drawSpace(state, alpha, t) {
    var orbs = state.spaceOrbs, n = orbs ? orbs.length : 0, i, o, x, y, f, k, zs, d, tl, bx, c;
    if (n >= 3) {                                           // vùng đa giác nối các cầu neo (≥ 3 cầu)
      polyByAngle(orbs, polyBuf);
      ctx.beginPath(); ctx.moveTo(polyBuf[0].x, polyBuf[0].y); for (i = 1; i < n; i++) ctx.lineTo(polyBuf[i].x, polyBuf[i].y); ctx.closePath();
      ctx.globalAlpha = 0.16 + 0.04 * Math.sin(t * 4); ctx.fillStyle = SPACE; ctx.fill();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = P.ink; ctx.lineWidth = 4.4; ctx.lineJoin = 'round'; ctx.stroke(); ctx.strokeStyle = '#B9BDF5'; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
    } else if (n === 2) { ctx.beginPath(); ctx.moveTo(orbs[0].x, orbs[0].y); ctx.lineTo(orbs[1].x, orbs[1].y); ctx.strokeStyle = '#B9BDF5'; ctx.lineWidth = 2; dashOn(true); ctx.stroke(); dashOn(false); }
    zs = state.spaceZones; n = zs ? zs.length : 0;           // tam giác chồng của Q: zones có pts[] hoặc 3 điểm (ax,ay,bx,by,cx,cy)
    for (i = 0; i < n; i++) {
      o = zs[i]; if (!o) continue; f = o.life > 0 && o.maxLife > 0 ? clamp01(o.life / 0.4) : 1;
      ctx.beginPath();
      if (o.pts && o.pts.length > 2) { ctx.moveTo(o.pts[0].x, o.pts[0].y); for (k = 1; k < o.pts.length; k++) ctx.lineTo(o.pts[k].x, o.pts[k].y); }
      else if (o.ax !== undefined) { ctx.moveTo(o.ax, o.ay); ctx.lineTo(o.bx, o.by); ctx.lineTo(o.cx, o.cy); }
      else continue;
      ctx.closePath(); ctx.globalAlpha = 0.22 * f; ctx.fillStyle = SPACE; ctx.fill(); ctx.globalAlpha = 0.8 * f; ctx.strokeStyle = '#B9BDF5'; ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    orbs = state.spaceBlocks; n = orbs ? orbs.length : 0;   // v24 Q: khối vuông xuyên (lớn) và 2 khối tách (nhỏ), xoay theo hướng bay
    for (i = 0; i < n; i++) {
      o = orbs[i]; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y'); d = o.half; if (!onScreen(x, y, d * 2 + 30)) continue;
      ctx.save(); ctx.translate(x, y); ctx.rotate(o.ang);
      for (k = 1; k <= 3; k++) { ctx.globalAlpha = 0.18 / k; ctx.fillStyle = SPACE; ctx.fillRect(-d - k * d * 0.7, -d * (1 - k * 0.15), d * 2, d * 2 * (1 - k * 0.15)); }
      ctx.rotate(t * (o.big ? 2 : 5));
      ctx.globalAlpha = 0.55; ctx.fillStyle = '#2E2A55'; ctx.fillRect(-d, -d, d * 2, d * 2);
      ctx.globalAlpha = 1; ctx.strokeStyle = P.ink; ctx.lineWidth = o.big ? 4.4 : 3.2; ctx.strokeRect(-d, -d, d * 2, d * 2);
      ctx.strokeStyle = '#B9BDF5'; ctx.lineWidth = 2; ctx.strokeRect(-d * 0.62, -d * 0.62, d * 1.24, d * 1.24);
      ctx.fillStyle = STAR; ctx.beginPath(); star4(0, 0, (o.big ? 9 : 5) + 2 * Math.sin(t * 14 + i)); ctx.fill();
      ctx.restore();
    }
    orbs = state.spaceOrbs; n = orbs ? orbs.length : 0;
    for (i = 0; i < n; i++) {                               // cầu không gian: lõi tối + sao trắng, vòng quỹ đạo; sắp hết hạn nhấp nháy
      o = orbs[i]; x = lp(o, alpha, 'x'); y = lp(o, alpha, 'y'); if (!onScreen(x, y, 40)) continue;
      f = o.life > 0 && o.life < 2 ? (Math.sin(t * 20) > 0 ? 1 : 0.4) : 1;
      ctx.globalAlpha = f; ctx.fillStyle = '#2E2A55'; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.5; circle(x, y, 11); ctx.fill(); ctx.stroke();
      ctx.fillStyle = STAR; ctx.beginPath(); star4(x - 3, y - 3, 4); ctx.fill(); ctx.beginPath(); star4(x + 4, y + 3, 2.4); ctx.fill();
      ctx.strokeStyle = SPACE; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.ellipse(x, y, 16, 6, t * 2 + i, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1;
    }
    tl = state.spaceTiles; n = tl ? tl.length : 0;           // ô không gian: hình vuông phát sáng 1s
    for (i = 0; i < n; i++) {
      o = tl[i]; if (!o || !onScreen(o.x, o.y, o.size)) continue; f = o.life > 0 ? clamp01(Math.min(o.t / 0.12, (o.life - o.t) / 0.3)) : 1; d = o.size / 2;
      ctx.globalAlpha = 0.28 * f; ctx.fillStyle = SPACE; ctx.fillRect(o.x - d, o.y - d, o.size, o.size); ctx.globalAlpha = f; ctx.strokeStyle = P.ink; ctx.lineWidth = 3.4; ctx.strokeRect(o.x - d, o.y - d, o.size, o.size);
      ctx.strokeStyle = '#B9BDF5'; ctx.lineWidth = 1.8; ctx.strokeRect(o.x - d, o.y - d, o.size, o.size); ctx.fillStyle = STAR; ctx.beginPath(); star4(o.x, o.y, 6 + 3 * Math.sin(t * 12 + i)); ctx.fill(); ctx.globalAlpha = 1;
    }
    bx = state.spaceBox;                                     // hộp không gian khổng lồ: nền sao + đường chém + nổ
    if (bx && onScreen(bx.x, bx.y, (bx.size || 560))) {
      d = (bx.size || 560) / 2; f = bx.t !== undefined && bx.dur ? clamp01(bx.t / bx.dur) : 0;
      ctx.globalAlpha = 0.2; ctx.fillStyle = '#2E2A55'; ctx.fillRect(bx.x - d, bx.y - d, d * 2, d * 2); ctx.globalAlpha = 1;
      ctx.lineJoin = 'round'; ctx.strokeStyle = P.ink; ctx.lineWidth = 7; ctx.strokeRect(bx.x - d, bx.y - d, d * 2, d * 2); ctx.strokeStyle = SPACE; ctx.lineWidth = 3.4; ctx.strokeRect(bx.x - d, bx.y - d, d * 2, d * 2);
      ctx.fillStyle = STAR; ctx.beginPath(); for (k = 0; k < 26; k++) star4(bx.x + (frac(k * 0.618 + 0.1) * 2 - 1) * d * 0.9, bx.y + (frac(k * 0.371 + 0.3) * 2 - 1) * d * 0.9, 1.6 + frac(k * 0.77 + t * 0.3) * 2.2); ctx.fill();
      if (bx.cuts) { ctx.lineCap = 'round'; for (k = 0; k < bx.cuts.length; k++) { c = bx.cuts[k]; if (!c) continue; ctx.globalAlpha = c.life > 0 ? clamp01(c.life / 0.3) : 1; ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x2, c.y2); ctx.strokeStyle = P.ink; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2.4; ctx.stroke(); } ctx.globalAlpha = 1; }
      if (f > 0.9) { ctx.globalAlpha = (f - 0.9) * 8; ctx.fillStyle = '#FFFFFF'; ctx.fillRect(bx.x - d, bx.y - d, d * 2, d * 2); ctx.globalAlpha = 1; }
    }
    ctx.globalAlpha = 1;
  }

  function drawGround(state, alpha, t) {
    ctx = K.ctx;
    drawHazards(state, t);
    drawTelegraphs(state, t);
    drawShadows(state, alpha, t);
    drawSpace(state, alpha, t);
  }
  function drawMid(state, alpha, t) {
    ctx = K.ctx;
    drawGuns(state, alpha, t);
    drawBeams(state, t);
    drawBlasts(state, t);
    drawEnemyShots(state, alpha, t);
    drawWindPull(state, t);
  }
  function drawTop() { ctx = K.ctx; }

  // ---------------- đạn vũ khí: súng nhầy (viên nhầy), đũa cắt không gian (cầu sao) ----------------
  function drawBullets(state, alpha, wp) {
    var isS = wp === P.pal.slime, isR = wp === P.pal.space;
    if (!(isS || isR)) return false;
    var bs = state.bullets, n = bs.length, i, b, x, y, r, a, t = state.time;
    ctx = K.ctx;
    for (i = 0; i < n; i++) {
      b = bs[i];
      if (b.kind === 'leaf' || b.style === 'feather') continue;
      x = b.prevX + (b.x - b.prevX) * alpha; y = b.prevY + (b.y - b.prevY) * alpha;
      if (!onScreen(x, y, 60)) continue;
      r = b.r || 6; a = Math.atan2(b.vy, b.vx);
      if (isS) blob(x, y, r * 1.5, t, i);
      else { ctx.fillStyle = '#2E2A55'; ctx.strokeStyle = P.ink; ctx.lineWidth = P.outline * 1.4; circle(x, y, r * 1.4); ctx.fill(); ctx.stroke(); ctx.strokeStyle = SPACE; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.ellipse(x, y, r * 2.1, r * 0.8, a, 0, TAU); ctx.stroke(); ctx.fillStyle = STAR; ctx.beginPath(); star4(x - 1, y - 1, r * 0.7); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    return true;
  }
  function owns() { return false; }

  // ---------------- sự kiện: nổ cho các kind mới ----------------
  var KIND_FX = { spaceBurst: SPACE, spaceBox: SPACE, spaceTile: SPACE, space: SPACE, bomberBoom: '#F28B5B', bomb: '#F28B5B', toxic: '#9ED94E', bossLaser: '#9C8CF0' };
  function bind() {
    var E = Game.Events;
    if (!E) return;
    offs.forEach(function (off) { off(); });
    offs.length = 0;
    offs.push(E.on('skillExplosion', function (e) {
      if (!e) return;
      var col = KIND_FX[e.kind]; if (!col) return;
      var r = e.radius || 80;
      K.addFx(5, e.x, e.y, 0, 0, 0.5, r, col); K.addFx(2, e.x, e.y, 0, 0, 0.6, r * 1.12, P.ink);
      if (col === SPACE) K.addFx(3, e.x, e.y, 0, 0, 0.2, r * 0.35, STAR);
      K.burst(e.x, e.y, col, 18, 260, r * 0.35, P.ink);
    }));
  }

  function init(kit) {
    K = kit; ctx = K.ctx; P = K.P; CFG = K.CFG;
    bind();
  }

  Game.RenderElements7 = { init: init, drawGround: drawGround, drawMid: drawMid, drawTop: drawTop, drawBullets: drawBullets, look: look, owns: owns };
})(window.Game);
