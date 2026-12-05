// MecFight 3D – visual effects: glow and smoke sprites, beams, explosions, flying debris.
'use strict';

function makeSpriteTex(kind) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  if (kind === 'fire') {
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,255,255,0.85)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
  } else {
    r.addColorStop(0, 'rgba(255,255,255,0.9)');
    r.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
  }
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  return t;
}

class SpritePool {
  constructor(scene, n, tex, additive) {
    this.items = [];
    this.next = 0;
    for (let i = 0; i < n; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !additive,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      s.renderOrder = additive ? 3 : 2;
      scene.add(s);
      this.items.push({ s, life: 0, max: 1, v: new THREE.Vector3(), size: 1, grow: 0, alpha: 1, grav: 0, drag: 0, fadeIn: false });
    }
  }
  spawn(pos, o) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    it.s.visible = true;
    it.s.position.copy(pos);
    it.v.copy(o.v || ZERO3);
    it.life = it.max = o.life;
    it.size = o.size; it.grow = o.grow || 0;
    it.alpha = o.alpha === undefined ? 1 : o.alpha;
    it.grav = o.grav || 0; it.drag = o.drag || 0; it.fadeIn = !!o.fadeIn;
    it.s.material.color.set(o.color || '#ffffff');
    it.s.material.rotation = Math.random() * TAU;
    it.s.scale.setScalar(o.size);
    return it;
  }
  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) { it.s.visible = false; continue; }
      it.v.y -= it.grav * dt;
      if (it.drag) it.v.multiplyScalar(Math.max(0, 1 - it.drag * dt));
      it.s.position.addScaledVector(it.v, dt);
      const t = 1 - it.life / it.max;
      it.s.scale.setScalar(it.size + it.grow * t);
      it.s.material.opacity = it.alpha * (1 - t) * (it.fadeIn ? Math.min(1, t * 6) : 1);
    }
  }
}

const ZERO3 = new THREE.Vector3();
const UP3 = new THREE.Vector3(0, 1, 0);

