// MecFight – game data: arena, weapons, chassis, body layout.
'use strict';

let VIEW_W = 1280; // HUD units; on a full-screen phone these follow the screen shape
let VIEW_H = 720;
const GROUND_Y = 600;
const GRAVITY = 1800;
const JET_FORCE = 3300;
const TAU = Math.PI * 2;

// Body parts. f = grammatically feminine (for Hebrew messages).
const PARTS = {
  head:  { name: 'ראש',      f: false },
  chest: { name: 'חזה',      f: false },
  larm:  { name: 'יד שמאל',  f: true },
  rarm:  { name: 'יד ימין',  f: true },
  lleg:  { name: 'רגל שמאל', f: true },
  rleg:  { name: 'רגל ימין', f: true },
};
const PART_KEYS = ['head', 'chest', 'larm', 'rarm', 'lleg', 'rleg'];
// Order used when a shot lands where parts overlap.
const HIT_ORDER = ['head', 'larm', 'rarm', 'chest', 'lleg', 'rleg'];

// Layout of a mech facing right, scale 1, origin at the feet. [x, y, w, h]
// "larm"/"lleg" are on the back side, "rarm"/"rleg" on the side facing the enemy.
const LAYOUT = {
  head:  [-14, -170, 28, 27],
  chest: [-32, -144, 64, 68],
  larm:  [-60, -142, 26, 60],
  rarm:  [34, -142, 26, 60],
  lleg:  [-30, -78, 22, 78],
  rleg:  [8, -78, 22, 78],
};

// Weapon mount points: the part a weapon is attached to, and its own hit box.
const MOUNTS = {
  rarm:  { part: 'rarm',  r: [36, -94, 22, 30] },
  larm:  { part: 'larm',  r: [-58, -94, 22, 30] },
  rsh:   { part: 'rarm',  r: [30, -170, 32, 24] },
  lsh:   { part: 'larm',  r: [-62, -170, 32, 24] },
  chest: { part: 'chest', r: [-13, -114, 26, 18] },
};

// type: beam = instant hit, shell/bullet/slug = travelling projectile, missile = arcing salvo,
// flame = short-range stream that also heats the target, scatter = shotgun pellets,
// plasma = slow ball with area damage, mortar = high lobbed shell with area damage.
// pref = the range an AI pilot likes to fight at with this weapon.
const WEAPONS = {
  laser:    { name: 'לייזר בינוני', type: 'beam',    dmg: 6,   cd: 1.1,  heat: 8,    spread: 7,  hp: 14, color: '#ff5b3d', width: 4, pref: 500 },
  pulse:    { name: 'לייזר פולסים', type: 'beam',    dmg: 3,   cd: 0.5,  heat: 3.5,  spread: 5,  hp: 11, color: '#5fe6ff', width: 3, pref: 400 },
  heavy:    { name: 'לייזר כבד',    type: 'beam',    dmg: 11,  cd: 2.2,  heat: 15,   spread: 6,  hp: 16, color: '#ff3d7a', width: 6, pref: 520 },
  ac:       { name: 'תותח אוטומטי', type: 'shell',   dmg: 9,   cd: 1.7,  heat: 2.5,  spread: 9,  hp: 16, speed: 1500, ammo: 40, pref: 500 },
  mg:       { name: 'מקלע',         type: 'bullet',  dmg: 0.9, cd: 0.11, heat: 0.25, spread: 14, hp: 10, speed: 1900, ammo: 500, pref: 340 },
  scatter:  { name: 'תותח רסס',     type: 'scatter', dmg: 1.6, cd: 1.6,  heat: 4,    spread: 44, hp: 14, speed: 1700, ammo: 30, count: 7, pref: 280 },
  missiles: { name: 'מטח טילים',    type: 'missile', dmg: 2,   cd: 3.6,  heat: 7,    spread: 34, hp: 14, speed: 700, ammo: 16, count: 5, pref: 650 },
  srm:      { name: 'טילים מונחים', type: 'missile', dmg: 2.5, cd: 3,    heat: 5,    spread: 22, hp: 12, speed: 820, ammo: 14, count: 4, homing: true, pref: 450 },
  rail:     { name: 'תותח מסילה',   type: 'slug',    dmg: 16,  cd: 4,    heat: 3,    spread: 5,  hp: 18, speed: 3200, ammo: 14, pref: 650 },
  flamer:   { name: 'להביור',       type: 'flame',   dmg: 1.1, cd: 0.08, heat: 0.9,  spread: 16, hp: 12, range: 330, heatTarget: 2.2, pref: 230 },
  plasma:   { name: 'מטול פלזמה',   type: 'plasma',  dmg: 12,  cd: 3,    heat: 12,   spread: 8,  hp: 16, speed: 650, splash: 46, pref: 450 },
  mortar:   { name: 'מרגמה',        type: 'mortar',  dmg: 10,  cd: 4.5,  heat: 3,    spread: 26, hp: 14, speed: 520, ammo: 12, splash: 54, pref: 700 },
  // look = a model of its own instead of the type's default; heatTarget on a beam also heats the target.
  minigun:  { name: 'מיני־גאן',      type: 'bullet',  dmg: 0.7, cd: 0.055, heat: 0.18, spread: 18, hp: 12, speed: 1900, ammo: 700, pref: 300, look: 'gatling' },
  cannon:   { name: 'תותח כבד',      type: 'shell',   dmg: 17,  cd: 3.4,  heat: 4,    spread: 7,  hp: 18, speed: 1100, ammo: 18, splash: 16, pref: 450, look: 'cannon' },
  lrm:      { name: 'טילים ארוכי טווח', type: 'missile', dmg: 1.3, cd: 5.5, heat: 8,  spread: 40, hp: 14, speed: 600, ammo: 12, count: 10, homing: true, pref: 800, look: 'lrm' },
  ppc:      { name: 'תותח חלקיקים',  type: 'beam',    dmg: 13,  cd: 2.8,  heat: 14,   spread: 5,  hp: 16, color: '#7fb8ff', width: 7, heatTarget: 6, pref: 550, look: 'ppc' },
  tesla:    { name: 'סליל טסלה',     type: 'beam',    dmg: 2.2, cd: 0.3,  heat: 2.2,  spread: 10, hp: 13, color: '#c9a8ff', width: 2.5, range: 380, heatTarget: 1.2, pref: 250, look: 'tesla' },
  grenade:  { name: 'משגר רימונים',  type: 'mortar',  dmg: 6,   cd: 1.8,  heat: 2,    spread: 20, hp: 12, speed: 520, ammo: 30, splash: 32, pref: 350, look: 'grenade' },
};

