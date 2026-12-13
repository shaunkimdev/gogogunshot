import * as THREE from 'three';

const ENEMY_TYPES = {
  drone: {
    label: 'SCOUT DRONE',
    maxHp: 64,
    speed: 4.8,
    radius: 0.65,
    baseY: 2.15,
    headOffsetY: 0.0,     // Central glowing eye core is weakpoint
    headRadius: 0.42,
    score: 120,
    timeBonus: 2.6,
    fireInterval: 2.5,
    projSpeed: 17.5,
    damage: 9,
    preferredDist: 13.0,
    color: 0x22d3ee
  },
  striker: {
    label: 'STRIKER BOT',
    maxHp: 96,
    speed: 3.6,
    radius: 0.72,
    baseY: 0.0,
    headOffsetY: 1.82,
    headRadius: 0.38,
    score: 165,
    timeBonus: 3.4,
    fireInterval: 2.2,
    projSpeed: 18.5,
    damage: 12,
    preferredDist: 10.5,
    color: 0xf43f5e
  },
  rusher: {
    label: 'RUSHER CORE',
    maxHp: 56,
    speed: 6.4,
    radius: 0.62,
    baseY: 0.95,
    headOffsetY: 0.0,
    headRadius: 0.45,
    score: 140,
    timeBonus: 2.8,
    fireInterval: 999,    // Melee charge unit
    projSpeed: 0,
    damage: 18,
    preferredDist: 1.4,
    color: 0xf59e0b
  },
  titan: {
    label: 'TITAN ENFORCER',
    maxHp: 360,
    speed: 2.35,
    radius: 1.15,
    baseY: 0.0,
    headOffsetY: 2.45,
    headRadius: 0.55,
    score: 550,
    timeBonus: 9.0,
    fireInterval: 1.75,
    projSpeed: 20.0,
    damage: 16,
    preferredDist: 12.5,
    color: 0xa855f7,
    isBoss: true
  }
};

function createHealthBarMesh() {
  const group = new THREE.Group();
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(1.25, 0.14),
    new THREE.MeshBasicMaterial({ color: 0x090d16, transparent: true, opacity: 0.82, side: THREE.DoubleSide })
  );
  const fillGeo = new THREE.PlaneGeometry(1.18, 0.085);
  fillGeo.translate(0.59, 0, 0); // Anchor left edge at x=0 for clean scale.x!
  const fillMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide });
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.position.set(-0.59, 0, 0.01);
  group.add(bg, fill);
  return { group, fill, fillMat };
}

