// MecFight – a mech: movement, heat, weapons and per-location damage.
'use strict';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const rectCenter = (r) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

class Mech {
  constructor(chassis, side, x) {
    this.c = chassis;
    this.s = chassis.scale;
    this.side = side; // 'player' | 'enemy'
    this.pal = PALETTES[side];
    this.x = x;
    this.y = GROUND_Y;
    this.vx = 0;
    this.vy = 0;
    this.facing = side === 'player' ? 1 : -1;
    this.onGround = true;
    this.parts = {};
    for (const k of PART_KEYS) {
      const m = chassis.hp[k];
      this.parts[k] = { hp: m, max: m, alive: true, flash: 0, calm: 99 };
    }
    this.weapons = chassis.weapons.map(([id, mount], i) => {
      const d = WEAPONS[id];
      return {
        id, def: d, mount, part: MOUNTS[mount].part, idx: i,
        hp: d.hp, max: d.hp, cd: rand(0, 0.4), ammo: d.ammo || Infinity,
        alive: true, flash: 0, fired: 0, calm: 99,
      };
    });
    this.heat = 0;
    this.fuel = 1;
    this.shutdown = 0;
    this.alive = true;
    this.deathT = 0;
    this.deadReason = '';
    this.walkT = 0;
    this.bob = 0;
    this.jetting = false;
  }

  get name() { return this.c.name; }

  // World rect of a layout box; lift raises the upper body (walk bob / leg loss).
  box(r, lift = 0) {
    const s = this.s, xs = s * (this.c.xs || 1);
    let x = r[0] * xs;
    const y = r[1] * s, w = r[2] * xs, h = r[3] * s;
    if (this.facing < 0) x = -(x + w);
    return { x: this.x + x, y: this.y + y - lift, w, h };
  }
  partRect(k) { return this.box(LAYOUT[k], k === 'lleg' || k === 'rleg' ? 0 : this.bob); }
  weaponRect(w) { return this.box(MOUNTS[w.mount].r, this.bob); }
  muzzle(w) {
    const r = this.weaponRect(w);
    if (w.def.type === 'missile') return { x: r.x + r.w / 2, y: r.y };
    if (w.def.type === 'mortar') return { x: r.x + r.w / 2, y: r.y - r.h * 0.5 };
    return { x: r.x + r.w / 2 + this.facing * r.w * 1.2, y: r.y + r.h / 2 };
  }
  center() { return rectCenter(this.partRect('chest')); }

  // What is at world point (x, y)? Weapons sit on top of the parts they are bolted to.
  hitTest(x, y) {
    for (const w of this.weapons) {
      if (w.alive && inRect(x, y, this.weaponRect(w))) return { w };
    }
    for (const k of HIT_ORDER) {
      if (this.parts[k].alive && inRect(x, y, this.partRect(k))) return { k };
    }
    return null;
  }

  legFactor() {
    const L = this.parts.lleg, R = this.parts.rleg;
    if (L.alive && R.alive) return 0.75 + 0.25 * ((L.hp / L.max + R.hp / R.max) / 2);
    const o = L.alive ? L : R;
    return 0.32 + 0.12 * (o.hp / o.max);
  }

  update(dt, input, opp, game) {
    for (const k of PART_KEYS) this.parts[k].flash = Math.max(0, this.parts[k].flash - dt);
    if (this.alive) {
      for (const k of PART_KEYS) this.repair(this.parts[k], dt);
      for (const w of this.weapons) this.repair(w, dt);
    }
    for (const w of this.weapons) {
      w.cd = Math.max(0, w.cd - dt);
      w.flash = Math.max(0, w.flash - dt);
    }

    if (!this.alive) {
      this.deathT += dt;
      this.vy += GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y >= GROUND_Y) { this.y = GROUND_Y; this.vy = 0; }
      this.vx *= 0.92;
      this.x = clamp(this.x + this.vx * dt, 70, VIEW_W - 70);
      return;
    }

    let move = input.move || 0;
    let jet = !!input.jet;
    if (this.shutdown > 0) {
      this.shutdown -= dt;
      move = 0;
      jet = false;
      if (this.shutdown <= 0) game.event(this, 'מערכות חזרו לפעול', 'info');
    }

    const lf = this.legFactor();
    const target = move * this.c.speed * lf;
    const acc = this.onGround ? 1600 : 600;
    this.vx += clamp(target - this.vx, -acc * dt, acc * dt);

