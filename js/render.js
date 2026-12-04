// MecFight – drawing: arena, mechs, effects and HUD.
'use strict';

const FONT = 'Rubik, "Segoe UI", Arial, sans-serif';

// ---------- colour helpers ----------
const _rgbCache = new Map();
function rgbOf(hex) {
  let v = _rgbCache.get(hex);
  if (!v) {
    v = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    _rgbCache.set(hex, v);
  }
  return v;
}
const mixA = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (a, al = 1) => `rgba(${a[0] | 0},${a[1] | 0},${a[2] | 0},${al})`;
const SCORCH = rgbOf('#2b2421');
const WHITE = [255, 255, 255];
const NIGHT = rgbOf('#171211');

function hpColor(frac, alive = true) {
  if (!alive || frac <= 0) return '#2a2523';
  if (frac > 0.66) return '#5fd68a';
  if (frac > 0.33) return '#f2c94c';
  return '#ef6a4c';
}

// Colours of a part after damage, hit flash and death.
function shade(m, frac, flash, maxFlash) {
  const out = {};
  for (const key of ['base', 'light', 'dark']) {
    let c = rgbOf(m.pal[key]);
    c = mixA(c, SCORCH, (1 - frac) * 0.6);
    if (flash > 0) c = mixA(c, WHITE, (flash / maxFlash) * 0.7);
    if (!m.alive) c = mixA(c, NIGHT, 0.45);
    out[key] = css(c);
  }
  out.trim = m.pal.trim;
  return out;
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}
function fillShade(ctx, x, y, w, h, c) {
  const g = ctx.createLinearGradient(x + w, y, x, y + h);
  g.addColorStop(0, c.light);
  g.addColorStop(0.4, c.base);
  g.addColorStop(1, c.dark);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = c.trim;
  ctx.stroke();
}
function txt(ctx, s, x, y, size, color, align = 'right', weight = 500) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.direction = 'rtl';
  ctx.fillText(s, x, y);
}

