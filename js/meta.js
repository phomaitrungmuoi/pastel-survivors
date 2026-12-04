window.Game = window.Game || {};

// meta.js — tiến trình ngoài trận (SPEC §26.11): cây kỹ năng mở bằng linh thạch, tính bonus truyền vào Core.newGame(…, { meta }).
// Thuần dữ liệu + hàm tính; giao diện ở ui-meta.js, lưu trữ qua Game.Storage.getTree/saveTree.
(function (Game) {
  'use strict';

  // Mỗi nhánh là chuỗi nút theo thứ tự; nút sau chỉ mở khi nút trước đã đầy cấp.
  // kind: 'basic' (mỗi cấp 1 linh thạch, nhiều cấp) | 'special' (1 cấp, cost riêng).
  var BRANCHES = [
    { id: 'power', name: 'Sức mạnh', color: '#F4A6A6', nodes: [
      { id: 'p1', kind: 'basic', stat: 'dmg', max: 10 },
      { id: 'p2', kind: 'basic', stat: 'dmg', max: 5 },
      { id: 'pStart', kind: 'special', cost: 5, name: 'Khởi đầu', desc: 'Vào trận được chọn ngay 2 thẻ nâng cấp', effect: 'startSkill' },
      { id: 'p3', kind: 'basic', stat: 'exp', max: 5 },
      { id: 'pCrate', kind: 'special', cost: 5, name: 'Thính +1', desc: 'Mỗi đợt hòm thính rơi thêm 1 hòm', effect: 'crate' },
      { id: 'p4', kind: 'basic', stat: 'dmg', max: 5 },
      { id: 'pBoss', kind: 'special', cost: 5, name: 'Diệt boss', desc: '+8% sát thương lên boss & miniboss', effect: 'bossDmg' }
    ] },
    { id: 'survive', name: 'Sinh tồn', color: '#9EDCB0', nodes: [
      { id: 's1', kind: 'basic', stat: 'hp', max: 10 },
      { id: 's2', kind: 'basic', stat: 'hp', max: 5 },
      { id: 'sHeal', kind: 'special', cost: 5, name: 'Hồi phục', desc: 'Hồi 20% máu mỗi lần lên cấp', effect: 'healOnLevel' },
      { id: 's3', kind: 'basic', stat: 'hp', max: 5 },
      { id: 'sSpeed', kind: 'special', cost: 5, name: 'Nhanh nhẹn', desc: '+15% tốc độ chạy', effect: 'speed' },
      { id: 's4', kind: 'basic', stat: 'hp', max: 5 },
      { id: 'sReroll', kind: 'special', cost: 2, name: 'Làm mới', desc: 'Đổi bộ thẻ lên cấp 1 lần mỗi ván', effect: 'reroll' }
    ] },
    { id: 'fortune', name: 'Tài lộc', color: '#F6D98E', nodes: [
      { id: 'f1', kind: 'basic', stat: 'exp', max: 10 },
      { id: 'f2', kind: 'basic', stat: 'exp', max: 5 },
      { id: 'fExp', kind: 'special', cost: 5, name: 'Thông thái', desc: '+10% EXP nhận được', effect: 'exp10' },
      { id: 'f3', kind: 'basic', stat: 'dmg', max: 5 },
      { id: 'fLucky', kind: 'special', cost: 5, name: 'May mắn', desc: 'Mỗi đòn trúng có 3% rơi thêm 1 xu', effect: 'coinOnHit' },
      { id: 'f4', kind: 'basic', stat: 'exp', max: 5 },
      { id: 'fCoin', kind: 'special', cost: 5, name: 'Phát tài', desc: '+10% xu cuối ván', effect: 'coin20' }
    ] }
  ];

  var STAT = {
    dmg: { name: 'Sát thương', per: 2, unit: '%' },
    hp:  { name: 'Máu tối đa', per: 5, unit: '' },
    exp: { name: 'EXP', per: 1, unit: '%' }
  };

  function nodeCost(n) { return n.kind === 'basic' ? 1 : n.cost; }
  function nodeMax(n) { return n.kind === 'basic' ? n.max : 1; }

  function findNode(id) {
    for (var b = 0; b < BRANCHES.length; b++) {
      var list = BRANCHES[b].nodes;
      for (var i = 0; i < list.length; i++) if (list[i].id === id) return { branch: BRANCHES[b], index: i, node: list[i] };
    }
    return null;
  }

  function rankOf(tree, id) {
    var r = tree && tree[id];
    return typeof r === 'number' && r > 0 ? r : 0;
  }

  /** Nút mở được khi mọi nút đứng trước trong nhánh đã đầy cấp. */
  function isUnlocked(tree, id) {
    var f = findNode(id);
    if (!f) return false;
    for (var i = 0; i < f.index; i++) {
      var n = f.branch.nodes[i];
      if (rankOf(tree, n.id) < nodeMax(n)) return false;
    }
    return true;
  }

  /** Có thể nâng nút này với số linh thạch hiện có không. */
  function canBuy(tree, id, stones) {
    var f = findNode(id);
    if (!f) return false;
    return isUnlocked(tree, id) && rankOf(tree, id) < nodeMax(f.node) && stones >= nodeCost(f.node);
  }

  /** Trả { tree mới, cost } sau khi nâng 1 cấp (không đổi cây cũ); null nếu không hợp lệ. */
  function buy(tree, id, stones) {
    if (!canBuy(tree, id, stones)) return null;
    var next = {};
    for (var k in tree) if (Object.prototype.hasOwnProperty.call(tree, k)) next[k] = tree[k];
    next[id] = rankOf(tree, id) + 1;
    return { tree: next, cost: nodeCost(findNode(id).node) };
  }

  function totalCost() {
    var sum = 0;
    BRANCHES.forEach(function (b) { b.nodes.forEach(function (n) { sum += nodeCost(n) * nodeMax(n); }); });
    return sum;
  }

  /** Bonus truyền cho Core.newGame (SPEC §26.11). */
  function bonuses(tree) {
    var dmg = 0, hp = 0, exp = 0, has = {};
    BRANCHES.forEach(function (b) {
      b.nodes.forEach(function (n) {
        var r = rankOf(tree, n.id);
        if (!r) return;
        if (n.kind === 'basic') {
          if (n.stat === 'dmg') dmg += r * STAT.dmg.per;
          else if (n.stat === 'hp') hp += r * STAT.hp.per;
          else if (n.stat === 'exp') exp += r * STAT.exp.per;
        } else {
          has[n.effect] = true;
        }
      });
    });
    return {
      dmgMul: 1 + dmg / 100,
      hpBonus: hp,
      expMul: 1 + exp / 100 + (has.exp10 ? 0.1 : 0),
      coinMul: has.coin20 ? 1.1 : 1,
      healOnLevel: has.healOnLevel ? 0.2 : 0,
      coinOnHit: has.coinOnHit ? 0.03 : 0,
      speedMul: has.speed ? 1.15 : 1,
      rerolls: has.reroll ? 1 : 0,
      bossDmgMul: has.bossDmg ? 1.08 : 1,
      startSkill: !!has.startSkill,
      crateBonus: has.crate ? 1 : 0
    };
  }

  function nodeLabel(n) {
    if (n.kind === 'special') return n.name;
    var s = STAT[n.stat];
    return '+' + s.per + s.unit + ' ' + s.name;
  }

  // Tự kiểm: tổng mở hết phải ≤ 300 linh thạch (SPEC §26.11).
  if (totalCost() > 300) throw new Error('meta.js: tổng linh thạch skill tree vượt 300');

  Game.Meta = {
    BRANCHES: BRANCHES, STAT: STAT,
    nodeCost: nodeCost, nodeMax: nodeMax, nodeLabel: nodeLabel, rankOf: rankOf,
    isUnlocked: isUnlocked, canBuy: canBuy, buy: buy, totalCost: totalCost, bonuses: bonuses,
    current: function () { return bonuses(Game.Storage.getTree ? Game.Storage.getTree() : {}); }
  };
})(window.Game);
