window.Game = window.Game || {};

// config.js — Game.CONFIG: mọi hằng số cân bằng (SPEC.md mục 4, chép nguyên văn).
// Key BỔ SUNG ngoài SPEC nằm riêng ở cuối, trong `core` — chỉ js/core.js dùng.
(function (Game) {
  'use strict';

// v22b — bảng cân bằng (sát thương lên Tomato wave 8 trong 12s, tools/balance-bot.js __part; mục tiêu tổng: common ~1100 · uncommon ~1250 · rare ~1450 · epic ~1800 · legend ~2300):
//   fire      common   W275 Q126 E309 R401 | tot 1111 / 1100 (101%)
//   water     common   W463 Q146 E87 R404 | tot 1100 / 1100 (100%)
//   leaf      common   W290 Q203 E39 R701 | tot 1233 / 1100 (112%)
//   wind      uncommon W689 Q324 E48 R142 | tot 1203 / 1250 (96%)
//   lightning uncommon W495 Q45 E518 R225 | tot 1283 / 1250 (103%)
//   earth     uncommon W561 Q151 E226 R313 | tot 1251 / 1250 (100%)
//   sound     rare     W386 Q0 E91 R0 | tot 477 / 1450 (33%)
//   ice       rare     W353 Q98 E114 R0 | tot 565 / 1450 (39%)
//   plasma    rare     W290 Q422 E102 R789 | tot 1603 / 1450 (111%)
//   crystal   rare     W564 Q272 E66 R376 | tot 1278 / 1450 (88%)
//   gravity   rare     W495 Q161 E292 R298 | tot 1246 / 1450 (86%)
//   light     rare     W379 Q232 E208 R800 | tot 1619 / 1450 (112%)
//   dark      rare     W414 Q207 E261 R746 | tot 1628 / 1450 (112%)
//   phoenix   epic     W387 Q179 E241 R900 | tot 1707 / 1800 (95%)
//   dragon    epic     W319 Q210 E374 R994 | tot 1897 / 1800 (105%)
//   angel     legend   W586 Q561 E192 R972 | tot 2311 / 2300 (100%)
//   time      epic     W470 Q0 E331 R0 | tot 801 / 1800 (45%)
//   acid      epic     W359 Q569 E256 R378 | tot 1562 / 1800 (87%)
//   chaos     epic     W905 Q441 E323 R418 | tot 2087 / 1800 (116%)
//   illusion  epic     W280 Q0 E78 R490 | tot 848 / 1800 (47%)
//   demon     legend   W319 Q196 E509 R0 | tot 1024 / 2300 (45%)
//   sword     epic     W600 Q163 E299 R901 | tot 1963 / 1800 (109%)
//   tech      epic     W204 Q91 E0 R1299 | tot 1594 / 1800 (89%)
//   slime     epic     W326 Q0 E0 R1344 | tot 1670 / 1800 (93%)
//   space     legend   W277 Q407 E280 R1073 | tot 2037 / 2300 (89%)
//   soul      epic     W506 Q166 E112 R755 | tot 1539 / 1800 (86%)
//   aurora    epic     W571 Q205 E810 R0 | tot 1586 / 1800 (88%)
//   lava      rare     W234 Q366 E218 R632 | tot 1450 / 1450 (100%)
//   nature    rare     W206 Q224 E79 R725 | tot 1234 / 1450 (85%)
//   cosmos    epic     W528 Q362 E0 R733 | tot 1623 / 1800 (90%)
// Ghi chú: Âm thanh/Băng/Thời gian/Ác quỷ/Ảo ảnh có phần 0 vì bot không đo được (gồng, hỗ trợ, boss né) — tổng thực tế cao hơn. Vũ trụ E 0: hố thiên thạch rải quanh người chơi theo d = rnd·spread (dồn vào tâm) — cần Audio đổi sang sqrt(rnd).
// CONFIG.balance = hệ số nhân theo id (Core nhân lúc tung/bắn); skill tính sát thương lúc cập nhật (Thiên thần R, Rồng R, Slime R, Acid R, Đại thụ) chỉnh thẳng số trong skills.
  Game.CONFIG = {
    STEP: 1 / 60,
    view:  { w: 1280, h: 720 },
    world: { w: 4e6, h: 4e6 },       // v21: bản đồ VÔ TẬN — chỉ còn là gốc toạ độ (người chơi xuất phát ở giữa, cách mép ~2e6 px, không bao giờ chạm); không code nào kẹp theo nó nữa
    colors: {
      bg: '#ECEAF4', grid: 'rgba(62,58,85,0.13)', worldEdge: '#D8D4E6',
      ink: '#3E3A55', inkSoft: 'rgba(62,58,85,0.35)',          // viền & chữ: xanh đen mực, KHÔNG phải đen
      player: '#9EDCC4', playerStroke: '#3E3A55',
      bullet: '#F4B183', xp: '#8FD3EC', xpStroke: '#3E3A55',
      shadow: 'rgba(62,58,85,0.08)', text: '#3E3A55',
      fire: '#F4B183', fireCore: '#FCE3BA', fireEdge: '#E98F6F', fireZone: 'rgba(244,177,131,0.20)',
      water: '#9CCBEA', waterCore: '#D6ECF8', waterEdge: '#6FA9D6', waterZone: 'rgba(156,203,234,0.25)',
      leaf: '#A8D5A2', leafCore: '#DDF0D5', leafEdge: '#7BB874', poison: '#C3D99A', poisonZone: 'rgba(180,210,140,0.25)',
      wind: '#BFE3DC', windEdge: '#8CC7BC', bolt: '#F2E39B', boltCore: '#FFF8D6', earth: '#D9B99B', earthEdge: '#B38E6E',
      sound: '#F5B8D0', soundEdge: '#D98BAE', ice: '#BFDFF2', iceEdge: '#86B9DA', plasma: '#D7B4F3', plasmaCore: '#F3E6FF',
      coin: '#F6D365', coinEdge: '#C9A43E',
      time: '#A9D6CF', timeEdge: '#7FA8A0', timeAccent: '#E9C77B',
      slime: '#8FE3C8', slimeEdge: '#4FB394', space: '#7C83E8', spaceStar: '#F4F1FF', spaceEdge: '#4B52B0',
      acid: '#B6E36B', acidEdge: '#7FA83A', chaos: '#E58FB8', chaosAlt: '#9C8CF0', chaosEdge: '#B25C86', illusion: '#D9A7E8', illusionEdge: '#A872BD',
      demon: '#D9707F', demonDark: '#4A3A5C', demonEdge: '#8F3A4A', sword: '#B8C7E0', swordRed: '#E07A7A', swordEdge: '#7C8DAE', tech: '#7EE0B5', techEdge: '#3FA67C',
      light: '#FBE9A8', lightEdge: '#E0C36A', dark: '#6B5B95', darkEdge: '#3F3566', phoenix: '#6EC5F0', phoenixEdge: '#3E95C8',
      dragon: '#F28B82', dragonEdge: '#C9564D', angel: '#FFF6DC', angelEdge: '#E5CF8F', plasmaEdge: '#A97FD6', crystal: '#B9E8E0', crystalEdge: '#7FC4B8', gravity: '#C9C3E6', gravityEdge: '#8F86C2', shield: '#F6DD8A',
      hpBar: '#EBA2B5', xpBar: '#B3A5E8', barBg: 'rgba(62,58,85,0.10)', badge: '#F6DD8A'
    },
    style: { outline: 1.5, areaDash: [2, 7],                  // mọi entity viền mực 1.5px; vùng/tầm = vòng chấm
             font: 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", system-ui, sans-serif' },
    player: { size: 28, speed: 220, maxHp: 100, invuln: 2, regen: 0.35, regenInterval: 0, regenAmount: 0,   // v14: máu 100; hồi nền 10 máu / 25s strokeWidth: 1.5,   // v8: hồi 1 phần mỗi 25s sống sót
              pickupRadius: 18, magnetRadius: 80, magnetSpeed: 420 },
    weapon: { fireRate: 3, damage: 10, bulletSpeed: 650, bulletRadius: 5, bulletLife: 1.1,   // chỉ số gốc, mọi vũ khí dùng chung
              pierce: 0, multishot: 1, spreadDeg: 10, knockback: 60 },
    elements: { fire: { name: 'Lửa', color: '#F4B183' }, water: { name: 'Nước', color: '#9CCBEA' }, leaf: { name: 'Lá', color: '#A8D5A2' },
                wind: { name: 'Gió', color: '#BFE3DC' }, lightning: { name: 'Điện', color: '#F2E39B' }, earth: { name: 'Đất', color: '#D9B99B' },
                sound: { name: 'Âm thanh', color: '#F5B8D0' }, ice: { name: 'Băng', color: '#BFDFF2' }, plasma: { name: 'Plasma', color: '#D7B4F3' },
                crystal: { name: 'Pha lê', color: '#B9E8E0' }, gravity: { name: 'Trọng lực', color: '#C9C3E6' },
                light: { name: 'Ánh sáng', color: '#FBE9A8' }, dark: { name: 'Bóng tối', color: '#6B5B95' }, phoenix: { name: 'Phượng hoàng', color: '#6EC5F0' },
                dragon: { name: 'Rồng', color: '#F28B82' }, angel: { name: 'Thiên thần', color: '#FFF6DC' }, time: { name: 'Thời gian', color: '#A9D6CF' },
                acid: { name: 'Acid', color: '#B6E36B' }, chaos: { name: 'Hỗn loạn', color: '#E58FB8' }, illusion: { name: 'Ảo ảnh', color: '#D9A7E8' },
                demon: { name: 'Ác quỷ', color: '#D9707F' }, sword: { name: 'Kiếm', color: '#B8C7E0' }, tech: { name: 'Công nghệ', color: '#7EE0B5' },
                slime: { name: 'Slime', color: '#8FE3C8' }, space: { name: 'Không gian', color: '#7C83E8' },
                soul: { name: 'Linh hồn', color: '#C9D6F2' }, aurora: { name: 'Cực quang', color: '#7FE8C8' }, lava: { name: 'Dung nham', color: '#F0743C' },
                nature: { name: 'Thiên nhiên', color: '#7FBF6A' }, cosmos: { name: 'Vũ trụ', color: '#5B5FC7' } },
    charge: { moveMul: 0.5 },                                  // v9: đang gồng → tốc độ × 0.5
    ice: { chillDecay: 6, freezeTime: 2 },   // v22: lạnh tồn tại 6s
    weapons: {
      fireball:  { element: 'fire',  name: 'Cầu lửa', tags: ['Đốt', 'Tầm xa'],  desc: 'Trúng là cháy (sát thương theo thời gian)', burnDps: 6, burnTime: 2 },
      waterball: { element: 'water', name: 'Cầu nước', tags: ['Làm chậm', 'Tầm xa'], desc: 'Trúng làm chậm 20%', slow: 0.2, slowTime: 1.5 },
      magicBranch: { element: 'leaf', name: 'Cành ma thuật', tags: ['Tầm xa', 'Liên hoàn'], desc: 'Lá tự bay tới zombie gần nhất; 20% bắn thêm lá nhỏ',
                     homingRange: 600, turnRate: 9, extraChance: 0.2, extraDamageMul: 0.5, extraScale: 0.6,
                     fireRateMul: 0.7 },   // v7: chậm hơn 30%. fireRateMul/damageMul (mặc định 1) áp cho mọi vũ khí
      pinwheel:     { element: 'wind', name: 'Chong chóng', tags: ['Đẩy', 'Tầm xa'], desc: 'Cục khí đẩy lùi nhẹ', knockback: 180 },
      lightningRod: { element: 'lightning', name: 'Thanh thu lôi', tags: ['Liên hoàn', 'Làm chậm', 'Tầm xa'], desc: 'Sét đánh zombie gần con trỏ, nảy 2 con, làm chậm 25%',
                      range: 520, chains: 2, chainRange: 130, chainMul: 0.3, slow: 0.25, slowTime: 1,
                      multishotAs: 'bolts', pierceAs: 'chains' },   // v14: Đa nòng +1 tia chính, Xuyên +1 nảy
      brick:        { element: 'earth', name: 'Cục gạch', tags: ['Cận chiến', 'Bùng nổ'], desc: 'Sát thương cao, đánh chậm', fireRateMul: 0.5, damageMul: 3.6,
                      bulletScale: 1.8, speedMul: 0.8 },   // v18: buff Đất
      // ---- v9 ---- (bulletKind: Core đặt vào đạn.kind cho Render; mặc định 'orb')
      baton:       { element: 'sound', name: 'Đũa chỉ huy', tags: ['AOE', 'Tầm xa'], desc: 'Nốt nhạc nổ nhỏ, lan 33%', splashRadius: 60, splashMul: 0.33, bulletKind: 'note' },
      snowball:    { element: 'ice', name: 'Cầu tuyết', tags: ['Làm chậm', 'Khống chế'], desc: 'Chậm 20%, cộng 1 lạnh (3 lạnh = đóng băng)', slow: 0.2, slowTime: 1.5, chill: 1 },
      plasmaBolt:  { element: 'plasma', name: 'Hạt plasma', tags: ['Xuyên', 'Tầm xa'], desc: 'Xuyên mọi zombie', pierceAll: true, damageMul: 0.8 },
      oddCrystal:  { element: 'crystal', name: 'Tinh thể kỳ lạ', tags: ['Xuyên', 'AOE'], desc: '3 pha lê hình nón', shards: 3, spreadDeg: 24, damageMul: 0.6,
                     fireRateMul: 0.85, shardStepDeg: 8, bulletKind: 'shard' },   // v12: tổng = shards + (multishot − 1), mỗi viên cách shardStepDeg
      featherWhip: { element: 'gravity', name: 'Ô phản trọng', tags: ['Khống chế', 'Bùng nổ'], desc: 'Ô vuông ở con trỏ, 1s sau hất tung kẻ địch', size: 110, range: 380, windup: 1, liftTime: 0.6,
                     maxActive: 4, damageMul: 1.6, fireRateMul: 0.6, minInterval: 0.8, multishotAs: 'area', pierceAs: 'damage' },
      // ---- v14 ----
      lightSword:   { element: 'light', name: 'Gươm ánh sáng', tags: ['Xuyên', 'Tầm xa'], desc: 'Tia chém lưỡi liềm xuyên 50 zombie', bulletKind: 'crescent', bulletScale: 4,
                      damageMul: 2.2, fireRateMul: 0.55, basePierce: 50, range: 600 },
      shadowDagger: { element: 'dark', name: 'Dao găm bóng đêm', tags: ['Cận chiến', 'Hút máu'], desc: 'Chém quạt 110° trước mặt, hút máu', range: 95, angleDeg: 110,
                      damageMul: 2.4, fireRateMul: 0.9, heal: 0.6, healCap: 4, multishotAs: 'range', pierceAs: 'damage' },
      phoenixFlame: { element: 'phoenix', name: 'Lửa phượng hoàng', tags: ['Xuyên', 'Đốt'], desc: 'Luồng lửa rộng xuyên mọi zombie', bulletKind: 'flame', bulletScale: 3,
                      speedMul: 1.5, pierceAll: true, damageMul: 1.1, fireRateMul: 0.7, pierceAs: 'damage' },
      dragonClaw:   { element: 'dragon', name: 'Vuốt rồng', tags: ['Cận chiến', 'AOE'], desc: '3 vệt cào chéo ±35° tại con trỏ', angleDeg: 35, range: 420, length: 130, gap: 22, width: 16,
                      damageMul: 2.6, fireRateMul: 1 / 3, multishotAs: 'area', pierceAs: 'damage' },   // 3 × (1/3) = chu kỳ 1s ở cấp gốc
      clockHand:    { element: 'time', name: 'Kim đồng hồ', tags: ['Tích luỹ', 'Tầm xa'], desc: 'Kim mảnh: mỗi lần trúng +5% sát thương nhận, tối đa 4 lần', bulletKind: 'needle', bulletScale: 0.7,
                      damageMul: 1.1, basePierce: 1, slow: 0.15, slowTime: 1,
                      stackMax: 4, stackDmg: 0.05, stackTime: 5, stackCap: 15 },   // v21: mỗi lần trúng +1 cộng dồn (≤4): zombie nhận +5%/cộng dồn; hiệu ứng 5s, mỗi lần trúng cộng thêm 5s (trần 15s)   // v18: boss chỉ ngưng đọng stopTime×0.5 = 0.4s
      // ---- v21: Slime / Không gian (logic: Audio) ----
      slimeGun:     { element: 'slime', name: 'Súng nhầy', tags: ['Làm chậm', 'Liên hoàn'], desc: 'Viên nhầy nảy 2 zombie, văng nhầy quanh mục tiêu, chậm 25%; viên cuối có 35% ra vũng', bounces: 2, bounceRange: 180, bouncePuddle: 0.35,
                      slow: 0.25, slowTime: 1.5, damageMul: 1, fireRateMul: 0.595, pierceAs: 'chains', bulletKind: 'slime' },   // chu kỳ ≈ 0.7s; Xuyên → +1 lần nảy
      riftWand:     { element: 'space', name: 'Đũa phân chiều', tags: ['Tích luỹ', 'AOE'], desc: 'Cầu dừng mới gây 1 lần sát thương; 3+ cầu nối thành vùng', range: 380, speed: 650,
                      passMul: 0.8, anchorTime: 15, maxOrbs: 4, minZone: 3, zoneDps: 10, damageMul: 1, fireRateMul: 0.4167 },   // chu kỳ 1s
      // ---- v18 ----
      acidFlask:    { element: 'acid', name: 'Bình acid', tags: ['Độc', 'AOE'], desc: 'Bình nổ khi chạm zombie, để lại vũng acid', range: 450, flightTime: 0.4, puddleRadius: 60, puddleTime: 4,
                      infectTime: 2, damageMul: 1, fireRateMul: 1 / 3, multishotAs: 'area', pierceAs: 'damage' },      // chu kỳ 1s ở cấp gốc
      chaosSketch:  { element: 'chaos', name: 'Bản vẽ hỗn loạn', tags: ['Xuyên', 'Tích luỹ'], desc: 'Cầu xuyên zombie, nằm lại; quả thứ 7 thu hồi cả 7', bulletKind: 'sketch', bulletScale: 1.6,
                      travel: 420, speed: 650, maxStay: 7, recallSpeed: 900, recallMul: 2.5, bonusCount: 10, bonusRadius: 260, bonusAuto: 4, damageMul: 1, fireRateMul: 0.606, pierceAs: 'damage' },   // chu kỳ ≈ 0.55s
      cardDeck:     { element: 'illusion', name: 'Bộ bài tây', tags: ['Tầm xa', 'Bùng nổ'], desc: '3 lá bài tự nhắm, 5% kết liễu (trừ boss); +1 đạn = +1 lá', range: 600, targets: 3,
                      executeChance: 0.05, damageMul: 1, fireRateMul: 0.556, cardSpeed: 900 },                          // chu kỳ ≈ 0.6s
      loneScythe:   { element: 'demon', name: 'Lưỡi hái cô độc', tags: ['Cận chiến', 'AOE'], desc: 'Quét lưỡi liềm nhỏ tại con trỏ', range: 300, radius: 100, arcDeg: 160,
                      damageMul: 2.6, fireRateMul: 1.25 / 3, multishotAs: 'area', pierceAs: 'damage' },                // chu kỳ 0.8s
      holySword:    { element: 'sword', name: 'Thánh kiếm', tags: ['Xuyên', 'Tầm xa'], desc: '3 sóng kiếm nhỏ xoè 15°, xuyên 3', bulletKind: 'swordWave', shards: 3, shardStepDeg: 7.5,
                      basePierce: 3, damageMul: 1.2, pierceAs: 'damage' },
      techGun:      { element: 'tech', name: 'Súng công nghệ', tags: ['Gồng', 'Xuyên'], desc: 'Laze: giữ chuột gồng ≤2s để rộng hơn; nâng cấp +5% dame', range: 520, width: 24, life: 1, tick: 0.1, totalMul: 2.8, maxHold: 2, chargeWidthMul: 2, upgradeDmg: 0.05,
                      damageMul: 1, fireRateMul: 0.303 },                                                               // chu kỳ 1.1s; tổng = 2.8× (2 × 1.4) sát thương phát
      angelBow:     { element: 'angel', name: 'Cung thiên sứ', tags: ['Gồng', 'Tầm xa'], desc: 'Tên + mưa tên (+3/cấp đa nòng); chuột phải gồng, chậm 40%', modes: 2, chargeMode: 1, maxHold: 2.5,
                      damageMul: 1.5, basePierce: 1, bulletKind: 'arrow', fireRateMuls: [1 / 3, 0.25], multishotAs: 'rain',
                      rainCount: 6, rainRadius: 70, rainDelay: 0.5, rainMul: 0.8, range: 900, arrowSpeed: 1400,
                      chargeRadius: [108, 192], chargeDamage: [40, 170], feathers: 8, featherDamage: 15, featherPerLevel: 3, rainPerLevel: 3, chargeSlow: 0.4 },
      // ---- v22: hệ mới (§27.2). Dev: aurora/lava/nature (el-aurora/el-lava/el-nature.js). soul/cosmos do Audio cài (el-soul/el-cosmos.js) — thông số dưới đây là chuẩn ----
      soulStaff:    { element: 'soul', name: 'Gậy gọi hồn', tags: ['Triệu hồi', 'Gồng'], desc: 'Giữ chuột: 3 ma bay quanh con trỏ, lao vào cắn zombie gần con trỏ', ghosts: 3, orbitRadius: 50, followSpeed: 540, hitRadius: 28, hitInterval: 0.4, damageMul: 0.9, fireRateMul: 1 },
      auroraVeil:   { element: 'aurora', name: 'Màn cực quang', tags: ['Xuyên', 'Tích luỹ'], desc: 'Màn sáng bay chậm xuyên zombie, bay càng xa càng yếu; Xuyên → tăng sát thương', speed: 260, range: 520, width: 110, thick: 18, damageMul: 1.4, fireRateMul: 0.5, pierceAs: 'damage' },
      obsidian:     { element: 'lava', name: 'Hắc diện thạch', tags: ['Bùng nổ', 'Tích luỹ'], desc: 'Click 1→2→3 viên đá nổ nhỏ, không xuyên; Xuyên → +sát thương', damageMul: 1.3, fireRateMul: 0.2778, bulletKind: 'rock',
                      splashRadius: 40, splashMul: 0.6, speedMul: 0.9, range: 520, combo: 3, fanDeg: 75, pierceAs: 'damage' },   // cd 1.2s / click (3 × 0.2778 = chu kỳ 1.2s)
      rootLash:     { element: 'nature', name: 'Rễ cây', tags: ['Cận chiến', 'Xuyên'], desc: 'Quật rễ về phía trước, sát thương trên đường đi', length: 280, width: 40, life: 0.3, damageMul: 2, fireRateMul: 0.55, fanDeg: 18, pierceAs: 'damage' },
      planetToss:   { element: 'cosmos', name: 'Hành tinh', tags: ['AOE', 'Tầm xa'], desc: 'Ném ngẫu nhiên 1 trong 7 hành tinh, mỗi loại một hiệu ứng', speed: 560, range: 640, radius: 12, damageMul: 1.5, fireRateMul: 0.5, aoe: 70, jupiterAoe: 130, planets: 7 }
    },
    skills: {   // type ∈ 'Q'|'E'|'R': Q/E đeo được vào ô Q hoặc E; R chỉ vào ô R
      fireMeteor: { element: 'fire', type: 'Q', name: 'Thiên thạch', tags: ['AOE', 'Đốt', 'Bùng nổ'], desc: 'Cầu lửa lớn, nổ khi chạm, để lại vùng lửa', cooldown: 8,
                    speed: 520, radius: 14, range: 700, blastRadius: 112, blastDamage: 40,
                    zoneRadius: 112, zoneTime: 5, zoneBurnDps: 15, zoneBurnTime: 1.5 },
      fireOrbit:  { element: 'fire', type: 'E', name: 'Vòng lửa', tags: ['Bảo vệ', 'Đốt', 'Cận chiến'], desc: '8 cầu lửa xoay quanh người chơi', cooldown: 14, duration: 10,
                    count: 8, orbitRadius: 112, angularSpeed: 3, radius: 9, damage: 12, hitInterval: 0.4,
                    burnDps: 8, burnTime: 2 },
      fireNova:   { element: 'fire', type: 'R', name: 'Hoả ngục', tags: ['AOE', 'Bùng nổ', 'Đốt'], desc: 'Vụ nổ khổng lồ quanh người chơi', cooldown: 55,
                    radius: 384, damage: 150, burnDps: 20, burnTime: 7,
                    lingerTime: 5, lingerDps: 18, lingerBurnTime: 1,   // v13: biển lửa phủ toàn bán kính sau sóng nổ
                    castTime: 0.5, expandTime: 0.8 },   // vận chiêu 0.5s rồi sóng nổ lan từ tâm ra trong 0.8s
      waterVortex: { element: 'water', type: 'Q', name: 'Xoáy nước', tags: ['Kéo', 'AOE', 'Hồi phục'], castHeal: 8, desc: 'Vòng nước khép lại, gây sát thương và hút zombie vào tâm; hồi 8 máu',
                     cooldown: 10, range: 520, radius: 130, closeTime: 0.5, damage: 35, pullTime: 4.2, pullSpeed: 240 },
      waterWall:   { element: 'water', type: 'E', name: 'Tường nước', tags: ['Đẩy', 'Khống chế'], desc: 'Dựng tường nước cong rồi đẩy về phía trước',
                     cooldown: 12, formTime: 0.5, offset: 50, halfWidth: 105, thickness: 18, curve: 24,
                     speed: 490, range: 600, damage: 30, knockback: 520 },
      waterSpout:  { element: 'water', type: 'R', name: 'Vòi rồng', tags: ['AOE', 'Làm chậm', 'Hồi phục'], castHeal: 15, desc: 'Vòi rồng giáng xuống quanh con trỏ, để lại vũng nước; hồi 15 máu',
                     cooldown: 60, castTime: 0.5, range: 800, radius: 300, damage: 140,
                     puddleCount: 7, puddleRadius: 60, puddleTime: 7, puddleSlow: 0.5 },
      seedBurst:   { element: 'leaf', type: 'Q', name: 'Hạt mầm', tags: ['Liên hoàn', 'Hồi phục'], desc: 'Bắn lần lượt 3 hạt, nổ khi trúng và hồi chút máu',
                     cooldown: 9, count: 3, interval: 0.15, speed: 560, radius: 7, range: 650,
                     blastRadius: 110, damage: 28, healPerHit: 2 },            // v14: máu thực (maxHp 100)
      toxicGas:    { element: 'leaf', type: 'E', name: 'Khí độc', tags: ['Độc', 'AOE'], desc: '2 quả khí ga nổ thành vùng độc lớn',
                     cooldown: 13, count: 2, spreadDeg: 14, speed: 380, radius: 11, range: 420,
                     cloudRadius: 130, cloudTime: 7, dps: 16 },
      ancientTree: { element: 'leaf', type: 'R', name: 'Đại thụ', tags: ['Triệu hồi', 'Tầm xa', 'Hồi phục'], castHeal: 15, desc: 'Triệu hồi cây đại thụ bắn lá tự nhắm; hồi 15 máu',
                     cooldown: 55, duration: 10, range: 350, fireInterval: 0.045,   // v22 (mục 33): lá rơi gấp đôi, cây to gấp 4
                                          // v8 buff: 9→10s, 0.12→0.09s
                     leafRange: 520, leafDamage: 3.8, leafSpeed: 520, turnRate: 8,   // v8 buff: 480→520, 14→20
                     canopyRadius: 240, fallTime: 0.45, fallSpeed: 90 },   // v7: lá rơi từ tán xuống rồi mới tự nhắm
      // ---- Gió ----
      gale:          { element: 'wind', type: 'Q', name: 'Gió lốc', tags: ['Xuyên', 'Liên hoàn'], desc: '1 → 2 → 3 lốc nhỏ xuyên thẳng', cooldown: 9,
                       waveInterval: 0.28, spreadDeg: 14, speed: 420, range: 620, radius: 32, damage: 20, knockback: 260 },
      galeBurst:     { element: 'wind', type: 'E', name: 'Gió xoáy', tags: ['Gồng', 'Đẩy'], desc: 'Giữ để gồng, thả ra sóng gió đẩy lùi', cooldown: 11,
                       chargeable: true, chargeTime: 1.2, maxHold: 2, radius: 170, maxRadius: 230, damage: 25, maxDamage: 45,
                       ringSpeed: 900, knockback: 420, selfSlow: 0.5, selfSlowTime: 1 },
      cyclone:       { element: 'wind', type: 'R', name: 'Cuồng phong', tags: ['Kéo', 'AOE'], desc: 'Lốc lớn theo con trỏ, hút và gây sát thương', cooldown: 50,
                       duration: 6, followSpeed: 220, radius: 110, pullRadius: 220, pullSpeed: 200, dps: 30 },
      // ---- Điện ----
      thunderstorm:  { element: 'lightning', type: 'Q', name: 'Giông bão', tags: ['Choáng', 'AOE'], desc: 'Sau 1.5s sét giáng, choáng 1s', cooldown: 10,
                       range: 600, radius: 140, delay: 1.5, strikes: 5, damage: 45, stun: 1 },
      stormClouds:   { element: 'lightning', type: 'E', name: 'Mây sét', tags: ['Triệu hồi', 'Choáng'], desc: '3 mây bay quanh, đánh sét và choáng', cooldown: 18,
                       count: 3, duration: 10, orbitRadius: 80, angularSpeed: 1.2, interval: 1.5, range: 280, damage: 30, stun: 0.8,
                       chains: 2, chainRange: 150, chainMul: 0.6, chainStun: 0.4 },   // v13: mỗi tia lan sang tối đa 2 zombie
      electricField: { element: 'lightning', type: 'R', name: 'Sàn điện', tags: ['AOE', 'Di chuyển'], desc: 'Cả sân thành sàn điện 8s, tăng tốc người chơi', cooldown: 60,
                       duration: 8, tick: 1, targetsPerTick: 12, damage: 25, stun: 0.6, haste: 1.3 },
      // ---- Đất ----
      crushingWalls: { element: 'earth', type: 'Q', name: 'Ép đá', tags: ['Khống chế', 'Kéo'], desc: '2 tường đá ép vào con trỏ, gom zombie', cooldown: 11,
                       length: 220, startOffset: 180, closeTime: 0.6, crumbleTime: 0.3, thickness: 22, damage: 54 },   // v18: +35% dmg, −15% hồi chiêu
      boulder:       { element: 'earth', type: 'E', name: 'Tảng đá', tags: ['AOE', 'Bùng nổ'], desc: 'Ném đá gây sát thương vùng', cooldown: 8.5,
                       range: 550, flightTime: 0.6, radius: 160, damage: 81 },
      earthPillars:  { element: 'earth', type: 'R', name: 'Trụ đất', tags: ['AOE', 'Khống chế'], desc: '5 trụ đất trồi lên dưới zombie', cooldown: 42.5,
                       count: 5, minSpacing: 100, warn: 0.3, radius: 102, damage: 162, stun: 0.8, duration: 5 },
      // ---- v9: Âm thanh ----
      echoWave:   { element: 'sound', type: 'Q', name: 'Sóng vang', tags: ['Gồng', 'Hồi phục'], desc: 'Gồng rồi thả sóng; zombie dội sóng hồi máu', cooldown: 16,
                    chargeable: true, chargeTime: 2, maxHold: 2, radius: 180, maxRadius: 300, damage: 30, maxDamage: 70,
                    ringSpeed: 700, echoRatio: 0.66, echoSpeed: 500, echoHeal: 0.8, maxHealPerCast: 10, maxEchoes: 20 },
      roar:       { element: 'sound', type: 'E', name: 'Tiếng gầm', tags: ['Đẩy', 'Làm chậm'], desc: 'Gầm hình nón: sát thương, đẩy lùi, làm chậm', cooldown: 12,
                    range: 440, angleDeg: 95, damage: 40, knockback: 450, slow: 0.4, slowTime: 2 },
      soundStage: { element: 'sound', type: 'R', name: 'Đại nhạc hội', tags: ['Tích luỹ', 'Bùng nổ'], desc: 'Đánh dấu, vận 2.5s rồi ném siêu cầu', cooldown: 70,
                    range: 600, radius: 260, castTime: 2.5, flightTime: 0.4, blastMul: 1.25, damage: 120, markMul: 2.5, afterInvuln: 1 },
      // ---- Băng ----
      blizzard:   { element: 'ice', type: 'Q', name: 'Bão tuyết', tags: ['Làm chậm', 'AOE'], desc: 'Gió tuyết hình chữ nhật, chậm 40%', cooldown: 10,
                    length: 598, width: 212, damage: 30, chill: 1, slow: 0.4, slowTime: 2 },
      snowflake:  { element: 'ice', type: 'E', name: 'Bông tuyết', tags: ['Làm chậm', 'Khống chế'], desc: 'Lục giác băng, cộng 1 lạnh', cooldown: 10,
                    range: 520, flightTime: 0.4, radius: 398, damage: 35, chill: 1 },
      deepFreeze: { element: 'ice', type: 'R', name: 'Băng vĩnh cửu', tags: ['Khống chế', 'Bùng nổ'], desc: 'Đóng băng mục tiêu dính lạnh, 3s sau vỡ', cooldown: 40,
                    freezeTime: 3, damage: 220 },
      // ---- Plasma ----
      plasmaField:{ element: 'plasma', type: 'Q', name: 'Trường plasma', tags: ['AOE', 'Đốt'], desc: 'Vùng vuông bắn tia rồi cháy 5s', cooldown: 10,
                    range: 600, half: 184, beamTime: 1, beamInterval: 0.07, beamDamage: 12, burnTime: 5, dps: 18 },   // v22: +15% phạm vi, cháy 5s
      plasmaWarp: { element: 'plasma', type: 'E', name: 'Bước plasma', tags: ['Di chuyển', 'Bùng nổ'], desc: 'Hạt nổ ở cự ly cố định, dịch chuyển tới', cooldown: 9,
                    speed: 900, distance: 280, radius: 160, damage: 45, knockback: 650, shield: 0.6,
                    departRadius: 110, departKnockback: 420 },
      plasmaSphere:{ element: 'plasma', type: 'R', name: 'Quả cầu plasma', tags: ['Kéo', 'Bùng nổ'], desc: 'Cầu hút zombie ra rìa, bắn tia, cuối cùng phình nổ', cooldown: 60,
                    duration: 5, radius: 260, pullRadius: 440, pullSpeed: 220, beamInterval: 0.1, beamDamage: 15,
                    burstRadius: 380, burstTime: 0.3, burstDamage: 50, knockback: 600 },
      // ---- Pha lê ----
      floatCrystal:{ element: 'crystal', type: 'Q', name: 'Tinh thể lơ lửng', tags: ['Hồi phục', 'AOE'], desc: 'Hồi máu và bắn tia trong vùng', cooldown: 16,
                    duration: 8, radius: 260, healRate: 1.2, beamInterval: 0.25, beamDamage: 16, beamTargets: 4 },
      crystalBlade:{ element: 'crystal', type: 'E', name: 'Lưỡi kiếm pha lê', tags: ['Cận chiến', 'Xuyên'], desc: 'Quét nửa vòng, phóng tinh thể pha lê về phía trước', cooldown: 14,
                    radius: 280, windup: 0.5, sweepTime: 0.25, damage: 55, knockback: 200,
                    shardCount: 7, shardFan: 56, shardDamage: 22, shardSpeed: 760, shardPierce: 2, shardRange: 560 },   // v22 (mục 12): đường kiếm lướt qua phóng tinh thể về phía trước
      giantCrystal:{ element: 'crystal', type: 'R', name: 'Đại tinh thể', tags: ['Khống chế', 'Bùng nổ'], desc: 'Pha lê khổng lồ rơi, giữ chân, 3s sau nổ', cooldown: 65,
                    range: 600, radius: 240, fallTime: 0.6, impactDamage: 100, fuse: 3, burstDamage: 150 },
      // ---- Trọng lực ----
      gravityOrb: { element: 'gravity', type: 'Q', name: 'Cầu trọng lực', tags: ['Gồng', 'Kéo'], desc: 'Gồng, ném cầu hút rồi tạo giếng trọng lực', cooldown: 14,
                    chargeable: true, chargeTime: 2, maxHold: 2, speed: 480, pullRadius: 120, pullSpeed: 160, fuse: 1.2,
                    damage: 30, maxDamage: 60, wellRadius: 150, wellTime: 3, wellPull: 260, maxScale: 1.5, radius: 14 },
      gravityZone:{ element: 'gravity', type: 'E', name: 'Nhẹ như không', tags: ['Di chuyển', 'Khống chế'], desc: 'Lướt dọc một đường, hất tung zombie, nổ ở cuối', cooldown: 13,
                    length: 620, width: 96, dashTime: 0.35, liftTime: 0.5, damage: 35, endRadius: 140, knockback: 420, endDamage: 45 },
      crushingPressure:{ element: 'gravity', type: 'R', name: 'Áp lực đè nén', tags: ['AOE', 'Liên hoàn'], desc: '3 cú nhảy đè xuống, mỗi cú to hơn', cooldown: 60,
                    jumps: 3, interval: 1.2, maxDistance: 450, airTime: 0.5, radius: 170, growth: 1.3, damage: 70, knockback: 420, afterShield: 1 },
      // ---- v14: Ánh sáng ----
      lightSwords: { element: 'light', type: 'Q', name: 'Kiếm thánh giáng', tags: ['AOE', 'Liên hoàn', 'Hồi phục'], castHeal: 8, desc: '5 kiếm rơi quanh con trỏ, để lại vùng sáng gây chói lóa; hồi 8 máu', cooldown: 14,
                     range: 700, count: 5, spread: 130, stagger: 0.45, fallTime: 0.25, damage: 40, radius: 50,
                     zoneRadius: 75, zoneTime: 6, zoneDps: 12, dazzle: 1.5 },
      prismBeam:   { element: 'light', type: 'E', name: 'Hội tụ', tags: ['Bùng nổ', 'Tầm xa'], desc: '4 tia sáng hội tụ nổ tại con trỏ, gây chói lóa', cooldown: 12,
                     range: 600, flightTime: 0.35, radius: 330, damage: 90, dazzle: 3 },
      sunOrb:      { element: 'light', type: 'R', name: 'Thái dương', tags: ['Bùng nổ', 'AOE', 'Hồi phục'], castHeal: 20, desc: 'Quả cầu sáng khổng lồ rơi, nổ rồi tung 24 hạt sáng; hồi 20 máu', cooldown: 60,
                     range: 700, fallTime: 1, radius: 330, damage: 220, sparks: 24, sparkMin: 1.2, sparkMax: 3, sparkRadius: 60, sparkDamage: 30, sparkDazzle: 1 },
      // ---- Bóng tối ----
      knifeCircle: { element: 'dark', type: 'Q', name: 'Vòng dao', tags: ['Liên hoàn', 'Đốt'], desc: '14 lưỡi dao lao vào tâm, để lại lửa đen', cooldown: 14,
                     range: 600, radius: 180, knives: 14, flyTime: 0.5, damage: 80, fireTime: 5, fireDps: 15 },
      darkOrbs:    { element: 'dark', type: 'E', name: 'Hạt hắc ám', tags: ['Liên hoàn', 'Tầm xa'], desc: 'Bắn liên tục 6 hạt theo con trỏ, chạm nổ', cooldown: 12,
                     count: 6, interval: 0.1, speed: 600, radius: 8, range: 700, blastRadius: 70, damage: 35 },
      voidLaser:   { element: 'dark', type: 'R', name: 'Tia hư không', tags: ['Bảo vệ', 'Xuyên'], desc: 'Laser xoay theo con trỏ 6s, bất tử', cooldown: 55,
                     castTime: 6, width: 70, length: 2600, dps: 140, tick: 0.1, turnRate: 3.5, afterInvuln: 1 },
      // ---- Phượng hoàng ----
      blueFlameField: { element: 'phoenix', type: 'Q', name: 'Lam hoả', tags: ['Hồi phục', 'Đốt'], desc: 'Vùng lửa xanh vuông 8s, hồi máu cho bạn', cooldown: 14,
                     half: 280, duration: 8, dps: 18, heal: 1 },   // v26: hồi máu giảm một nửa
      flameLine:   { element: 'phoenix', type: 'E', name: 'Liệt hoả tuyến', tags: ['Liên hoàn', 'Đốt'], desc: '7 cầu lửa nổ lần lượt thành hàng', cooldown: 12,
                     count: 7, spacing: 75, interval: 0.09, radius: 90, damage: 45 },
      phoenixDive: { element: 'phoenix', type: 'R', name: 'Phượng giáng thế', tags: ['AOE', 'Đốt'], desc: 'Phượng hoàng lao xuống, để lại biển lửa xanh', cooldown: 60,
                     range: 700, diveTime: 0.8, radius: 416, damage: 260, zoneRadius: 512, zoneTime: 8, zoneDps: 25, zoneHeal: 1.5 },
      // ---- Rồng ----
      dragonBreath: { element: 'dragon', type: 'Q', name: 'Hơi thở rồng', tags: ['Đốt', 'Cận chiến'], desc: 'Nón lửa siêu bự 1.2s', cooldown: 11,
                     range: 420, angleDeg: 75, duration: 1.2, dps: 70, burnDps: 15, burnTime: 2 },
      dragonSpirit: { element: 'dragon', type: 'E', name: 'Long hồn', tags: ['Triệu hồi', 'Xuyên'], desc: 'Bắn 3 rồng dài uốn lượn hình quạt về phía trước', cooldown: 15,
                     range: 700, flyTime: 0.9, amp: 70, waves: 1.5, hitRadius: 55, damage: 55, burnDps: 15, burnTime: 3,
                     count: 3, fanDeg: 24, coilRadius: 50, coilTime: 0.25, pull: 0, coilDps: 0 },   // v22 (mục 21): 3 rồng quạt, không còn xoáy hút
      dragonRider: { element: 'dragon', type: 'R', name: 'Bạn đồng hành', tags: ['Triệu hồi', 'Đốt'], desc: 'Cưỡi rồng 5s khè lửa theo con trỏ', cooldown: 60,
                     castTime: 5, range: 540, angleDeg: 60, dps: 88, afterInvuln: 1,
                     fireInterval: 0.45, fireSpeed: 700, fireRange: 520, fireRadius: 80, fireDamage: 38 },   // v21: cầu lửa nổ từ miệng rồng
      // ---- Thiên thần ----
      featherWings: { element: 'angel', type: 'Q', name: 'Cánh vũ', tags: ['Tầm xa', 'Liên hoàn', 'Hồi phục'], castHeal: 8, desc: '32 lông vũ bay hai cung giao nhau tại con trỏ rồi rơi; hồi 8 máu', cooldown: 14,
                     range: 720, streams: 2, feathers: 22, speed: 700, side: 160, delay: 0.035, damage: 12, hitRadius: 14, recoil: 170, recoilTime: 0.25,
                     wingFan: 80, spreadR: 70, bulgeMin: 0.3, bulgeMax: 0.5, speedJitter: 0.15, easeIn: 0.1, delayMax: 0.12, overMin: 160, overMax: 240 },   // v19: lông tự nhiên
      holyCharge:  { element: 'angel', type: 'E', name: 'Thánh quang lướt', tags: ['Di chuyển', 'Xuyên'], desc: 'Lướt xuyên zombie theo con trỏ, nổ sau lưng, tự lướt tiếp', cooldown: 16,
                     dashDist: 420, speed: 650, radius: 70, damage: 45, blastDelay: 0.12, maxReact: 7, healPerPass: 1, healCap: 10,
                     startFrac: 0.4, accelTime: 0.08, decelFrac: 0.2, endFrac: 0.35, restTime: 0.12, restTurn: 20, steerRate: 2 },   // v20c: chuyển động theo đường cong   // v15: lướt xuyên zombie, nổ nhỏ phía sau
      // ---- v18: Acid ----
      acidBomb:    { element: 'acid', type: 'Q', name: 'Bình đại acid', tags: ['Độc', 'AOE'], desc: 'Bình lớn nổ lây acid, văng 3 vũng nhỏ', cooldown: 10,
                     speed: 520, radius: 14, range: 600, blastRadius: 120, damage: 60, infect: 3, puddles: 3, puddleRadius: 85, puddleTime: 5.5, scatter: 150 },
      acidChain:   { element: 'acid', type: 'E', name: 'Dây chuyền acid', tags: ['Độc', 'Liên hoàn'], desc: 'Đĩa acid: chạm zombie đang nhiễm thì tách 3 nhánh', cooldown: 16,
                     speed: 700, radius: 14, range: 900, hitDamage: 40, infect: 4, splits: 3, splitRange: 300, maxDepth: 3, maxHits: 40 },
      acidRain:    { element: 'acid', type: 'R', name: 'Mưa acid', tags: ['Độc', 'AOE'], desc: 'Mưa acid bám theo người chơi, để lại vũng', cooldown: 55,
                     radius: 380, duration: 5, tick: 0.25, dps: 46, infect: 2, puddles: 6, puddleRadius: 70, puddleTime: 5 },
      // ---- Hỗn loạn ----
      chaosMix:    { element: 'chaos', type: 'Q', name: 'Hỗn mang', tags: ['Liên hoàn', 'Tích luỹ'], desc: 'Tung ngẫu nhiên 2 kỹ năng Q của hệ khác', cooldown: 15, picks: 2 },
      entropyBurst: { element: 'chaos', type: 'E', name: 'Vụ nổ entropy', tags: ['Đẩy', 'Bùng nổ'], desc: 'Sóng vòng đẩy văng, trạng thái ngẫu nhiên, để lại 10 bản vẽ', cooldown: 12,
                     radius: 380, expandTime: 0.6, damage: 70, knockback: 320, burnDps: 8, burnTime: 3, slow: 0.5, slowTime: 2, stun: 1, chill: 1 },
      chaosFusion: { element: 'chaos', type: 'R', name: 'Hợp thể hỗn mang', tags: ['Xuyên', 'Bùng nổ'], desc: 'Hai khối hợp nhất thành khối tím, bắn xuyên rồi nổ lớn', cooldown: 55,
                     mergeTime: 1, speed: 520, range: 900, radius: 30, sizeMul: 1.75, hitDamage: 60, blastRadius: 320, blastDamage: 462 },
      // ---- Ảo ảnh ----
      illusionVeil: { element: 'illusion', type: 'Q', name: 'Liên kết vô hình', tags: ['Khống chế', 'Liên hoàn'], desc: 'Vòng tại con trỏ: zombie liên kết ≤5 (boss 8), chết gây 15%', cooldown: 17,
                     range: 700, radius: 260, castTime: 0.5, linkMax: 5, bossLinkMax: 8, linkPct: 0.15, duration: 7 },   // v22 mục 18
      tesseract:   { element: 'illusion', type: 'E', name: 'Khối 4 chiều', tags: ['Kéo', 'AOE'], desc: 'Tesseract hút zombie và gây sát thương', cooldown: 13,
                     range: 650, duration: 6, pullRadius: 260, pull: 160, damageRadius: 120, dps: 25 },
      mirrorClones: { element: 'illusion', type: 'R', name: 'Phân thân', tags: ['Triệu hồi', 'Bùng nổ'], desc: '3 bản sao làm mồi nhử rồi nổ', cooldown: 60,
                     count: 3, duration: 4.5, speed: 260, blastRadius: 260, blastDamage: 350 },
      // ---- Ác quỷ (logic: Audio) ----
      hellRift:    { element: 'demon', type: 'Q', name: 'Khe nứt địa ngục', tags: ['Khống chế', 'Làm chậm'], desc: 'Đường nứt hất tung, làm chậm, 4% tiêu diệt', cooldown: 8,
                     length: 930, width: 135, lift: 1, damage: 60, riftTime: 5, slow: 0.4, killChance: 0.04 },   // v19: ×1.5
      bloodCrescent: { element: 'demon', type: 'E', name: 'Trăng máu', tags: ['Choáng', 'Làm chậm'], desc: 'Lưỡi liềm siêu lớn: choáng, chậm, dễ tổn thương', cooldown: 8,
                     range: 650, radius: 290, arcDeg: 180, damage: 120, stun: 1, slow: 0.6, slowTime: 3, vulnMul: 1.3, vulnTime: 3 },
      rebirth:     { element: 'demon', type: 'R', name: 'Trùng sinh', tags: ['Gồng', 'Hút máu'], desc: 'Bất động 1s, 3 kiếm đâm người; buff 10s, Q/E thành chiêu quỷ', cooldown: 80,
                     freezeTime: 1, buffTime: 10, buff: { dmgMul: 1.5, takenMul: 0.5, speedMul: 1.4, dashCdMul: 0.4 }, overrideQ: 'demonX', overrideE: 'blackLightning' },
      demonX:      { element: 'demon', type: 'X', name: 'Chém chữ X', tags: ['Cận chiến', 'Bùng nổ'], desc: 'Chém X siêu lớn (dùng 1 lần)', cooldown: 0,
                     slashes: 2, gap: 0.15, length: 840, width: 120, damage: 80,          // chữ X = 1 nhát '/' + 1 nhát '\' (tâm = con trỏ); ×1.5
                     markLife: 7, markDps: 10, markSlow: 0.3 },                       // dấu X ở lại: zombie chạm nhận markDps (×dmgMul) + chậm markSlow
      blackLightning: { element: 'demon', type: 'X', name: 'Sét đen', tags: ['Liên hoàn', 'Bùng nổ'], desc: '9 tia sét đen vào cụm đông nhất (dùng 1 lần)', cooldown: 0,
                     bolts: 9, interval: 0.12, range: 600, radius: 90, damage: 22 },
      // ---- Kiếm (logic: Audio) ----
      swordFall:   { element: 'sword', type: 'Q', name: 'Kiếm giáng', tags: ['Bảo vệ', 'AOE'], desc: 'Mũi kiếm lớn rơi xuống, cắm lại 7s buff người đứng trong', cooldown: 14,
                     range: 700, fallTime: 0.4, radius: 262, damage: 120, stayTime: 7, buff: { dmgMul: 1.3, takenMul: 0.7, prio: 1 }, buffRefresh: 0.25, buffTime: 0.4 },
      starSlash:   { element: 'sword', type: 'E', name: 'Tinh kiếm', tags: ['Di chuyển', 'Cận chiến'], desc: 'Lao tới con trỏ, chém ngôi sao 5 cánh, quay về, tàn kiếm nổ', cooldown: 16,
                     range: 500, flyTime: 0.25, backTime: 0.25, radius: 315, slashes: 5, slashTime: 0.5, damage: 220 },
      swordDance:  { element: 'sword', type: 'R', name: 'Vũ điệu kiếm', tags: ['Gồng', 'Liên hoàn'], desc: 'Đứng yên 10s: 12 kiếm xoay quanh con trỏ rồi gộp bay tới', cooldown: 80,
                     time: 10, swords: 12, ringRadius: 260, spinTime: 6, orbitMin: 220, orbitMax: 300, effectRadius: 320, dps: 80, stun: 0.3,
                     gatherTime: 1, dropInterval: 0.15, dropRadius: 120, dropDamage: 150,
                     followSpeed: 160, gatherRadius: 220, flySpeed: 900, edge: 40 },
      // ---- Công nghệ (logic: Audio) ----
      pushRings:   { element: 'tech', type: 'Q', name: 'Sóng đẩy', tags: ['Đẩy', 'Liên hoàn'], desc: '3 vòng xanh bay ra hình nón, đẩy lùi', cooldown: 12,
                     rings: 3, radius: 70, spreadDeg: 25, speed: 350, distance: 770, flyTime: 2.2, damage: 40, knockback: 380 },   // v20: chậm, tồn tại lâu
      gravCube:    { element: 'tech', type: 'E', name: 'Khối hút', tags: ['Kéo', 'Bùng nổ'], desc: 'Ném khối hút zombie 3s rồi nổ', cooldown: 14,
                     range: 650, flyTime: 0.5, pullTime: 3, pullRadius: 260, pull: 220, blastRadius: 200, damage: 120, knockback: 400 },
      techTurrets: { element: 'tech', type: 'R', name: 'Pháo đài', tags: ['Triệu hồi', 'Tầm xa'], desc: '5 tháp pháo ngũ giác bắn cầu năng lượng 10s', cooldown: 65,
                     count: 5, ringRadius: 130, duration: 10, interval: 1.5, stagger: 0.3, range: 600, blastRadius: 80, damage: 60 },
      // ---- v21: Slime (logic: Audio) ----
      slimeMinions: { element: 'slime', type: 'Q', name: 'Slime con', tags: ['Làm chậm', 'Liên hoàn'], desc: 'Bắn 5 khối nhầy nổ ra tia, tạo vũng nhầy kéo zombie 4s', cooldown: 13,
                      count: 5, travel: 260, slow: 0.4, slowTime: 1, blastRadius: 70, blastDamage: 30, puddleRadius: 90, puddleTime: 4 },   // v22 mục 1
      slimePool:    { element: 'slime', type: 'E', name: 'Bể nhầy', tags: ['Làm chậm', 'Kéo'], desc: 'Ném khối nhầy dính zombie, nổ 4 tia thành vũng nhầy 4s', cooldown: 15,
                      range: 650, flyTime: 0.5, radius: 101, duration: 4, slow: 0.6, holdTime: 1, dps: 12, rays: 4 },   // v22 mục 2
      slimeKing:    { element: 'slime', type: 'R', name: 'Vua slime', tags: ['Kéo', 'Cận chiến', 'Hồi phục'], castHeal: 20, desc: 'Hoá slime khổng lồ 6s, nhảy kéo zombie theo, để lại vũng; hồi 20 máu', cooldown: 60,
                      duration: 6, scale: 2, jumpEvery: 0.6, jumpRange: 180, slamRadius: 160, slamDamage: 168, knockback: 500,
                      puddles: 8, puddleRadius: 70, puddleTime: 4, puddleSlow: 0.4 },
      // ---- v21: Không gian (logic: Audio; không chung state với Hỗn loạn: state.spaceOrbs / state.spaceZones) ----
      spaceBurst:   { element: 'space', type: 'Q', name: 'Nổ không gian', tags: ['Liên hoàn', 'Tầm xa'], desc: 'Khối vuông lớn bay xuyên mọi zombie, cuối đường tách 2 khối nhỏ sang 2 bên', cooldown: 14,
                      travel: 460, size: 90, damage: 80, splitTravel: 280, splitSize: 46, splitDamage: 50, speed: 620 },
      spaceTiles:   { element: 'space', type: 'E', name: 'Ô không gian', tags: ['Choáng', 'AOE'], desc: 'Ô vuông ngẫu nhiên (không nhắm zombie): sát thương + choáng', cooldown: 20,
                      duration: 6, interval: 0.3, size: 240, life: 1, damage: 280, stun: 0.6, onZombie: 0.5 },
      spaceBox:     { element: 'space', type: 'R', name: 'Hộp không gian', tags: ['Khống chế', 'Bùng nổ'], desc: 'Hộp khổng lồ ngưng đọng zombie, chém 12 nhát rồi nổ 500', cooldown: 70,
                      size: 560, slashTime: 1.6, slashes: 12, slashDamage: 30, blastDamage: 500 },
      // ---- v16: Thời gian ----
      hourglass:   { element: 'time', type: 'Q', name: 'Đồng hồ cát', tags: ['Di chuyển', 'Bùng nổ'], desc: 'Lưu bóng 7s; dùng: về bóng cũ nhất, cả 7 bóng nổ 180', cooldown: 17,
                     shadowInterval: 1, shadowCount: 7, radius: 130, damage: 180 },
      clockwork:   { element: 'time', type: 'E', name: 'Bánh răng giờ', tags: ['Khống chế', 'AOE'], desc: 'Đồng hồ khổng lồ: kim quét, 12 vạch nổ, ngưng đọng', cooldown: 14,
                     range: 650, radius: 300, sweepTime: 1.2, hitDamage: 40, ticks: 12, burstDamage: 160, stop: 1.5 },
      timeStop:    { element: 'time', type: 'R', name: 'Thời gian ngừng', tags: ['Khống chế', 'Tích luỹ'], desc: 'Zombie đứng im 4s, sát thương tích luỹ rồi ×2.5', cooldown: 65,
                     duration: 4, mul: 2.5 },
      salvation:   { element: 'angel', type: 'R', name: 'Cứu rỗi', tags: ['Liên hoàn', 'Tầm xa', 'Hồi phục'], castHeal: 25, desc: '18 tia sáng giáng xuống zombie, sinh lông vũ tự tìm; hồi 25 máu', cooldown: 70,
                     rays: 18, interval: 0.8, fallTime: 0.35, radius: 110, damage: 36, feathersMin: 6, feathersMax: 8, featherDamage: 6 },
      // ---- v22: Linh hồn (Audio cài) ----
      soulHaunt:   { element: 'soul', type: 'Q', name: 'Ma ám', tags: ['Tích luỹ', 'Triệu hồi', 'Hồi phục'], castHeal: 10, desc: 'Linh hồn lớn gán ma lên zombie; thu ma về gây sát thương; hồi 10 máu', cooldown: 15,
                     range: 538, speed: 520, radius: 46, width: 180, damage: 35, ghostDamage: 30, ghostSpeed: 700, autoRecall: 5 },
      soulWail:    { element: 'soul', type: 'E', name: 'Tiếng than', tags: ['Đẩy', 'Tích luỹ'], desc: 'Hơi thở linh hồn, giật lùi; mạnh hơn lên zombie bị ám', cooldown: 15,
                     range: 420, angleDeg: 75, duration: 1.2, dps: 60, hauntedMul: 1.6, recoil: 260 },
      soulField:   { element: 'soul', type: 'R', name: 'Vực linh hồn', tags: ['Di chuyển', 'AOE'], desc: 'Vòng siêu bự 5s; chạm viền thì dịch chuyển sang đối diện', cooldown: 70,
                     duration: 5, radius: 520, centerDist: 260, damage: 220, edgeBand: 60 },
      // ---- v22: Cực quang ----
      auroraWaves: { element: 'aurora', type: 'Q', name: 'Sóng cực quang', tags: ['Xuyên', 'Tầm xa'], desc: '3 sóng cực quang lớn bay về phía zombie, xuyên qua', cooldown: 14,
                     count: 3, delay: 0.25, speed: 380, range: 760, width: 230, thick: 26, damage: 38, fanDeg: 18 },
      auroraOrbs:  { element: 'aurora', type: 'E', name: 'Cầu cực quang', tags: ['Bùng nổ', 'AOE'], desc: '3 cầu nổ nhiều màu, mỗi cầu bung ra 3 màn cực quang', cooldown: 15,
                     count: 3, interval: 0.4, flight: 0.55, range: 560, scatter: 90, radius: 120, damage: 60,
                     curtains: 3, curtainSpeed: 330, curtainRange: 520, curtainWidth: 140, curtainDamage: 30 },
      auroraStorm: { element: 'aurora', type: 'R', name: 'Bão cực quang', tags: ['Tích luỹ', 'AOE'], desc: 'Tiêu điểm cực quang (0.12/kill): map đổi màu, tia rơi xuống', cooldown: 80,
                     duration: 10, maxPts: 30, ptPerKill: 0.12, warn: 0.9, radius: 75, damage: 90, heal: 5 },
      // ---- v22: Dung nham ----
      lavaBombs:   { element: 'lava', type: 'Q', name: 'Cầu dung nham', tags: ['Đốt', 'AOE'], desc: 'Ném lần lượt 3 cầu, nổ và để lại vũng dung nham đốt', cooldown: 13,
                     count: 3, interval: 0.3, flight: 0.55, range: 650, scatter: 70, radius: 95, damage: 45, poolRadius: 95, poolTime: 4, poolDps: 42 },
      lavaVents:   { element: 'lava', type: 'E', name: 'Ổ dung nham', tags: ['Đốt', 'Bùng nổ'], desc: '5 ổ dung nham ngẫu nhiên, 1s sau nổ và để lại vũng', cooldown: 17,
                     count: 5, spread: 220, delay: 1, radius: 100, damage: 60, poolRadius: 90, poolTime: 4, poolDps: 40 },
      eruption:    { element: 'lava', type: 'R', name: 'Núi lửa phun', tags: ['Bảo vệ', 'Đẩy', 'Đốt'], desc: 'Núi lửa: đẩy lùi, phun 9 cục dung nham, nổ 7 đá; miễn thương', cooldown: 80,
                     riseTime: 2, riseRadius: 420, riseKnock: 900, spitCount: 9, spitInterval: 0.2, spitSpread: 560, flight: 0.7, boomR: 90, boomDmg: 30,
                     poolRadius: 100, poolTime: 5, poolDps: 60, rocks: 7, rockSpread: 620, rockRadius: 110, rockDmg: 90, rockDelay: 0.9, castTime: 5.4 },
      // ---- v22: Thiên nhiên ----
      sporeShot:   { element: 'nature', type: 'Q', name: 'Bào tử nổ', tags: ['Liên hoàn', 'Bùng nổ'], desc: 'Đạn xanh nổ thành 3 cục, mỗi cục nổ thêm 3 cục nữa', cooldown: 14,
                     speed: 640, range: 650, radius: 10, damage: 35, burstR: 60, lobR: 70, lobDmg: 28, lobDmg2: 22, lobFlight: 0.45, lobSpread: 150 },
      leafStorm:   { element: 'nature', type: 'E', name: 'Bão lá', tags: ['Kéo', 'AOE', 'Hồi phục'], castHeal: 8, desc: 'Bão lá hình nón bay tới, gây sát thương và cuốn zombie theo; hồi 8 máu', cooldown: 15,
                     speed: 300, len: 320, angleDeg: 70, life: 2.2, dps: 60, pull: 1, tick: 0.25 },
      rootSurge:   { element: 'nature', type: 'R', name: 'Rễ khổng lồ', tags: ['AOE', 'Khống chế', 'Hồi phục'], castHeal: 20, desc: '7 rễ chồi lên khắp map, mỗi giây quật nơi có zombie, 5s; hồi 20 máu', cooldown: 60,
                     count: 7, spread: 620, riseTime: 0.5, duration: 5, slamEvery: 1, slamRange: 480, slamRadius: 100, slamDmg: 80 },
      // ---- v22: Vũ trụ (Audio cài) ----
      cosmicLeap:  { element: 'cosmos', type: 'Q', name: 'Nhảy đối xứng', tags: ['Di chuyển', 'Bùng nổ'], desc: 'Nhảy tới điểm đối xứng qua con trỏ, 3 vụ nổ tại con trỏ', cooldown: 15,
                     radius: 110, damage: 50, booms: 3, airTime: 0.5, maxDist: 600 },
      meteorShower:{ element: 'cosmos', type: 'E', name: 'Mưa thiên thạch', tags: ['Choáng', 'AOE'], desc: '12 hố thiên thạch, 1s sau rơi: sát thương + choáng', cooldown: 17,
                     count: 12, spread: 480, radius: 120, delay: 1, damage: 90, stun: 1.2 },
      supernova:   { element: 'cosmos', type: 'R', name: 'Siêu tân tinh', tags: ['Kéo', 'Bùng nổ'], desc: 'Hút zombie vào lõi, 3s sau nổ kèm sóng xung kích', cooldown: 65,
                     range: 600, radius: 300, pullSpeed: 260, fuse: 3, damage: 260, shockRadius: 520, shockDamage: 90 }
    },
    loadout: { weapon: 'fireball', Q: 'fireMeteor', E: 'fireOrbit', R: 'fireNova' },
    dash: { speed: 760, duration: 0.16, cooldown: 1.5, iframeExtra: 0.5 },   // v22: +0.5s hồi, +0.3s bất tử khi kết thúc dash
    crit: { chance: 0.04, min: 2, max: 2.5 },                    // v22 (mục 37): chí mạng gốc 4%, ×2..×2.5   // v21: chỉ bất tử TRONG lúc lướt // v9: miễn thương = duration + iframeExtra (0.5s sau dash)
    zombies: {
      normal: { r: 14, color: '#EBA2B5', speed: 70,  hp: 30,   damage: 10, xp: 1,  score: 10  },
      fast:   { r: 9,  color: '#F7C9A8', speed: 135, hp: 15,   damage: 6,  xp: 1,  score: 15  },
      tank:   { r: 24, color: '#B3A5E8', speed: 42,  hp: 120,  damage: 18, xp: 4,  score: 40  },
      boss:   { r: 48, color: '#F08A97', speed: 55,  hp: 1500, damage: 30, xp: 40, score: 500 },   // boss mặc định (dự phòng); boss thật: CONFIG.bosses
      // ---- v21: quái mới (logic: js/enemies.js) ----
      bomber:     { r: 13, color: '#F8B97A', speed: 100, hp: 24,  damage: 8,  xp: 2, score: 20, fuseDist: 60, fuseTime: 0.6, blastR: 90, blastDmg: 22 },      // Quái bom
      spitter:    { r: 13, color: '#B4DDA2', speed: 62,  hp: 40,  damage: 6,  xp: 2, score: 25, keepMin: 280, keepMax: 340, shotEvery: 2.6, shotSpeed: 220, shotDmg: 7, shotR: 10, shotLife: 4 },   // Quái bắn xa
      toxic:      { r: 15, color: '#C9DC74', speed: 64,  hp: 50,  damage: 8,  xp: 2, score: 25, poolR: 70, poolTime: 4, poolDps: 6 },                         // Quái độc: chết để lại vùng ô nhiễm
      greenGiant: { r: 30, color: '#7CCB8A', speed: 30,  hp: 180, damage: 16, xp: 6, score: 60, kids: 3 },                                                      // Khổng lồ xanh: chết sinh 3 zombie hồng (normal)
      pillar:     { r: 36, color: '#E8A0B8', speed: 0,   hp: 750, damage: 0,  xp: 0, score: 0 },                                                              // trụ máu của Magician
      mirror:     { r: 52, color: '#E9E3F7', speed: 60,  hp: 400, damage: 0,  xp: 0, score: 0 }                                                               // bản gương của Mirror Queen
    },
    // v21: 5 miniboss (wave 3, rồi mỗi 5 wave, ngẫu nhiên 1/5, không thông báo). hp ≈ 10× tank. Mỗi cái có kiểu tấn công riêng (js/enemies.js).
    minibosses: {
      warden:     { name: 'Warden',       desc: 'Mỗi 4s phóng sóng âm vào người chơi',        r: 32, hp: 1500, speed: 55, damage: 22, xp: 30, score: 300, color: '#C97B84',
                    every: 4, windup: 0.4, shotSpeed: 500, shotRange: 700, shotR: 38, shotDmg: 40, arcDeg: 50 },
      hunk:       { name: 'Hunk',         desc: 'Súng 6 nòng: mỗi 5s xả loạt đạn 2.5s',        r: 32, hp: 1500, speed: 50, damage: 22, xp: 30, score: 300, color: '#8E9AAF',
                    every: 5, burst: 2.5, rate: 10, spreadDeg: 8, shotSpeed: 430, shotDmg: 8, shotR: 7, shotLife: 3 },
      eyesOfFear: { name: 'Eyes of Fear', desc: 'Mắt bay: tích năng lượng 1s rồi bắn tia laze', r: 32, hp: 1500, speed: 60, damage: 22, xp: 30, score: 300, color: '#B9A3E3',
                    every: 4, charge: 1, lockAt: 0.8, beamLen: 900, beamW: 26, beamLife: 0.4, beamDmg: 48, hover: 340 },
      giant:      { name: 'Giant',        desc: 'Trâu bò, chết sinh 6 Khổng lồ xanh',          r: 40, hp: 3000, speed: 40, damage: 35, xp: 40, score: 400, color: '#7FB89A', kids: 6 },
      wizard:     { name: 'Wizard',       desc: 'Cho 30% zombie trên sân bất tử',              r: 30, hp: 1500, speed: 45, damage: 19, xp: 30, score: 300, color: '#9C8CF0',
                    every: 6, frac: 0.3, keep: 360 }
    },
    // v21: 8 boss (wave 5, 10, 15…; ngẫu nhiên 1/8; wave 5 luôn Tomato, các wave sau Tomato 5%). Rơi 2 linh thạch + 1 chìa gacha. js/bosses.js
    bosses: {
      tomato:      { name: 'Tomato',       desc: 'Húc mạnh về phía người chơi, nhảy dậm tại chỗ',                       r: 70, hp: 3600, speed: 70, damage: 30, xp: 120, score: 1000, color: '#E9564F',
                     chargeDist: 600, chargeSpeed: 900, windup: 0.9, cooldown: 3.0, chargeDmg: 16, knock: 900, repeatChance: 0.05,
                     slamChance: 0.4, slamWarn: 0.9, slamR: 200, slamDmg: 22, slamKnock: 500 },
      magician:    { name: 'Magician',     desc: '3 máu — chỉ mất máu khi phá trụ máu',                r: 56, hp: 100000, speed: 0, damage: 0, xp: 150, score: 1200, color: '#8C7BE3', lives: 3,
                     laserLife: 5, laserWarn: 0.7, laserW: 22, laserDmg: 12, ringR: 110, ringDmg: 16, ringWarn: 1, bombR: 80, bombDmg: 15, bombKnock: 600, bombEvery: 0.35, pillarMul: 25 },
      witch:       { name: 'Witch',        desc: 'Chai độc, hồi sinh zombie hồng, mưa sao băng',       r: 52, hp: 3000, speed: 55, damage: 20, xp: 130, score: 1100, color: '#B07AD8',
                     every: 4.5, bottles: 7, poolR: 140, poolTime: 6, poolDps: 7, poolHeal: 0.04, poolBoost: 0.3, meteorR: 90, meteorDmg: 25, meteorWarn: 0.8, meteorGap: 0.3 },
      lastWarrior: { name: 'Last Warrior', desc: 'Giáp 50% máu, cuồng nộ khi mất giáp',                 r: 64, hp: 3600, speed: 80, damage: 20, xp: 150, score: 1200, color: '#6C7FB8', armorFrac: 0.5, armorReduce: 0.25, rageDmg: 1.3, rageSpeed: 1.35,
                     every: 2.8, waveR: 56, waveSpeed: 520, waveDmg: 18, waveCount: 3, waveSpreadDeg: 22, dashSpeed: 1100, dashDist: 520, dashDmg: 25, dashKnock: 1000, swordR: 110, swordDmg: 35, swordWarn: 1.2, swordCount: 7, swordGap: 0.35 },
      prismWeaver: { name: 'Prism Weaver', desc: 'Ma trận đạn, 6 súng laze, mưa đạn',                   r: 56, hp: 3200, speed: 50, damage: 20, xp: 140, score: 1150, color: '#7EC8E3', every: 3.2, keep: 380,
                     layers: 5, perLayer: 9, fanDeg: 90, matrixSpeed: 160, matrixLife: 10, matrixDmg: 8, layerGap: 0.2, guns: 6, gunMin: 2, gunMax: 5, gunSpeed: 1400, gunDmg: 30, gunLock: 0.25,
                     rainTime: 4, rainEvery: 0.12, rainR: 40, rainDmg: 12, rainWarn: 0.6 },
      twinXP:      { name: 'Twin XP',      desc: '2 con sâu, hạ 1 con trong 10s phải hạ con kia',        r: 56, hp: 2000, speed: 60, damage: 25, xp: 80, score: 700, color: '#D9A65F', reviveWindow: 10, reviveHp: 0.75,
                     every: 3, burrow: 1.2, popWarn: 0.7, popR: 90, popDmg: 25, popKnock: 800, rockSpeed: 420, rockDmg: 15, rockSlow: 0.2, rockSlowTime: 2 },
      mirrorQueen: { name: 'Mirror Queen', desc: 'Bản thật lẫn 3 bản gương; mảnh gương, đổi chỗ, vòng mảnh, tia phản chiếu', r: 52, hp: 3000, speed: 60, damage: 20, xp: 130, score: 1100, color: '#E9E3F7', mirrors: 3, mirrorRespawn: 6,
                     every: 3.4, shardDmg: 8, shardSpeed: 300, shardLife: 4, fan: 3, ringShards: 24, ringGap: 2, ringSpeed: 230, ringDmg: 10, swapGlow: 0.5,
                     beamLen: 1400, beamW: 24, beamWarn: 1, beamLife: 0.35, beamDmg: 18 },
      stormKite:   { name: 'Storm Kite',   desc: 'Diều bay quanh: gió kéo, lưới sét, lốc xoáy',          r: 58, hp: 3000, speed: 120, damage: 0, xp: 130, score: 1100, color: '#8FD3EC', orbit: 380, orbitSpeed: 0.55, every: 3.6,
                     pullTime: 2.5, pull: 120, lanes: 5, laneWarn: 1, laneW: 40, laneDmg: 25, laneLife: 0.25, tornadoTime: 6, tornadoSpeed: 90, tornadoDps: 10, tornadoR: 70, tornadoes: 4 }
    },
    training: { levelUps: 5, waveMin: 5, waveMax: 50 },                  // phòng tập: newGame(…, { training: { id, wave } })
    waves: {
      bossEvery: 5, difficulty: 0.85,            // difficulty: máu zombie (kể cả boss) × difficulty; chu kỳ spawn ÷ difficulty
      growth: 1.035, lateGrowth: 1.05, lateFrom: 12, dmgGrowth: 1.01, speedGrowth: 0.007, speedMulMax: 1.25,   // v24b: dịu hơn (trước 1.04 / 1.055 / +1%)
        // v21: máu & sát thương ×1.04 mỗi wave; tốc chạy +1%/wave (trần ×1.3)
      killBase: 18, killPerWave: 5,              // v21: wave thường cần hạ killBase + killPerWave·wave zombie để qua; wave boss qua khi hạ boss
      minibossFirst: 3, minibossEvery: 5,        // miniboss: wave 3, 8, 13… (không thông báo)
      spawnInterval: 1.0, spawnIntervalDecay: 0.94, spawnIntervalMin: 0.3,   // v24b: trước 0.92 / 0.25
      groupBase: 1, groupPerWaves: 5,                  // v24b: trước 4
      fastFromWave: 2, fastWeightPerWave: 0.10, fastWeightMax: 0.40,
      tankFromWave: 3, tankWeightPerWave: 0.07, tankWeightMax: 0.30,
      bomberFrom: 2, bomberWeight: 0.14, spitterFrom: 4, spitterWeight: 0.10, spitterMax: 5, toxicFrom: 3, toxicWeight: 0.10, giantFrom: 6, giantWeight: 0.05,
      maxAlive: 110, spawnRadius: 760, farDist: 1600            // v21: tối đa 140 zombie sống (không tính boss/miniboss); quái xa hơn farDist được đưa về vòng sinh
    },
    xp: { base: 5, exp: 1.4, orbRadius: 5 },
    coins: { dropChance: { normal: 0.15, fast: 0.15, tank: 0.4, boss: 1 }, value: 1, bossValue: 20, radius: 6 },
    skins: [   // id, tên, màu thân, màu viền, giá (xu) — Core không dùng; Render/Shop đọc
      { id: 'mint',     name: 'Bạc hà',     color: '#9EDCC4', stroke: '#3E3A55', price: 0 },
      { id: 'peach',    name: 'Đào',        color: '#F9C6A8', stroke: '#3E3A55', price: 600 },
      { id: 'sky',      name: 'Trời xanh',  color: '#A9D4F0', stroke: '#3E3A55', price: 600 },
      { id: 'lavender', name: 'Oải hương',  color: '#C9B8EE', stroke: '#3E3A55', price: 600 },
      { id: 'butter',   name: 'Bơ',         color: '#F6E3A1', stroke: '#3E3A55', price: 600 },
      { id: 'rose',     name: 'Hồng phấn',  color: '#F4B6C8', stroke: '#3E3A55', price: 600 },
      { id: 'sage',     name: 'Lá xô thơm', color: '#B9D3A8', stroke: '#3E3A55', price: 600 },
      { id: 'cloud',    name: 'Mây trắng',  color: '#F4F2FA', stroke: '#3E3A55', price: 600 }
    ],
    separation: { strength: 0.5 },
    grid:  { cellSize: 64 },
    pools: { bullets: 512, particles: 2048, xpOrbs: 1024, skillShots: 32, fireZones: 32, puddles: 32, poisonZones: 16,
             bolts: 64, cyclones: 4, storms: 8, pillars: 16,
             soundRings: 48, plasmaFields: 8, crystals: 4, giants: 4, wells: 8, coins: 256, whipSquares: 4,
             lightSwords: 16, lightZones: 16, prisms: 4, suns: 4, sparks: 32, knifeCircles: 4, darkFires: 8, blueFlames: 8, flameLine: 16, hourglasses: 8, dragonSpirits: 12, clockworks: 4, acidPuddles: 48, sketches: 32, acidDiscs: 48, cards: 12, veils: 4, tesseracts: 3, clones: 3, entropies: 2,
             phoenixDives: 4, claws: 8, arrowRain: 64, salvationRays: 24, wingFeathers: 64, enemyShots: 400, beams: 32, blasts: 64, hazards: 40, holyBlasts: 64 },
    fx: { killParticles: 10, hitParticles: 3, particleSpeed: 160, particleLife: 0.5,
          hitFlash: 0.1, squashAmount: 0.25, squashDecay: 6, shakeOnHurt: 6, shakeDecay: 30 },
    score: { perSecond: 1 },
    upgrades: [
      { id: 'fireRate',  name: 'Bắn nhanh',  desc: '+8% tốc độ bắn',          max: 8,  mul: 1.08 },
      { id: 'damage',    name: 'Sát thương', desc: '+7% sát thương',          max: 10, mul: 1.07 },
      { id: 'pierce',    name: 'Đạn xuyên',  desc: 'Xuyên thêm 1 zombie',     max: 5,  add: 1    },
      { id: 'multishot', name: 'Đa nòng',    desc: '+1 viên mỗi phát',        max: 3,  add: 1    },
      { id: 'moveSpeed', name: 'Chạy nhanh', desc: '+10% tốc độ chạy',        max: 5,  mul: 1.1  },
      { id: 'skillDuration', name: 'Trường tồn', desc: '+5% thời gian tồn tại kỹ năng', max: 4, mul: 1.05 },
      { id: 'skillArea',     name: 'Lan rộng',   desc: '+5% phạm vi kỹ năng',           max: 4, mul: 1.05 },
      { id: 'regen',     name: 'Hồi phục',   desc: '+0.1 máu/giây (tối đa +0.4/giây)', max: 4, add: 0.1 },
      { id: 'cooldown',  name: 'Tập trung',  desc: '-7% hồi chiêu kỹ năng',   max: 4,  mul: 0.93 },
      { id: 'heal',      name: 'Băng gạc',  desc: 'Hồi 25 máu',               max: Infinity, add: 25 }
    ],
    // v14: desc của thẻ Đa nòng / Xuyên đổi theo vũ khí (UI đọc upgradeDesc[kind][id]; kind = Core.upgradeKind(id))
    upgradeDesc: {
      area:   { multishot: '+20% phạm vi đòn' },
      range:  { multishot: '+20% tầm đánh' },
      damage: { pierce: '+20% sát thương' },
      chains: { pierce: 'Nảy thêm 1 zombie' },
      bolts:  { multishot: '+1 tia sét' },
      rain:   { multishot: '+2 mũi tên rơi' }
    },
    dazzle: { slow: 0.2, dmgMul: 1.2 },
    acid: { dps: 12, puddleSlow: 0.3, vuln: 1.15, puddleRadius: 45, puddleTime: 2, infect: 2, maxSpread: 12 },          // v18: ctx.applyAcid; vũng lây từ zombie chết (tối đa maxSpread)
    charm: { max: 30, interval: 0.5, retarget: 0.5 },                                               // ctx.charm
    decoy: { range: 400, max: 8 },                                                                  // ctx.decoy
    crate: { first: 45, interval: 75, jitter: 15, fall: 1.5, life: 40, minDist: 300, maxDist: 650, pickRadius: 18, countMin: 1, countMax: 3, spread: 160,
             rewards: { magnet: 0.4, meat: 0.35, coins: 0.25 }, meatHeal: 25, coinValue: 40, magnetTime: 0.6 },   // hòm thính
    accessories: [                                                                                  // thuần trang trí; 4 ô: head, face, back, body (mỗi ô tối đa 1 món); v21: giá ×2 + 10 món mới
      { id: 'bow',      slot: 'head', name: 'Nơ hồng',    price: 100  },  { id: 'flower',   slot: 'head', name: 'Hoa cài',    price: 120  },
      { id: 'beanie',   slot: 'head', name: 'Mũ len',     price: 160  },  { id: 'crown',    slot: 'head', name: 'Vương miện', price: 300 },
      { id: 'horns',    slot: 'head', name: 'Sừng quỷ',   price: 400 },  { id: 'halo',     slot: 'head', name: 'Hào quang',  price: 400 },
      { id: 'blush',    slot: 'face', name: 'Má hồng',    price: 80  },  { id: 'mustache', slot: 'face', name: 'Ria mép',    price: 120  },
      { id: 'glasses',  slot: 'face', name: 'Kính tròn',  price: 140  },  { id: 'shades',   slot: 'face', name: 'Kính râm',   price: 240 },
      { id: 'catTail',  slot: 'back', name: 'Đuôi mèo',        price: 160 },  { id: 'foxTail', slot: 'back', name: 'Đuôi cáo',      price: 240 },
      { id: 'cape',     slot: 'back', name: 'Áo choàng',       price: 300 },  { id: 'angelWings', slot: 'back', name: 'Cánh thiên thần nhỏ', price: 400 },
      { id: 'batWings', slot: 'back', name: 'Cánh dơi',        price: 400 },  { id: 'scarf',  slot: 'body', name: 'Khăn quàng',   price: 140 },
      { id: 'bowtie',   slot: 'body', name: 'Nơ cổ',           price: 100 },  { id: 'sweater', slot: 'body', name: 'Áo len',      price: 220 },
      { id: 'bunnyEars', slot: 'head', name: 'Tai thỏ',        price: 180 },  { id: 'leafWreath', slot: 'head', name: 'Vòng lá',  price: 160 }
    ],
    rarity: {                                                                                       // gacha: quay legend → epic → rare → uncommon → common (phần còn lại)
      tiers: [
        { id: 'legend',   name: 'Huyền thoại', color: '#F6C76B', chance: 1 / 600 },
        { id: 'epic',     name: 'Sử thi',      color: '#C9A3F0', chance: 1 / 80 },
        { id: 'rare',     name: 'Hiếm',        color: '#8EC9F0', chance: 1 / 20 },
        { id: 'uncommon', name: 'Khá',         color: '#9EDCB0', chance: 1 / 3 },
        { id: 'common',   name: 'Thường',      color: '#D8D4E6', chance: null }
      ],
      elements: { fire: 'common', water: 'common', leaf: 'common',
        wind: 'uncommon', lightning: 'uncommon', earth: 'uncommon',
        sound: 'rare', plasma: 'rare', light: 'rare', dark: 'rare', gravity: 'rare',
        dragon: 'epic', phoenix: 'epic', time: 'epic', acid: 'epic', chaos: 'epic', illusion: 'epic', tech: 'epic', soul: 'epic',
        angel: 'legend', demon: 'legend' },   // v22: các hệ bán trong Shop (CONFIG.shopElements) KHÔNG nằm trong gacha
      pullPrice: 60, dupRefund: { common: 5, uncommon: 10, rare: 30, epic: 60, legend: 600 }
    },                                          // Chói lóa (ctx.applyDazzle)
    // v22 (§27.2): hệ chỉ bán trong Shop (không gacha). Giá theo tier: rare 5000 xu + 3 linh thạch · epic 10000 + 5 · legend 45000 + 10
    shopElements: { lava: { tier: 'rare' }, ice: { tier: 'rare' }, nature: { tier: 'rare' }, crystal: { tier: 'rare' }, slime: { tier: 'epic' },
                    cosmos: { tier: 'epic' }, sword: { tier: 'epic' }, aurora: { tier: 'epic' }, space: { tier: 'legend' } },
    shopPrice: { rare: { coins: 5000, stones: 3 }, epic: { coins: 10000, stones: 5 }, legend: { coins: 45000, stones: 10 } },
    // v22b (§28.2): hệ số cân bằng sát thương theo id vũ khí / kỹ năng (Core nhân vào sát thương lúc tung / bắn). Bảng đo ở đầu file.
    balance: {
      fireNova: 1.38, waterball: 1.276, waterVortex: 1.276, waterWall: 1.276, waterSpout: 1.276, pinwheel: 1.9, gale: 1.9,
      galeBurst: 1.9, cyclone: 1.9, brick: 0.854, crushingWalls: 0.854, boulder: 0.854, earthPillars: 0.854, featherWhip: 2.35,
      gravityOrb: 2.35, gravityZone: 2.35, crushingPressure: 2.35, sunOrb: 1.606, shadowDagger: 1.0, knifeCircle: 1.0, darkOrbs: 1.0,
      phoenixFlame: 1.339, blueFlameField: 1.339, flameLine: 1.339, phoenixDive: 1.215, acidFlask: 2.4, acidBomb: 2.4, acidChain: 2.4,
      chaosSketch: 2.0, cardDeck: 2.5, illusionVeil: 2.5, tesseract: 2.5, mirrorClones: 2.5, holySword: 0.459, swordDance: 0.399,
      techTurrets: 0.632, slimeGun: 1.4, slimeMinions: 1.4, slimePool: 1.4, riftWand: 2.6, spaceBurst: 1.9, spaceTiles: 1.9,
      spaceBox: 2.06, soulStaff: 1.516, soulHaunt: 1.516, soulWail: 1.516, soulField: 1.516, auroraVeil: 1.4, auroraWaves: 1.0,
      auroraOrbs: 0.9, obsidian: 1.6, lavaBombs: 1.6, lavaVents: 1.6, eruption: 1.6, rootLash: 0.84, sporeShot: 0.84, leafStorm: 0.84,
      rootSurge: 0.647, planetToss: 1.65, cosmicLeap: 1.7, meteorShower: 1.4, supernova: 3.6, dragonSpirit: 0.45, chaosMix: 0.7,
      entropyBurst: 0.7, chaosFusion: 0.7, swordFall: 0.6, starSlash: 0.6, lightSword: 0.85, lightSwords: 0.85, prismBeam: 0.85,
      fireball: 0.6, fireMeteor: 0.6, fireOrbit: 0.6, magicBranch: 0.9, seedBurst: 0.9, toxicGas: 0.9, lightningRod: 1.28,
      baton: 2.2, echoWave: 2.2, roar: 2.2, soundStage: 2.2, thunderstorm: 1.1, stormClouds: 1.1, electricField: 1.1
    },
    barrier: { radius: 640 },                                    // v22 (mục 8): hàng rào tròn quanh sân boss (tâm = vị trí người chơi lúc boss xuất hiện)
    // v22: phân loại cho relic (Aura bá khí: 'yun' = chiêu/đòn dạng vận (gồng, vận chiêu, tia liên tục); Job application: 'shot' = đạn đạo & ném)
    relicTags: {
      yun: ['galeBurst', 'echoWave', 'gravityOrb', 'fireNova', 'waterSpout', 'soundStage', 'voidLaser', 'dragonRider', 'illusionVeil', 'crystalBlade', 'dragonBreath', 'plasmaSphere', 'electricField', 'deepFreeze', 'dragonClaw', 'angelBow', 'soulBreath', 'auroraStorm'],
      shot: ['fireMeteor', 'seedBurst', 'gale', 'boulder', 'snowflake', 'acidBomb', 'acidChain', 'darkOrbs', 'spaceBurst', 'gravCube', 'hourglass', 'clockwork', 'slimeMinions', 'slimePool', 'floatCrystal', 'lavaBombs', 'sporeShot', 'auroraOrbs', 'planetToss',
             'fireball', 'waterball', 'magicBranch', 'pinwheel', 'brick', 'snowball', 'plasmaBolt', 'oddCrystal', 'phoenixFlame', 'slimeGun', 'acidFlask', 'cardDeck', 'holySword', 'techGun', 'obsidian', 'auroraVeil', 'soulStaff']
    },
    feathers: { speed: 520, turnRate: 10, range: 900, life: 1.8, count: 8 },     // lông vũ tự tìm (ctx.homingFeathers)

    // ---- BỔ SUNG (không có trong SPEC mục 4) — chỉ core.js đọc ----
    core: {
      friction: 9.5,       // /s — vận tốc người chơi tiến tới vận tốc đích, hằng số thời gian 1/friction (~0.1s)
      knockDecay: 6,       // /s — vx,vy knockback của zombie tắt dần theo exp(-knockDecay*dt)
      knockMul: 4,         // nhân weapon.knockback; xung lực chia cho khối lượng zombie (r²/14²)
      overlap: 0.92,       // zombie coi là chồng nhau khi dist < (ra+rb)*overlap
      contactScale: 0.9,   // thu nhỏ vòng chạm zombie→người chơi cho dễ thở
      recoil: 20,          // px/s giật lùi mỗi phát bắn
      hurtKnock: 200,      // px/s đẩy người chơi khi bị chạm
      hashPad: 16,         // dư địa cho vị trí đã dịch kể từ lúc dựng spatial hash
      cameraLerp: 12,      // /s — độ mượt camera bám người chơi
      zombiePoolExtra: 64, // pool zombie = waves.maxAlive + giá trị này (chừa chỗ cho boss)
      orbHitSlots: 32,     // số cầu tối đa có "bộ nhớ lần đánh cuối" trên mỗi zombie (Float64Array cấp 1 lần)
      blastKnock: 700,     // xung lực đẩy lùi của nổ thiên thạch (chia cho khối lượng zombie)
      novaKnock: 900,      // ... của Hoả ngục
      orbitKnock: 120,     // ... của mỗi cú chạm cầu lửa quay
      meteorShake: 8,      // state.shake đặt khi thiên thạch nổ
      novaShake: 18,       // state.shake đặt khi Hoả ngục nổ
      spoutKnock: 500,     // xung lực đẩy lùi của Vòi rồng (chia cho khối lượng zombie)
      spoutShake: 14,      // state.shake khi Vòi rồng giáng xuống
      vortexShake: 4,      // state.shake khi Xoáy nước khép xong
      maxVortexes: 8,      // giới hạn số xoáy cùng lúc (pool nhỏ, cấp lười)
      maxWalls: 4,         // giới hạn số tường cùng lúc
      maxTrees: 4,         // giới hạn số cây đại thụ cùng lúc
      leafRetry: 0.1       // giây chờ giữa hai lần lá tìm mục tiêu nếu chưa có zombie nào trong tầm
    }
  };
})(window.Game);