function buildEnemyVisual(typeKey, def) {
  const root = new THREE.Group();

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x182234,
    metalness: 0.76,
    roughness: 0.28
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: def.color });
  const critMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  let hitCenterOffsetY = 0;

  if (typeKey === 'drone') {
    // Sleek Quad-Rotor Riviera Tactical Hover Drone
    const chassis = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 1), armorMat);
    chassis.scale.set(1.25, 0.68, 1.15);
    root.add(chassis);

    const eyeRing = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 10, 24), glowMat);
    eyeRing.position.set(0, 0, 0.42);
    const eyeCore = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 14), critMat);
    eyeCore.position.set(0, 0, 0.44);
    root.add(eyeRing, eyeCore);

    [-0.62, 0.62].forEach(rx => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.08), armorMat);
      arm.position.set(rx * 0.65, 0.08, 0);
      const rotor = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 20), glowMat);
      rotor.rotation.x = Math.PI / 2;
      rotor.position.set(rx, 0.12, 0);
      root.add(arm, rotor);
    });
    hitCenterOffsetY = 0.0;
  } else if (typeKey === 'rusher') {
    // High-Speed Spinning Volatile Amber Core Sphere
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), glowMat);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 12), critMat);
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.045, 8, 24), armorMat);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.035, 8, 24), glowMat);
    ring2.rotation.x = Math.PI / 2;
    root.add(core, inner, ring1, ring2);
    root.userData.spinRings = [ring1, ring2];
    hitCenterOffsetY = 0.0;
  } else if (typeKey === 'titan') {
    // Boss-Class Heavy Armored Enforcer Mech (2.8m tall)
    const legs = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.15, 0.75), armorMat);
    legs.position.y = 0.58;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.18, 0.95), armorMat);
    torso.position.y = 1.72;
    const chestCore = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 18), glowMat);
    chestCore.rotation.x = Math.PI / 2;
    chestCore.position.set(0, 1.75, 0.46);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.46, 0.54), armorMat);
    head.position.y = 2.48;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.12), critMat);
    visor.position.set(0, 2.48, 0.25);

    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 1.05, 0.58), armorMat);
    armL.position.set(-1.02, 1.65, 0.18);
    const armR = armL.clone();
    armR.position.x = 1.02;

    const padL = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.22, 0.62), glowMat);
    padL.position.set(-1.02, 2.24, 0.18);
    const padR = padL.clone();
    padR.position.x = 1.02;

    root.add(legs, torso, chestCore, head, visor, armL, armR, padL, padR);
    hitCenterOffsetY = 1.55;
  } else {
    // Humanoid Tactical Security Striker Bot (2.05m tall)
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.92, 0.42), armorMat);
    legs.position.y = 0.46;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.78, 0.48), armorMat);
    torso.position.y = 1.30;
    const chestStrip = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.08), glowMat);
    chestStrip.position.set(0, 1.38, 0.23);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.36, 0.38), armorMat);
    head.position.y = 1.84;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.08), critMat);
    visor.position.set(0, 1.85, 0.18);

    const gunArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.24, 0.68), armorMat);
    gunArm.position.set(0.52, 1.32, 0.26);

    root.add(legs, torso, chestStrip, head, visor, gunArm);
    hitCenterOffsetY = 1.25;
  }

  return { root, hitCenterOffsetY, glowMat, armorMat };
}

export class EnemyManager {
  constructor(scene, arena, sound) {
    this.scene = scene;
    this.arena = arena;
    this.sound = sound;

    this.enemies = [];
    this.projectiles = [];
    this.particles = [];

    this.wave = 1;
    this.wavePendingToSpawn = 0;
    this.spawnTimer = 0;
  }

  clearAll() {
    this.enemies.forEach(e => this.scene.remove(e.root));
    this.projectiles.forEach(p => this.scene.remove(p.mesh));
    this.particles.forEach(pt => this.scene.remove(pt.mesh));
    this.enemies = [];
    this.projectiles = [];
    this.particles = [];
    this.wavePendingToSpawn = 0;
  }

  startWave(waveNum, playerPos) {
    this.wave = waveNum;
    const baseCount = 5 + waveNum * 2;
    this.wavePendingToSpawn = baseCount;
    this.spawnTimer = 0.2;

    // Spawn initial vanguard immediately so combat starts right away!
    const initialBurst = Math.min(4, this.wavePendingToSpawn);
    for (let i = 0; i < initialBurst; i++) {
      this._spawnSingleEnemy(playerPos, i === 0 && waveNum % 3 === 0 ? 'titan' : null);
      this.wavePendingToSpawn--;
    }
  }

  getRemainingHostiles() {
    return this.enemies.length + this.wavePendingToSpawn;
  }

  _pickEnemyType() {
    const r = Math.random();
    if (this.wave === 1) {
      return r < 0.55 ? 'drone' : 'striker';
    }
    if (r < 0.34) return 'drone';
    if (r < 0.72) return 'striker';
    return 'rusher';
  }

