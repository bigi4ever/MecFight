// MecFight 3D – cockpit HUD, drawn on a 2D canvas over the 3D view (virtual 1280×720).
'use strict';

const FONT = 'Rubik, "Segoe UI", Arial, sans-serif';
const HUD_INK = '#e8f6f3';
const HUD_DIM = 'rgba(232,246,243,0.62)';
const HUD_TEAL = '#43e0c8';
const HUD_RED = '#ff5a48';

function txt(ctx, s, x, y, size, color, align = 'right', weight = 500) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.direction = 'rtl';
  ctx.fillText(s, x, y);
}
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}
function panel(ctx, x, y, w, h) {
  rrect(ctx, x, y, w, h, 10);
  ctx.fillStyle = 'rgba(8,16,18,0.58)'; ctx.fill();
  ctx.strokeStyle = 'rgba(67,224,200,0.22)'; ctx.lineWidth = 1; ctx.stroke();
}
function bar(ctx, x, y, w, h, frac, color) {
  ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
}
function hpColor(frac, alive = true) {
  if (!alive || frac <= 0) return '#2a2523';
  if (frac > 0.66) return '#5fd68a';
  if (frac > 0.33) return '#f2c94c';
  return '#ef6a4c';
}
const heatColor = (f) => (f < 0.5 ? HUD_TEAL : f < 0.8 ? '#f2a43a' : '#ef4b3a');

// Damage doll: facing 1 = seen from behind (own mech), -1 = seen from the front (enemy).
function drawDoll(ctx, m, cx, fy, sc, facing) {
  const xs = sc * (m.c.xs || 1);
  const box = (L) => {
    let x = L[0] * xs;
    const y = L[1] * sc, w = L[2] * xs, h = L[3] * sc;
    if (facing < 0) x = -(x + w);
    return { x: cx + x, y: fy + y, w, h };
  };
  const blink = Math.sin(performance.now() / 160) > 0;
  ctx.lineWidth = 1.5;
  for (const k of PART_KEYS) {
    const p = m.parts[k], r = box(LAYOUT[k]);
    ctx.fillStyle = p.flash > 0 ? '#ffffff' : hpColor(p.hp / p.max, p.alive);
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = p.repairing && blink ? '#c8ffd8' : '#0b1112';
    ctx.strokeRect(r.x, r.y, r.w, r.h);
    if (!p.alive) {
      ctx.strokeStyle = '#ef6a4c';
      ctx.beginPath(); ctx.moveTo(r.x + 2, r.y + 2); ctx.lineTo(r.x + r.w - 2, r.y + r.h - 2);
      ctx.moveTo(r.x + r.w - 2, r.y + 2); ctx.lineTo(r.x + 2, r.y + r.h - 2); ctx.stroke();
    }
  }
  for (const w of m.weapons) {
    const r = box(MOUNTS[w.mount].r);
    ctx.fillStyle = w.alive ? hpColor(w.hp / w.max) : '#2a2523';
    ctx.fillRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    ctx.strokeStyle = '#05090a'; ctx.lineWidth = 2;
    ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
  }
}

function project(v, cam) {
  const p = v.clone().project(cam);
  return { x: (p.x + 1) / 2 * VIEW_W, y: (1 - p.y) / 2 * VIEW_H, ok: p.z < 1 && p.z > -1 };
}
const headingDeg = (yaw) => ((-yaw * 180 / Math.PI) % 360 + 360) % 360;

function drawCompass(ctx, g) {
  const cx = VIEW_W / 2, y = 30, half = 220, span = 120;
  const h = headingDeg(g.aimYaw);
  rrect(ctx, cx - half - 10, y - 20, half * 2 + 20, 34, 8);
  ctx.fillStyle = 'rgba(8,16,18,0.45)'; ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - half, y - 22, half * 2, 40); ctx.clip();
  const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  for (let d = Math.floor((h - span / 2) / 15) * 15; d <= h + span / 2; d += 15) {
    const dd = ((d % 360) + 360) % 360;
    const x = cx + (d - h) / (span / 2) * half;
    ctx.strokeStyle = HUD_DIM; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y + 6); ctx.lineTo(x, y + (dd % 45 === 0 ? -4 : 1)); ctx.stroke();
    if (dd % 45 === 0) txt(ctx, names[dd] || String(dd), x, y - 6, 12, names[dd] ? HUD_INK : HUD_DIM, 'center', 700);
  }
  if (g.enemy.alive) {
    const e = g.enemy, p = g.player;
    const b = headingDeg(Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z));
    let rel = b - h; if (rel > 180) rel -= 360; if (rel < -180) rel += 360;
    const x = cx + clamp(rel / (span / 2), -1, 1) * half;
    ctx.fillStyle = HUD_RED;
    ctx.beginPath(); ctx.moveTo(x, y + 14); ctx.lineTo(x - 6, y + 4); ctx.lineTo(x + 6, y + 4); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = HUD_TEAL;
  ctx.beginPath(); ctx.moveTo(cx, y + 18); ctx.lineTo(cx - 5, y + 26); ctx.lineTo(cx + 5, y + 26); ctx.fill();
  txt(ctx, String(Math.round(h)).padStart(3, '0'), cx, y + 40, 12, HUD_TEAL, 'center', 700);
}