// ---------- arena ----------
function buildBackground(scale) {
  const c = document.createElement('canvas');
  c.width = Math.round(VIEW_W * scale);
  c.height = Math.round(VIEW_H * scale);
  const g = c.getContext('2d');
  g.scale(scale, scale);
  let seed = 11;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const sky = g.createLinearGradient(0, 0, 0, GROUND_Y);
  sky.addColorStop(0, '#16293a');
  sky.addColorStop(0.42, '#4d4c5a');
  sky.addColorStop(0.78, '#d08758');
  sky.addColorStop(1, '#f6c47c');
  g.fillStyle = sky;
  g.fillRect(0, 0, VIEW_W, GROUND_Y);
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255,240,225,${R() * 0.55})`;
    g.fillRect(R() * VIEW_W, R() * 220, 1.6, 1.6);
  }

  // Low sun with glow.
  const sx = 900, sy = 500;
  const glow = g.createRadialGradient(sx, sy, 20, sx, sy, 380);
  glow.addColorStop(0, 'rgba(255,226,170,0.9)');
  glow.addColorStop(0.25, 'rgba(255,190,120,0.35)');
  glow.addColorStop(1, 'rgba(255,170,100,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, VIEW_W, GROUND_Y);
  g.fillStyle = '#ffe2ac';
  g.beginPath(); g.arc(sx, sy, 62, 0, TAU); g.fill();
  g.fillStyle = 'rgba(208,135,88,0.5)';
  for (let i = 0; i < 4; i++) g.fillRect(sx - 90, sy - 30 + i * 16, 180, 3);

  // Mesas: flat tops and steep cliffs, two layers.
  const ridge = (base, amp, color) => {
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, GROUND_Y);
    let x = 0, y = base - R() * amp;
    g.lineTo(0, y);
    while (x < VIEW_W) {
      const len = 70 + R() * 200;
      g.lineTo(x + len, y + (R() - 0.5) * 6);
      x += len;
      const ny = base - R() * amp;
      x += 8 + R() * 22;
      g.lineTo(x, ny);
      y = ny;
    }
    g.lineTo(VIEW_W, GROUND_Y);
    g.closePath();
    g.fill();
  };
  ridge(470, 90, '#8a6563');
  ridge(530, 60, '#5d434a');

  // Ruined industry on the near ridge.
  g.fillStyle = '#33262c';
  const ruin = (x, w, h) => g.fillRect(x, GROUND_Y - 40 - h, w, h + 40);
  ruin(90, 34, 120); ruin(130, 16, 70); ruin(560, 60, 60); ruin(640, 18, 150);
  ruin(1100, 42, 95); ruin(1150, 22, 140); ruin(330, 26, 45);
  g.strokeStyle = '#33262c';
  g.lineWidth = 4;
  g.beginPath(); // broken crane
  g.moveTo(649, GROUND_Y - 190); g.lineTo(760, GROUND_Y - 210); g.lineTo(770, GROUND_Y - 160);
  g.stroke();
  g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(760, GROUND_Y - 210); g.lineTo(760, GROUND_Y - 120); g.stroke();
  g.fillStyle = '#ffb46b';
  for (let i = 0; i < 9; i++) {
    const xs = [96, 104, 112, 1108, 1120, 1158, 566, 580, 648];
    g.globalAlpha = 0.4 + R() * 0.5;
    g.fillRect(xs[i], GROUND_Y - 120 + R() * 70, 4, 3);
  }
  g.globalAlpha = 1;

  // Haze over the horizon.
  const haze = g.createLinearGradient(0, GROUND_Y - 90, 0, GROUND_Y);
  haze.addColorStop(0, 'rgba(240,170,110,0)');
  haze.addColorStop(1, 'rgba(240,170,110,0.35)');
  g.fillStyle = haze;
  g.fillRect(0, GROUND_Y - 90, VIEW_W, 90);

  // Ground.
  const gr = g.createLinearGradient(0, GROUND_Y, 0, VIEW_H);
  gr.addColorStop(0, '#7a5640');
  gr.addColorStop(0.25, '#5a3f2f');
  gr.addColorStop(1, '#2f211a');
  g.fillStyle = gr;
  g.fillRect(0, GROUND_Y, VIEW_W, VIEW_H - GROUND_Y);
  g.fillStyle = '#b07c55';
  g.fillRect(0, GROUND_Y, VIEW_W, 2);
  for (let i = 0; i < 40; i++) {
    const y = GROUND_Y + 6 + R() ** 2 * 110;
    g.fillStyle = `rgba(20,12,8,${0.15 + R() * 0.25})`;
    g.fillRect(R() * VIEW_W, y, 30 + R() * 160, 1.5);
  }
  for (let i = 0; i < 60; i++) {
    const y = GROUND_Y + 4 + R() * 115;
    const s = 1 + (y - GROUND_Y) / 40 * R() * 3;
    g.fillStyle = R() < 0.5 ? '#3b2a20' : '#8a6247';
    g.beginPath(); g.ellipse(R() * VIEW_W, y, s * 1.8, s, 0, 0, TAU); g.fill();
  }
  return c;
}

// ---------- mechs ----------
function drawLeg(ctx, m, r, c, lift) {
  const { x, y, w, h } = r;
  rrect(ctx, x + w * 0.12, y, w * 0.76, h * 0.46, 4);
  fillShade(ctx, x + w * 0.12, y, w * 0.76, h * 0.46, c);
  ctx.fillStyle = c.dark;
  ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.47, w * 0.36, 0, TAU); ctx.fill();
  ctx.strokeStyle = c.trim; ctx.lineWidth = 2; ctx.stroke();
  const sy = y + h * 0.5, fy = y + h * 0.86 - lift;
  poly(ctx, [x + w * 0.04, sy, x + w * 0.96, sy, x + w * 0.84, fy, x + w * 0.16, fy]);
  fillShade(ctx, x, sy, w, fy - sy, c);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(x + w * 0.38, sy + 6, w * 0.24, fy - sy - 12);
  poly(ctx, [x + w * 0.04, fy, x + w * 0.96, fy, x + w * 1.28, y + h - lift, x - w * 0.28, y + h - lift]);
  ctx.fillStyle = c.dark; ctx.fill(); ctx.strokeStyle = c.trim; ctx.stroke();
}

function drawChest(ctx, m, r, c) {
  const { x, y, w, h } = r, k = w * 0.16, f = m.facing;
  poly(ctx, [x + k, y, x + w - k, y, x + w, y + k, x + w, y + h * 0.72, x + w * 0.8, y + h, x + w * 0.2, y + h, x, y + h * 0.72, x, y + k]);
  fillShade(ctx, x, y, w, h, c);
  poly(ctx, [x + w * 0.22, y + h * 0.13, x + w * 0.78, y + h * 0.13, x + w * 0.7, y + h * 0.6, x + w * 0.3, y + h * 0.6]);
  ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fill();
  ctx.fillStyle = m.pal.accent;
  ctx.fillRect(f > 0 ? x + w * 0.83 : x + w * 0.07, y + h * 0.14, w * 0.1, h * 0.46);
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.moveTo(x + w * 0.32, y + h * (0.7 + i * 0.08)); ctx.lineTo(x + w * 0.68, y + h * (0.7 + i * 0.08)); ctx.stroke();
  }
}

function drawHead(ctx, m, r, c, t) {
  const { x, y, w, h } = r, k = w * 0.2, f = m.facing;
  ctx.strokeStyle = c.trim; ctx.lineWidth = 2;
  const ax = f > 0 ? x + w * 0.15 : x + w * 0.85;
  ctx.beginPath(); ctx.moveTo(ax, y); ctx.lineTo(ax - f * 4, y - 13 * m.s); ctx.stroke();
  const style = m.c.head || 'visor';
  if (style === 'dome') {
    ctx.beginPath();
    ctx.moveTo(x, y + h); ctx.lineTo(x, y + h * 0.5);
    ctx.quadraticCurveTo(x, y - h * 0.15, x + w / 2, y - h * 0.15);
    ctx.quadraticCurveTo(x + w, y - h * 0.15, x + w, y + h * 0.5);
    ctx.lineTo(x + w, y + h); ctx.closePath();
  } else {
    poly(ctx, [x + k, y, x + w - k, y, x + w, y + k, x + w, y + h, x, y + h, x, y + k]);
  }
  fillShade(ctx, x, y, w, h, c);
  ctx.fillStyle = m.alive ? m.pal.glow : '#3a3030';
  if (m.alive && m.shutdown > 0 && Math.sin(t * 20) > 0) ctx.fillStyle = '#3a3030';
  if (style === 'dome') {
    ctx.beginPath(); ctx.arc(x + w / 2 + f * w * 0.14, y + h * 0.42, w * 0.16, 0, TAU); ctx.fill();
  } else if (style === 'slit') {
    ctx.fillRect(x + w * 0.08, y + h * 0.42, w * 0.84, h * 0.12);
  } else if (style === 'twin') {
    const ex = x + w / 2 + f * w * 0.1;
    ctx.fillRect(ex - w * 0.3, y + h * 0.36, w * 0.2, h * 0.2);
    ctx.fillRect(ex + w * 0.1, y + h * 0.36, w * 0.2, h * 0.2);
  } else {
    ctx.fillRect(f > 0 ? x + w * 0.38 : x + w * 0.08, y + h * 0.34, w * 0.54, h * 0.24);
  }
}

function drawArm(ctx, m, r, c) {
  const { x, y, w, h } = r;
  rrect(ctx, x + w * 0.2, y + h * 0.28, w * 0.6, h * 0.32, 3);
  ctx.fillStyle = c.dark; ctx.fill();
  ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.6, w * 0.3, 0, TAU);
  ctx.fillStyle = c.dark; ctx.fill(); ctx.strokeStyle = c.trim; ctx.lineWidth = 2; ctx.stroke();
  rrect(ctx, x + w * 0.08, y + h * 0.58, w * 0.84, h * 0.42, 4);
  fillShade(ctx, x + w * 0.08, y + h * 0.58, w * 0.84, h * 0.42, c);
  rrect(ctx, x - w * 0.14, y, w * 1.28, h * 0.34, 7);
  fillShade(ctx, x - w * 0.14, y, w * 1.28, h * 0.34, c);
  ctx.fillStyle = m.pal.accent;
  ctx.fillRect(x + w * 0.1, y + h * 0.22, w * 0.8, h * 0.05);
}

function drawStump(ctx, r, top, smoky) {
  const { x, y, w } = r;
  const sy = top ? y : y;
  ctx.fillStyle = '#2a2220';
  poly(ctx, [x + w * 0.15, sy, x + w * 0.85, sy, x + w * 0.8, sy + 10, x + w * 0.62, sy + 16, x + w * 0.5, sy + 9, x + w * 0.35, sy + 18, x + w * 0.2, sy + 10]);
  ctx.fill();
  if (smoky) {
    ctx.fillStyle = '#ff9a4a';
    ctx.fillRect(x + w * 0.45, sy + 6, 3, 3);
  }
}

const GUNMETAL = rgbOf('#4c5357');
function drawWeapon(ctx, m, w, r) {
  const f = m.facing, d = w.def;
  let col = mixA(GUNMETAL, SCORCH, (1 - w.hp / w.max) * 0.7);
  if (w.flash > 0 && w.hp < w.max) col = mixA(col, WHITE, 0.5);
  if (!m.alive) col = mixA(col, NIGHT, 0.4);
  const body = css(col), dark = css(mixA(col, NIGHT, 0.5)), lite = css(mixA(col, WHITE, 0.25));
  const cy = r.y + r.h / 2;
  const edge = f > 0 ? r.x + r.w : r.x;
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#141112';

  const barrel = (len, th, oy = 0) => {
    const bx = f > 0 ? edge - 2 : edge - len + 2;
    ctx.fillStyle = dark;
    ctx.fillRect(bx, cy - th / 2 + oy, len, th);
    ctx.strokeRect(bx, cy - th / 2 + oy, len, th);
  };

  if (d.type === 'missile') {
    rrect(ctx, r.x, r.y, r.w, r.h, 4);
    ctx.fillStyle = body; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#151213';
    const cols = d.count === 4 ? 2 : 3;
    for (let i = 0; i < cols; i++) for (let j = 0; j < 2; j++) {
      ctx.beginPath(); ctx.arc(r.x + r.w * (cols === 2 ? 0.3 + i * 0.4 : 0.22 + i * 0.28), r.y + r.h * (0.32 + j * 0.38), r.w * (cols === 2 ? 0.11 : 0.08), 0, TAU); ctx.fill();
    }
    if (d.homing) { ctx.fillStyle = '#ffd34d'; ctx.fillRect(r.x + 3, r.y + r.h - 5, r.w - 6, 2); }
    ctx.fillStyle = lite; ctx.fillRect(r.x + 3, r.y + 2, r.w - 6, 2);
  } else if (d.type === 'mortar') {
    ctx.fillStyle = dark;
    ctx.fillRect(r.x + r.w * 0.3, r.y - r.h * 0.5, r.w * 0.4, r.h * 0.7);
    ctx.strokeRect(r.x + r.w * 0.3, r.y - r.h * 0.5, r.w * 0.4, r.h * 0.7);
    ctx.fillStyle = '#151213';
    ctx.fillRect(r.x + r.w * 0.36, r.y - r.h * 0.5, r.w * 0.28, 3);
    rrect(ctx, r.x, r.y, r.w, r.h, 4);
    ctx.fillStyle = body; ctx.fill(); ctx.stroke();
    ctx.fillStyle = lite; ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, 2);
  } else {
    if (d.type === 'beam') barrel(r.w * 0.8, r.h * (d.width > 5 ? 0.38 : 0.26));
    else if (d.type === 'flame') { barrel(r.w * 0.6, r.h * 0.3); barrel(r.w * 0.25, r.h * 0.5, 0); }
    else if (d.type === 'scatter') { barrel(r.w * 0.7, r.h * 0.5); }
    else if (d.type === 'plasma') { barrel(r.w * 0.75, r.h * 0.34); }
    else if (d.type === 'shell') { barrel(r.w * 0.85, r.h * 0.36); barrel(r.w * 0.2, r.h * 0.5, 0); }
    else if (d.type === 'bullet') { barrel(r.w * 0.9, r.h * 0.14, -r.h * 0.14); barrel(r.w * 0.9, r.h * 0.14, r.h * 0.14); }
    else if (d.type === 'slug') { barrel(r.w * 1.1, r.h * 0.12, -r.h * 0.16); barrel(r.w * 1.1, r.h * 0.12, r.h * 0.16); }
    rrect(ctx, r.x, r.y, r.w, r.h, 4);
    ctx.fillStyle = body; ctx.fill(); ctx.stroke();
    ctx.fillStyle = lite; ctx.fillRect(r.x + 3, r.y + 3, r.w - 6, 2);
    if (d.type === 'beam' || d.type === 'slug') {
      ctx.fillStyle = d.type === 'slug' ? '#7fd8ff' : d.color;
      ctx.fillRect(r.x + r.w * 0.3, cy - 2, r.w * 0.4, 4);
    } else if (d.type === 'plasma') {
      ctx.fillStyle = '#c9a2ff';
      for (let i = 0; i < 3; i++) ctx.fillRect(r.x + r.w * (0.22 + i * 0.22), r.y + 5, 3, r.h - 10);
    } else if (d.type === 'flame' && m.alive) {
      const mz = m.muzzle(w);
      ctx.fillStyle = '#7fc8ff';
      ctx.beginPath(); ctx.arc(mz.x, mz.y, 2.5, 0, TAU); ctx.fill();
    } else if (d.type === 'scatter') {
      ctx.fillStyle = '#151213';
      ctx.fillRect(r.x + r.w * 0.2, cy - 1, r.w * 0.6, 2);
    }
  }
  if (w.hp / w.max < 0.5) {
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(r.x + r.w * 0.2, r.y + 3); ctx.lineTo(r.x + r.w * 0.5, cy); ctx.lineTo(r.x + r.w * 0.35, r.y + r.h - 3); ctx.stroke();
  }
  if (w.flash > 0 && m.alive) {
    const mz = m.muzzle(w);
    ctx.fillStyle = d.type === 'beam' ? d.color : '#ffd27a';
    ctx.globalAlpha = 0.85;
    ctx.beginPath(); ctx.arc(mz.x, mz.y, d.type === 'bullet' ? 6 : 11, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawMech(ctx, m, t, hover) {
  const s = m.s;
  // Ground shadow.
  const alt = Math.max(0, GROUND_Y - m.y);
  ctx.fillStyle = `rgba(10,6,4,${0.35 * Math.max(0.2, 1 - alt / 300)})`;
  ctx.beginPath(); ctx.ellipse(m.x, GROUND_Y + 3, 58 * s * (1 - Math.min(0.5, alt / 500)), 8 * s, 0, 0, TAU); ctx.fill();

  ctx.save();
  if (!m.alive) {
    const tilt = Math.min(0.55, m.deathT * 0.7);
    const sink = Math.min(26 * s, m.deathT * 30);
    ctx.translate(m.x, m.y);
    ctx.rotate(-m.facing * tilt);
    ctx.translate(-m.x, -m.y + sink);
  }

  // Jump-jet flames from the feet.
  if (m.jetting) {
    for (const k of ['lleg', 'rleg']) {
      if (!m.parts[k].alive) continue;
      const r = m.partRect(k);
      const fx = r.x + r.w / 2, fy = r.y + r.h;
      const len = (34 + Math.random() * 16) * s;
      const g = ctx.createLinearGradient(fx, fy, fx, fy + len);
      g.addColorStop(0, 'rgba(255,255,230,0.95)');
      g.addColorStop(0.3, 'rgba(255,190,90,0.85)');
      g.addColorStop(1, 'rgba(255,90,40,0)');
      ctx.fillStyle = g;
      poly(ctx, [fx - 9 * s, fy, fx + 9 * s, fy, fx, fy + len]);
      ctx.fill();
    }
  }

  const lift = Math.sin(m.walkT * Math.PI) * 6 * s * Math.min(1, Math.abs(m.vx) / 60) * (m.onGround ? 1 : 0);
  const part = (k) => {
    const p = m.parts[k];
    const r = m.partRect(k);
    if (!p.alive) {
      if (k === 'larm' || k === 'rarm') drawStump(ctx, { x: r.x, y: r.y, w: r.w }, true, true);
      else if (k === 'lleg' || k === 'rleg') drawStump(ctx, { x: r.x, y: r.y, w: r.w }, true, true);
      return;
    }
    const c = shade(m, p.hp / p.max, p.flash, 0.12);
    if (k === 'chest') drawChest(ctx, m, r, c);
    else if (k === 'head') drawHead(ctx, m, r, c, t);
    else if (k === 'larm' || k === 'rarm') drawArm(ctx, m, r, c);
    else drawLeg(ctx, m, r, c, k === 'lleg' ? Math.max(0, lift) : Math.max(0, -lift));
  };
  const guns = (partKey) => {
    for (const w of m.weapons) if (w.alive && w.part === partKey) drawWeapon(ctx, m, w, m.weaponRect(w));
  };

  part('larm'); guns('larm');
  part('lleg'); part('rleg');
  part('chest'); guns('chest');
  part('head');
  part('rarm'); guns('rarm');

  if (hover && m.alive) {
    const r = hover.w ? m.weaponRect(hover.w) : m.partRect(hover.k);
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff4cf';
    ctx.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
    ctx.setLineDash([]);
  }
  ctx.restore();
}

// ---------- effects ----------
function drawEffects(ctx, g) {
  for (const p of g.particles) {
    const a = Math.max(0, p.life / p.max);
    if (p.type === 'smoke') {
      ctx.fillStyle = `rgba(${p.c},${0.35 * a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.8 - a), 0, TAU); ctx.fill();
    } else if (p.type === 'chunk') {
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = Math.min(1, p.life / 1.5);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.strokeStyle = '#1a1414'; ctx.lineWidth = 1.5;
      ctx.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    } else if (p.type === 'fire') {
      continue;
    } else if (p.type === 'dust') {
      ctx.fillStyle = `rgba(190,150,110,${0.4 * a})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (2 - a), 0, TAU); ctx.fill();
    } else {
      ctx.fillStyle = p.color;
      ctx.globalAlpha = a;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      ctx.globalAlpha = 1;
    }
  }

  for (const e of g.booms) {
    const k = 1 - e.life / e.max;
    const r = e.r * (0.3 + k);
    ctx.globalAlpha = Math.max(0, 1 - k);
    ctx.fillStyle = '#ffe9b0';
    ctx.beginPath(); ctx.arc(e.x, e.y, r * 0.55, 0, TAU); ctx.fill();
    ctx.fillStyle = e.color === '#b98cff' ? 'rgba(170,120,255,0.8)' : 'rgba(255,140,60,0.8)';
    ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  for (const p of g.shots) {
    if (p.kind === 'mortar') {
      ctx.fillStyle = '#2a2524';
      ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffb46b';
      ctx.beginPath(); ctx.arc(p.x, p.y, 2, 0, TAU); ctx.fill();
    } else if (p.kind === 'plasma') {
      const gl = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, 14);
      gl.addColorStop(0, '#ffffff'); gl.addColorStop(0.35, '#c9a2ff'); gl.addColorStop(1, 'rgba(150,90,255,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, TAU); ctx.fill();
    } else if (p.kind === 'missile') {
      const ang = Math.atan2(p.vy, p.vx);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang);
      ctx.fillStyle = '#ffcf7a'; ctx.fillRect(-14, -2, 6, 4);
      ctx.fillStyle = '#d9d4cc'; ctx.fillRect(-8, -2.5, 12, 5);
      ctx.restore();
    } else {
      const sp = Math.hypot(p.vx, p.vy) || 1;
      const len = p.kind === 'slug' ? 60 : p.kind === 'shell' ? 18 : 12;
      ctx.strokeStyle = p.kind === 'slug' ? '#bfeaff' : p.kind === 'shell' ? '#ffd38a' : '#fff1a8';
      ctx.lineWidth = p.kind === 'slug' ? 4 : p.kind === 'shell' ? 5 : 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx / sp * len, p.y - p.vy / sp * len); ctx.stroke();
    }
  }

  ctx.globalCompositeOperation = 'lighter';
  for (const p of g.particles) {
    if (p.type !== 'fire') continue;
    const a = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.hue === 'plasma' ? `rgba(170,120,255,${0.5 * a})` : a > 0.6 ? `rgba(255,230,150,${a})` : `rgba(255,${(90 + 140 * a) | 0},40,${a * 0.8})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, TAU); ctx.fill();
  }
  for (const b of g.beams) {
    const a = b.life / b.max;
    ctx.strokeStyle = b.color; ctx.globalAlpha = a * 0.6; ctx.lineWidth = b.width * 2.5;
    ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = a; ctx.lineWidth = b.width * 0.6;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  for (const f of g.floaters) {
    ctx.globalAlpha = Math.min(1, f.life * 2);
    txt(ctx, f.text, f.x, f.y, f.size, f.color, 'center', 700);
  }
  ctx.globalAlpha = 1;
}

