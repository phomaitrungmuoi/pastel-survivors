/* render-accessories.js — Model B: 10 phụ kiện trang trí (SPEC §24.3): Game.RenderAccessories = { draw, preview }.
 * draw(ctx, player, x, y, size, aimAngle): vẽ lên người chơi đã có thân (render.js gọi ngay sau thân). player.accessories = { head, face } (id hoặc null).
 *   Mũ/đồ đầu vẽ thẳng đứng trên đỉnh thân; đồ mặt xoay theo aimAngle (mắt nằm phía hướng ngắm: ±0.36h dọc ngang, 0.4h ra trước).
 * preview(ctx2d, id): vẽ người chơi nhỏ đeo món id (canvas 112×88) cho thẻ Shop. Chỉ dùng path/flat pastel, viền mực; không phụ thuộc RenderKit. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';

  var TAU = Math.PI * 2;
  var INK = '#3E3A55';

  function ink() { var c = Game.CONFIG && Game.CONFIG.colors; return (c && c.ink) || INK; }
  function outline(c, w) { c.strokeStyle = ink(); c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round'; }
  function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, TAU); }

  // ---------- đồ đầu (gốc toạ độ = tâm thân, y âm = lên trên; h = nửa cạnh) ----------
  var HEAD = {
    bow: function (c, h) {                       // nơ hồng cài ở góc trên-trái
      var x = -h * 0.55, y = -h - 1;
      c.fillStyle = '#F4A8C0'; outline(c, 1.5);
      c.beginPath(); c.moveTo(x, y); c.lineTo(x - h * 0.5, y - h * 0.38); c.lineTo(x - h * 0.5, y + h * 0.3); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + h * 0.5, y - h * 0.38); c.lineTo(x + h * 0.5, y + h * 0.3); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#F78FB0'; circ(c, x, y, h * 0.2); c.fill(); c.stroke();
    },
    flower: function (c, h) {                    // hoa cài: 5 cánh trắng + nhuỵ vàng
      var x = h * 0.5, y = -h - 1, k, a;
      c.fillStyle = '#FFFFFF'; outline(c, 1.3);
      for (k = 0; k < 5; k++) { a = -Math.PI / 2 + k * TAU / 5; circ(c, x + Math.cos(a) * h * 0.3, y + Math.sin(a) * h * 0.3, h * 0.24); c.fill(); c.stroke(); }
      c.fillStyle = '#F6DD8A'; circ(c, x, y, h * 0.2); c.fill(); c.stroke();
    },
    beanie: function (c, h) {                    // mũ len: nửa vòm + gấu sọc + bông
      c.fillStyle = '#A9D4F0'; outline(c, 1.6);
      c.beginPath(); c.moveTo(-h * 1.02, -h * 0.72); c.quadraticCurveTo(-h * 1.0, -h * 1.75, 0, -h * 1.7); c.quadraticCurveTo(h * 1.0, -h * 1.75, h * 1.02, -h * 0.72); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#F4B6C8'; c.beginPath(); c.rect(-h * 1.08, -h * 0.98, h * 2.16, h * 0.32); c.fill(); c.stroke();
      c.fillStyle = '#FFFFFF'; circ(c, 0, -h * 1.78, h * 0.22); c.fill(); c.stroke();
    },
    crown: function (c, h) {                     // vương miện vàng 3 mũi
      var b = -h - 1, w = h * 0.8;
      c.fillStyle = '#F6DD8A'; outline(c, 1.6);
      c.beginPath(); c.moveTo(-w, b); c.lineTo(-w * 1.05, b - h * 0.7); c.lineTo(-w * 0.45, b - h * 0.32); c.lineTo(0, b - h * 0.85); c.lineTo(w * 0.45, b - h * 0.32); c.lineTo(w * 1.05, b - h * 0.7); c.lineTo(w, b); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#F4A8C0'; circ(c, 0, b - h * 0.3, h * 0.12); c.fill(); c.stroke();
    },
    horns: function (c, h) {                     // sừng quỷ đỏ cong
      var s;
      c.fillStyle = '#E27A7A'; outline(c, 1.5);
      for (s = -1; s <= 1; s += 2) {
        c.beginPath(); c.moveTo(s * h * 0.35, -h); c.quadraticCurveTo(s * h * 0.95, -h * 1.15, s * h * 0.7, -h * 1.85); c.quadraticCurveTo(s * h * 0.45, -h * 1.3, s * h * 0.12, -h); c.closePath(); c.fill(); c.stroke();
      }
    },
    halo: function (c, h, t) {                   // hào quang vàng lơ lửng, nhấp nhô nhẹ
      var y = -h * 1.55 + Math.sin((t || 0) * 3) * 1.5;
      c.strokeStyle = ink(); c.lineWidth = h * 0.34 + 2.4; c.lineCap = 'round';
      c.beginPath(); c.ellipse(0, y, h * 0.75, h * 0.26, 0, 0, TAU); c.stroke();
      c.strokeStyle = '#F6DD8A'; c.lineWidth = h * 0.34; c.stroke();
    }
  };

  // ---------- đồ đầu mới ----------
  HEAD.bunnyEars = function (c, h, t) {                // tai thỏ: 2 tai dài, lòng tai hồng, rung nhẹ
    var s, w = Math.sin((t || 0) * 3) * 0.06;
    for (s = -1; s <= 1; s += 2) {
      c.save(); c.translate(s * h * 0.42, -h - 1); c.rotate(s * (0.18 + w));
      c.fillStyle = '#FFFFFF'; outline(c, 1.5); c.beginPath(); c.ellipse(0, -h * 0.75, h * 0.24, h * 0.8, 0, 0, TAU); c.fill(); c.stroke();
      c.fillStyle = '#F4B6C8'; c.beginPath(); c.ellipse(0, -h * 0.7, h * 0.11, h * 0.52, 0, 0, TAU); c.fill(); c.restore();
    }
  };
  HEAD.leafWreath = function (c, h) {                  // vòng lá: các lá xanh xếp dọc mép trên đầu + hoa nhỏ
    var k, x, a = -h * 1.0;
    c.fillStyle = '#A8D5A2'; outline(c, 1.2);
    for (k = 0; k < 7; k++) {
      x = -h * 0.92 + k * h * 0.307; c.save(); c.translate(x, a - 1 - (k % 2) * 2); c.rotate((k - 3) * 0.28 + (k % 2 ? 0.5 : -0.5));
      c.beginPath(); c.ellipse(0, -h * 0.2, h * 0.14, h * 0.32, 0, 0, TAU); c.fill(); c.stroke(); c.restore();
    }
    c.fillStyle = '#F4B6C8'; circ(c, -h * 0.3, a - 3, h * 0.1); c.fill(); c.stroke(); circ(c, h * 0.45, a - 3, h * 0.1); c.fill(); c.stroke();
  };

  // ---------- đồ lưng (vẽ SAU LƯNG, trước khi vẽ thân; khung xoay theo aimAngle: -x là phía sau) ----------
  var BACK = {
    catTail: function (c, h, t) {                      // đuôi mèo: cong lên, đầu đuôi tối, vẫy nhẹ
      var w = Math.sin((t || 0) * 4) * h * 0.25;
      c.beginPath(); c.moveTo(-h, h * 0.35); c.quadraticCurveTo(-h * 2.0, h * 0.5 + w, -h * 1.7, -h * 0.5 + w); outline(c, h * 0.34 + 2.4); c.stroke(); c.strokeStyle = '#F2C48D'; c.lineWidth = h * 0.34; c.stroke();
      c.strokeStyle = '#8A6A4A'; c.beginPath(); c.moveTo(-h * 1.68, -h * 0.2 + w); c.lineTo(-h * 1.7, -h * 0.5 + w); c.stroke();
    },
    foxTail: function (c, h, t) {                      // đuôi cáo: xù, cam, chóp trắng
      var w = Math.sin((t || 0) * 3) * h * 0.15;
      c.fillStyle = '#F2A66B'; outline(c, 1.6);
      c.beginPath(); c.moveTo(-h * 0.95, h * 0.1); c.quadraticCurveTo(-h * 1.9, -h * 0.9 + w, -h * 2.6, h * 0.05 + w); c.quadraticCurveTo(-h * 1.8, h * 1.1, -h * 0.95, h * 0.6); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#FFFFFF'; c.beginPath(); c.moveTo(-h * 2.05, -h * 0.5 + w); c.quadraticCurveTo(-h * 2.6, -h * 0.4 + w, -h * 2.6, h * 0.05 + w); c.quadraticCurveTo(-h * 2.2, h * 0.5, -h * 2.0, h * 0.2); c.closePath(); c.fill();
    },
    cape: function (c, h, t) {                         // áo choàng: dải đỏ tung phía sau, gợn sóng, cổ áo vàng
      var w = Math.sin((t || 0) * 5) * h * 0.18;
      c.fillStyle = '#E27A7A'; outline(c, 1.6);
      c.beginPath(); c.moveTo(-h * 0.85, -h * 0.85); c.quadraticCurveTo(-h * 1.7, -h * 1.0 + w, -h * 2.3, -h * 1.2 + w); c.lineTo(-h * 2.0, 0); c.lineTo(-h * 2.3, h * 1.2 - w); c.quadraticCurveTo(-h * 1.7, h * 1.0 - w, -h * 0.85, h * 0.85); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#F6DD8A'; c.beginPath(); c.rect(-h * 1.0, -h * 0.95, h * 0.2, h * 1.9); c.fill(); c.stroke();
    },
    angelWings: function (c, h, t) {                   // cánh thiên thần nhỏ: 3 lông xoè mỗi bên, vỗ nhẹ
      var s, k, f = Math.sin((t || 0) * 6) * 0.12;
      c.fillStyle = '#FFFFFF'; outline(c, 1.4);
      for (s = -1; s <= 1; s += 2) for (k = 0; k < 3; k++) {
        c.save(); c.translate(-h * 0.85, s * h * (0.25 + k * 0.1)); c.rotate(Math.PI + s * (0.5 + k * 0.38 + f));
        c.beginPath(); c.ellipse(h * 0.7, 0, h * (0.85 - k * 0.12), h * 0.22, 0, 0, TAU); c.fill(); c.stroke(); c.restore();
      }
    },
    batWings: function (c, h, t) {                     // cánh dơi: màng tím đậm, mép lượn 3 múi, vỗ nhanh
      var s, f = Math.sin((t || 0) * 9) * 0.18;
      c.fillStyle = '#5B4A7A'; outline(c, 1.5);
      for (s = -1; s <= 1; s += 2) {
        c.save(); c.translate(-h * 0.9, s * h * 0.3); c.rotate(s * f);
        c.beginPath(); c.moveTo(0, 0); c.lineTo(-h * 0.9, s * h * 1.5); c.quadraticCurveTo(-h * 1.1, s * h * 0.9, -h * 1.5, s * h * 1.1); c.quadraticCurveTo(-h * 1.5, s * h * 0.5, -h * 1.9, s * h * 0.5); c.quadraticCurveTo(-h * 1.5, s * h * 0.1, -h * 0.4, -s * h * 0.1); c.closePath(); c.fill(); c.stroke();
        c.restore();
      }
    }
  };

  // ---------- đồ thân (vẽ trên thân, khung xoay theo aimAngle) ----------
  var BODY = {
    scarf: function (c, h, t) {                        // khăn quàng: băng đỏ quanh cổ + đuôi khăn bay ra sau
      var w = Math.sin((t || 0) * 5) * h * 0.1;
      c.fillStyle = '#E98F6F'; outline(c, 1.5); c.beginPath(); c.rect(-h * 0.2, -h * 1.0, h * 0.5, h * 2.0); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-h * 0.2, h * 0.45); c.quadraticCurveTo(-h * 1.0, h * 0.5 + w, -h * 1.5, h * 0.2 + w); c.lineTo(-h * 1.5, h * 0.62 + w); c.quadraticCurveTo(-h * 0.9, h * 0.9, -h * 0.2, h * 0.8); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#FFFFFF'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(-h * 0.1, -h * 0.6); c.lineTo(h * 0.2, -h * 0.6); c.moveTo(-h * 0.1, 0); c.lineTo(h * 0.2, 0); c.moveTo(-h * 0.1, h * 0.6); c.lineTo(h * 0.2, h * 0.6); c.stroke();
    },
    bowtie: function (c, h) {                          // nơ cổ: 2 cánh + nút ở phía trước thân
      c.fillStyle = '#9C8CF0'; outline(c, 1.4);
      c.beginPath(); c.moveTo(h * 0.78, 0); c.lineTo(h * 0.5, -h * 0.34); c.lineTo(h * 0.5, h * 0.34); c.closePath(); c.moveTo(h * 0.78, 0); c.lineTo(h * 1.06, -h * 0.34); c.lineTo(h * 1.06, h * 0.34); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#7D6FD8'; circ(c, h * 0.78, 0, h * 0.12); c.fill(); c.stroke();
    },
    sweater: function (c, h) {                         // áo len: sọc ngang pastel phủ thân, cổ tròn
      var k;
      c.save(); c.beginPath(); if (c.roundRect) c.roundRect(-h, -h, h * 2, h * 2, 3); else c.rect(-h, -h, h * 2, h * 2); c.clip();
      for (k = 0; k < 5; k++) { c.fillStyle = k & 1 ? 'rgba(249,198,168,0.75)' : 'rgba(255,255,255,0.55)'; c.fillRect(-h + k * h * 0.4, -h, h * 0.4, h * 2); }
      c.restore();
      c.strokeStyle = ink(); c.lineWidth = 1.2; c.beginPath(); c.moveTo(-h * 0.6, -h * 0.9); c.lineTo(-h * 0.6, h * 0.9); c.stroke();
    }
  };

  function drawBack(c, p, x, y, size, aimAngle) {      // vẽ TRƯỚC thân người chơi
    var acc = p && p.accessories, f = acc && acc.back && BACK[acc.back];
    if (!f) return;
    c.save(); c.translate(x, y); c.rotate(aimAngle || 0); c.globalAlpha = 1; f(c, size / 2, (Game.state && Game.state.time) || 0); c.restore(); c.globalAlpha = 1;
  }

  // ---------- đồ mặt (đã rotate theo aimAngle: +x = phía trước, mắt ở (0.4h, ±0.36h)) ----------
  var FACE = {
    blush: function (c, h) {                     // má hồng: 2 elip phía sau mắt
      c.fillStyle = 'rgba(255,128,150,0.55)';
      c.beginPath(); c.ellipse(h * 0.12, -h * 0.66, h * 0.2, h * 0.13, 0, 0, TAU); c.ellipse(h * 0.12, h * 0.66, h * 0.2, h * 0.13, 0, 0, TAU); c.fill();
    },
    mustache: function (c, h) {                  // ria mép cong ở trước mặt
      c.fillStyle = '#5A4A4A'; outline(c, 1.1);
      c.beginPath(); c.moveTo(h * 0.62, 0); c.quadraticCurveTo(h * 0.5, -h * 0.55, h * 0.2, -h * 0.42); c.quadraticCurveTo(h * 0.4, -h * 0.2, h * 0.62, 0);
      c.quadraticCurveTo(h * 0.4, h * 0.2, h * 0.2, h * 0.42); c.quadraticCurveTo(h * 0.5, h * 0.55, h * 0.62, 0); c.closePath(); c.fill(); c.stroke();
    },
    glasses: function (c, h) {                   // kính tròn: 2 vành + cầu nối + gọng
      c.strokeStyle = ink(); c.lineWidth = 1.7; c.lineCap = 'round'; c.fillStyle = 'rgba(255,255,255,0.35)';
      circ(c, h * 0.4, -h * 0.36, h * 0.3); c.fill(); c.stroke(); circ(c, h * 0.4, h * 0.36, h * 0.3); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(h * 0.45, -h * 0.06); c.lineTo(h * 0.45, h * 0.06); c.stroke();
      c.beginPath(); c.moveTo(h * 0.1, -h * 0.36); c.lineTo(-h * 0.5, -h * 0.5); c.moveTo(h * 0.1, h * 0.36); c.lineTo(-h * 0.5, h * 0.5); c.stroke();
    },
    shades: function (c, h) {                    // kính râm: băng đen bo góc + vệt sáng
      c.fillStyle = '#34304A'; outline(c, 1.4);
      c.beginPath();
      if (c.roundRect) c.roundRect(h * 0.14, -h * 0.68, h * 0.56, h * 1.36, h * 0.16); else c.rect(h * 0.14, -h * 0.68, h * 0.56, h * 1.36);
      c.fill(); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 1.3; c.beginPath(); c.moveTo(h * 0.3, -h * 0.55); c.lineTo(h * 0.3, -h * 0.28); c.moveTo(h * 0.3, h * 0.15); c.lineTo(h * 0.3, h * 0.42); c.stroke();
    }
  };

  function draw(c, p, x, y, size, aimAngle) {
    var acc = p && p.accessories;
    if (!acc) return;
    var h = size / 2, t = (Game.state && Game.state.time) || 0, hd = acc.head && HEAD[acc.head], fc = acc.face && FACE[acc.face], bd = acc.body && BODY[acc.body];
    if (!hd && !fc && !bd) return;
    c.save();
    c.translate(x, y);
    if (bd) { c.save(); c.rotate(aimAngle || 0); bd(c, h, t); c.restore(); }
    if (hd) { c.globalAlpha = 1; hd(c, h, t); }
    if (fc) { c.rotate(aimAngle || 0); fc(c, h); }
    c.restore();
    c.globalAlpha = 1;
  }

  function preview(c, id) {                      // thẻ Shop: người chơi nhỏ (size 36) giữa khung 112×88, đeo món id
    var size = 36, h = size / 2;
    c.clearRect(0, 0, 112, 88);
    c.save(); c.translate(54, 52); c.lineJoin = 'round';
    c.fillStyle = '#9EDCC4'; c.strokeStyle = ink(); c.lineWidth = 2.2;
    c.beginPath(); c.rect(h - 4, -3.5, 12, 7); c.fill(); c.stroke();             // nòng nhỏ phía trước
    c.beginPath();
    if (c.roundRect) c.roundRect(-h, -h, size, size, 3); else c.rect(-h, -h, size, size);
    c.fill(); c.stroke();
    c.fillStyle = ink(); circ(c, h * 0.4, -h * 0.36, 2.6); c.fill(); circ(c, h * 0.4, h * 0.36, 2.6); c.fill();
    if (BACK[id]) { c.save(); BACK[id](c, h, 0); c.restore(); }
    if (HEAD[id]) HEAD[id](c, h, 0); else if (FACE[id]) FACE[id](c, h); else if (BODY[id]) BODY[id](c, h, 0);
    c.restore();
  }

  Game.RenderAccessories = { draw: draw, drawBack: drawBack, preview: preview };
})(window.Game);