// xs = body width factor, head = head style (visor / dome / slit / twin / cyclops / crest).
// legs = biped / bird (knees bend backwards) / heavy; torso = box / round / wedge / hunch;
// extras = decorations; pal = the colours of this robot when you drive it (the enemy is always red).
const CHASSIS = [
  {
    id: 'barak', name: 'ברק', code: 'BRK-1', cls: 'קל', scale: 0.86, xs: 0.95, head: 'twin',
    torso: 'box', legs: 'biped', extras: [], pal: { base: '#d9dee0', accent: '#2fc4b2', glow: '#86fff0', joint: '#3a3f44' },
    speed: 270, jet: 1.25, dissip: 16, heatMax: 100,
    hp: { head: 45, chest: 134, larm: 48, rarm: 48, lleg: 61, rleg: 61 },
    weapons: [['laser', 'rarm'], ['pulse', 'larm'], ['mg', 'chest']],
    desc: 'מהיר וזריז. קשה לפגוע בו, אבל הוא לא סופג הרבה.',
  },
  {
    id: 'tzel', name: 'צל', code: 'TSL-2', cls: 'קל', scale: 0.82, xs: 0.9, head: 'slit',
    torso: 'wedge', legs: 'biped', extras: ['fins'], pal: { base: '#5c6670', accent: '#a7f05a', glow: '#d8ff9a', joint: '#2a2e33' },
    speed: 250, jet: 1.35, dissip: 15, heatMax: 100,
    hp: { head: 42, chest: 115, larm: 42, rarm: 42, lleg: 54, rleg: 54 },
    weapons: [['rail', 'rarm'], ['pulse', 'larm']],
    desc: 'צלף קל עם תותח מסילה. מסוכן מרחוק, שביר מקרוב.',
  },
  {
    id: 'netz', name: 'נץ', code: 'NTZ-4', cls: 'קל', scale: 0.92, xs: 0.95, head: 'dome',
    torso: 'round', legs: 'bird', extras: [], pal: { base: '#e3c46a', accent: '#2b6fd6', glow: '#9fd0ff', joint: '#4a4134' },
    speed: 235, jet: 1.3, dissip: 15, heatMax: 100,
    hp: { head: 51, chest: 154, larm: 58, rarm: 58, lleg: 70, rleg: 70 },
    weapons: [['srm', 'rsh'], ['pulse', 'rarm'], ['flamer', 'larm']],
    desc: 'קופץ ומטריד. טילים מונחים, ולהביור שמחמם את היריב.',
  },
  {
    id: 'oz', name: 'עוז', code: 'OZ-3', cls: 'בינוני', scale: 1, xs: 1, head: 'visor',
    torso: 'box', legs: 'biped', extras: [], pal: { base: '#c9d1d4', accent: '#2fc4b2', glow: '#86fff0', joint: '#3a3f44' },
    speed: 200, jet: 1, dissip: 14, heatMax: 100,
    hp: { head: 61, chest: 192, larm: 70, rarm: 70, lleg: 86, rleg: 86 },
    weapons: [['laser', 'rarm'], ['ac', 'larm'], ['missiles', 'rsh']],
    desc: 'מאוזן. לייזר, תותח ומטח טילים על הכתף.',
  },
  {
    id: 'seraph', name: 'שרף', code: 'SRF-5', cls: 'בינוני', scale: 1, xs: 1.02, head: 'slit',
    torso: 'box', legs: 'biped', extras: ['spikes'], pal: { base: '#b4553a', accent: '#ffb02e', glow: '#ffe08a', joint: '#3b2c27' },
    speed: 190, jet: 1, dissip: 17, heatMax: 100,
    hp: { head: 61, chest: 202, larm: 74, rarm: 74, lleg: 90, rleg: 90 },
    weapons: [['flamer', 'rarm'], ['tesla', 'larm'], ['heavy', 'chest'], ['srm', 'lsh']],
    desc: 'לוחם להבות. מחמם את היריב עד כיבוי, ומקרוב שורף.',
  },
  {
    id: 'sela', name: 'סלע', code: 'SLA-7', cls: 'כבד', scale: 1.14, xs: 1.05, head: 'visor',
    torso: 'hunch', legs: 'heavy', extras: [], pal: { base: '#7d8a6a', accent: '#e8d36a', glow: '#fff3b0', joint: '#3c4236' },
    speed: 135, jet: 0.7, dissip: 12, heatMax: 100,
    hp: { head: 77, chest: 264, larm: 96, rarm: 96, lleg: 118, rleg: 118 },
    weapons: [['rail', 'rarm'], ['laser', 'larm'], ['lrm', 'lsh'], ['laser', 'chest']],
    desc: 'איטי ומשוריין. כוח אש עצום, אבל מתחמם מהר.',
  },
  {
    id: 'raam', name: 'רעם', code: 'RAM-6', cls: 'כבד', scale: 1.12, xs: 1.12, head: 'dome',
    torso: 'round', legs: 'heavy', extras: ['spikes'], pal: { base: '#4f6f8f', accent: '#f2f2f2', glow: '#bfe6ff', joint: '#2c3540' },
    speed: 140, jet: 0.75, dissip: 13, heatMax: 100,
    hp: { head: 77, chest: 269, larm: 99, rarm: 99, lleg: 122, rleg: 122 },
    weapons: [['scatter', 'rarm'], ['cannon', 'larm'], ['mortar', 'lsh'], ['minigun', 'chest']],
    desc: 'מתקרב ומרסק. רסס ותותח כבד מקרוב, מרגמה מרחוק.',
  },
  {
    id: 'anak', name: 'ענק', code: 'ANK-9', cls: 'כבד מאוד', scale: 1.24, xs: 1.12, head: 'twin',
    torso: 'hunch', legs: 'heavy', extras: ['fins'], pal: { base: '#8a7f74', accent: '#d64545', glow: '#ffb0a0', joint: '#3a3530' },
    speed: 105, jet: 0.5, dissip: 13, heatMax: 120,
    hp: { head: 93, chest: 336, larm: 122, rarm: 122, lleg: 147, rleg: 147 },
    weapons: [['plasma', 'rarm'], ['ppc', 'larm'], ['missiles', 'rsh'], ['mortar', 'lsh'], ['laser', 'chest']],
    desc: 'מבצר מהלך. חמישה נשקים, ביניהם תותח חלקיקים שמחמם את היריב.',
  },
  {
    id: 'akrav', name: 'עקרב', code: 'AKR-2', cls: 'קל', scale: 0.9, xs: 0.92, head: 'cyclops',
    torso: 'wedge', legs: 'bird', extras: ['fins'], pal: { base: '#2f3338', accent: '#ff3b6b', glow: '#ff9ab5', joint: '#1c1e21' },
    speed: 260, jet: 1.2, dissip: 16, heatMax: 100,
    hp: { head: 46, chest: 140, larm: 50, rarm: 50, lleg: 62, rleg: 62 },
    weapons: [['pulse', 'rarm'], ['srm', 'rsh'], ['minigun', 'chest']],
    desc: 'רגלי ציפור קפיציות. רץ מהר, מטריד בטילים מונחים ומקלע.',
  },
  {
    id: 'baz', name: 'בז', code: 'BAZ-3', cls: 'קל', scale: 0.88, xs: 0.9, head: 'crest',
    torso: 'round', legs: 'bird', extras: ['fins'], pal: { base: '#f0efe8', accent: '#e05a2a', glow: '#ffd2a0', joint: '#4a4a52' },
    speed: 240, jet: 1.6, dissip: 17, heatMax: 100,
    hp: { head: 48, chest: 146, larm: 54, rarm: 54, lleg: 64, rleg: 64 },
    weapons: [['laser', 'rarm'], ['tesla', 'larm'], ['srm', 'lsh']],
    desc: 'הסילונים החזקים ביותר. לייזר וסליל טסלה מקרוב.',
  },
  {
    id: 'tanin', name: 'תנין', code: 'TNN-5', cls: 'בינוני', scale: 1.04, xs: 1.1, head: 'slit',
    torso: 'round', legs: 'heavy', extras: ['spikes'], pal: { base: '#4f7a45', accent: '#e8e05a', glow: '#f6ff9a', joint: '#2f3a2c' },
    speed: 175, jet: 0.85, dissip: 15, heatMax: 100,
    hp: { head: 66, chest: 222, larm: 80, rarm: 80, lleg: 98, rleg: 98 },
    weapons: [['scatter', 'rarm'], ['flamer', 'larm'], ['grenade', 'lsh'], ['ac', 'chest']],
    desc: 'רחב ונמוך. נדחק מקרוב עם רסס, להביור ורימונים.',
  },
  {
    id: 'golyat', name: 'גוליית', code: 'GLT-8', cls: 'כבד מאוד', scale: 1.28, xs: 1.18, head: 'cyclops',
    torso: 'hunch', legs: 'heavy', extras: ['spikes', 'fins'], pal: { base: '#6a4a7a', accent: '#5ff0ff', glow: '#b8fbff', joint: '#2e2433' },
    speed: 100, jet: 0.45, dissip: 14, heatMax: 120,
    hp: { head: 96, chest: 350, larm: 126, rarm: 126, lleg: 152, rleg: 152 },
    weapons: [['rail', 'rarm'], ['cannon', 'larm'], ['lrm', 'lsh'], ['plasma', 'rsh'], ['mg', 'chest']],
    desc: 'הכבד מכולם. תותח מסילה, תותח כבד, פלזמה וטילים ארוכי טווח.',
  },
];
// Lightest to heaviest, so the menu and the random opponent follow weight.
CHASSIS.sort((a, b) => Object.values(a.hp).reduce((x, y) => x + y, 0) - Object.values(b.hp).reduce((x, y) => x + y, 0));