function drawTargetBracket(ctx, g, cam) {
  const e = g.enemy;
  if (!e.alive) return;
  const box = new THREE.Box3().setFromObject(e.root);
  const c = [];
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) c.push(new THREE.Vector3(x, y, z));
  const camSpace = e.pos.clone().applyMatrix4(cam.matrixWorldInverse);
  const dist = g.player.pos.distanceTo(e.pos);
  // Direction to the enemy across the screen, used when it is behind us or off screen.
  const sideAng = Math.abs(camSpace.x) + Math.abs(camSpace.y) < 0.01 ? Math.PI / 2 : Math.atan2(-camSpace.y, camSpace.x);
  if (camSpace.z > 0) { edgeArrow(ctx, sideAng, dist); return; }
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const v of c) { const p = project(v, cam); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  if (x1 < 0 || x0 > VIEW_W || y1 < 0 || y0 > VIEW_H) {
    edgeArrow(ctx, sideAng, dist);
    return;
  }
  const pad = 6; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
  const L = Math.min(16, (x1 - x0) / 3);
  ctx.strokeStyle = HUD_RED; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y0 + L); ctx.lineTo(x0, y0); ctx.lineTo(x0 + L, y0);
  ctx.moveTo(x1 - L, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + L);
  ctx.moveTo(x0, y1 - L); ctx.lineTo(x0, y1); ctx.lineTo(x0 + L, y1);
  ctx.moveTo(x1 - L, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - L);
  ctx.stroke();
  txt(ctx, `${e.c.name} · ${Math.round(dist)} מ'`, (x0 + x1) / 2, y0 - 8, 13, HUD_RED, 'center', 700);
}

function edgeArrow(ctx, ang, dist) {
  const cx = VIEW_W / 2, cy = VIEW_H / 2;
  const x = cx + Math.cos(ang) * 300, y = cy + Math.sin(ang) * 230;
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.fillStyle = HUD_RED;
  ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-8, -11); ctx.lineTo(-8, 11); ctx.closePath(); ctx.fill();
  ctx.restore();
  txt(ctx, `${Math.round(dist)} מ'`, x, y + 26, 12, HUD_RED, 'center', 700);
}

function drawReticle(ctx, g, cam) {
  const cx = VIEW_W / 2, cy = VIEW_H / 2;
  const over = g.hover;
  const col = over ? HUD_RED : HUD_INK;
  ctx.strokeStyle = col; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, 14, 0, TAU); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 18, cy); ctx.moveTo(cx + 18, cy); ctx.lineTo(cx + 26, cy);
  ctx.moveTo(cx, cy - 26); ctx.lineTo(cx, cy - 18); ctx.moveTo(cx, cy + 18); ctx.lineTo(cx, cy + 26);
  ctx.stroke();
  ctx.fillStyle = col; ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3);

  // Where the torso actually points (it lags behind the mouse).
  const m = g.player;
  const chest = m.center();
  const f = new THREE.Vector3(Math.sin(m.torsoYaw) * Math.cos(g.aimPitch), Math.sin(g.aimPitch), Math.cos(m.torsoYaw) * Math.cos(g.aimPitch));
  const tp = project(chest.addScaledVector(f, 300), cam);
  if (tp.ok) {
    ctx.strokeStyle = 'rgba(67,224,200,0.8)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(tp.x - 6, tp.y - 6, 12, 12);
  }

  if (g.hitMarker > 0) {
    ctx.strokeStyle = `rgba(255,240,200,${g.hitMarker / 0.2})`; ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { ctx.moveTo(cx + a * 8, cy + b * 8); ctx.lineTo(cx + a * 15, cy + b * 15); }
    ctx.stroke();
  }
  if (over) {
    const e = g.enemy;
    const label = over.w ? over.w.def.name : PARTS[over.k].name;
    const p = over.w ? over.w : e.parts[over.k];
    txt(ctx, `${label} · ${Math.round(100 * p.hp / p.max)}%`, cx + 34, cy - 18, 14, HUD_INK, 'left', 700);
  }
  if (g.aimDist < Infinity) txt(ctx, `${Math.round(g.aimDist)} מ'`, cx + 34, cy + 22, 12, HUD_DIM, 'left', 500);
}

