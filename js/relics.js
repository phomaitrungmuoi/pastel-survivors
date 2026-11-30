window.Game = window.Game || {};

// relics.js — Relic (SPEC §27.3): mua 1 lần dùng vĩnh viễn, mang tối đa 2. Dữ liệu + hàm tính; Core đọc opts.relics.
(function (Game) {
  'use strict';

  var ELEMENTS = ['fire','water','leaf','wind','lightning','earth','sound','ice','plasma','crystal','gravity','light','dark','phoenix','dragon','angel',
    'time','acid','chaos','illusion','demon','sword','tech','slime','space','soul','aurora','lava','nature','cosmos'];
  var BOSSES = { tomato: 'Cà chua', magician: 'Ảo thuật gia', witch: 'Phù thủy', lastWarrior: 'Chiến binh cuối', prismWeaver: 'Thợ dệt lăng kính',
    twinXP: 'Song sinh XP', mirrorQueen: 'Nữ hoàng gương', stormKite: 'Diều bão' };

  // fx: khoá chỉ số cộng/nhân, Core cộng dồn theo effects(). act: {cd, uses, ...} cho relic bấm 1/2.
  var OTHER = [
    { id: 'reserve',   name: 'Bình dự phòng',   price: 2000, desc: '+10% duy trì chiêu thức',                  fx: { durMul: 1.1 } },
    { id: 'shipper',   name: 'Giày shipper',    price: 1500, desc: '+20% tốc độ di chuyển',                   fx: { speedMul: 1.2 } },
    { id: 'creeper',   name: 'Áo creeper',      price: 1500, desc: '−30% sát thương từ zombie nổ',            fx: { bomberDmgTaken: 0.7 } },
    { id: 'vest',      name: 'Áo chống đạn',    price: 2000, desc: '−20% sát thương đạn tầm xa của zombie',   fx: { rangedDmgTaken: 0.8 } },
    { id: 'scope',     name: 'Kính ngắm',       price: 2500, desc: '+12% sát thương lên boss',                fx: { bossDmgMul: 1.12 } },
    { id: 'magnet',    name: 'Nam châm',        price: 1000, desc: '+25% phạm vi thu vật phẩm',               fx: { pickupMul: 1.25 } },
    { id: 'tailor',    name: 'Đo ni đóng giày', price: 3000, desc: 'Đầu ván: 1 kỹ năng ô F + 3 lần đổi thẻ',  fx: { startF: 1, rerolls: 3 } },
    { id: 'vip',       name: 'Thuốc siêu cấp',  price: 5000, desc: 'Thêm ô R phụ, bấm 4 lần/ván, cách 80s',   fx: {}, act: { uses: 4, cd: 80, kind: 'ultAlt' } },
    { id: 'shield',    name: 'Khiên cấp tốc',   price: 3000, desc: 'Miễn thương 2s (không dùng được skill), hồi 60s', fx: {}, act: { uses: 99, cd: 60, kind: 'shield' } },
    { id: 'hellfire',  name: 'Lửa địa ngục',    price: 3500, desc: 'Chiêu gây sát thương theo thời gian +15% & +1s', fx: { dotMul: 1.15, dotAdd: 1 } },
    { id: 'angels',    name: 'Đàn thiên thần',  price: 5000, desc: '1 lần/ván hồi sinh tại chỗ, +5% dmg cả ván', fx: { revive: 1 } },
    { id: 'aura',      name: 'Aura bá khí',     price: 3000, desc: '+15% sát thương chiêu & đòn dạng vận; gồng bớt chậm còn 25%', fx: { yunDmgMul: 1.15, chargeSlow: 0.25 } },
    { id: 'jobapp',    name: 'Job application', price: 3000, desc: '+15% sát thương chiêu đạn đạo & ném',     fx: { shotDmgMul: 1.15 } },
    { id: 'joy',       name: 'Giáp vui sướng',  price: 3000, desc: '+20% máu tối đa',                         fx: { hpMul: 1.2 } },
    { id: 'smartwatch',name: 'Đồng hồ thông minh', price: 4000, desc: 'Gọi 3 hòm tiếp tế, tối đa 3 lần/ván',  fx: {}, act: { uses: 3, cd: 0, kind: 'crates' } },
    { id: 'book',      name: 'Sách',            price: 3500, desc: 'Mỗi wave +1 máu tối đa / 1% dmg / 1% tốc chạy', fx: { perWave: 1 } },
    { id: 'coffee',    name: 'Cafe',            price: 4000, desc: 'Giảm 1/2 hồi R nhưng chậm 10%, −10% dmg trong 30s; 5 lần/ván', fx: {}, act: { uses: 5, cd: 30, kind: 'coffee' } },
    { id: 'poker',     name: 'Xu poker',        price: 4500, desc: '+1 lần dùng cho relic còn lại',           fx: { extraUse: 1 } },
    { id: 'gauntlet',  name: 'Găng hiệp sĩ',    price: 4000, desc: '+1 xuyên và +1 đạn cho vũ khí',           fx: { pierce: 1, shots: 1 } },
    { id: 'helmet',    name: 'Mũ cối',          price: 2500, desc: '−12% sát thương nhận từ boss',            fx: { bossDmgTaken: 0.88 } },
    { id: 'herb',      name: 'Cây rau má',      price: 4000, desc: 'Hồi 2.5% máu/giây trong 10s, 4 lần/ván',  fx: {}, act: { uses: 4, cd: 10, kind: 'herb' } },
    { id: 'leech',     name: 'Hút máu',         price: 3000, desc: '3% khi kết liễu zombie hồi 1 máu',        fx: { leech: 0.03 } }
  ];

  var LIST = [];
  ELEMENTS.forEach(function (e) {
    LIST.push({ id: 'el_' + e, name: 'Relic ' + ((Game.CONFIG && Game.CONFIG.elements && Game.CONFIG.elements[e] && Game.CONFIG.elements[e].name) || e), price: 2500, element: e, desc: '+20% sát thương chiêu & vũ khí của hệ này', fx: { elementDmg: { id: e, mul: 1.2 } } });
  });
  Object.keys(BOSSES).forEach(function (b) {
    LIST.push({ id: 'crown_' + b, name: 'Vương miện ' + BOSSES[b], price: 0, boss: b, notForSale: true, desc: '+2% vàng cuối ván', fx: { goldMul: 1.02 } });
  });
  OTHER.forEach(function (r) { LIST.push(r); });
  LIST.forEach(function (r) { r.stones = Math.floor(r.price / 1000); });

  function byId(id) { for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i]; return null; }

  /** Gộp hiệu ứng của các relic đang mang (mảng id). Aura + Job application cùng lúc: vô hiệu cả hai và phạt. */
  function effects(ids) {
    var fx = { goldMul: 1, elementDmg: {}, speedMul: 1, dmgMul: 1 };
    var equipped = (ids || []).filter(Boolean);
    var conflict = equipped.indexOf('aura') >= 0 && equipped.indexOf('jobapp') >= 0;
    if (conflict) { fx.speedMul = 0.8; fx.dmgMul = 0.7; fx.conflict = true; }
    equipped.forEach(function (id) {
      if (conflict && (id === 'aura' || id === 'jobapp')) return;
      var r = byId(id); if (!r) return;
      Object.keys(r.fx).forEach(function (k) {
        var v = r.fx[k];
        if (k === 'elementDmg') fx.elementDmg[v.id] = (fx.elementDmg[v.id] || 1) * v.mul;
        else if (/Mul$|Taken$/.test(k)) fx[k] = (fx[k] === undefined ? 1 : fx[k]) * v;
        else fx[k] = (fx[k] || 0) + v;
      });
    });
    return fx;
  }

  /** Có thể mang relic này vào ô slot (0/1) không: không trùng, đã sở hữu. */
  function canEquip(owned, equipped, id, slot) {
    if (owned.indexOf(id) < 0) return false;
    var other = equipped[1 - slot];
    return other !== id;
  }

  Game.Relics = { LIST: LIST, byId: byId, effects: effects, canEquip: canEquip, ELEMENTS: ELEMENTS, BOSSES: BOSSES };
})(window.Game);