// ---------- HUD ----------
function panel(ctx, x, y, w, h) {
  rrect(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(18,14,12,0.74)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,240,220,0.1)'; ctx.lineWidth = 1; ctx.stroke();
}

function drawDoll(ctx, m, cx, fy, sc) {
  const xs = sc * (m.c.xs || 1);
  const box = (L) => {
    let x = L[0] * xs;
    const y = L[1] * sc, w = L[2] * xs, h = L[3] * sc;
    if (m.facing < 0) x = -(x + w);
    return { x: cx + x, y: fy + y, w, h };
  };
  ctx.lineWidth = 1.5;
  for (const k of PART_KEYS) {
    const p = m.parts[k], r = box(LAYOUT[k]);
    ctx.fillStyle = hpColor(p.hp / p.max, p.alive);
    if (p.flash > 0) ctx.fillStyle = '#ffffff';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = p.repairing && Math.sin(performance.now() / 160) > 0 ? '#c8ffd8' : '#120e0d';
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    if (!p.alive) {
      ctx.strokeStyle = '#ef6a4c';
      ctx.beginPath(); ctx.moveTo(r.x + 2, r.y + 2); ctx.lineTo(r.x + r.w - 2, r.y + r.h - 2);
      ctx.moveTo(r.x + r.w - 2, r.y + 2); ctx.lineTo(r.x + 2, r.y + r.h - 2); ctx.stroke();
    }
  }
  for (const w of m.weapons) {
    const r = box(MOUNTS[w.mount].r);
    const rr = { x: r.x + 2, y: r.y + 2, w: r.w - 4, h: r.h - 4 };
    ctx.fillStyle = w.alive ? hpColor(w.hp / w.max) : '#2a2523';
    ctx.fillRect(rr.x, rr.y, rr.w, rr.h);
    ctx.strokeStyle = '#0d0a09'; ctx.lineWidth = 2;
    ctx.strokeRect(rr.x, rr.y, rr.w, rr.h);
  }
}

