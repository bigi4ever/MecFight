// MecFight – enemy pilot.
'use strict';

class Pilot {
  constructor(mech, diff) {
    this.m = mech;
    this.d = diff;
    this.moveDir = 0;
    this.moveT = 0;
    this.jetT = 0;
    this.retarget = 0;
    this.aim = { kind: 'part', k: 'chest' };
    this.err = { x: 0, y: 0 };
    this.errTarget = { x: 0, y: 0 };
    this.errT = 0;
    // Preferred range: the average of what its weapons like.
    this.range = mech.weapons.reduce((a, w) => a + (w.def.pref || 500), 0) / mech.weapons.length;
  }

  pickTarget(enemy) {
    const r = Math.random();
    const parts = PART_KEYS.filter((k) => enemy.parts[k].alive);
    const weapons = enemy.weapons.filter((w) => w.alive);
    if (r < 0.4 || parts.length === 0) {
      this.aim = { kind: 'part', k: 'chest' };
    } else if (r < 0.65) {
      // Focus the most damaged part that is still standing.
      let best = 'chest', bf = 2;
      for (const k of parts) {
        const f = enemy.parts[k].hp / enemy.parts[k].max;
        if (f < bf) { bf = f; best = k; }
      }
      this.aim = { kind: 'part', k: best };
    } else if (r < 0.82 && weapons.length) {
      this.aim = { kind: 'weapon', w: weapons[(Math.random() * weapons.length) | 0] };
    } else {
      const legs = ['lleg', 'rleg', 'head'].filter((k) => enemy.parts[k].alive);
      this.aim = { kind: 'part', k: legs.length ? legs[(Math.random() * legs.length) | 0] : 'chest' };
    }
  }

  aimPoint(enemy) {
    const a = this.aim;
    if (a.kind === 'weapon' && !a.w.alive) this.pickTarget(enemy);
    if (this.aim.kind === 'part' && !enemy.parts[this.aim.k].alive) this.pickTarget(enemy);
    const r = this.aim.kind === 'weapon' ? enemy.weaponRect(this.aim.w) : enemy.partRect(this.aim.k);
    return rectCenter(r);
  }

  update(dt, enemy, game) {
    const m = this.m;
    const input = { move: 0, jet: false };
    if (!m.alive || !enemy.alive) return input;

    // Movement: hold a preferred range, strafe, and hop on jump jets.
    const dx = enemy.x - m.x;
    const dist = Math.abs(dx);
    this.moveT -= dt;
    if (this.moveT <= 0) {
      if (dist > this.range + 120) this.moveDir = Math.sign(dx);
      else if (dist < this.range - 120) this.moveDir = -Math.sign(dx);
      else this.moveDir = [-1, 0, 1][(Math.random() * 3) | 0];
      if ((m.x < 140 && this.moveDir < 0) || (m.x > VIEW_W - 140 && this.moveDir > 0)) this.moveDir *= -1;
      this.moveT = rand(0.5, 1.6) / this.d.agility;
    }
    input.move = this.moveDir;

    if (this.jetT > 0) {
      this.jetT -= dt;
      input.jet = true;
    } else if (m.onGround && m.fuel > 0.6 && Math.random() < dt * 0.3 * this.d.agility) {
      this.jetT = rand(0.35, 0.8);
    }
    if (m.heat > m.c.heatMax * 0.85) input.jet = false;

    // Aim with a slowly wandering error, so the pilot is good but not perfect.
    this.retarget -= dt;
    if (this.retarget <= 0) { this.pickTarget(enemy); this.retarget = rand(2, 4); }
    this.errT -= dt;
    if (this.errT <= 0) {
      const a = Math.random() * TAU, r = this.d.aim * Math.sqrt(Math.random());
      this.errTarget = { x: Math.cos(a) * r, y: Math.sin(a) * r };
      this.errT = rand(0.25, 0.6);
    }
    this.err.x += (this.errTarget.x - this.err.x) * Math.min(1, dt * 6);
    this.err.y += (this.errTarget.y - this.err.y) * Math.min(1, dt * 6);

    const p = this.aimPoint(enemy);
    for (const w of m.weapons) {
      if (!m.canFire(w)) continue;
      if (m.heat + w.def.heat > m.c.heatMax * this.d.heat) continue;
      if (w.def.range && dist > w.def.range + 20) continue;
      if (Math.random() > dt * this.d.fire * (w.def.cd < 0.3 ? 4 : 1)) continue;
      // Lead travelling shots by the target's speed.
      let lead = 0;
      if (w.def.speed) {
        const mz = m.muzzle(w);
        lead = Math.hypot(p.x - mz.x, p.y - mz.y) / w.def.speed;
        if (w.def.type === 'missile' && !w.def.homing) lead *= 1.25;
        if (w.def.homing) lead = 0;
        if (w.def.type === 'mortar') lead = lead + 0.6;
      }
      const ax = p.x + enemy.vx * lead + this.err.x;
      const ay = p.y + clamp(enemy.vy * lead * 0.5, -60, 60) + this.err.y;
      m.fire(w, ax, ay, game);
    }
    return input;
  }
}
