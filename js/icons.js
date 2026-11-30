/* icons.js — Model B: icon phẳng cho 11 nguyên tố. Game.Icons.create(elementId, size) → <svg> DOM.
 * Tự vẽ bằng path (viewBox 24×24), viền mực, màu lấy từ Game.CONFIG.colors (main/core/edge suy ra nếu thiếu).
 * Không emoji, không font/ảnh ngoài. Dùng ở nút nguyên tố, thẻ trang bị, ô loadout, ô thanh kỹ năng. */
window.Game = window.Game || {};
(function (Game) {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var ALIAS = { slimeGun: 'slime', slimeMinions: 'slime', slimePool: 'slime', slimeKing: 'slime', riftWand: 'space', spaceBurst: 'space', spaceTiles: 'space', spaceBox: 'space', holySword: 'sword', chaosSketch: 'chaos', clockwork: 'time', cardDeck: 'illusion', loneScythe: 'demon', techGun: 'tech', acidFlask: 'acid', clockHand: 'time', hourglass: 'time', rewind: 'time', timeStop: 'time', dragonSpirit: 'dragon', featherWhip: 'gravity', lightSword: 'light', shadowDagger: 'dark', angelBow: 'angel', dragonClaw: 'dragon', phoenixFlame: 'phoenix', voidLaser: 'dark', sunOrb: 'light', lightning: 'bolt', gravityZone: 'gravity', skillDuration: 'plasma', skillArea: 'crystal' };           // tên khoá màu trong CONFIG.colors khác tên nguyên tố
  var FALLBACK = { fire: '#F4B183', water: '#9CCBEA', leaf: '#A8D5A2', wind: '#BFE3DC', lightning: '#F2E39B', earth: '#D9B99B',
                   sound: '#F5B8D0', ice: '#BFDFF2', plasma: '#D7B4F3', crystal: '#B9E8E0', gravity: '#C9C3E6',
                   light: '#F8E9A8', dark: '#6B5B9A', phoenix: '#8FD0F0', dragon: '#F08A7C', angel: '#FBF3DC',
                   acid: '#B6E36B', chaos: '#E58FB8', illusion: '#D9A7E8', demon: '#D9707F', sword: '#B8C7E0', tech: '#7EE0B5', soul: '#CFC3F2', aurora: '#9BE8D2', lava: '#F29B6B', nature: '#8FCB7A', cosmos: '#8E8BE0', crown: '#F6C76B', relic: '#F6C76B', trophy: '#F6C76B', lock: '#D8D4E6',
                   stone: '#8EC9F0', key: '#F6DD8A', slime: '#8FE3C8', space: '#7C83E8', slimeGun: '#8FE3C8', slimeMinions: '#8FE3C8', slimePool: '#8FE3C8', slimeKing: '#8FE3C8', riftWand: '#7C83E8', spaceBurst: '#7C83E8', spaceTiles: '#7C83E8', spaceBox: '#7C83E8',
                   holySword: '#B8C7E0', chaosSketch: '#E58FB8', clockwork: '#A9D6CF', cardDeck: '#D9A7E8', loneScythe: '#D9707F', techGun: '#7EE0B5', acidFlask: '#B6E36B',
                   time: '#A9D6CF', clockHand: '#A9D6CF', hourglass: '#A9D6CF', rewind: '#A9D6CF', timeStop: '#A9D6CF', dragonSpirit: '#F08A7C',
                   featherWhip: '#C9C3E6', lightSword: '#F8E9A8', shadowDagger: '#6B5B9A', angelBow: '#FBF3DC', dragonClaw: '#F08A7C', phoenixFlame: '#8FD0F0', voidLaser: '#6B5B9A', sunOrb: '#F8E9A8',
                   gravityZone: '#C9C3E6', skillDuration: '#D7B4F3', skillArea: '#B9E8E0' };

  function mix(h, tr, tg, tb, t) {             // trộn hex về phía (tr,tg,tb)
    if (typeof h !== 'string' || h.charAt(0) !== '#' || h.length !== 7) return h;
    var r = parseInt(h.substr(1, 2), 16), g = parseInt(h.substr(3, 2), 16), b = parseInt(h.substr(5, 2), 16);
    return 'rgb(' + Math.round(r + (tr - r) * t) + ',' + Math.round(g + (tg - g) * t) + ',' + Math.round(b + (tb - b) * t) + ')';
  }
  function colors(id) {
    var C = (Game.CONFIG && Game.CONFIG.colors) || {}, E = Game.CONFIG && Game.CONFIG.elements, k = ALIAS[id] || id;
    var main = (E && E[id] && E[id].color) || C[k] || FALLBACK[id] || '#cccccc';
    return { m: main, c: C[k + 'Core'] || mix(main, 255, 255, 255, 0.6), e: C[k + 'Edge'] || mix(main, 62, 58, 85, 0.35),
             ink: C.ink || '#3E3A55' };
  }

  // Mỗi phần tử: [kiểu, d, tô, nét, độ dày?]. kiểu 'p' = path tô + viền; 'l' = nét dày có viền mực.
  // tô/nét: 'm' main, 'c' core, 'e' edge, 'i' mực, '-' không.
  var SHAPES = {
    fire: [
      ['p', 'M12 2.5C13 6.5 18.5 9 18.5 14.5A6.5 6.5 0 0 1 5.5 14.5C5.5 11.5 7.3 10 8.6 8.4C9 10.2 9.9 10.8 10.6 10.8C10.4 7.2 10.9 4.6 12 2.5Z', 'm', 'i'],
      ['p', 'M12 20.5A3.3 3.3 0 0 1 8.7 17.2C8.7 15.5 10.3 14.6 11 13C12 14.2 15.3 15.2 15.3 17.2A3.3 3.3 0 0 1 12 20.5Z', 'c', 'e']
    ],
    water: [
      ['p', 'M12 2.5C12 2.5 5.5 10 5.5 15A6.5 6.5 0 0 0 18.5 15C18.5 10 12 2.5 12 2.5Z', 'm', 'i'],
      ['p', 'M8.8 15A3.2 3.2 0 0 0 11.8 18.2', '-', 'c', 1.8]
    ],
    leaf: [
      ['p', 'M4.5 19.5C3.5 10.5 9.5 4 20 4C20 14.5 14 20.5 4.5 19.5Z', 'm', 'i'],
      ['p', 'M4.5 19.5L15 9M10 14.5L10.5 9.5M12.5 12L16.5 12.5', '-', 'e', 1.3]
    ],
    wind: [
      ['l', 'M3 9.5H14A3 3 0 1 0 11 6.5', 'm'],
      ['l', 'M3 14H19A3 3 0 1 1 16 17', 'c'],
      ['l', 'M3 18.5H9', 'm']
    ],
    lightning: [
      ['p', 'M14 2L5 13.5H11L9.5 22L19 9.5H13Z', 'm', 'i'],
      ['p', 'M13 6.5L9 12.5H12.5L11.8 16.5L15 11H12Z', 'c', '-']
    ],
    earth: [
      ['p', 'M2.5 19.5L9 6.5L13 13.5L15.5 10L21.5 19.5Z', 'm', 'i'],
      ['p', 'M9 6.5L7 10.5L9.3 9.6L10.8 11.3Z', 'c', 'i', 1],
      ['p', 'M5 19.5L9 17.5L12 19.5', '-', 'e', 1.2]
    ],
    sound: [
      ['p', 'M10.5 6L19 4V8L10.5 10Z', 'm', 'i'],
      ['p', 'M10.5 17V6M19 15V4', '-', 'i', 1.6],
      ['p', 'M10.5 17.3A3.3 2.6 -20 1 1 4.2 18.7A3.3 2.6 -20 1 1 10.5 17.3Z', 'm', 'i'],
      ['p', 'M19 15.3A3.3 2.6 -20 1 1 12.7 16.7A3.3 2.6 -20 1 1 19 15.3Z', 'm', 'i']
    ],
    ice: [
      ['l', 'M12 3V21M4.2 7.5L19.8 16.5M19.8 7.5L4.2 16.5', 'm'],
      ['p', 'M12 8.5L15 10.2V13.8L12 15.5L9 13.8V10.2Z', 'c', 'i', 1.3]
    ],
    plasma: [
      ['p', 'M12 6.5A5.5 5.5 0 1 1 12 17.5A5.5 5.5 0 1 1 12 6.5Z', 'm', 'i'],
      ['p', 'M12 9.8A2.2 2.2 0 1 1 12 14.2A2.2 2.2 0 1 1 12 9.8Z', 'c', 'e', 1.2],
      ['p', 'M4.6 17.2A9 3.4 -35 1 0 19.4 6.8A9 3.4 -35 1 0 4.6 17.2Z', '-', 'e', 1.6]
    ],
    light: [                                              // Ánh sáng: mặt trời
      ['l', 'M12 2.5V5M12 19V21.5M2.5 12H5M19 12H21.5M5.3 5.3L7 7M17 17L18.7 18.7M18.7 5.3L17 7M7 17L5.3 18.7', 'm'],
      ['p', 'M12 6.8A5.2 5.2 0 1 1 12 17.2A5.2 5.2 0 1 1 12 6.8Z', 'c', 'i']
    ],
    dark: [                                               // Bóng tối: trăng khuyết + sao
      ['p', 'M16.5 3.5A9 9 0 1 0 20.5 15A7.2 7.2 0 0 1 16.5 3.5Z', 'm', 'i'],
      ['p', 'M18 4.5L18.8 6.6L21 7.4L18.8 8.2L18 10.3L17.2 8.2L15 7.4L17.2 6.6Z', 'c', 'i', 1]
    ],
    phoenix: [                                            // Phượng hoàng: ngọn lửa cánh xoè
      ['p', 'M12 3C13 7 17 8.5 17 13A5 5 0 0 1 7 13C7 10.5 8.8 9.3 9.6 7.5C10.2 8.8 11 9.2 11.4 9.2C11.2 6.8 11.5 4.8 12 3Z', 'm', 'i'],
      ['p', 'M7.6 14.5C4.5 14.5 2.5 12.5 2.5 9.5C5.5 10 7.2 11.5 7.6 14.5ZM16.4 14.5C19.5 14.5 21.5 12.5 21.5 9.5C18.5 10 16.8 11.5 16.4 14.5Z', 'c', 'i', 1.3],
      ['p', 'M12 20.5C10.5 20.5 9.5 19.2 9.5 17.8C9.5 16.8 10.8 16.2 11.2 15.2C11.8 16 14.5 16.6 14.5 17.8C14.5 19.2 13.5 20.5 12 20.5Z', 'c', 'e', 1.1]
    ],
    dragon: [                                             // Rồng: đầu rồng có sừng
      ['p', 'M4 9L7 3.5L9.5 7.5C10.5 7 13.5 7 14.5 7.5L17 3.5L20 9C21 12 20 15.5 17 18L15 21H9L7 18C4 15.5 3 12 4 9Z', 'm', 'i'],
      ['p', 'M8.2 11.5L10.4 12.6M15.8 11.5L13.6 12.6', '-', 'i', 1.6],
      ['p', 'M9.7 16.6H10.4M13.6 16.6H14.3', '-', 'i', 2]
    ],
    angel: [                                              // Thiên thần: vòng hào quang + cánh
      ['p', 'M12 2.8A4 1.6 0 1 1 12 6A4 1.6 0 1 1 12 2.8Z', '-', 'e', 1.6],
      ['p', 'M11 8C7 6.5 3 8 2.5 12C4 13.5 7 14 9.5 13L8 17C10 18 11.2 16.5 11 8Z', 'c', 'i', 1.4],
      ['p', 'M13 8C17 6.5 21 8 21.5 12C20 13.5 17 14 14.5 13L16 17C14 18 12.8 16.5 13 8Z', 'c', 'i', 1.4],
      ['p', 'M12 8A2.6 2.6 0 1 1 12 13.2A2.6 2.6 0 1 1 12 8Z', 'm', 'i', 1.4],
      ['p', 'M9.5 21.5C9.5 17.5 14.5 17.5 14.5 21.5', '-', 'i', 1.6]
    ],
    featherWhip: [                                        // Ô phản trọng: ô vuông có lông vũ nhẹ
      ['p', 'M4 8H20V22H4Z', 'c', 'i', 1.5],
      ['p', 'M18 2C12 3 8 7 7 12C12 11.5 16 8 18 2Z', 'm', 'i'],
      ['p', 'M7 12L14.5 5', '-', 'e', 1.2]
    ],
    lightSword: [
      ['p', 'M5 20C5 11 10 5 20 4C16 7 15 10.5 14.5 12C13 12 9 13 7 15C6 15.5 5.5 18 5 20Z', 'm', 'i'],
      ['p', 'M8 16L4 21', '-', 'i', 2]
    ],
    shadowDagger: [
      ['p', 'M19 3L8.5 14.5L10.5 16.5L21 5Z', 'm', 'i'],
      ['p', 'M6.5 12.5L11.5 17.5M7 18L3.5 21.5', '-', 'i', 2.2]
    ],
    angelBow: [
      ['p', 'M6 3C16 5 20 12 18 21', '-', 'i', 3],
      ['p', 'M6 3C16 5 20 12 18 21', '-', 'c', 1.6],
      ['p', 'M6 3L18 21M3.5 13L12 12L13 3.5', '-', 'e', 1.4]
    ],
    dragonClaw: [
      ['l', 'M6 3L10 20M12 3L14 20M18 3L18.5 20', 'm']
    ],
    phoenixFlame: [
      ['p', 'M3 12C8 6 14 7 21 12C14 17 8 18 3 12Z', 'm', 'i'],
      ['p', 'M8 12C11 9.5 14 10 17 12C14 14 11 14.5 8 12Z', 'c', 'e', 1.1]
    ],
    voidLaser: [
      ['p', 'M2 8H22V16H2Z', 'm', 'i'],
      ['p', 'M2 11H22V13H2Z', 'c', '-']
    ],
    sunOrb: [
      ['p', 'M12 4.5A7.5 7.5 0 1 1 12 19.5A7.5 7.5 0 1 1 12 4.5Z', 'm', 'i'],
      ['p', 'M12 8A4 4 0 1 1 12 16A4 4 0 1 1 12 8Z', 'c', 'e', 1.2],
      ['l', 'M12 1.5V3M12 21V22.5M1.5 12H3M21 12H22.5', 'm']
    ],
    acid: [                                               // Acid: bình thí nghiệm sủi bọt
      ['p', 'M9.5 3H14.5V8.5L19 18.5A2 2 0 0 1 17.2 21.2H6.8A2 2 0 0 1 5 18.5L9.5 8.5Z', 'c', 'i'],
      ['p', 'M7.4 14.8H16.6L18.2 18.4A1.1 1.1 0 0 1 17.2 19.8H6.8A1.1 1.1 0 0 1 5.8 18.4Z', 'm', '-'],
      ['p', 'M8.5 3H15.5', '-', 'i', 2.2],
      ['p', 'M10.6 12.6A1.1 1.1 0 1 1 10.6 14.8A1.1 1.1 0 1 1 10.6 12.6ZM13.8 10.8A1.4 1.4 0 1 1 13.8 13.6A1.4 1.4 0 1 1 13.8 10.8Z', 'm', 'i', 1]
    ],
    chaos: [                                              // Hỗn loạn: hai khối tròn đỏ/xanh chồng nhau
      ['p', 'M9 5A7 7 0 1 1 9 19A7 7 0 1 1 9 5Z', 'm', 'i'],
      ['p', 'M15 5A7 7 0 1 1 15 19A7 7 0 1 1 15 5Z', 'e', 'i'],
      ['p', 'M12 7.6A5.4 5.4 0 0 1 12 16.4A5.4 5.4 0 0 1 12 7.6Z', 'c', 'i', 1.2]
    ],
    illusion: [                                           // Ảo ảnh: lá bài cơ
      ['p', 'M7 3H17A1.5 1.5 0 0 1 18.5 4.5V19.5A1.5 1.5 0 0 1 17 21H7A1.5 1.5 0 0 1 5.5 19.5V4.5A1.5 1.5 0 0 1 7 3Z', 'c', 'i'],
      ['p', 'M12 17C6.5 13 7.8 8 10.2 8C11.3 8 12 8.9 12 9.7C12 8.9 12.7 8 13.8 8C16.2 8 17.5 13 12 17Z', 'm', 'i', 1.3]
    ],
    demon: [                                              // Ác quỷ: đầu có sừng
      ['p', 'M5.5 2.5L10.5 7.5L4.5 10Z', 'm', 'i', 1.4],
      ['p', 'M18.5 2.5L13.5 7.5L19.5 10Z', 'm', 'i', 1.4],
      ['p', 'M12 6.8C16.6 6.8 19.2 10 19.2 13.6C19.2 17.6 16.2 20.8 12 20.8C7.8 20.8 4.8 17.6 4.8 13.6C4.8 10 7.4 6.8 12 6.8Z', 'm', 'i'],
      ['p', 'M8 12.2L10.6 13.4M16 12.2L13.4 13.4M9.5 17.2C11 18.2 13 18.2 14.5 17.2', '-', 'i', 1.6]
    ],
    sword: [                                              // Kiếm
      ['p', 'M12 2L14.6 14H9.4Z', 'c', 'i'],
      ['p', 'M12 4.5V13.5', '-', 'e', 1.1],
      ['p', 'M6.8 14.2H17.2', '-', 'i', 2.6],
      ['p', 'M12 14.5V19.5', '-', 'i', 2.6],
      ['p', 'M12 19.6A1.6 1.6 0 1 1 12 22.8A1.6 1.6 0 1 1 12 19.6Z', 'm', 'i', 1.2]
    ],
    tech: [                                               // Công nghệ: bánh răng
      ['l', 'M12 2.8V5.6M12 18.4V21.2M2.8 12H5.6M18.4 12H21.2M5.5 5.5L7.5 7.5M16.5 16.5L18.5 18.5M18.5 5.5L16.5 7.5M7.5 16.5L5.5 18.5', 'm'],
      ['p', 'M12 6.4A5.6 5.6 0 1 1 12 17.6A5.6 5.6 0 1 1 12 6.4Z', 'm', 'i'],
      ['p', 'M12 9.6A2.4 2.4 0 1 1 12 14.4A2.4 2.4 0 1 1 12 9.6Z', 'c', 'i', 1.3]
    ],
    clockwork: [                                          // Bánh răng thời gian: răng cưa + kim
      ['l', 'M12 2.5V5M12 19V21.5M2.5 12H5M19 12H21.5M5.3 5.3L7 7M17 17L18.7 18.7M18.7 5.3L17 7M7 17L5.3 18.7', 'm'],
      ['p', 'M12 5.8A6.2 6.2 0 1 1 12 18.2A6.2 6.2 0 1 1 12 5.8Z', 'c', 'i'],
      ['p', 'M12 8.4V12L14.6 13.6', '-', 'i', 1.8]
    ],
    cardDeck: [
      ['p', 'M8 5L17.5 7.6L14.8 19.5L5.4 17Z', 'c', 'i', 1.4],
      ['p', 'M10.5 4.2H18.5A1.2 1.2 0 0 1 19.7 5.4V16', '-', 'i', 1.4],
      ['p', 'M10 15C6.8 12.6 7.5 10 9 10.4C9.7 10.6 10 11.3 10.2 11.8C10.6 11 11.4 10.4 12.2 10.8C13.7 11.5 12.6 13.6 10 15Z', 'm', 'i', 1]
    ],
    loneScythe: [
      ['p', 'M6 21L16 4', '-', 'i', 2.6],
      ['p', 'M15 4C20 4.5 22 8.5 21 12C19.8 8.5 17.5 7 14.2 7Z', 'm', 'i', 1.4]
    ],
    techGun: [
      ['p', 'M3 9H15V14H12V18H8V14H3Z', 'm', 'i'],
      ['p', 'M15 11.5H22', '-', 'i', 2.4],
      ['p', 'M15 11.5H22', '-', 'c', 1]
    ],
    holySword: [
      ['p', 'M12 2L14.2 15H9.8Z', 'c', 'i'],
      ['p', 'M6 15.2H18', '-', 'i', 2.6],
      ['p', 'M12 15.4V21', '-', 'i', 2.6]
    ],
    chaosSketch: [
      ['p', 'M5 19L7 14L16.5 4.5A2 2 0 0 1 19.5 7.5L10 17Z', 'm', 'i'],
      ['p', 'M4 21C7 18 9 22 12 19C15 16 17 21 20 18', '-', 'e', 1.6]
    ],
    acidFlask: [
      ['p', 'M9.5 3H14.5V8.5L19 18.5A2 2 0 0 1 17.2 21.2H6.8A2 2 0 0 1 5 18.5L9.5 8.5Z', 'c', 'i'],
      ['p', 'M7.4 14.8H16.6L18.2 18.4A1.1 1.1 0 0 1 17.2 19.8H6.8A1.1 1.1 0 0 1 5.8 18.4Z', 'm', '-']
    ],
    slime: [                                              // Slime: giọt nhầy trong suốt có mắt, bóng, bọt khí
      ['p', 'M12 3.5C15.6 3.5 20.5 9.2 20.5 14.6C20.5 18.6 16.9 20.8 12 20.8C7.1 20.8 3.5 18.6 3.5 14.6C3.5 9.2 8.4 3.5 12 3.5Z', 'm', 'i'],
      ['p', 'M6.2 16.6C7.6 18.6 10 19.4 12 19.4C14 19.4 16.4 18.6 17.8 16.6C15.6 17.6 8.4 17.6 6.2 16.6Z', 'e', '-'],
      ['p', 'M7.6 9.6C8.6 7.6 10.2 6.6 11.4 6.4', '-', 'c', 1.7],
      ['p', 'M9.2 12.8H9.3M14.8 12.8H14.9', '-', 'i', 2.6],
      ['p', 'M10.2 15.8C11.2 16.8 12.8 16.8 13.8 15.8', '-', 'i', 1.4],
      ['p', 'M16.4 8.8H16.5M18 11.2H18.1', '-', 'c', 1.8]
    ],
    slimeGun: [                                           // Súng nhầy: nòng + giọt nhầy rơi
      ['p', 'M3.5 9H16.5L19.5 11.2V14H15L13.5 17.5H9.5L10.5 14H3.5Z', 'c', 'i'],
      ['p', 'M5.5 10.6H15.4', '-', 'm', 1.6],
      ['p', 'M20.4 13.2C21.6 14.8 22 15.6 22 16.4A1.8 1.8 0 0 1 18.6 16.4C18.6 15.6 19.2 14.8 20.4 13.2Z', 'm', 'i', 1.2],
      ['p', 'M11.2 18.6C11.9 19.6 12.2 20.2 12.2 20.7A1.1 1.1 0 0 1 10 20.7C10 20.2 10.5 19.6 11.2 18.6Z', 'm', 'i', 1]
    ],
    slimeMinions: [                                       // Slime con: một lớn hai nhỏ
      ['p', 'M12 4.5C14.6 4.5 17.4 8 17.4 11.4C17.4 14 15 15.4 12 15.4C9 15.4 6.6 14 6.6 11.4C6.6 8 9.4 4.5 12 4.5Z', 'm', 'i'],
      ['p', 'M10.4 9.8H10.5M13.6 9.8H13.7', '-', 'i', 2.2],
      ['p', 'M3.2 19C3.2 16.6 5 15.6 6.6 15.6C8.2 15.6 10 16.6 10 19Z', 'm', 'i', 1.3],
      ['p', 'M14 19C14 16.6 15.8 15.6 17.4 15.6C19 15.6 20.8 16.6 20.8 19Z', 'm', 'i', 1.3]
    ],
    slimePool: [                                          // Bể nhầy: vũng + gợn sóng + bọt
      ['p', 'M3 14.5C3 11.4 7 9.6 12 9.6C17 9.6 21 11.4 21 14.5C21 17.6 17 19.6 12 19.6C7 19.6 3 17.6 3 14.5Z', 'm', 'i'],
      ['p', 'M7 14.4C7 13.2 9.2 12.4 12 12.4C14.8 12.4 17 13.2 17 14.4C17 15.6 14.8 16.4 12 16.4C9.2 16.4 7 15.6 7 14.4Z', 'c', 'i', 1.1],
      ['p', 'M16.4 6.4A1.7 1.7 0 1 1 16.4 9.8A1.7 1.7 0 0 1 16.4 6.4Z', 'c', 'i', 1.1],
      ['p', 'M8.4 4.8A1.2 1.2 0 1 1 8.4 7.2A1.2 1.2 0 0 1 8.4 4.8Z', 'c', 'i', 1]
    ],
    slimeKing: [                                          // Vua slime: giọt khổng lồ đội vương miện
      ['p', 'M12 6.5C16 6.5 20.8 10.8 20.8 15.6C20.8 19 17 21 12 21C7 21 3.2 19 3.2 15.6C3.2 10.8 8 6.5 12 6.5Z', 'm', 'i'],
      ['p', 'M9 14.2H9.1M15 14.2H15.1', '-', 'i', 2.6],
      ['p', 'M10.2 17.4C11.2 18.4 12.8 18.4 13.8 17.4', '-', 'i', 1.4],
      ['p', 'M7.6 6.4L7.2 1.8L10 4L12 1.4L14 4L16.8 1.8L16.4 6.4Z', 'c', 'i', 1.3]
    ],
    space: [                                              // Không gian: ô vuông nghiêng + sao
      ['p', 'M12 2.5L21.5 12L12 21.5L2.5 12Z', 'm', 'i'],
      ['p', 'M12 7L13.2 10.8L17 12L13.2 13.2L12 17L10.8 13.2L7 12L10.8 10.8Z', 'c', 'i', 1.1]
    ],
    soul: [                                               // Linh hồn: con ma
      ['p', 'M12 3C16.4 3 19 6.4 19 10.5V20L16.3 18L14.2 20.5L12 18.2L9.8 20.5L7.7 18L5 20V10.5C5 6.4 7.6 3 12 3Z', 'm', 'i'],
      ['p', 'M9.3 10.5H9.4M14.7 10.5H14.8', '-', 'i', 2.6],
      ['p', 'M8.3 6.6C9.2 5.6 10.4 5.2 11.4 5.2', '-', 'c', 1.5]
    ],
    aurora: [                                             // Cực quang: ba dải sóng
      ['l', 'M3 8C6 4 9 12 12 8C15 4 18 12 21 8', 'm'],
      ['l', 'M3 13C6 9 9 17 12 13C15 9 18 17 21 13', 'c'],
      ['l', 'M3 18C6 14 9 22 12 18C15 14 18 22 21 18', 'e']
    ],
    lava: [                                               // Dung nham: núi lửa
      ['p', 'M2.5 21L9 8H15L21.5 21Z', 'm', 'i'],
      ['p', 'M9 8H15L14 10.5L12 9.5L10 10.5Z', 'c', 'i', 1.2],
      ['p', 'M12 9.5V21M9 15L10.5 21M15 15L13.5 21', '-', 'i', 1],
      ['p', 'M12 2.5C13.6 4.2 14.4 5.4 12 7.2C9.6 5.4 10.4 4.2 12 2.5Z', 'c', 'i', 1.2]
    ],
    nature: [                                             // Thiên nhiên: mầm cây
      ['p', 'M12 21V11', '-', 'i', 2],
      ['p', 'M12 12C12 7 8 4.5 3.5 5C3.5 10 7 12.5 12 12Z', 'm', 'i'],
      ['p', 'M12 15C12 10 15.5 7 20.5 7.5C20.5 12.5 17 15.5 12 15Z', 'c', 'i'],
      ['p', 'M8 21H16', '-', 'i', 2]
    ],
    cosmos: [                                             // Vũ trụ: hành tinh có vành
      ['p', 'M12 4.5A7.5 7.5 0 1 1 12 19.5A7.5 7.5 0 0 1 12 4.5Z', 'm', 'i'],
      ['p', 'M2.5 15C2.5 12.5 7 10 12 10C17 10 21.5 12.5 21.5 15C21.5 17.5 17 19 12 19C7 19 2.5 17.5 2.5 15Z', '-', 'i', 1.6],
      ['p', 'M5 10.5L5.1 10.5M19 6L19.1 6M17 21L17.1 21', '-', 'i', 2.2]
    ],
    crown: [
      ['p', 'M3 18L2.5 7L8 11.5L12 4L16 11.5L21.5 7L21 18Z', 'm', 'i'],
      ['p', 'M3.5 20.5H20.5', '-', 'i', 2.2]
    ],
    relic: [
      ['p', 'M12 2.5L20 8L17.5 20.5H6.5L4 8Z', 'm', 'i'],
      ['p', 'M12 2.5L9 8L12 20.5L15 8Z', 'c', 'i', 1.1],
      ['p', 'M4 8H20', '-', 'i', 1.1]
    ],
    trophy: [
      ['p', 'M7 3.5H17V10A5 5 0 0 1 7 10Z', 'm', 'i'],
      ['p', 'M7 5.5H3.5C3.5 9 5 10.5 7.5 11M17 5.5H20.5C20.5 9 19 10.5 16.5 11', '-', 'i', 1.5],
      ['p', 'M12 15V18.5M8 20.5H16', '-', 'i', 2.2]
    ],
    lock: [
      ['p', 'M5 10.5H19V20.5H5Z', 'm', 'i'],
      ['p', 'M8 10.5V7.5A4 4 0 0 1 16 7.5V10.5', '-', 'i', 2]
    ],
    stone: [                                              // linh thạch: kim cương xanh
      ['p', 'M7 4H17L21 10L12 21L3 10Z', 'm', 'i'],
      ['p', 'M7 4L9.5 10H3M17 4L14.5 10H21M9.5 10L12 21L14.5 10Z', '-', 'i', 1.1],
      ['p', 'M9.5 10H14.5L12 4Z', 'c', '-']
    ],
    key: [                                                // chìa khoá gacha
      ['p', 'M8 5A4 4 0 1 1 8 13A4 4 0 1 1 8 5Z', 'm', 'i'],
      ['p', 'M11 11L21 21M17 17L19.5 14.5M20 20L22 18', '-', 'i', 2],
      ['p', 'M8 7.5A1.5 1.5 0 1 1 8 10.5A1.5 1.5 0 1 1 8 7.5Z', 'c', 'i', 1]
    ],
    time: [                                               // Thời gian: mặt đồng hồ
      ['p', 'M12 2.8A9.2 9.2 0 1 1 12 21.2A9.2 9.2 0 1 1 12 2.8Z', 'c', 'i'],
      ['p', 'M12 2.8A9.2 9.2 0 1 1 12 21.2A9.2 9.2 0 1 1 12 2.8Z', '-', 'm', 1.2],
      ['p', 'M12 6.5V12L15.8 14.2', '-', 'i', 2],
      ['p', 'M12 4.6V5.6M19.4 12H18.4M12 19.4V18.4M4.6 12H5.6', '-', 'i', 1.4]
    ],
    clockHand: [
      ['p', 'M4 12A7 7 0 1 1 18 12A7 7 0 1 1 4 12Z', 'c', 'i', 1.5],
      ['p', 'M11 12V7.5M11 12L14 13.5', '-', 'i', 1.6],
      ['p', 'M16 10L22 12L16 14Z', 'm', 'i', 1.3]
    ],
    hourglass: [
      ['p', 'M7 3C7 9 12 10 12 12C12 14 7 15 7 21H17C17 15 12 14 12 12C12 10 17 9 17 3Z', 'c', 'i'],
      ['p', 'M9.3 20.5C9.6 18.2 12 17 12 17C12 17 14.4 18.2 14.7 20.5Z', 'm', '-'],
      ['p', 'M5.5 3H18.5M5.5 21H18.5', '-', 'i', 2]
    ],
    rewind: [
      ['p', 'M20 12A8 8 0 1 1 12 4C14.6 4 16.8 5.2 18.2 7', '-', 'i', 3.4],
      ['p', 'M20 12A8 8 0 1 1 12 4C14.6 4 16.8 5.2 18.2 7', '-', 'm', 1.8],
      ['p', 'M20.5 3.5L19 8.6L14 7.2Z', 'm', 'i', 1.3],
      ['p', 'M12 8V12L9.5 13.5', '-', 'i', 1.6]
    ],
    timeStop: [
      ['p', 'M12 2.8A9.2 9.2 0 1 1 12 21.2A9.2 9.2 0 1 1 12 2.8Z', 'c', 'i'],
      ['p', 'M9.2 8.2H10.8V15.8H9.2ZM13.2 8.2H14.8V15.8H13.2Z', 'm', 'i', 1.3]
    ],
    dragonSpirit: [
      ['p', 'M3 17C6 8 10 20 13 11C15 6 19 8 20 5', '-', 'i', 4.6],
      ['p', 'M3 17C6 8 10 20 13 11C15 6 19 8 20 5', '-', 'm', 2.6],
      ['p', 'M18 3L21.5 4.8L20.8 8.2L17.6 7Z', 'm', 'i', 1.3],
      ['p', 'M19 5.8H19.8', '-', 'i', 1.8]
    ],
    gravityZone: [                                        // Nhẹ như không: lông vũ lướt dài
      ['p', 'M21 3C12.5 3.5 6.5 9.5 5.5 18.5C12 18 18 12.5 21 3Z', 'm', 'i'],
      ['p', 'M5.5 18.5L16 8M10 13.6L13.5 14M13 10.4L15.6 11.2', '-', 'e', 1.3],
      ['p', 'M2 13H7M3 17H5.5M7.5 21.5H12', '-', 'i', 1.7]
    ],
    skillDuration: [                                      // Trường tồn: đồng hồ cát
      ['p', 'M7 3C7 9 12 10 12 12C12 14 7 15 7 21H17C17 15 12 14 12 12C12 10 17 9 17 3Z', 'c', 'i'],
      ['p', 'M9.3 20.5C9.6 18.2 12 17 12 17C12 17 14.4 18.2 14.7 20.5Z', 'm', '-'],
      ['p', 'M5.5 3H18.5M5.5 21H18.5', '-', 'i', 2]
    ],
    skillArea: [                                          // Lan rộng: vòng tròn nở
      ['p', 'M12 2A10 10 0 1 1 12 22A10 10 0 1 1 12 2Z', '-', 'e', 1.4],
      ['p', 'M12 5.8A6.2 6.2 0 1 1 12 18.2A6.2 6.2 0 1 1 12 5.8Z', 'c', 'i', 1.6],
      ['p', 'M12 9.2A2.8 2.8 0 1 1 12 14.8A2.8 2.8 0 1 1 12 9.2Z', 'm', 'i', 1.5]
    ],
    crystal: [
      ['p', 'M12 2.5L19 9L12 21.5L5 9Z', 'm', 'i'],
      ['p', 'M12 2.5L9.5 9H5Z', 'c', 'i', 1.2],
      ['p', 'M5 9H19M9.5 9L12 21.5L14.5 9L12 2.5', '-', 'e', 1.2]
    ],
    gravity: [
      ['p', 'M7.5 2.5L12 6.5L16.5 2.5M7.5 7.5L12 11.5L16.5 7.5', '-', 'i', 1.9],
      ['p', 'M12 11.5A5 5 0 1 1 12 21.5A5 5 0 1 1 12 11.5Z', 'm', 'i'],
      ['p', 'M8.8 17.3C10 19.6 14 19.6 15.2 17.3', '-', 'e', 1.3],
      ['p', 'M4 23H20', '-', 'i', 1.5]
    ]
  };

  function node(tag, attrs) {
    var n = document.createElementNS(NS, tag), k;
    for (k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function pick(co, key) { return key === 'm' ? co.m : key === 'c' ? co.c : key === 'e' ? co.e : key === 'i' ? co.ink : 'none'; }

  // ---- v23: icon riêng cho từng relic. relic_el_<hệ> = viên ngọc khung vàng + icon hệ; relic_crown_<boss> = vương miện màu boss; còn lại vẽ đúng đồ vật ----
  var CROWN_COL = { tomato: '#E76F51', magician: '#8E6BD8', witch: '#6B8F3E', lastWarrior: '#B8C7E0', prismWeaver: '#F5B8D0', twinXP: '#8EC9F0', mirrorQueen: '#CFE8F2', stormKite: '#9BE8D2' };
  var RELIC_SHAPES = {
    reserve: [['p', 'M10 3H14V8H10Z', 'c', 'i'], ['p', 'M8 8H16V20.5A1.5 1.5 0 0 1 14.5 22H9.5A1.5 1.5 0 0 1 8 20.5Z', 'm', 'i'], ['p', 'M8.4 14H15.6', '-', 'c', 1.6], ['p', 'M9 4.5H15', '-', 'i', 1.4]],
    shipper: [['p', 'M3 14C3 11 5 8.5 8 8.5H11V11.5L17 13.5C19.5 14.3 21 16 21 19H3Z', 'm', 'i'], ['p', 'M3 19H21V21H3Z', 'e', 'i', 1.2], ['p', 'M12.5 14.5L16 15.8M11.5 16.8L14.5 18', '-', 'i', 1.2]],
    creeper: [['p', 'M4 4H20V20H4Z', 'm', 'i'], ['p', 'M7 8H10.5V11.5H7ZM13.5 8H17V11.5H13.5Z', 'i', '-'], ['p', 'M10.5 12.5H13.5V14.5H15V19H12.8V17H11.2V19H9V14.5H10.5Z', 'i', '-']],
    vest: [['p', 'M7 3L12 5.2L17 3L21 7.5L19 11V21H5V11L3 7.5Z', 'm', 'i'], ['p', 'M12 5.2V21M8 12H16', '-', 'i', 1.1], ['p', 'M7.5 16L10 18M16.5 16L14 18', '-', 'e', 1.3]],
    scope: [['p', 'M12 3A9 9 0 1 1 12 21A9 9 0 0 1 12 3Z', 'c', 'i'], ['p', 'M12 1V9M12 15V23M1 12H9M15 12H23', '-', 'i', 1.5], ['p', 'M12 10.5A1.5 1.5 0 1 1 12 13.5A1.5 1.5 0 0 1 12 10.5Z', 'm', 'i', 1.1]],
    magnet: [['p', 'M5 3H9V13A3 3 0 0 0 15 13V3H19V13A7 7 0 0 1 5 13Z', 'm', 'i'], ['p', 'M5 3H9V7H5ZM15 3H19V7H15Z', 'c', 'i', 1.2]],
    tailor: [['p', 'M12 3.5A8.5 8.5 0 1 1 12 20.5A8.5 8.5 0 0 1 12 3.5Z', 'm', 'i'], ['p', 'M12 8A4 4 0 1 1 12 16A4 4 0 0 1 12 8Z', 'c', 'i', 1.2], ['p', 'M12 3.5V6M20.5 12H18M12 20.5V18M3.5 12H6', '-', 'i', 1.3], ['p', 'M12 12L19 18.5L21 17', '-', 'e', 1.6]],
    vip: [['p', 'M9 3H15V6L18 20A2 2 0 0 1 16 22H8A2 2 0 0 1 6 20L9 6Z', 'm', 'i'], ['p', 'M7.3 14H16.7L17.6 19.4A1 1 0 0 1 16.6 20.6H7.4A1 1 0 0 1 6.4 19.4Z', 'c', '-'], ['p', 'M12 15L12.9 17L15 17.2L13.4 18.5L13.9 20.5L12 19.4L10.1 20.5L10.6 18.5L9 17.2L11.1 17Z', 'm', 'i', 0.9]],
    shield: [['p', 'M12 2L20 5V12C20 17 16 20.5 12 22C8 20.5 4 17 4 12V5Z', 'm', 'i'], ['p', 'M13 6L8.5 13H12L11 18L15.5 11H12Z', 'c', 'i', 1.1]],
    hellfire: [['p', 'M12 2C13 6 18 8 18 14A6 6 0 0 1 6 14C6 11 8 10 9 7C10 9 11 9 11 9C11 6 11 4 12 2Z', 'm', 'i'], ['p', 'M12 11C12.5 13 15 14 15 16.5A3 3 0 0 1 9 16.5C9 14.5 11 14 12 11Z', 'c', 'i', 1.2]],
    angels: [['p', 'M4 19C4 12 8 8.5 12 8.5C16 8.5 20 12 20 19C17 16 15 16 12 18C9 16 7 16 4 19Z', 'c', 'i'], ['p', 'M8 5.2C8 3.8 9.8 3 12 3C14.2 3 16 3.8 16 5.2C16 6.6 14.2 7.4 12 7.4C9.8 7.4 8 6.6 8 5.2Z', '-', 'm', 2]],
    aura: [['p', 'M12 2.5A9.5 9.5 0 1 1 12 21.5A9.5 9.5 0 0 1 12 2.5Z', '-', 'm', 2], ['p', 'M12 6A6 6 0 1 1 12 18A6 6 0 0 1 12 6Z', '-', 'e', 1.6], ['p', 'M12 8.5L14.2 12L12 15.5L9.8 12Z', 'm', 'i', 1.2]],
    jobapp: [['p', 'M3 8H21V20H3Z', 'm', 'i'], ['p', 'M9 8V5H15V8', '-', 'i', 1.8], ['p', 'M3 13.5H21', '-', 'i', 1.3], ['p', 'M10.5 12H13.5V15H10.5Z', 'c', 'i', 1.1]],
    joy: [['p', 'M6 3H18L21 8V19H3V8Z', 'c', 'i'], ['p', 'M12 18C6.5 14.2 7 10 9.6 10C11 10 12 10.9 12 12C12 10.9 13 10 14.4 10C17 10 17.5 14.2 12 18Z', 'm', 'i', 1.3]],
    smartwatch: [['p', 'M8 2H16V6H8ZM8 18H16V22H8Z', 'e', 'i', 1.3], ['p', 'M6 6H18V18H6Z', 'm', 'i'], ['p', 'M12 8.5V12L14.5 13.5', '-', 'i', 1.5]],
    book: [['p', 'M3 5C7 4 10 5 12 7C14 5 17 4 21 5V19C17 18 14 19 12 21C10 19 7 18 3 19Z', 'm', 'i'], ['p', 'M12 7V21', '-', 'i', 1.2], ['p', 'M5.5 8.5C7.5 8.2 9 8.6 10 9.6M14 9.6C15 8.6 16.5 8.2 18.5 8.5', '-', 'c', 1.2]],
    coffee: [['p', 'M5 9H17V16A4 4 0 0 1 13 20H9A4 4 0 0 1 5 16Z', 'm', 'i'], ['p', 'M17 11H19A2 2 0 0 1 19 15H17', '-', 'i', 1.6], ['p', 'M8 3.5C7 5 9 6 8 7.5M12 3.5C11 5 13 6 12 7.5', '-', 'e', 1.3]],
    poker: [['p', 'M12 2.5A9.5 9.5 0 1 1 12 21.5A9.5 9.5 0 0 1 12 2.5Z', 'm', 'i'], ['p', 'M12 7C14.3 10 17 11 17 13.5A2.5 2.5 0 0 1 12.6 15C12.8 16.5 13.3 17.3 14 18H10C10.7 17.3 11.2 16.5 11.4 15A2.5 2.5 0 0 1 7 13.5C7 11 9.7 10 12 7Z', 'i', '-']],
    gauntlet: [['p', 'M6 10.5H18V18A3 3 0 0 1 15 21H9A3 3 0 0 1 6 18Z', 'm', 'i'], ['p', 'M6 10.5V7.5A1.5 1.5 0 0 1 9 7.5V10.5M9 10.5V6A1.5 1.5 0 0 1 12 6V10.5M12 10.5V6.5A1.5 1.5 0 0 1 15 6.5V10.5M15 10.5V8A1.5 1.5 0 0 1 18 8V10.5', 'c', 'i', 1.3], ['p', 'M6 15H18', '-', 'i', 1.1]],
    helmet: [['p', 'M3 15C3 8 7 4 12 4C17 4 21 8 21 15Z', 'm', 'i'], ['p', 'M2 15H22V18H2Z', 'e', 'i', 1.3], ['p', 'M8 7.5C9 6.5 10.5 6 11.5 6', '-', 'c', 1.5]],
    herb: [['p', 'M12 21V9', '-', 'i', 2], ['p', 'M12 12C12 7 8 5 4 5C4 10 7 12 12 12Z', 'm', 'i'], ['p', 'M12 15C12 10 16 8 20 8C20 13 17 15 12 15Z', 'c', 'i'], ['p', 'M8 21H16', '-', 'i', 2]],
    leech: [['p', 'M12 3C16 9 18 12 18 15A6 6 0 0 1 6 15C6 12 8 9 12 3Z', 'm', 'i'], ['p', 'M9.5 13.5C10 15.5 11.5 16.5 13 16.3', '-', 'c', 1.6], ['p', 'M9.5 17.5L10.2 20M14.5 17.5L13.8 20', '-', 'i', 1.3]]
  };
  var RELIC_COL_INIT = { reserve: '#9CCBEA', shipper: '#F6C76B', creeper: '#8FCB7A', vest: '#9AA7C7', scope: '#C9C3E6', magnet: '#E58A8A', tailor: '#F5B8D0', vip: '#B6E36B', shield: '#8EC9F0', hellfire: '#F29B6B', angels: '#FBF3DC', aura: '#D7B4F3', jobapp: '#C4A484', joy: '#F5B8D0', smartwatch: '#7EE0B5', book: '#E8C08C', coffee: '#B98B6B', poker: '#F6D365', gauntlet: '#B8C7E0', helmet: '#9FB88A', herb: '#8FCB7A', leech: '#D9533E' };
  (function () { var k; for (k in RELIC_COL_INIT) FALLBACK['relic_' + k] = RELIC_COL_INIT[k]; })();
  function relicSvg(id, size) {
    var rid = id.slice(6), svg = node('svg', { viewBox: '0 0 24 24', width: size || 20, height: size || 20, 'aria-hidden': 'true', focusable: 'false' }), i, s, inner, el, parts, co, ink = colors('fire').ink;
    svg.setAttribute('class', 'el-icon relic-icon'); svg.style.flex = 'none';
    if (rid.indexOf('el_') === 0) {                         // ngọc khung vàng + icon hệ
      el = rid.slice(3);
      svg.appendChild(node('path', { d: 'M12 1.5L22 8.5L18.5 22.5H5.5L2 8.5Z', fill: '#F6D77A', stroke: ink, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }));
      svg.appendChild(node('path', { d: 'M12 4L19.4 9.2L16.8 20.2H7.2L4.6 9.2Z', fill: '#FFF6D8', stroke: '#C9A43E', 'stroke-width': 1, 'stroke-linejoin': 'round' }));
      inner = create(el, 12); inner.setAttribute('x', 6); inner.setAttribute('y', 7.5); svg.appendChild(inner);
      return svg;
    }
    if (rid.indexOf('crown_') === 0) {                      // vương miện màu boss
      co = CROWN_COL[rid.slice(6)] || '#F6C76B';
      parts = [['M2.5 19L2 7L8 12L12 3.5L16 12L22 7L21.5 19Z', co, 1.6], ['M3 21.5H21', 'none', 2.2], ['M12 11.5A1.6 1.6 0 1 1 12 14.7A1.6 1.6 0 0 1 12 11.5Z', '#FFFFFF', 1.2]];
      for (i = 0; i < parts.length; i++) svg.appendChild(node('path', { d: parts[i][0], fill: parts[i][1], stroke: ink, 'stroke-width': parts[i][2], 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      return svg;
    }
    parts = RELIC_SHAPES[rid] || RELIC_SHAPES.vip; co = colors('relic_' + rid);
    for (i = 0; i < parts.length; i++) {
      s = parts[i];
      svg.appendChild(node('path', { d: s[1], fill: pick(co, s[2]), stroke: pick(co, s[3]), 'stroke-width': s[4] || 1.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
    }
    return svg;
  }

  function create(elementId, size) {
    if (typeof elementId === 'string' && elementId.indexOf('relic_') === 0) return relicSvg(elementId, size);
    var co = colors(elementId), parts = SHAPES[elementId] || SHAPES.fire;
    var svg = node('svg', { viewBox: '0 0 24 24', width: size || 20, height: size || 20, 'aria-hidden': 'true', focusable: 'false' });
    svg.setAttribute('class', 'el-icon');
    svg.style.flex = 'none';
    for (var i = 0; i < parts.length; i++) {
      var s = parts[i];
      if (s[0] === 'l') {                                  // nét dày: mực bên dưới, màu hệ phía trên
        svg.appendChild(node('path', { d: s[1], fill: 'none', stroke: co.ink, 'stroke-width': 4.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
        svg.appendChild(node('path', { d: s[1], fill: 'none', stroke: pick(co, s[2]), 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      } else {
        svg.appendChild(node('path', { d: s[1], fill: pick(co, s[2]), stroke: pick(co, s[3]), 'stroke-width': s[4] || 1.5,
                                       'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
      }
    }
    return svg;
  }

  function has(id) { return !!SHAPES[id] || (typeof id === 'string' && id.indexOf('relic_') === 0); }
  Game.Icons = { create: create, has: has };
})(window.Game);