function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
}

function heatColor(f) {
  return f < 0.5 ? '#3fc1b0' : f < 0.8 ? '#f2a43a' : '#ef4b3a';
}

function drawStatus(ctx, m, x, y, isPlayer) {
  const W = 340, H = 140;
  panel(ctx, x, y, W, H);
  drawDoll(ctx, m, isPlayer ? x + 60 : x + W - 60, y + 130, 0.64);
  const R = isPlayer ? x + W - 14 : x + W - 122;
  const L = isPlayer ? x + 122 : x + 14;
  txt(ctx, `${m.c.name} · ${m.c.code}`, R, y + 27, 18, '#f3ebdf', 'right', 700);
  txt(ctx, isPlayer ? 'אתה' : 'יריב', L, y + 27, 13, isPlayer ? PALETTES.player.accent : PALETTES.enemy.light, 'left', 700);
  const rows = [['head', 'chest'], ['rarm', 'larm'], ['rleg', 'lleg']];
  const colW = (R - L) / 2;
  rows.forEach((pair, i) => {
    pair.forEach((k, j) => {
      const p = m.parts[k];
      const cr = R - j * colW;
      const yy = y + 50 + i * 17;
      txt(ctx, PARTS[k].name, cr, yy, 13, '#cfc4b6', 'right', 400);
      txt(ctx, p.alive ? String(Math.ceil(p.hp)) : '✕', cr - 62, yy, 13, hpColor(p.hp / p.max, p.alive), 'right', 700);
      if (p.repairing) txt(ctx, '+', cr - 92, yy, 13, '#8fffb0', 'right', 800);
    });
  });
  const hf = m.heat / m.c.heatMax;
  txt(ctx, 'חום', R, y + 112, 12, '#cfc4b6', 'right', 400);
  bar(ctx, L, y + 103, R - L - 40, 10, hf, heatColor(hf));
  txt(ctx, 'סילון', R, y + 130, 12, '#cfc4b6', 'right', 400);
  bar(ctx, L, y + 123, R - L - 40, 8, m.fuel, '#8fb7ff');
}