// Self-repair: a part or weapon that is still standing heals once it
// has not been hit for `delay` seconds. Destroyed parts never come back.
const REPAIR = { delay: 3, rate: 0.02 }; // rate = share of max HP per second

// Ammunition: magazines are bigger than the listed base, and refill slowly during the fight.
const AMMO = { mult: 3, refill: 40 }; // refill = seconds to go from empty to full

const DIFFS = {
  easy:   { name: 'קל',    aim: 70, fire: 1.1, heat: 0.7,  agility: 0.6 },
  normal: { name: 'רגיל',  aim: 36, fire: 2, heat: 0.82, agility: 1 },
  hard:   { name: 'קשה',   aim: 18, fire: 3.2, heat: 0.92, agility: 1.4 },
};

const PALETTES = {
  player: { base: '#c9d1d4', light: '#eef3f4', dark: '#76858b', trim: '#26343a', accent: '#2fc4b2', glow: '#86fff0' },
  enemy:  { base: '#d4472f', light: '#ff8a6a', dark: '#7a2118', trim: '#2c1714', accent: '#3a3436', glow: '#ffc35c' },
};

// ---------- shared helpers ----------
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const wrapAngle = (a) => (Number.isFinite(a) ? a - TAU * Math.floor((a + Math.PI) / TAU) : 0);

// 3D conversions from the 2D weapon numbers.
const W3 = {
  speed: (d) => d.speed * (d.type === 'missile' || d.type === 'plasma' ? 0.3 : 0.4), // m/s
  range: (d) => (d.range ? d.range * 0.29 : 900),                                    // m
  splash: (d) => (d.splash || 0) * 0.1,                                              // m
  pref: (d) => (d.pref || 500) * 0.5,                                                // m
  spread: (d) => d.spread * 0.0009,                                                  // rad
};
