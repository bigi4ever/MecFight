// MecFight – game data: arena, weapons, chassis, body layout.
'use strict';

const VIEW_W = 1280;
const VIEW_H = 720;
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

// type: beam = instant hit, shell/bullet/slug = travelling projectile, missile = arcing salvo
const WEAPONS = {
  laser:    { name: 'לייזר בינוני', type: 'beam',    dmg: 6,   cd: 1.1,  heat: 8,   spread: 7,  hp: 14, color: '#ff5b3d', width: 4 },
  pulse:    { name: 'לייזר פולסים', type: 'beam',    dmg: 3,   cd: 0.5,  heat: 3.5, spread: 5,  hp: 11,  color: '#5fe6ff', width: 3 },
  ac:       { name: 'תותח אוטומטי', type: 'shell',   dmg: 9,   cd: 1.7,  heat: 2.5, spread: 9,  hp: 16, speed: 1500, ammo: 40 },
  mg:       { name: 'מקלע',         type: 'bullet',  dmg: 0.9, cd: 0.11, heat: 0.25, spread: 14, hp: 10, speed: 1900, ammo: 500 },
  missiles: { name: 'מטח טילים',    type: 'missile', dmg: 2,   cd: 3.6,  heat: 7,   spread: 34, hp: 14, speed: 700, ammo: 16, count: 5 },
  rail:     { name: 'תותח מסילה',   type: 'slug',    dmg: 16,  cd: 4,    heat: 3,   spread: 5,  hp: 18, speed: 3200, ammo: 14 },
};

const CHASSIS = [
  {
    id: 'barak', name: 'ברק', code: 'BRK-1', cls: 'קל', scale: 0.86,
    speed: 270, jet: 1.25, dissip: 16, heatMax: 100,
    hp: { head: 18, chest: 56, larm: 30, rarm: 30, lleg: 38, rleg: 38 },
    weapons: [['laser', 'rarm'], ['pulse', 'larm'], ['mg', 'chest']],
    desc: 'מהיר וזריז. קשה לפגוע בו, אבל הוא לא סופג הרבה.',
  },
  {
    id: 'oz', name: 'עוז', code: 'OZ-3', cls: 'בינוני', scale: 1,
    speed: 200, jet: 1, dissip: 14, heatMax: 100,
    hp: { head: 24, chest: 80, larm: 44, rarm: 44, lleg: 54, rleg: 54 },
    weapons: [['laser', 'rarm'], ['ac', 'larm'], ['missiles', 'rsh']],
    desc: 'מאוזן. לייזר, תותח ומטח טילים על הכתף.',
  },
  {
    id: 'sela', name: 'סלע', code: 'SLA-7', cls: 'כבד', scale: 1.14,
    speed: 135, jet: 0.7, dissip: 12, heatMax: 100,
    hp: { head: 30, chest: 110, larm: 60, rarm: 60, lleg: 74, rleg: 74 },
    weapons: [['rail', 'rarm'], ['laser', 'larm'], ['missiles', 'lsh'], ['laser', 'chest']],
    desc: 'איטי ומשוריין. כוח אש עצום, אבל מתחמם מהר.',
  },
];

const DIFFS = {
  easy:   { name: 'קל',    aim: 70, fire: 1.1, heat: 0.7,  agility: 0.6 },
  normal: { name: 'רגיל',  aim: 36, fire: 2, heat: 0.82, agility: 1 },
  hard:   { name: 'קשה',   aim: 18, fire: 3.2, heat: 0.92, agility: 1.4 },
};

const PALETTES = {
  player: { base: '#c9d1d4', light: '#eef3f4', dark: '#76858b', trim: '#26343a', accent: '#2fc4b2', glow: '#86fff0' },
  enemy:  { base: '#d4472f', light: '#ff8a6a', dark: '#7a2118', trim: '#2c1714', accent: '#3a3436', glow: '#ffc35c' },
};