function drawWeaponsPanel(ctx, m, x, y, isPlayer) {
  const W = 340, H = 16 + m.weapons.length * 24;
  panel(ctx, x, y - H, W, H);
  m.weapons.forEach((w, i) => {
    const ry = y - H + 26 + i * 24;
    const name = isPlayer ? `${i + 1}  ${w.def.name}` : w.def.name;
    txt(ctx, name, x + W - 12, ry, 14, w.alive ? '#f3ebdf' : '#7a6f66', 'right', 500);
    if (!w.alive) {
      txt(ctx, 'הושמד', x + 12, ry, 13, '#ef6a4c', 'left', 700);
      return;
    }
    bar(ctx, x + 12, ry - 9, 50, 7, w.hp / w.max, hpColor(w.hp / w.max));
    const ready = w.cd <= 0 && w.ammo > 0;
    bar(ctx, x + 72, ry - 9, 50, 7, ready ? 1 : 1 - w.cd / w.def.cd, ready ? (isPlayer ? PALETTES.player.accent : PALETTES.enemy.light) : '#7c7168');
    txt(ctx, w.ammo === Infinity ? '∞' : String(w.ammo), x + 132, ry, 13, w.ammo > 0 ? '#cfc4b6' : '#ef6a4c', 'left', 500);
  });
}