function drawPlayerPanel(ctx, g) {
  const m = g.player, x = 14, y = g.touchUI ? 14 : VIEW_H - 176, W = 330, H = 162;
  panel(ctx, x, y, W, H);
  drawDoll(ctx, m, x + 62, y + 148, 0.66, 1);
  const R = x + W - 14, L = x + 128;
  txt(ctx, `${m.c.name} · ${m.c.code}`, R, y + 24, 17, HUD_INK, 'right', 700);
  const rows = [['head', 'chest'], ['rarm', 'larm'], ['rleg', 'lleg']];
  const colW = (R - L) / 2;
  rows.forEach((pair, i) => pair.forEach((k, j) => {
    const p = m.parts[k], cr = R - j * colW, yy = y + 46 + i * 17;
    txt(ctx, PARTS[k].name, cr, yy, 12, HUD_DIM, 'right', 400);
    txt(ctx, p.alive ? String(Math.ceil(p.hp)) : '✕', cr - 58, yy, 12, hpColor(p.hp / p.max, p.alive), 'right', 700);
    if (p.repairing) txt(ctx, '+', cr - 86, yy, 12, '#8fffb0', 'right', 800);
  }));
  const hf = m.heat / m.c.heatMax;
  txt(ctx, 'חום', R, y + 108, 12, HUD_DIM, 'right', 400);
  bar(ctx, L, y + 99, R - L - 40, 10, hf, heatColor(hf));
  txt(ctx, 'סילון', R, y + 126, 12, HUD_DIM, 'right', 400);
  bar(ctx, L, y + 118, R - L - 40, 8, m.fuel, '#8fb7ff');
  txt(ctx, `${Math.round(Math.abs(m.fwdV) * 3.6)} קמ"ש${m.fwdV < -0.5 ? ' אחורה' : ''}`, R, y + 148, 13, HUD_INK, 'right', 700);

  // Legs vs torso: the torso is always "up", the legs show the walking direction.
  const ix = L + 18, iy = y + 140;
  ctx.save(); ctx.translate(ix, iy);
  ctx.strokeStyle = HUD_TEAL; ctx.lineWidth = 2;
  ctx.strokeRect(-10, -6, 20, 12);
  ctx.rotate(-(m.legYaw - m.torsoYaw));
  ctx.strokeStyle = HUD_INK;
  ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(-6, -6); ctx.moveTo(0, -14); ctx.lineTo(6, -6); ctx.moveTo(0, -14); ctx.lineTo(0, 12); ctx.stroke();
  ctx.restore();
}

function drawWeapons(ctx, g) {
  const m = g.player, W = 330, H = 16 + m.weapons.length * 24, x = VIEW_W - W - 14, y = VIEW_H - 14 - H;
  panel(ctx, x, y, W, H);
  m.weapons.forEach((w, i) => {
    const ry = y + 26 + i * 24;
    const sel = g.selW < 0 || g.selW === i;
    if (g.selW === i) { ctx.fillStyle = 'rgba(67,224,200,0.18)'; ctx.fillRect(x + 4, ry - 17, W - 8, 23); }
    if (!sel) ctx.globalAlpha = 0.45;
    txt(ctx, `${i + 1}  ${w.def.name}`, x + W - 12, ry, 14, w.alive ? HUD_INK : 'rgba(232,246,243,0.35)', 'right', 500);
    if (!w.alive) { txt(ctx, 'הושמד', x + 12, ry, 13, '#ef6a4c', 'left', 700); ctx.globalAlpha = 1; return; }
    bar(ctx, x + 12, ry - 9, 50, 7, w.hp / w.max, hpColor(w.hp / w.max));
    const ready = w.cd <= 0 && w.ammo > 0;
    bar(ctx, x + 72, ry - 9, 50, 7, ready ? 1 : 1 - w.cd / w.def.cd, ready ? HUD_TEAL : 'rgba(232,246,243,0.4)');
    txt(ctx, w.ammo === Infinity ? '∞' : String(w.ammo), x + 132, ry, 13, w.ammo > 0 ? HUD_DIM : '#ef6a4c', 'left', 500);
    ctx.globalAlpha = 1;
  });
}