  _spawnSingleEnemy(playerPos, forcedType = null) {
    const typeKey = forcedType || this._pickEnemyType();
    const def = ENEMY_TYPES[typeKey];

    // Pick a spawn portal not right on top of the player
    const portals = this.arena.spawnPortals;
    let bestPortals = portals.filter(pt => {
      const dx = pt.x - playerPos.x;
      const dz = pt.z - playerPos.z;
      return dx * dx + dz * dz > 120;
    });
    if (bestPortals.length === 0) bestPortals = portals;
    const portal = bestPortals[Math.floor(Math.random() * bestPortals.length)];

    const jitterX = (Math.random() - 0.5) * 3.0;
    const jitterZ = (Math.random() - 0.5) * 3.0;

    const { root, hitCenterOffsetY, armorMat } = buildEnemyVisual(typeKey, def);
    root.position.set(portal.x + jitterX, def.baseY, portal.z + jitterZ);

    const hpBar = createHealthBarMesh();
    const barY = typeKey === 'titan' ? 3.05 : (typeKey === 'striker' ? 2.32 : 0.85);
    hpBar.group.position.set(0, barY, 0);
    if (def.isBoss) {
      hpBar.group.scale.set(1.5, 1.35, 1);
      hpBar.fillMat.color.setHex(0xa855f7);
    }
    root.add(hpBar.group);

    this.scene.add(root);

    const hpScale = 1 + (this.wave - 1) * 0.12;
    const maxHp = Math.round(def.maxHp * hpScale);

    this.enemies.push({
      id: 'e_' + Math.random().toString(36).slice(2, 9),
      typeKey,
      def,
      root,
      armorMat,
      hpBar,
      hp: maxHp,
      maxHp,
      hitCenterOffsetY,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      strafeTimer: 1.2 + Math.random() * 1.8,
      fireTimer: 0.9 + Math.random() * 1.5,
      hitFlashTimer: 0,
      bobPhase: Math.random() * Math.PI * 2
    });
  }