    this.jetting = false;
    if (jet && this.fuel > 0.02) {
      this.vy -= JET_FORCE * this.c.jet * dt * (lf < 0.5 ? 0.75 : 1);
      this.fuel = Math.max(0, this.fuel - 0.5 * dt);
      this.heat += 10 * dt;
      this.jetting = true;
    }
    this.vy += GRAVITY * dt;
    if (this.y < 330 && this.vy < 0) this.vy *= 0.85; // soft ceiling
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (this.y >= GROUND_Y) {
      if (!this.onGround && this.vy > 520) game.land(this, this.vy);
      this.y = GROUND_Y;
      this.vy = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }
    if (this.onGround && !this.jetting) this.fuel = Math.min(1, this.fuel + 0.28 * dt);
    if (this.x < 70 || this.x > VIEW_W - 70) { this.x = clamp(this.x, 70, VIEW_W - 70); this.vx = 0; }

    if (this.onGround && Math.abs(this.vx) > 5) this.walkT += Math.abs(this.vx) * dt * 0.045;
    const sag = (!this.parts.lleg.alive || !this.parts.rleg.alive) ? 9 * this.s : 0;
    const step = this.onGround ? Math.abs(Math.sin(this.walkT * Math.PI)) * 3 * this.s * Math.min(1, Math.abs(this.vx) / 60) : 0;
    this.bob = step - sag;

    this.heat = Math.max(0, this.heat - this.c.dissip * dt * (this.shutdown > 0 ? 2.2 : 1));
    if (this.heat >= this.c.heatMax && this.shutdown <= 0) {
      this.heat = this.c.heatMax;
      this.shutdown = 3.2;
      game.event(this, 'כיבוי חירום: התחממות יתר!', 'warn');
      Sfx.alarm();
    }
    if (opp) this.facing = opp.x >= this.x ? 1 : -1;
  }

  // Heal anything still standing that has not been hit for a while.
  repair(p, dt) {
    p.calm += dt;
    p.repairing = p.alive && p.hp < p.max && p.calm >= REPAIR.delay;
    if (p.repairing) p.hp = Math.min(p.max, p.hp + p.max * REPAIR.rate * dt);
  }

  canFire(w) {
    return this.alive && this.shutdown <= 0 && w.alive && w.cd <= 0 && w.ammo > 0;
  }

  fire(w, ax, ay, game) {
    if (!this.canFire(w)) return false;
    const d = w.def;
    w.cd = d.cd;
    w.flash = 0.08;
    w.fired++;
    this.heat += d.heat;
    if (w.ammo !== Infinity) w.ammo--;
    const m = this.muzzle(w);
    const moving = Math.abs(this.vx) / this.c.speed * 8 + (this.onGround ? 0 : 10);
    const dist = Math.hypot(ax - m.x, ay - m.y);
    const spread = (d.spread + moving) * (0.55 + dist / 900);
    game.spawnShot(this, w, m.x, m.y, ax, ay, spread);
    return true;
  }

  damageWeapon(w, dmg, game) {
    w.hp -= dmg;
    w.flash = 0.15;
    w.calm = 0;
    if (w.hp <= 0) {
      const over = -w.hp;
      w.hp = 0;
      w.alive = false;
      game.onWeaponLost(this, w, false);
      if (over > 0) this.damagePart(w.part, over, game);
    }
  }

  damagePart(k, dmg, game) {
    const p = this.parts[k];
    if (!p.alive) {
      if (k !== 'chest' && k !== 'head') this.damagePart('chest', dmg, game);
      return;
    }
    p.hp -= dmg;
    p.flash = 0.12;
    p.calm = 0;
    if (p.hp > 0) return;

    const over = -p.hp;
    p.hp = 0;
    p.alive = false;
    game.onPartDestroyed(this, k);
    for (const w of this.weapons) {
      if (w.part === k && w.alive) {
        w.alive = false;
        w.hp = 0;
        game.onWeaponLost(this, w, true);
      }
    }
    if (k === 'head') this.kill(game, 'הראש הושמד');
    else if (k === 'chest') this.kill(game, 'החזה הושמד');
    else if (!this.parts.lleg.alive && !this.parts.rleg.alive) this.kill(game, 'שתי הרגליים הושמדו');
    else if (over > 0) this.damagePart('chest', over, game); // damage carries inward
  }

  kill(game, reason) {
    if (!this.alive) return;
    this.alive = false;
    this.deadReason = reason;
    this.shutdown = 0;
    game.onKill(this);
  }
}