// Which weapon the mouse button fires, written at the bottom of the screen.
function drawWeaponPick(ctx, g) {
  const w = g.selW >= 0 ? g.player.weapons[g.selW] : null;
  const label = w ? `נשק: ${g.selW + 1} ${w.def.name}` : 'נשק: כולם';
  ctx.font = `700 16px ${FONT}`;
  const tw = ctx.measureText(label).width + 30, cx = VIEW_W / 2, y = VIEW_H - 160;
  ctx.globalAlpha = g.selFlash > 0 ? 1 : 0.8;
  rrect(ctx, cx - tw / 2, y - 20, tw, 28, 14);
  ctx.fillStyle = g.selFlash > 0 ? 'rgba(20,70,64,0.85)' : 'rgba(8,16,18,0.6)'; ctx.fill();
  txt(ctx, label, cx, y, 16, w ? HUD_TEAL : HUD_INK, 'center', 700);
  ctx.globalAlpha = 1;
}

function drawTargetPanel(ctx, g) {
  const e = g.enemy, W = 250, H = 262, x = VIEW_W - W - 14, y = 14;
  panel(ctx, x, y, W, H);
  drawDoll(ctx, e, x + 62, y + 130, 0.62, -1);
  const R = x + W - 12;
  txt(ctx, 'מטרה', R, y + 22, 12, HUD_RED, 'right', 700);
  txt(ctx, `${e.c.name} · ${e.c.code}`, R, y + 44, 16, HUD_INK, 'right', 700);
  txt(ctx, e.c.cls, R, y + 64, 12, HUD_DIM, 'right', 400);
  txt(ctx, `${Math.round(g.player.pos.distanceTo(e.pos))} מ'`, R, y + 90, 20, HUD_INK, 'right', 800);
  const hf = e.heat / e.c.heatMax;
  txt(ctx, 'חום', R, y + 120, 12, HUD_DIM, 'right', 400);
  bar(ctx, x + 124, y + 112, R - x - 160, 8, hf, heatColor(hf));
  // Every part with its numbers, so each hit on the target shows.
  let sum = 0, max = 0;
  for (const k of PART_KEYS) { sum += e.parts[k].hp; max += e.parts[k].max; }
  txt(ctx, 'שלמות', R, y + 152, 12, HUD_DIM, 'right', 400);
  txt(ctx, `${Math.round(sum / max * 100)}%`, x + 12, y + 152, 14, HUD_INK, 'left', 800);
  bar(ctx, x + 50, y + 144, R - x - 100, 9, sum / max, hpColor(sum / max));
  PART_KEYS.forEach((k, i) => {
    const p = e.parts[k], fr = p.hp / p.max, yy = y + 176 + i * 15;
    txt(ctx, PARTS[k].name, R, yy, 12, p.alive ? HUD_INK : HUD_DIM, 'right', 500);
    bar(ctx, x + 62, yy - 8, R - x - 132, 7, fr, hpColor(fr, p.alive));
    txt(ctx, p.alive ? `${Math.ceil(p.hp)}/${p.max}` : 'הושמד', x + 12, yy, 11, p.alive ? HUD_INK : '#ef6b55', 'left', 600);
  });
}

