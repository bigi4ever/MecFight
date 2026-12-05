// MecFight 3D – enemy pilot: moves around the valley, uses cover and aims at parts.
'use strict';

class Pilot3D {
  constructor(mech, diff) {
    this.m = mech;
    this.d = diff;
    this.mode = 'approach';
    this.modeT = 0;
    this.strafe = 1;
    this.jetT = 0;
    this.retarget = 0;
    this.aim = { k: 'chest' };
    this.err = new THREE.Vector3();
    this.errTarget = new THREE.Vector3();
    this.errT = 0;
    this.losT = 0;
    this.los = true;
    // Preferred fighting distance: close enough to keep the pressure on.
    this.range = Math.min(170, 0.6 * mech.weapons.reduce((a, w) => a + W3.pref(w.def), 0) / mech.weapons.length);
    this.errScale = diff.aim * 0.075; // metres of aiming error
    this.tmp = new THREE.Vector3();
  }

  pickTarget(enemy) {
    const r = Math.random();
    const parts = PART_KEYS.filter((k) => enemy.parts[k].alive);
    const weapons = enemy.weapons.filter((w) => w.alive);
    if (r < 0.4) this.aim = { k: 'chest' };
    else if (r < 0.65) {
      let best = 'chest', bf = 2;
      for (const k of parts) { const f = enemy.parts[k].hp / enemy.parts[k].max; if (f < bf) { bf = f; best = k; } }
      this.aim = { k: best };
    } else if (r < 0.82 && weapons.length) this.aim = { w: weapons[(Math.random() * weapons.length) | 0] };
    else {
      const o = ['lleg', 'rleg', 'larm', 'rarm'].filter((k) => enemy.parts[k].alive);
      this.aim = { k: o.length ? o[(Math.random() * o.length) | 0] : 'chest' };
    }
  }

  aimPoint(enemy, out) {
    const a = this.aim;
    if ((a.w && !a.w.alive) || (a.k && !enemy.parts[a.k].alive)) this.pickTarget(enemy);
    return this.aim.w ? enemy.weaponCenter(this.aim.w, out) : enemy.partCenter(this.aim.k, out);
  }

  update(dt, enemy, game) {
    const m = this.m;
    const input = { throttle: 0, turn: 0, jet: false };
    if (!m.alive || !enemy.alive) return input;

    const dx = enemy.pos.x - m.pos.x, dz = enemy.pos.z - m.pos.z;
    const dist = Math.hypot(dx, dz);
    const toEnemy = Math.atan2(dx, dz);

    // Pick a manoeuvre now and then.
    this.modeT -= dt;
    if (this.modeT <= 0) {
      if (dist > this.range + 60) this.mode = 'approach';
      else if (dist < this.range * 0.45) this.mode = 'retreat';
      else this.mode = Math.random() < 0.75 ? 'strafe' : 'hold';
      if (Math.random() < 0.35) this.strafe *= -1;
      this.modeT = rand(1.5, 3.5) / this.d.agility;
    }
    let heading = toEnemy, throttle = 1;
    // Back off while still facing the enemy, so the guns keep firing.
    if (this.mode === 'retreat') { heading = toEnemy + this.strafe * 0.4; throttle = -1; }
    else if (this.mode === 'strafe') { heading = toEnemy + this.strafe * Math.PI / 2; }
    else if (this.mode === 'hold') { throttle = 0; }
    else heading = toEnemy + this.strafe * 0.35;

    const r = Math.hypot(m.pos.x, m.pos.z);
    if (r > WORLD.arena - 60) heading = Math.atan2(-m.pos.x, -m.pos.z);
    if (throttle > 0 && game.world.blockedAhead(m.pos.x, m.pos.z, heading, 26)) {
      heading += this.strafe * 1.1;
      if (game.world.blockedAhead(m.pos.x, m.pos.z, heading, 20)) heading += this.strafe * 1.2;
    }
    const dh = wrapAngle(heading - m.legYaw);
    input.turn = Math.abs(dh) > 0.06 ? Math.sign(dh) : dh / 0.06;
    input.throttle = throttle * (Math.abs(dh) > 1.6 ? 0.3 : 1);

    if (this.jetT > 0) { this.jetT -= dt; input.jet = true; }
    else if (m.onGround && m.fuel > 0.7 && Math.random() < dt * 0.18 * this.d.agility) this.jetT = rand(0.5, 1.1);
    if (m.heat > m.c.heatMax * 0.8) input.jet = false;

    // Aim at the chosen part with a wandering error.
    this.retarget -= dt;
    if (this.retarget <= 0) { this.pickTarget(enemy); this.retarget = rand(2.5, 4.5); }
    this.errT -= dt;
    if (this.errT <= 0) {
      this.errTarget.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(this.errScale * Math.sqrt(Math.random()) * (0.5 + dist / 300));
      this.errT = rand(0.25, 0.6);
    }
    this.err.lerp(this.errTarget, Math.min(1, dt * 6));
    const p = this.aimPoint(enemy, this.tmp);
    const chest = m.center();
    input.aimYaw = Math.atan2(p.x - chest.x, p.z - chest.z);
    input.aimPitch = Math.atan2(p.y - chest.y, Math.hypot(p.x - chest.x, p.z - chest.z));

    this.losT -= dt;
    if (this.losT <= 0) { this.losT = 0.3; this.los = game.lineOfSight(chest, p, enemy); }
    if (!this.los) return input;
    // Only shoot once the torso is facing roughly the right way.
    if (Math.abs(wrapAngle(input.aimYaw - m.torsoYaw)) > 0.35) return input;

    const ev = m.forward(enemy.legYaw).multiplyScalar(enemy.fwdV);
    for (const w of m.weapons) {
      if (!m.canFire(w)) continue;
      if (m.heat + w.def.heat > m.c.heatMax * this.d.heat) continue;
      if (w.def.range && dist > W3.range(w.def) + 5) continue;
      if (Math.random() > dt * this.d.fire * (w.def.cd < 0.3 ? 4 : 1)) continue;
      let lead = 0;
      if (w.def.speed && !w.def.homing) lead = dist / W3.speed(w.def) * (w.def.type === 'mortar' ? 1.4 : 1);
      const aim = p.clone().addScaledVector(ev, lead).add(this.err);
      aim.y += enemy.vy * lead * 0.4;
      m.fire(w, aim, game);
    }
    return input;
  }
}