function drawReticle(ctx, g) {
  const a = g.aim, m = g.player;
  const over = g.hover;
  const col = over ? '#ff6a4a' : '#fff4dc';
  const moving = Math.abs(m.vx) / m.c.speed * 8 + (m.onGround ? 0 : 10);
  const dist = Math.hypot(a.x - m.x, a.y - (m.y - 100));
  const r = clamp((7 + moving) * (0.55 + dist / 900) + 6, 10, 46);
  ctx.strokeStyle = col; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(a.x, a.y, r, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(a.x - r - 8, a.y); ctx.lineTo(a.x - r + 4, a.y);
  ctx.moveTo(a.x + r - 4, a.y); ctx.lineTo(a.x + r + 8, a.y);
  ctx.moveTo(a.x, a.y - r - 8); ctx.lineTo(a.x, a.y - r + 4);
  ctx.moveTo(a.x, a.y + r - 4); ctx.lineTo(a.x, a.y + r + 8);
  ctx.stroke();
  ctx.fillStyle = col; ctx.fillRect(a.x - 1.5, a.y - 1.5, 3, 3);
  const meters = Math.round(Math.abs(g.enemy.x - m.x) / 4);
  txt(ctx, `${meters} מ'`, a.x + r + 10, a.y + r + 14, 12, 'rgba(255,244,220,0.8)', 'left', 500);
  if (over) {
    const e = g.enemy;
    const label = over.w ? over.w.def.name : PARTS[over.k].name;
    const p = over.w ? over.w : e.parts[over.k];
    txt(ctx, `${label} · ${Math.round(100 * p.hp / p.max)}%`, a.x + r + 10, a.y - r - 4, 14, '#fff4dc', 'left', 700);
  }
}

function drawMessages(ctx, g, t) {
  let y = 44;
  for (const msg of g.msgs) {
    ctx.globalAlpha = Math.min(1, msg.life);
    ctx.font = `700 17px ${FONT}`;
    const w = ctx.measureText(msg.text).width + 28;
    rrect(ctx, VIEW_W / 2 - w / 2, y - 21, w, 30, 15);
    ctx.fillStyle = 'rgba(18,14,12,0.78)'; ctx.fill();
    txt(ctx, msg.text, VIEW_W / 2, y, 17, msg.color, 'center', 700);
    y += 36;
  }
  ctx.globalAlpha = 1;
  const m = g.player;
  if (m.alive && m.shutdown > 0) {
    if (Math.sin(t * 10) > -0.3) txt(ctx, `כיבוי חירום · ${m.shutdown.toFixed(1)}`, VIEW_W / 2, 250, 34, '#ef4b3a', 'center', 800);
  } else if (m.alive && m.heat > m.c.heatMax * 0.8 && Math.sin(t * 8) > 0) {
    txt(ctx, 'אזהרת חום', VIEW_W / 2, 250, 24, '#f2a43a', 'center', 800);
  }
}

function drawHUD(ctx, g, t) {
  drawStatus(ctx, g.player, 14, 14, true);
  drawStatus(ctx, g.enemy, VIEW_W - 354, 14, false);
  drawWeaponsPanel(ctx, g.player, 14, VIEW_H - 12, true);
  drawWeaponsPanel(ctx, g.enemy, VIEW_W - 354, VIEW_H - 12, false);
  drawMessages(ctx, g, t);
}