function drawRadar(ctx, g) {
  const cx = VIEW_W / 2, cy = VIEW_H - 74, R = 60, range = 420;
  const m = g.player;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
  ctx.fillStyle = 'rgba(8,16,18,0.55)'; ctx.fill();
  ctx.strokeStyle = 'rgba(67,224,200,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.clip();
  ctx.strokeStyle = 'rgba(67,224,200,0.15)';
  ctx.beginPath(); ctx.arc(cx, cy, R / 2, 0, TAU); ctx.stroke();
  const yaw = g.aimYaw;
  const toR = (x, z) => {
    const dx = x - m.pos.x, dz = z - m.pos.z;
    // Rotate so the aim direction points up the radar.
    const rx = -(dx * Math.cos(yaw) - dz * Math.sin(yaw));
    const ry = -(dx * Math.sin(yaw) + dz * Math.cos(yaw));
    return { x: cx + rx / range * R, y: cy + ry / range * R };
  };
  ctx.fillStyle = 'rgba(232,246,243,0.3)';
  for (const b of g.world.boxes) { const p = toR((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2); ctx.fillRect(p.x - 3, p.y - 3, 6, 6); }
  for (const k of g.world.rocks) { const p = toR(k.x, k.z); ctx.fillRect(p.x - 1, p.y - 1, 2, 2); }
  ctx.strokeStyle = 'rgba(67,224,200,0.45)';
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - R * 0.6, cy - R); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * 0.6, cy - R); ctx.stroke();
  if (g.enemy.alive) {
    const p = toR(g.enemy.pos.x, g.enemy.pos.z);
    ctx.fillStyle = HUD_RED;
    ctx.beginPath(); ctx.arc(clamp(p.x, cx - R + 4, cx + R - 4), clamp(p.y, cy - R + 4, cy + R - 4), 4, 0, TAU); ctx.fill();
  }
  for (const s of g.shots) {
    if (s.kind !== 'missile' && s.kind !== 'mortar') continue;
    const p = toR(s.pos.x, s.pos.z);
    ctx.fillStyle = '#ffd34d'; ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
  }
  ctx.restore();
  ctx.fillStyle = HUD_TEAL;
  ctx.beginPath(); ctx.moveTo(cx, cy - 6); ctx.lineTo(cx - 4, cy + 4); ctx.lineTo(cx + 4, cy + 4); ctx.fill();
}

function drawMessages(ctx, g, t) {
  let y = 92;
  for (const msg of g.msgs) {
    ctx.globalAlpha = Math.min(1, msg.life);
    ctx.font = `700 16px ${FONT}`;
    const w = ctx.measureText(msg.text).width + 28;
    rrect(ctx, VIEW_W / 2 - w / 2, y - 20, w, 28, 14);
    ctx.fillStyle = 'rgba(8,16,18,0.7)'; ctx.fill();
    txt(ctx, msg.text, VIEW_W / 2, y, 16, msg.color, 'center', 700);
    y += 34;
  }
  ctx.globalAlpha = 1;
  const m = g.player;
  if (m.alive && m.shutdown > 0) {
    if (Math.sin(t * 10) > -0.3) txt(ctx, `כיבוי חירום · ${m.shutdown.toFixed(1)}`, VIEW_W / 2, 300, 32, '#ef4b3a', 'center', 800);
  } else if (m.alive && m.heat > m.c.heatMax * 0.8 && Math.sin(t * 8) > 0) {
    txt(ctx, 'אזהרת חום', VIEW_W / 2, 300, 22, '#f2a43a', 'center', 800);
  }
}

function drawFloaters(ctx, g, cam) {
  for (const f of g.floaters) {
    const p = project(f.pos, cam);
    if (!p.ok) continue;
    ctx.globalAlpha = Math.min(1, f.life * 2);
    txt(ctx, f.text, p.x, p.y - (0.9 - f.life) * 40, f.size, f.color, 'center', 800);
  }
  ctx.globalAlpha = 1;
}

function drawHUD3D(ctx, g, cam, t) {
  if (g.dmgFlash > 0) {
    const gr = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 250, VIEW_W / 2, VIEW_H / 2, 760);
    gr.addColorStop(0, 'rgba(255,40,30,0)');
    gr.addColorStop(1, `rgba(255,40,30,${Math.min(0.45, g.dmgFlash)})`);
    ctx.fillStyle = gr; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  drawTargetBracket(ctx, g, cam);
  drawFloaters(ctx, g, cam);
  drawCompass(ctx, g);
  drawTargetPanel(ctx, g);
  drawPlayerPanel(ctx, g);
  if (!g.touchUI) { drawWeapons(ctx, g); drawWeaponPick(ctx, g); } // on a phone the round weapon buttons show this
  drawRadar(ctx, g);
  drawMessages(ctx, g, t);
  if (g.state === 'play' && g.player.alive && g.enemy.alive) drawReticle(ctx, g, cam);
}