  update(dt, elapsed, playerPos, cameraQuat, onPlayerHit) {
    // Trickle-spawn remaining wave enemies so up to 7 active enemies keep the arena lively
    if (this.wavePendingToSpawn > 0 && this.enemies.length < 7) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this._spawnSingleEnemy(playerPos);
        this.wavePendingToSpawn--;
        this.spawnTimer = 1.15;
      }
    }

    // Update Enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const pos = e.root.position;
      const toPlayerX = playerPos.x - pos.x;
      const toPlayerZ = playerPos.z - pos.z;
      const dist = Math.hypot(toPlayerX, toPlayerZ) || 0.001;
      const dirX = toPlayerX / dist;
      const dirZ = toPlayerZ / dist;

      // Face player smoothly
      e.root.rotation.y = Math.atan2(dirX, dirZ);

      // Billboard floating health bar toward player camera
      e.hpBar.group.quaternion.copy(cameraQuat);

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer -= dt;
        e.armorMat.emissive.setHex(e.hitFlashTimer > 0 ? 0xf59e0b : 0x000000);
        e.armorMat.emissiveIntensity = e.hitFlashTimer > 0 ? 0.65 : 0;
      }

      // Hover animation for drones & rushers
      if (e.typeKey === 'drone') {
        pos.y = e.def.baseY + Math.sin(elapsed * 3.6 + e.bobPhase) * 0.18;
      } else if (e.typeKey === 'rusher') {
        pos.y = e.def.baseY + Math.sin(elapsed * 5.2 + e.bobPhase) * 0.12;
        if (e.root.userData.spinRings) {
          e.root.userData.spinRings[0].rotation.y += dt * 5.5;
          e.root.userData.spinRings[1].rotation.z += dt * 6.2;
        }
      }

      // Tactical AI movement: approach preferred range + gentle lateral strafe
      e.strafeTimer -= dt;
      if (e.strafeTimer <= 0) {
        e.strafeDir *= -1;
        e.strafeTimer = 1.5 + Math.random() * 1.8;
      }

      let moveFwd = 0;
      if (dist > e.def.preferredDist + 1.2) moveFwd = 1;
      else if (dist < e.def.preferredDist - 1.8 && e.typeKey !== 'rusher') moveFwd = -0.55;

      const strafeWeight = e.typeKey === 'rusher' ? 0.15 : 0.48;
      const perpX = -dirZ * e.strafeDir;
      const perpZ = dirX * e.strafeDir;

      pos.x += (dirX * moveFwd + perpX * strafeWeight) * e.def.speed * dt;
      pos.z += (dirZ * moveFwd + perpZ * strafeWeight) * e.def.speed * dt;
      this.arena.resolveMovement(pos, e.def.radius);

      // Rusher melee detonation on contact
      if (e.typeKey === 'rusher' && dist < 1.85) {
        this._spawnExplosion(pos.clone(), e.def.color, 14);
        this.sound.playEnemyExplosion(false);
        this.scene.remove(e.root);
        this.enemies.splice(i, 1);
        if (onPlayerHit) onPlayerHit(e.def.damage);
        continue;
      }

      // Ranged Plasma Projectile Firing
      e.fireTimer -= dt;
      if (e.fireTimer <= 0 && dist < 34) {
        e.fireTimer = e.def.fireInterval * (0.85 + Math.random() * 0.35);
        this._fireEnemyProjectile(e, playerPos);
      }
    }

    // Update Enemy Plasma Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.addScaledVector(p.vel, dt);

      // Check tall pillar obstacle collision
      const hitPlayerDist = Math.hypot(
        p.mesh.position.x - playerPos.x,
        p.mesh.position.z - playerPos.z
      );

      if (hitPlayerDist < 0.72 && Math.abs(p.mesh.position.y - 1.55) < 0.85) {
        if (onPlayerHit) onPlayerHit(p.damage);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (
        p.life <= 0 ||
        Math.abs(p.mesh.position.x) > 33 ||
        Math.abs(p.mesh.position.z) > 33 ||
        p.mesh.position.y < 0.05
      ) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Update Explosion Debris Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= 12.5 * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      if (pt.mesh.position.y < 0.08) {
        pt.mesh.position.y = 0.08;
        pt.vel.y *= -0.35;
      }
      pt.mesh.rotation.x += dt * 6;
      pt.mesh.rotation.y += dt * 5;
      const s = Math.max(0.01, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(s);
    }
  }

  _fireEnemyProjectile(enemy, playerPos) {
    const start = enemy.root.position.clone();
    start.y += enemy.hitCenterOffsetY + 0.15;

    const target = new THREE.Vector3(
      playerPos.x + (Math.random() - 0.5) * 0.85,
      1.48,
      playerPos.z + (Math.random() - 0.5) * 0.85
    );
    const dir = target.sub(start).normalize();

    const orb = new THREE.Mesh(
      new THREE.SphereGeometry(enemy.def.isBoss ? 0.22 : 0.14, 10, 10),
      new THREE.MeshBasicMaterial({ color: enemy.def.color })
    );
    orb.position.copy(start);
    this.scene.add(orb);

    this.projectiles.push({
      mesh: orb,
      vel: dir.multiplyScalar(enemy.def.projSpeed),
      damage: enemy.def.damage,
      life: 3.2
    });
  }

  _spawnExplosion(origin, colorHex, count = 16) {
    const geo = new THREE.BoxGeometry(0.22, 0.22, 0.22);
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? 0xfde047 : colorHex
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6.5;
      const vel = new THREE.Vector3(
        Math.cos(ang) * spd,
        2.5 + Math.random() * 5.8,
        Math.sin(ang) * spd
      );
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8
      });
    }
  }

  /**
   * Finds the best enemy near the player's horizontal forward direction for:
   *  1) Smart Vertical Auto-Elevation (so horizontal-only gyro gun hits high drones & ground bots cleanly!)
   *  2) Optional gentle horizontal magnetic aim assist (`aimAssistEnabled`)
   */
  findTargetInSight(origin, yawRad, maxRange, aimAssistEnabled) {
    const fwdX = -Math.sin(yawRad);
    const fwdZ = -Math.cos(yawRad);
    const maxHorizontalConeCos = aimAssistEnabled ? Math.cos(0.11) : Math.cos(0.055); // ~6.3° or ~3.1°

    let bestEnemy = null;
    let bestScore = -Infinity;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const targetPos = this.getEnemyAimPoint(e);
      const dx = targetPos.x - origin.x;
      const dz = targetPos.z - origin.z;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist < 0.4 || horizDist > maxRange) continue;

      const dot = (dx * fwdX + dz * fwdZ) / horizDist;
      if (dot >= maxHorizontalConeCos) {
        // Ensure not hidden behind a tall pillar
        const dir3 = targetPos.clone().sub(origin).normalize();
        const obsDist = this.arena.getBulletObstacleDistance(origin, dir3, horizDist);
        if (obsDist < horizDist - 0.3) continue;

        const score = dot * 100 - horizDist * 0.35;
        if (score > bestScore) {
          bestScore = score;
          bestEnemy = e;
        }
      }
    }
    return bestEnemy;
  }

  getEnemyAimPoint(e) {
    const p = e.root.position.clone();
    // Aim slightly toward upper chest / core for rewarding hits
    p.y += e.hitCenterOffsetY + (e.def.headOffsetY > 0 ? 0.24 : 0.0);
    return p;
  }

  /**
   * Resolves a ballistic ray against all active enemies (supports single-hit and railgun multi-pierce!).
   */
  castBallisticRay(origin, dir, maxDist, baseDamage, headshotMult, pierce = false) {
    const hits = [];

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const ePos = e.root.position;

      // Test Head / Critical Weakpoint Sphere first
      const headCenter = new THREE.Vector3(
        ePos.x,
        ePos.y + (e.def.headOffsetY > 0 ? e.def.headOffsetY : e.hitCenterOffsetY),
        ePos.z
      );
      const bodyCenter = new THREE.Vector3(
        ePos.x,
        ePos.y + e.hitCenterOffsetY,
        ePos.z
      );

      const headT = this._raySphereIntersect(origin, dir, headCenter, e.def.headRadius * 1.25);
      const bodyT = this._raySphereIntersect(origin, dir, bodyCenter, e.def.radius * 1.18);

      if (headT !== null && headT <= maxDist) {
        hits.push({ enemy: e, dist: headT, isCritical: true, point: origin.clone().addScaledVector(dir, headT) });
      } else if (bodyT !== null && bodyT <= maxDist) {
        hits.push({ enemy: e, dist: bodyT, isCritical: false, point: origin.clone().addScaledVector(dir, bodyT) });
      }
    }

    hits.sort((a, b) => a.dist - b.dist);
    if (hits.length === 0) return [];

    const selected = pierce ? hits : [hits[0]];
    const results = [];

    selected.forEach(h => {
      const dmg = Math.round(baseDamage * (h.isCritical ? headshotMult : 1.0));
      const killed = this.applyDamage(h.enemy, dmg, dir);
      results.push({
        enemy: h.enemy,
        damage: dmg,
        isCritical: h.isCritical,
        killed,
        point: h.point,
        dist: h.dist
      });
    });

    return results;
  }

  _raySphereIntersect(origin, dir, center, radius) {
    const ocX = origin.x - center.x;
    const ocY = origin.y - center.y;
    const ocZ = origin.z - center.z;
    const b = ocX * dir.x + ocY * dir.y + ocZ * dir.z;
    const c = ocX * ocX + ocY * ocY + ocZ * ocZ - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t > 0.1) return t;
    const t2 = -b + Math.sqrt(disc);
    return t2 > 0.1 ? t2 : null;
  }

  applyDamage(enemy, dmg, knockDir = null) {
    const idx = this.enemies.indexOf(enemy);
    if (idx === -1) return false;

    enemy.hp = Math.max(0, enemy.hp - dmg);
    enemy.hitFlashTimer = 0.09;
    enemy.hpBar.fill.scale.x = Math.max(0.001, enemy.hp / enemy.maxHp);

    if (knockDir && !enemy.def.isBoss) {
      enemy.root.position.x += knockDir.x * 0.28;
      enemy.root.position.z += knockDir.z * 0.28;
      this.arena.resolveMovement(enemy.root.position, enemy.def.radius);
    }

    if (enemy.hp <= 0) {
      const boomOrigin = enemy.root.position.clone();
      boomOrigin.y += enemy.hitCenterOffsetY;
      this._spawnExplosion(boomOrigin, enemy.def.color, enemy.def.isBoss ? 30 : 16);
      this.sound.playEnemyExplosion(Boolean(enemy.def.isBoss));
      this.scene.remove(enemy.root);
      this.enemies.splice(idx, 1);
      return true;
    }
    return false;
  }
}