class FX {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.glow = new SpritePool(scene, 220, makeSpriteTex('fire'), true);
    this.smokeP = new SpritePool(scene, 240, makeSpriteTex('soft'), false);
    this.light = new THREE.PointLight('#ffb070', 0, 80, 2);
    scene.add(this.light);
    this.debris = [];
    const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).translate(0, 0.5, 0);
    this.beams = [];
    for (let i = 0; i < 16; i++) {
      const outer = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#ff5b3d', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const inner = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      outer.visible = inner.visible = false;
      scene.add(outer); scene.add(inner);
      this.beams.push({ outer, inner, life: 0, max: 1, w: 1 });
    }
    this.beamNext = 0;
  }

  sparks(p, n, color) {
    for (let i = 0; i < n; i++) {
      this.glow.spawn(p, { v: new THREE.Vector3(rand(-1, 1), rand(-0.3, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(8, 26)), life: rand(0.25, 0.6), size: rand(0.25, 0.5), color: color || (Math.random() < 0.5 ? '#ffe08a' : '#ff9a4a'), grav: 18 });
    }
  }
  smoke(p, size, color, life) {
    this.smokeP.spawn(p, { v: new THREE.Vector3(rand(-1, 1), rand(2, 4.5), rand(-1, 1)), life: life || rand(1.4, 2.4), size: size || rand(2, 3.5), grow: (size || 3) * 1.6, color: color || '#4a4544', alpha: 0.55, fadeIn: true, drag: 0.4 });
  }
  dust(p, n) {
    for (let i = 0; i < n; i++) {
      this.smokeP.spawn(p, { v: new THREE.Vector3(rand(-6, 6), rand(0.5, 3), rand(-6, 6)), life: rand(0.8, 1.4), size: rand(1.5, 3), grow: 4, color: '#e4eaef', alpha: 0.6, drag: 1.5 });
    }
  }
  flash(p, color, size, life) {
    this.glow.spawn(p, { life: life || 0.07, size: size || 1.4, color: color || '#ffd27a' });
  }
  fire(p, v, purple) {
    this.glow.spawn(p, { v, life: rand(0.25, 0.4), size: purple ? 0.8 : 1.0, grow: purple ? 1 : 3.5, color: purple ? '#b98cff' : (Math.random() < 0.5 ? '#ffb347' : '#ff6a2a'), grav: purple ? 0 : -6, alpha: 0.9 });
  }
  jet(p) {
    this.glow.spawn(p, { v: new THREE.Vector3(rand(-1, 1), -14, rand(-1, 1)), life: 0.18, size: 1.1, grow: 0.8, color: '#ffc06a', alpha: 0.9 });
    if (Math.random() < 0.3) this.smoke(p, 1.5, '#8a8584', 1);
  }
  boom(p, r, color) {
    this.glow.spawn(p, { life: 0.45, size: r, grow: r * 1.6, color: color || '#ff8a3a', alpha: 1 });
    this.glow.spawn(p, { life: 0.25, size: r * 0.6, grow: r * 0.8, color: '#fff2c8' });
    for (let i = 0; i < 3 + r; i++) this.smoke(p.clone().add(new THREE.Vector3(rand(-1, 1), rand(0, 1), rand(-1, 1)).multiplyScalar(r * 0.5)), r * 0.6, '#3d3837');
    this.sparks(p, 6 + r * 2);
    this.light.position.copy(p);
    this.light.color.set(color || '#ffb070');
    this.light.intensity = Math.max(this.light.intensity, 4 + r);
  }

  beam(a, b, color, width, life) {
    const it = this.beams[this.beamNext];
    this.beamNext = (this.beamNext + 1) % this.beams.length;
    const d = new THREE.Vector3().subVectors(b, a);
    const len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP3, d.normalize());
    for (const m of [it.outer, it.inner]) {
      m.visible = true;
      m.position.copy(a);
      m.quaternion.copy(q);
    }
    it.outer.scale.set(width, len, width);
    it.inner.scale.set(width * 0.3, len, width * 0.3);
    it.outer.material.color.set(color);
    it.life = it.max = life;
    it.w = width;
  }

  // A torn-off piece keeps its look and flies off with a spin.
  debrisFrom(obj, push, raw) {
    let c = obj;
    if (!raw) {
      obj.updateWorldMatrix(true, true);
      // userData holds links back to the mech (circular), which clone() cannot copy.
      const saved = [];
      obj.traverse((o) => { saved.push([o, o.userData]); o.userData = {}; });
      c = obj.clone(true);
      for (const [o, u] of saved) o.userData = u;
      obj.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    }
    c.visible = true;
    c.traverse((o) => { o.visible = true; o.userData = {}; });
    this.scene.add(c);
    this.debris.push({
      o: c, life: 9,
      v: (push || new THREE.Vector3()).clone().add(new THREE.Vector3(rand(-4, 4), rand(6, 12), rand(-4, 4))),
      w: new THREE.Vector3(rand(-4, 4), rand(-4, 4), rand(-4, 4)),
    });
  }

  update(dt) {
    this.glow.update(dt);
    this.smokeP.update(dt);
    this.light.intensity = Math.max(0, this.light.intensity - dt * 30);
    for (const it of this.beams) {
      if (it.life <= 0) continue;
      it.life -= dt;
      const a = Math.max(0, it.life / it.max);
      it.outer.material.opacity = a * 0.7;
      it.inner.material.opacity = a;
      if (it.life <= 0) it.outer.visible = it.inner.visible = false;
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life -= dt;
      d.v.y -= G3 * dt;
      d.o.position.addScaledVector(d.v, dt);
      d.o.rotation.x += d.w.x * dt; d.o.rotation.y += d.w.y * dt; d.o.rotation.z += d.w.z * dt;
      const g = this.world.groundY(d.o.position.x, d.o.position.z) + 0.5;
      if (d.o.position.y < g) {
        d.o.position.y = g;
        d.v.y *= -0.25; d.v.x *= 0.5; d.v.z *= 0.5; d.w.multiplyScalar(0.5);
      }
      if (d.life <= 0) { this.scene.remove(d.o); this.debris.splice(i, 1); }
    }
  }
}
