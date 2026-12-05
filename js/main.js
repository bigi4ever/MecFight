// MecFight 3D – game loop, combat resolution, camera, input and screens.
'use strict';
{
  const $ = (id) => document.getElementById(id);
  const cv = $('game');
  const hud = $('hud');
  const hctx = hud.getContext('2d');

  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputEncoding = THREE.sRGBEncoding;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, 3000);
  let world = new World(scene, MAPS.snow);
  const fx = new FX(scene, world);
  const ray = new THREE.Raycaster();

  const SHOT_GEO = {
    shell: new THREE.BoxGeometry(0.3, 0.3, 1.8), bullet: new THREE.BoxGeometry(0.1, 0.1, 1.2),
    slug: new THREE.BoxGeometry(0.22, 0.22, 5), pellet: new THREE.BoxGeometry(0.14, 0.14, 0.8),
    plasma: new THREE.SphereGeometry(0.7, 12, 8), missile: new THREE.CylinderGeometry(0.16, 0.16, 1.3, 6).rotateX(Math.PI / 2),
    mortar: new THREE.SphereGeometry(0.38, 10, 6),
  };
  const basic = (c) => new THREE.MeshBasicMaterial({ color: c });
  const SHOT_MAT = {
    shell: basic('#ffd38a'), bullet: basic('#fff1a8'), slug: basic('#cdefff'), pellet: basic('#ffe7a0'),
    plasma: basic('#d9c2ff'), missile: basic('#d9d4cc'), mortar: basic('#2a2524'),
  };

  const G = {
    state: 'menu', world, fx,
    player: null, enemy: null, pilot: null,
    shots: [], floaters: [], msgs: [], pending: [],
    aimYaw: 0, aimWant: 0, autoTurn: 0, aimPitch: 0, aimPoint: new THREE.Vector3(), aimDist: Infinity, hover: null,
    shake: 0, endT: -1, hitMarker: 0, dmgFlash: 0, time: 0, stats: null,
    sel: { chassis: Math.max(0, CHASSIS.findIndex((c) => c.id === 'oz')), enemy: 'random', diff: 'normal', map: 'snow' },

    msg(text, color) {
      this.msgs.push({ text, color: color || HUD_INK, life: 3.2 });
      if (this.msgs.length > 4) this.msgs.shift();
    },
    event(m, text, kind) {
      if (m === this.enemy) this.msg('יריב: ' + text, '#7fe0d2');
      else this.msg(text, kind === 'warn' ? '#f2a43a' : HUD_INK);
    },
    land(m, v) {
      fx.dust(m.pos.clone().add(new THREE.Vector3(0, 0.5, 0)), 8);
      if (m === this.player) { Sfx.land(); this.shake = Math.max(this.shake, Math.min(0.6, v * 0.02)); }
    },
    other(m) { return m === this.player ? this.enemy : this.player; },

    // What a ray from origin along dir hits first: the other mech, cover, or the ground.
    cast(shooter, origin, dir, max) {
      const tgt = this.other(shooter);
      ray.set(origin, dir);
      ray.near = 0; ray.far = max;
      const list = tgt && tgt.alive ? tgt.hitList().concat(world.blockers) : world.blockers;
      const hits = ray.intersectObjects(list, false);
      const best = hits.find((h) => world.isLiveHit(h));
      const dist = best ? best.distance : Infinity;
      const td = world.terrainRay(origin, dir, Math.min(max, dist));
      if (td < dist) return { dist: td, point: origin.clone().addScaledVector(dir, td), ground: true };
      if (best) {
        const u = best.object.userData;
        return { dist, point: best.point.clone(), hit: u.hit, mech: u.mech, scenery: u.hit ? null : best.object, instanceId: best.instanceId };
      }
      return null;
    },

    // A shot that hit a tree or a rock damages it.
    hitScenery(r, dmg, from) {
      if (r && r.scenery) world.damageScenery(r.scenery, r.instanceId, dmg, from, fx);
    },

    lineOfSight(from, to, target) {
      const d = to.clone().sub(from);
      const len = d.length();
      d.divideScalar(len);
      ray.set(from, d); ray.near = 0; ray.far = len - 2;
      if (ray.intersectObjects(world.blockers, false).some((h) => world.isLiveHit(h))) return false;
      return world.terrainRay(from, d, len - 2) === Infinity;
    },

    spawnShot(shooter, w, muzzle, aim, spread) {
      const d = w.def;
      const tgt = this.other(shooter);
      const base = aim.clone().sub(muzzle).normalize();
      const jitter = (v, s) => {
        const a = Math.random() * TAU, r = s * Math.sqrt(Math.random());
        const side = new THREE.Vector3().crossVectors(v, UP3).normalize();
        if (side.lengthSq() < 0.1) side.set(1, 0, 0);
        const up = new THREE.Vector3().crossVectors(side, v).normalize();
        return v.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      };
      if (shooter === this.player) this.stats.shots += d.count || 1;
      const near = shooter === this.player || shooter.pos.distanceTo(this.player.pos) < 250;

      if (d.type === 'beam' || d.type === 'flame') {
        const dir = jitter(base, spread);
        const max = W3.range(d);
        const r = this.cast(shooter, muzzle, dir, max);
        const end = r ? r.point : muzzle.clone().addScaledVector(dir, max);
        if (d.type === 'beam') {
          if (r && r.hit) { this.applyHit(tgt, r.hit, d.dmg, r.point, shooter); if (d.heatTarget) tgt.heat += d.heatTarget; }
          else if (r) { fx.sparks(r.point, 4); this.hitScenery(r, d.dmg, muzzle); }
          fx.beam(muzzle, end, d.color, d.width * 0.07, 0.15);
          fx.flash(muzzle, d.color, 1.2);
          if (near) { if (d.dmg < 5) Sfx.pulse(); else Sfx.laser(); }
        } else {
          if (r && r.hit) { this.applyHit(tgt, r.hit, d.dmg, r.point, shooter, true); tgt.heat += d.heatTarget; }
          else this.hitScenery(r, d.dmg, muzzle);
          const len = muzzle.distanceTo(end);
          for (let i = 0; i < 3; i++) fx.fire(muzzle, dir.clone().multiplyScalar(len / 0.32 * rand(0.8, 1.05)).add(new THREE.Vector3(rand(-2, 2), rand(-2, 2), rand(-2, 2))));
          if (near) Sfx.flame();
        }
        return;
      }

      if (d.type === 'missile') {
        const lock = d.homing ? (shooter === this.player ? this.hover : this.pilot.aim) : null;
        const dist = muzzle.distanceTo(aim);
        for (let i = 0; i < d.count; i++) {
          this.pending.push({
            t: i * 0.09,
            fn: () => {
              if (!shooter.alive) return;
              const m0 = w.alive ? shooter.muzzle(w) : muzzle.clone();
              const off = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(dist * spread * Math.sqrt(Math.random()) * 1.2);
              const fwd = shooter.forward(shooter.torsoYaw);
              const vel = fwd.multiplyScalar(0.5).add(new THREE.Vector3(rand(-0.3, 0.3), 0.8, rand(-0.3, 0.3))).normalize().multiplyScalar(W3.speed(d) * 0.5);
              this.addShot({ kind: 'missile', pos: m0, vel, speed: W3.speed(d), target: aim.clone().add(off), lock, off: off.multiplyScalar(0.4), homing: !!d.homing, tgt, dmg: d.dmg, shooter, life: 6 });
              if (near) Sfx.missile();
            },
          });
        }
        return;
      }

      if (d.type === 'mortar') {
        const dist = muzzle.distanceTo(aim);
        const tgtPt = aim.clone().add(new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)).multiplyScalar(dist * spread * 1.5));
        const T = 1.4 + dist / 150;
        const vel = tgtPt.clone().sub(muzzle).divideScalar(T);
        vel.y += 0.5 * G3 * T;
        this.addShot({ kind: 'mortar', pos: muzzle.clone(), vel, grav: G3, dmg: d.dmg, splash: W3.splash(d), tgt, shooter, life: T + 5 });
        fx.flash(muzzle, '#ffd27a', 1.5);
        if (near) Sfx.mortar();
        return;
      }

      const n = d.type === 'scatter' ? d.count : 1;
      const kind = d.type === 'scatter' ? 'pellet' : d.type;
      for (let i = 0; i < n; i++) {
        const dir = jitter(base, spread);
        const sp = W3.speed(d) * (n > 1 ? rand(0.92, 1.08) : 1);
        this.addShot({ kind, pos: muzzle.clone(), vel: dir.multiplyScalar(sp), dmg: d.dmg, splash: W3.splash(d), tgt, shooter, life: 1000 / sp + 0.3 });
      }
      fx.flash(muzzle, kind === 'plasma' ? '#b98cff' : '#ffd27a', kind === 'shell' || kind === 'pellet' ? 2 : 1.2);
      if (near) {
        if (kind === 'shell') Sfx.cannon(); else if (kind === 'slug') Sfx.rail(); else if (kind === 'pellet') Sfx.scatter();
        else if (kind === 'plasma') Sfx.plasma(); else Sfx.mg();
      }
    },

    addShot(s) {
      s.mesh = new THREE.Mesh(SHOT_GEO[s.kind], SHOT_MAT[s.kind]);
      s.mesh.position.copy(s.pos);
      scene.add(s.mesh);
      this.shots.push(s);
    },

    applyHit(tgt, hit, dmg, point, shooter, quiet) {
      if (!tgt.alive) return;
      if (hit.w) tgt.damageWeapon(hit.w, dmg, this); else tgt.damagePart(hit.k, dmg, this);
      this.hitFx(tgt, point, dmg, shooter, quiet);
    },

    hitFx(tgt, point, dmg, shooter, quiet) {
      if (!quiet) {
        fx.sparks(point, Math.round(4 + dmg));
        if (dmg >= 6) fx.boom(point, 1.5 + dmg * 0.15);
        if (dmg >= 1.5) this.floaters.push({ pos: point.clone(), text: String(Math.round(dmg)), life: 0.9, size: 14 + Math.min(10, dmg), color: tgt === this.player ? '#ff8a6a' : '#fff4cf' });
        if (tgt === this.player || shooter === this.player) Sfx.hit();
      } else if (Math.random() < 0.3) fx.sparks(point, 2);
      if (tgt === this.player) { this.dmgFlash = Math.max(this.dmgFlash, quiet ? 0.08 : 0.15 + dmg * 0.02); this.shake = Math.max(this.shake, quiet ? 0.05 : 0.1 + dmg * 0.03); this.stats.taken += dmg; }
      if (shooter === this.player) { this.stats.hits++; this.stats.dealt += dmg; this.hitMarker = 0.2; }
    },

    // Area damage: full to what was hit directly, less to everything else nearby.
    splash(tgt, point, dmg, radius, shooter, direct, color) {
      fx.boom(point, radius * 0.8, color);
      world.splashScenery(point, radius, dmg, fx);
      if (shooter === this.player || point.distanceTo(this.player.pos) < 200) Sfx.boom();
      if (!tgt.alive) return;
      const b = new THREE.Box3();
      const list = [];
      for (const w of tgt.weapons) if (w.alive) { const d = tgt.weaponBox(w, b).distanceToPoint(point); if (d < radius) list.push({ w, d }); }
      for (const k of PART_KEYS) if (tgt.parts[k].alive) { const d = tgt.partBox(k, b).distanceToPoint(point); if (d < radius) list.push({ k, d }); }
      let total = 0;
      for (const t of list) {
        if (!tgt.alive) break;
        const isDirect = direct && (direct.w ? direct.w === t.w : direct.k === t.k);
        const amt = isDirect ? dmg : dmg * 0.4 * (1 - t.d / radius);
        if (amt < 0.3) continue;
        if (t.w) { if (!t.w.alive) continue; tgt.damageWeapon(t.w, amt, this); }
        else { if (!tgt.parts[t.k].alive) continue; tgt.damagePart(t.k, amt, this); }
        total += amt;
      }
      if (total > 0) this.hitFx(tgt, point, total, shooter, false);
    },

    onPartDestroyed(m, k) {
      const P = PARTS[k];
      const verb = P.f ? 'הושמדה' : 'הושמד';
      if (m === this.enemy) { this.msg(`${P.name} של היריב ${verb}!`, '#7fe0d2'); this.stats.partsKilled++; }
      else this.msg(`${P.name} שלך ${verb}!`, '#ff8a6a');
      const c = m.partCenter(k);
      const obj = k === 'lleg' || k === 'rleg' ? m.legs[k].hip : k === 'larm' || k === 'rarm' ? m.arms[k].sh : k === 'head' ? m.headG : null;
      if (obj) fx.debrisFrom(obj, c.clone().sub(m.center()).setY(0).normalize().multiplyScalar(8));
      fx.boom(c, 4);
      if (m === this.player || m.pos.distanceTo(this.player.pos) < 300) Sfx.boom();
      this.shake = Math.max(this.shake, m === this.player ? 0.7 : 0.3);
    },
    onWeaponLost(m, w, withPart) {
      if (m === this.player && this.selW === w.idx) this.selW = -1;
      const c = m.weaponCenter(w);
      fx.boom(c, 2);
      // A mech with no working weapon left cannot fight on: it is beaten.
      if (m.alive && m.weapons.every((x) => !x.alive)) setTimeout(() => m.kill(this, 'כל הנשקים הושמדו'), 0);
      if (withPart) return;
      fx.debrisFrom(w.group, new THREE.Vector3(rand(-3, 3), 4, rand(-3, 3)));
      if (m === this.enemy) { this.msg(`${w.def.name} של היריב הושמד!`, '#7fe0d2'); this.stats.weaponsKilled++; }
      else this.msg(`${w.def.name} שלך הושמד!`, '#ff8a6a');
      Sfx.boom();
    },
    onKill(m) {
      const won = m === this.enemy;
      this.msg(won ? 'היריב הושמד!' : 'הרובוט שלך הושמד!', won ? '#7fe0d2' : '#ff8a6a');
      for (let i = 0; i < 8; i++) {
        this.pending.push({
          t: i * 0.22,
          fn: () => {
            const c = m.center().add(new THREE.Vector3(rand(-2, 2), rand(-2, 3), rand(-2, 2)).multiplyScalar(m.s));
            fx.boom(c, rand(4, 7));
            Sfx.boom();
            this.shake = Math.max(this.shake, 0.5);
          },
        });
      }
      this.endT = 3.2;
    },
  };
  window.MecFight = G;

  // ---------- projectiles ----------
  const _d = new THREE.Vector3(), _t = new THREE.Vector3();
  function updateShots(dt) {
    for (let i = G.shots.length - 1; i >= 0; i--) {
      const s = G.shots[i];
      s.life -= dt;
      if (s.kind === 'missile') {
        if (!s.passed) {
          let goal = s.target;
          if (s.lock && s.tgt.alive) {
            const L = s.lock;
            const alive = L.w ? L.w.alive : s.tgt.parts[L.k].alive;
            if (alive) goal = (L.w ? s.tgt.weaponCenter(L.w, _t) : s.tgt.partCenter(L.k, _t)).add(s.off);
          }
          _d.subVectors(goal, s.pos);
          const dist = _d.length();
          if (!s.homing && dist < 4) s.passed = true;
          const turn = s.homing ? 4 : 2.6;
          const cur = s.vel.clone().normalize();
          cur.lerp(_d.normalize(), Math.min(1, turn * dt)).normalize();
          const sp = Math.min(s.speed, s.vel.length() + s.speed * 1.5 * dt);
          s.vel.copy(cur.multiplyScalar(sp));
        }
        if (Math.random() < 0.8) fx.smoke(s.pos, 0.8, '#a9a4a0', 0.9);
      } else if (s.kind === 'plasma') {
        fx.fire(s.pos, new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)), true);
      }
      if (s.grav) s.vel.y -= s.grav * dt;
      const step = s.vel.length() * dt;
      _d.copy(s.vel).normalize();
      const r = G.cast(s.shooter, s.pos, _d, step);
      let remove = false;
      if (r) {
        s.pos.copy(r.point);
        if (s.splash) G.splash(s.tgt, r.point, s.dmg, s.splash, s.shooter, r.mech === s.tgt ? r.hit : null, s.kind === 'plasma' ? '#b98cff' : null);
        else if (r.hit) G.applyHit(s.tgt, r.hit, s.dmg, r.point, s.shooter);
        else {
          if (r.ground) fx.dust(r.point, 2); else fx.sparks(r.point, 3);
          G.hitScenery(r, s.dmg, s.shooter.pos);
          if (s.kind === 'shell' || s.kind === 'missile' || s.kind === 'slug') fx.boom(r.point, 1.5);
        }
        remove = true;
      } else {
        s.pos.addScaledVector(s.vel, dt);
      }
      if (s.life <= 0) { if (s.kind === 'missile') fx.boom(s.pos, 1.2); remove = true; }
      if (remove) { scene.remove(s.mesh); G.shots.splice(i, 1); continue; }
      s.mesh.position.copy(s.pos);
      s.mesh.lookAt(_t.copy(s.pos).add(s.vel));
    }
  }

  function updateMisc(dt) {
    for (const e of G.pending) e.t -= dt;
    const due = G.pending.filter((e) => e.t <= 0);
    G.pending = G.pending.filter((e) => e.t > 0);
    due.forEach((e) => e.fn());
    for (const f of G.floaters) f.life -= dt;
    G.floaters = G.floaters.filter((f) => f.life > 0);
    if (G.selFlash > 0) G.selFlash -= dt;
    for (const m of G.msgs) m.life -= dt;
    G.msgs = G.msgs.filter((m) => m.life > 0);
    G.shake = Math.max(0, G.shake - dt * 2);
    G.hitMarker = Math.max(0, G.hitMarker - dt);
    G.dmgFlash = Math.max(0, G.dmgFlash - dt * 1.2);
  }

  // Smoke from damaged parts, sparks from torn limbs, flames from jump jets.
  let smokeT = 0;
  function mechFx(dt) {
    smokeT -= dt;
    const tick = smokeT <= 0;
    if (tick) smokeT = 0.12;
    for (const m of [G.player, G.enemy]) {
      if (m.jetting) for (const n of m.nozzles) fx.jet(n.getWorldPosition(_t));
      if (!tick) continue;
      if (!m.alive) { fx.smoke(m.center(), 4, '#2e2a29', 3); continue; }
      for (const k of PART_KEYS) {
        const p = m.parts[k];
        if (!p.alive && k !== 'head') {
          const c = m.partCenter(k === 'lleg' || k === 'rleg' ? 'chest' : 'chest');
          if (Math.random() < 0.5) fx.smoke(c, 2, '#3a3534');
        } else if (p.alive && p.hp / p.max < 0.6 && Math.random() < (p.hp / p.max < 0.35 ? 0.7 : 0.3)) {
          const c = m.partCenter(k);
          fx.smoke(c, 1.6, '#4a4544');
          if (p.hp / p.max < 0.35 && Math.random() < 0.4) fx.sparks(c, 3);
        }
      }
    }
  }

  function separate() {
    const a = G.player, b = G.enemy;
    const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), min = a.radius + b.radius;
    if (d < min && d > 0.01 && Math.abs(a.pos.y - b.pos.y) < 8) {
      const push = (min - d) / 2;
      a.pos.x -= dx / d * push; a.pos.z -= dz / d * push;
      b.pos.x += dx / d * push; b.pos.z += dz / d * push;
    }
  }

  // ---------- input ----------
  const keys = {};
  const touch = { jx: 0, jy: 0, jet: false, fire: false, weapon: [] };
  let mouseDown = false, lookDX = 0, lookDY = 0, locked = false, mouseIn = false;
  const mouse = { x: 0, y: 0 };
  let lastTouch = null;
  // Touch: a finger on the left part of the screen drives the joystick, one on the right aims.
  let stickId = null, aimId = null;
  const stickC = { x: 0, y: 0 }, STICK_R = 30;
  function stickHome() {
    const r = cv.getBoundingClientRect();
    stickC.x = Math.max(64, r.width * 0.11); stickC.y = r.height - Math.max(64, r.height * 0.2);
    placeStick(0, 0);
  }
  function placeStick(dx, dy) {
    const st = $('stick');
    st.style.left = stickC.x + 'px'; st.style.top = stickC.y + 'px';
    $('knob').style.transform = `translate(${dx}px, ${dy}px)`;
    st.classList.toggle('on', stickId !== null);
  }
  function moveStick(e) {
    const r = cv.getBoundingClientRect();
    let dx = e.clientX - r.left - stickC.x, dy = e.clientY - r.top - stickC.y;
    const d = Math.hypot(dx, dy);
    if (d > STICK_R) { dx *= STICK_R / d; dy *= STICK_R / d; }
    touch.jx = dx / STICK_R; touch.jy = dy / STICK_R;
    placeStick(dx, dy);
  }

  // Lock the mouse to the game. Steering by cursor position is only a fallback for browsers that refuse.
  let lockFailed = false;
  function lockMouse() {
    if (G.mobile || locked || !cv.requestPointerLock) return;
    try { const p = cv.requestPointerLock(); if (p && p.catch) p.catch(() => { lockFailed = true; }); } catch (e) { lockFailed = true; }
  }
  document.addEventListener('pointerlockerror', () => { lockFailed = true; });
  cv.addEventListener('click', () => { if (G.state === 'play') lockMouse(); });
  document.addEventListener('pointerlockchange', () => {
    const was = locked;
    locked = document.pointerLockElement === cv;
    if (was && !locked && G.state === 'play') togglePause();
  });
  document.addEventListener('mousemove', (e) => {
    if (locked) { lookDX += e.movementX; lookDY += e.movementY; }
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      const r = cv.getBoundingClientRect();
      mouse.x = (e.clientX - r.left) / r.width * 2 - 1;
      mouse.y = (e.clientY - r.top) / r.height * 2 - 1;
    }
    if (e.pointerType === 'touch') {
      if (e.pointerId === stickId) moveStick(e);
      else if (e.pointerId === aimId && lastTouch) {
        lookDX += (e.clientX - lastTouch.x) * 2.2; lookDY += (e.clientY - lastTouch.y) * 2.2;
        lastTouch = { x: e.clientX, y: e.clientY };
      }
    }
  });
  // Steering by mouse position is for a real mouse only, never for a finger.
  cv.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') mouseIn = true; });
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') mouseIn = false; });
  cv.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') {
      e.preventDefault();
      if (!G.mobile) { G.mobile = true; setFull(G.state !== 'menu'); }
      cv.setPointerCapture(e.pointerId);
      const r = cv.getBoundingClientRect();
      if (e.clientX - r.left < r.width * 0.45 && stickId === null) {
        stickId = e.pointerId;
        stickC.x = e.clientX - r.left; stickC.y = e.clientY - r.top; // the joystick appears under the thumb
        moveStick(e);
      } else if (aimId === null) {
        aimId = e.pointerId;
        lastTouch = { x: e.clientX, y: e.clientY };
      }
      return;
    }
    if (e.button === 0) mouseDown = true;
  });
  const touchUp = (e) => {
    if (e.pointerId === stickId) { stickId = null; touch.jx = touch.jy = 0; stickHome(); }
    if (e.pointerId === aimId) { aimId = null; lastTouch = null; }
  };
  cv.addEventListener('pointerup', touchUp);
  cv.addEventListener('pointercancel', touchUp);
  window.addEventListener('pointerup', () => { mouseDown = false; });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  // Mouse wheel: all weapons -> weapon 1 -> weapon 2 ... -> all again. Destroyed weapons are skipped.
  window.addEventListener('wheel', (e) => {
    if (G.state !== 'play' || !G.player || (!locked && e.target !== cv)) return;
    e.preventDefault();
    const ws = G.player.weapons, n = ws.length, dir = e.deltaY > 0 ? 1 : -1;
    let s = G.selW;
    for (let k = 0; k <= n; k++) {
      s += dir;
      if (s >= n) s = -1; else if (s < -1) s = n - 1;
      if (s < 0 || ws[s].alive) break;
    }
    G.selW = s;
    G.selFlash = 1.5;
  }, { passive: false });

  window.addEventListener('keydown', (e) => {
    if (G.state === 'play' && ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'KeyP' || (e.code === 'Escape' && !locked)) togglePause();
    if (e.code === 'KeyM') toggleSound();
    if (e.code === 'KeyF' && !G.mobile) toggleFull();
    if (e.code === 'KeyC' && G.player) G.aimYaw = G.aimWant = G.player.legYaw;
    if (e.code === 'Enter' && G.state === 'menu') startMatch(false);
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    mouseDown = false;
    if (G.state === 'play') togglePause();
  });

  function playerInput() {
    const k = keys;
    const dead = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
    const throttle = ((k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0)) || -dead(touch.jy);
    const turn = ((k.KeyA || k.ArrowLeft ? 1 : 0) - (k.KeyD || k.ArrowRight ? 1 : 0)) || -dead(touch.jx) || G.autoTurn;
    return { throttle, turn, jet: !!(k.Space || touch.jet) };
  }

  function updateAim(dt) {
    const m = G.player;
    // Turning the legs never moves the torso: it keeps pointing where the crosshair is
    // (until it reaches the twist limit, where the legs drag it along).
    // aimWant is where the player is trying to look; it may go past the twist limit.
    // Then the legs turn by themselves until the torso can face it, so aiming never gets stuck.
    const sens = 0.0024;
    G.aimWant -= lookDX * sens;
    G.aimPitch -= lookDY * sens;
    lookDX = lookDY = 0;
    // Without pointer lock: steer by holding the mouse away from the centre.
    if (!locked && lockFailed && mouseIn && !G.mobile && G.state === 'play') {
      const dz = 0.1;
      const ex = Math.abs(mouse.x) > dz ? (mouse.x - Math.sign(mouse.x) * dz) : 0;
      const ey = Math.abs(mouse.y) > dz ? (mouse.y - Math.sign(mouse.y) * dz) : 0;
      G.aimWant -= ex * 2.4 * dt;
      G.aimPitch -= ey * 1.3 * dt;
    }
    const rel = clamp(wrapAngle(G.aimWant - m.legYaw), -TWIST - 1.2, TWIST + 1.2);
    G.aimWant = m.legYaw + rel;
    G.autoTurn = Math.abs(rel) > TWIST + 0.01 ? Math.sign(rel) * Math.min(1, (Math.abs(rel) - TWIST) * 4 + 0.3) : 0;
    G.aimYaw = m.legYaw + clamp(rel, -TWIST, TWIST);
    G.aimPitch = clamp(G.aimPitch, -0.45, 0.5);
  }

  const camDir = new THREE.Vector3(), pivot = new THREE.Vector3(), look = new THREE.Vector3();
  function updateCamera(dt) {
    const m = G.player;
    camDir.set(Math.sin(G.aimYaw) * Math.cos(G.aimPitch), Math.sin(G.aimPitch), Math.cos(G.aimYaw) * Math.cos(G.aimPitch));
    pivot.set(m.pos.x, m.pos.y + m.hipY * 1.95, m.pos.z);
    const dist = 13 + 9 * m.s;
    const cp = pivot.clone().addScaledVector(camDir, -dist);
    cp.y += 3.2;
    cp.y = Math.max(cp.y, world.groundY(cp.x, cp.z) + 2);
    camera.position.copy(cp);
    if (G.shake > 0) camera.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(G.shake));
    look.copy(pivot).addScaledVector(camDir, 200);
    camera.lookAt(look);

    // Aim point: the first thing under the centre of the screen, beyond our own mech.
    const dir = look.clone().sub(cp).normalize();
    const start = cp.clone().addScaledVector(dir, dist);
    const r = G.cast(m, start, dir, 1300);
    if (r) {
      G.aimPoint.copy(r.point);
      G.aimDist = m.pos.distanceTo(r.point);
      G.hover = r.mech === G.enemy ? r.hit : null;
    } else {
      G.aimPoint.copy(start).addScaledVector(dir, 1300);
      G.aimDist = Infinity;
      G.hover = null;
    }
  }

  function playerFire() {
    const m = G.player;
    m.weapons.forEach((w, i) => {
      // The mouse button fires the weapon picked with the wheel, or all of them.
      const mouseFires = mouseDown && (G.selW < 0 || G.selW === i);
      if (mouseFires || touch.fire || keys['Digit' + (i + 1)] || keys['Numpad' + (i + 1)] || touch.weapon[i]) m.fire(w, G.aimPoint, G);
    });
  }

  // ---------- loop ----------
  function update(dt) {
    const fighting = G.player.alive && G.enemy.alive;
    if (G.state === 'play' && fighting) G.stats.t += dt;
    if (G.state === 'play' || G.state === 'over') {
      if (G.state === 'play') updateAim(dt);
      const pin = G.state === 'play' && fighting ? playerInput() : { throttle: 0, turn: 0 };
      const chest = G.player.center();
      pin.aimYaw = G.aimYaw;
      pin.aimPitch = Math.atan2(G.aimPoint.y - chest.y, Math.hypot(G.aimPoint.x - chest.x, G.aimPoint.z - chest.z));
      G.player.update(dt, pin, world, G);
      const ein = G.state === 'play' ? G.pilot.update(dt, G.player, G) : { throttle: 0, turn: 0 };
      G.enemy.update(dt, ein, world, G);
      separate();
      for (const m of [G.player, G.enemy]) if (m.alive) world.trample(m.pos, m.radius);
      updateCamera(dt);
      if (G.state === 'play' && fighting) playerFire();
    } else {
      // Menu: both mechs stand while the camera circles them.
      G.player.update(dt, {}, world, G);
      G.enemy.update(dt, {}, world, G);
      const t = G.time * 0.12;
      const mid = G.player.pos.clone().lerp(G.enemy.pos, 0.5);
      camera.position.set(mid.x + Math.sin(t) * 150, mid.y + 40, mid.z + Math.cos(t) * 150);
      camera.lookAt(mid.x, mid.y + 8, mid.z);
    }
    updateShots(dt);
    mechFx(dt);
    fx.update(dt);
    updateMisc(dt);
    world.follow(G.state === 'menu' ? G.player.pos.clone().lerp(G.enemy.pos, 0.5) : G.player.pos);
    world.update(dt, camera.position);
    if (G.endT > 0) { G.endT -= dt; if (G.endT <= 0) showOver(); }
  }

  function drawHud() {
    const r = hud.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (hud.width !== w || hud.height !== h) { hud.width = w; hud.height = h; }
    hctx.setTransform(1, 0, 0, 1, 0, 0);
    hctx.clearRect(0, 0, w, h);
    if (G.state === 'menu' || !G.player) return;
    // Phone: HUD units follow the screen shape, a little larger so text stays readable.
    VIEW_H = G.touchUI ? 540 : 720;
    VIEW_W = G.full ? Math.round(VIEW_H * w / h) : 1280;
    hctx.setTransform(w / VIEW_W, 0, 0, h / VIEW_H, 0, 0);
    updateTouchWeapons();
    drawHUD3D(hctx, G, camera, G.time);
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, Math.max(0.001, (now - last) / 1000));
    last = now;
    G.time += dt;
    // Keep the loop alive: one bad frame must not freeze the whole game.
    requestAnimationFrame(frame);
    try {
      if (G.state !== 'paused' && G.player) update(dt);
      renderer.render(scene, camera);
      drawHud();
    } catch (err) {
      if (!G.errLogged) { G.errLogged = true; console.error(err); }
    }
  }

  function resize() {
    const r = cv.getBoundingClientRect();
    if (r.width < 10) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(cv);

  // ---------- screens ----------
  const overlays = ['menu', 'pause', 'over'];
  function show(id) {
    for (const o of overlays) $(o).classList.toggle('hidden', o !== id);
    // Phone: full screen during a fight. Computer: whenever the player turned it on.
    setFull(G.mobile ? id !== 'menu' : G.wantFull);
    if (G.full) $('touch').classList.toggle('hidden', !G.mobile || !!id); // no controls over a menu
    $('stage').classList.toggle('playing', id === null);
  }

  function clearShots() {
    for (const s of G.shots) scene.remove(s.mesh);
    G.shots = []; G.floaters = []; G.msgs = []; G.pending = [];
  }

  function setupMechs(fight) {
    if (G.player) scene.remove(G.player.root);
    if (G.enemy) scene.remove(G.enemy.root);
    clearShots();
    const pc = CHASSIS[G.sel.chassis];
    // A random opponent is drawn from robots of about the player's weight.
    const pi = CHASSIS.indexOf(pc);
    const near = CHASSIS.filter((c, i) => Math.abs(i - pi) <= 1);
    const ec = G.sel.enemy === 'random' ? near[(Math.random() * near.length) | 0] : CHASSIS.find((c) => c.id === G.sel.enemy);
    G.player = new Mech3D(pc, 'player', 0, -230, 0, scene);
    G.enemy = new Mech3D(ec, 'enemy', rand(-60, 60), 230, Math.PI, scene);
    for (const m of [G.player, G.enemy]) m.pos.y = world.groundY(m.pos.x, m.pos.z);
    G.pilot = new Pilot3D(G.enemy, DIFFS[G.sel.diff]);
    G.stats = { shots: 0, hits: 0, dealt: 0, taken: 0, partsKilled: 0, weaponsKilled: 0, t: 0 };
    G.endT = -1;
    G.lastEnemy = ec;
    G.aimYaw = G.aimWant = 0; G.aimPitch = 0.02; G.autoTurn = 0; G.selW = -1; G.selFlash = 0;
  }

  function startMatch(sameEnemy) {
    Sfx.init();
    const prev = G.sel.enemy;
    if (sameEnemy && G.lastEnemy) G.sel.enemy = G.lastEnemy.id;
    setupMechs(true);
    G.sel.enemy = prev;
    G.state = 'play';
    show(null);
    buildTouchWeapons();
    if (window.innerWidth <= 760) $('stage').scrollIntoView({ block: 'start' });
    if (G.mobile) goFullscreen(); else lockMouse();
    const tip = G.mobile ? 'אגודל שמאל זז, אגודל ימין מכוון' : 'הזז את העכבר כדי לכוון (אם הוא לא ננעל, לחץ על הזירה)';
    G.msg(`הקרב התחיל! מולך: ${G.enemy.c.name} (${G.enemy.c.cls}). ${tip}`, HUD_INK);
  }

  function togglePause() {
    if (G.state === 'play') {
      G.state = 'paused'; show('pause');
      if (locked && document.exitPointerLock) document.exitPointerLock();
    } else if (G.state === 'paused') { G.state = 'play'; show(null); last = performance.now(); lockMouse(); }
  }

  function toMenu() {
    G.state = 'menu';
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    if (locked && document.exitPointerLock) document.exitPointerLock();
    setupMechs(false);
    show('menu');
  }

  function showOver() {
    G.state = 'over';
    if (locked && document.exitPointerLock) document.exitPointerLock();
    const won = !G.enemy.alive && G.player.alive;
    const s = G.stats;
    $('overTitle').textContent = won ? 'ניצחון!' : G.player.alive ? 'תיקו' : 'הובסת';
    $('overTitle').className = won ? 'win' : 'lose';
    const loser = won ? G.enemy : G.player;
    $('overReason').textContent = `${won ? 'היריב' : 'הרובוט שלך'} נפל: ${loser.deadReason}.`;
    const acc = s.shots ? Math.round(100 * s.hits / s.shots) : 0;
    const rows = [
      ['משך הקרב', `${Math.round(s.t)} שניות`], ['דיוק', `${acc}%`],
      ['נזק שגרמת', String(Math.round(s.dealt))], ['נזק שספגת', String(Math.round(s.taken))],
      ['איברים שהשמדת', String(s.partsKilled)], ['נשקים שהשמדת', String(s.weaponsKilled)],
    ];
    $('overStats').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    show('over');
  }

  function toggleSound() {
    Sfx.on = !Sfx.on;
    $('soundBtn').textContent = Sfx.on ? 'צליל: פועל' : 'צליל: כבוי';
  }

  // Menu cards with a rendered picture of each mech.
  const maxArmor = Math.max(...CHASSIS.map((c) => Object.values(c.hp).reduce((a, b) => a + b, 0)));
  const firepower = (c) => c.weapons.reduce((a, [id]) => a + WEAPONS[id].dmg * (WEAPONS[id].count || 1) / WEAPONS[id].cd, 0);
  const maxFire = Math.max(...CHASSIS.map(firepower));
  const maxSpeed = Math.max(...CHASSIS.map((c) => c.speed));

  function snapshots() {
    const out = [];
    try {
      const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      r.setSize(240, 200);
      r.outputEncoding = THREE.sRGBEncoding;
      const sc = new THREE.Scene();
      sc.add(new THREE.HemisphereLight('#e6eef7', '#5a5550', 0.9));
      const dl = new THREE.DirectionalLight('#fff1dc', 1.2); dl.position.set(5, 8, 10); sc.add(dl);
      const cam = new THREE.PerspectiveCamera(30, 240 / 200, 0.5, 200);
      for (const c of CHASSIS) {
        // Three-quarter view, so the leg and body shapes read; heavier robots get a camera further back.
        const m = new Mech3D(c, 'player', 0, 0, 0.85, sc);
        m.torsoYaw = 0.6;
        m.animate(0); m.paint();
        const h = 10.5 * c.scale;
        cam.position.set(0, h * 0.58, 22 * c.scale);
        cam.lookAt(0, h * 0.5, 0);
        r.render(sc, cam);
        out.push(r.domElement.toDataURL('image/png'));
        sc.remove(m.root);
      }
      r.dispose();
      if (r.forceContextLoss) r.forceContextLoss();
    } catch (e) { /* cards just show no picture */ }
    return out;
  }

  function buildMenu() {
    const pics = snapshots();
    $('cards').innerHTML = CHASSIS.map((c, i) => {
      const armor = Object.values(c.hp).reduce((a, b) => a + b, 0);
      const meters = [['שריון', armor / maxArmor], ['מהירות', c.speed / maxSpeed], ['כוח אש', firepower(c) / maxFire]];
      return `<button class="card" data-i="${i}" aria-pressed="${i === G.sel.chassis}">
        ${pics[i] ? `<img class="pv" src="${pics[i]}" alt="">` : '<span class="pv"></span>'}
        <span class="cname">${c.name} <small>${c.code} · ${c.cls}</small></span>
        <span class="cdesc">${c.desc}</span>
        <span class="meters">${meters.map(([n, v]) => `<span class="mt"><span>${n}</span><i><b style="width:${Math.round(v * 100)}%"></b></i></span>`).join('')}</span>
        <span class="wl">${c.weapons.map(([id]) => WEAPONS[id].name).join(' · ')}</span>
      </button>`;
    }).join('');
    document.querySelectorAll('.card').forEach((el) => el.addEventListener('click', () => {
      G.sel.chassis = +el.dataset.i;
      document.querySelectorAll('.card').forEach((c) => c.setAttribute('aria-pressed', String(c === el)));
      setupMechs(false);
    }));
    const seg = (id, items, key) => {
      $(id).innerHTML = items.map(([v, label]) => `<button data-v="${v}" aria-pressed="${G.sel[key] === v}">${label}</button>`).join('');
      $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        G.sel[key] = b.dataset.v;
        $(id).querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        if (key === 'enemy') setupMechs(false);
        if (key === 'map') setMap(b.dataset.v);
      }));
    };
    seg('enemySeg', [['random', 'אקראי (משקל דומה)'], ...CHASSIS.map((c) => [c.id, c.name])], 'enemy');
    seg('diffSeg', Object.entries(DIFFS).map(([k, d]) => [k, d.name]), 'diff');
    seg('mapSeg', MAP_KEYS.map((k) => [k, MAPS[k].name]), 'map');
  }

  // Swap the battlefield.
  function setMap(id) {
    clearShots();
    world.dispose();
    world = new World(scene, MAPS[id] || MAPS.snow);
    G.world = world;
    fx.world = world;
    setupMechs(false);
  }

  // Touch controls.
  // Phone mode: the arena fills the screen and the controls sit on top of it.
  function setFull(on) {
    G.full = !!on;
    G.touchUI = G.full && G.mobile;
    document.body.classList.toggle('full', G.full);
    $('touch').classList.toggle('hidden', !G.touchUI);
    for (const b of document.querySelectorAll('.fullBtn')) b.textContent = G.full ? 'יציאה ממסך מלא' : 'מסך מלא';
    if (G.full) requestAnimationFrame(() => { resize(); stickHome(); });
    else requestAnimationFrame(resize);
  }
  // Computer: the button or F toggles full screen (the page also fills the window if the browser refuses).
  function toggleFull() {
    G.wantFull = !G.full;
    if (G.wantFull) goFullscreen();
    else if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    setFull(G.wantFull);
  }
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && G.wantFull && !G.mobile) { G.wantFull = false; setFull(false); }
  });
  function goFullscreen() {
    const el = document.documentElement;
    try {
      const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
      const lock = () => { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); };
      if (p && p.then) p.then(lock).catch(() => {}); else lock();
    } catch (e) { /* the page still fills the window */ }
  }
  function updateTouchWeapons() {
    if (!G.full || !G.player) return;
    $('touchWeapons').querySelectorAll('button').forEach((b) => {
      const w = G.player.weapons[+b.dataset.w];
      if (!w) return;
      b.classList.toggle('dead', !w.alive || w.ammo <= 0);
      b.style.setProperty('--cd', w.alive ? clamp(w.cd / w.def.cd, 0, 1).toFixed(2) : 0);
    });
  }
  function bindHold(el, on, off) {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); on(); el.classList.add('down'); });
    const up = () => { off(); el.classList.remove('down'); };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }
  document.querySelectorAll('#touch [data-k]').forEach((b) => {
    const k = b.dataset.k;
    bindHold(b, () => { touch[k] = true; }, () => { touch[k] = false; });
  });
  // The fire button is also an aiming stick: hold to fire, slide the thumb to turn the torso.
  {
    const fb = document.querySelector('#touch .fire');
    let last = null;
    fb.addEventListener('pointerdown', (e) => { last = { x: e.clientX, y: e.clientY }; });
    fb.addEventListener('pointermove', (e) => {
      if (!last) return;
      lookDX += (e.clientX - last.x) * 2.2; lookDY += (e.clientY - last.y) * 2.2;
      last = { x: e.clientX, y: e.clientY };
    });
    const end = () => { last = null; };
    fb.addEventListener('pointerup', end); fb.addEventListener('pointercancel', end); fb.addEventListener('lostpointercapture', end);
  }
  function buildTouchWeapons() {
    const box = $('touchWeapons');
    touch.weapon = [];
    box.innerHTML = G.player.weapons.map((w, i) => `<button class="tb" data-w="${i}" aria-label="${w.def.name}"><b>${i + 1}</b>${w.def.name.split(' ')[0]}</button>`).join('');
    box.querySelectorAll('button').forEach((b) => {
      const i = +b.dataset.w;
      bindHold(b, () => { touch.weapon[i] = true; }, () => { touch.weapon[i] = false; });
    });
  }

  $('startBtn').addEventListener('click', () => startMatch(false));
  $('againBtn').addEventListener('click', () => startMatch(true));
  $('menuBtn').addEventListener('click', toMenu);
  $('resumeBtn').addEventListener('click', togglePause);
  $('quitBtn').addEventListener('click', toMenu);
  $('pauseBtn').addEventListener('click', togglePause);
  $('soundBtn').addEventListener('click', toggleSound);
  for (const b of document.querySelectorAll('.fullBtn')) b.addEventListener('click', () => { toggleFull(); b.blur(); });
  G.mobile = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  window.addEventListener('resize', () => { if (G.full) stickHome(); });

  buildMenu();
  setupMechs(false);
  resize();
  requestAnimationFrame(frame);
}
