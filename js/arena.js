import * as THREE from 'three';
import { createArenaFloorTexture } from './textures.js?v=1.0';

// Animated Golden-Hour GLSL Ocean Shader surrounding the Riviera Marina Citadel Pier
const OceanWaterShader = {
  uniforms: {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(0x072640) },
    uShallowColor: { value: new THREE.Color(0x0d7f91) },
    uHorizonColor: { value: new THREE.Color(0xf4a868) },
    uSunDir: { value: new THREE.Vector3(-0.62, 0.32, -0.71).normalize() }
  },
  vertexShader: /* glsl */ `
    uniform float uTime;
    varying vec3 vWorldPos;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec3 pos = position;
      float w1 = sin(pos.x * 0.09 + uTime * 1.6) * 0.22;
      float w2 = cos(pos.y * 0.11 + uTime * 1.25) * 0.18;
      pos.z += w1 + w2;
      vec4 wp = modelMatrix * vec4(pos, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float uTime;
    uniform vec3 uDeepColor;
    uniform vec3 uShallowColor;
    uniform vec3 uHorizonColor;
    uniform vec3 uSunDir;
    varying vec3 vWorldPos;
    varying vec2 vUv;

    void main() {
      float distFromPier = length(vWorldPos.xz);
      float shallowMask = 1.0 - smoothstep(32.0, 145.0, distFromPier);

      // Animated normal perturbation for golden-hour sun sparkles
      float n1 = sin(vWorldPos.x * 0.42 + uTime * 2.3) * cos(vWorldPos.z * 0.38 - uTime * 1.9);
      float n2 = sin(vWorldPos.x * 0.85 - uTime * 3.1 + vWorldPos.z * 0.65);
      vec3 normal = normalize(vec3((n1 + n2 * 0.5) * 0.18, 1.0, (n1 - n2 * 0.5) * 0.18));

      vec3 viewDir = normalize(cameraPosition - vWorldPos);
      float fresnel = pow(1.0 - max(0.0, dot(viewDir, normal)), 3.2);

      vec3 baseCol = mix(uDeepColor, uShallowColor, shallowMask);
      baseCol = mix(baseCol, uHorizonColor, clamp(fresnel * 0.62, 0.0, 0.72));

      // Seawall foam ring around the 34m Marina Citadel Pier
      float pierEdge = abs(max(abs(vWorldPos.x), abs(vWorldPos.z)) - 34.5);
      float foam = (1.0 - smoothstep(0.0, 2.8, pierEdge)) * (0.55 + 0.45 * sin(uTime * 2.8 + vWorldPos.x * 0.5));
      baseCol = mix(baseCol, vec3(0.92, 0.97, 1.0), clamp(foam * 0.65, 0.0, 0.75));

      // Golden-hour sun specular glitter
      vec3 halfVec = normalize(uSunDir + viewDir);
      float spec = pow(max(0.0, dot(normal, halfVec)), 96.0);
      baseCol += uHorizonColor * spec * 1.35;

      gl_FragColor = vec4(baseCol, 1.0);
    }
  `
};

export const ARENA_HALF_SIZE = 31.5;

export class RivieraCitadelArena {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.colliders = [];   // { minX, maxX, minZ, maxZ, maxY, blocksBullets }
    this.supplyPads = [];  // { x, z, type: 'heal' | 'overcharge', mesh, ring, cooldown }
    this.spawnPortals = [];
    this.oceanMat = null;
    this.showroomPedestal = null;
    this.skyMesh = null;

    this._buildSkyAndOcean();
    this._buildCitadelCourtyard();
    this._buildShowroomPedestal();
    this._buildMarinaScenery();
  }

  _buildSkyAndOcean() {
    // Gradient Sky Dome
    const skyGeo = new THREE.SphereGeometry(540, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x162c4e) },
        uHorizonColor: { value: new THREE.Color(0xf0a365) }
      },
      vertexShader: /* glsl */ `
        varying vec3 vPos;
        void main() {
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        varying vec3 vPos;
        void main() {
          float h = clamp(normalize(vPos).y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.52));
          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.group.add(this.skyMesh);

    // GLSL Golden-Hour Ocean Plane
    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(OceanWaterShader.uniforms),
      vertexShader: OceanWaterShader.vertexShader,
      fragmentShader: OceanWaterShader.fragmentShader
    });
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(920, 920, 72, 72), this.oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -1.65;
    this.group.add(ocean);
  }

  _addBoxCollider(x, z, w, d, h, blocksBullets = true) {
    this.colliders.push({
      minX: x - w * 0.5,
      maxX: x + w * 0.5,
      minZ: z - d * 0.5,
      maxZ: z + d * 0.5,
      maxY: h,
      cx: x,
      cz: z,
      w,
      d,
      blocksBullets
    });
  }

  _buildCitadelCourtyard() {
    const floorTex = createArenaFloorTexture();
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.34,
      metalness: 0.25
    });

    // Main Marina Pier Platform (68m x 68m)
    const deck = new THREE.Mesh(new THREE.BoxGeometry(68, 2.0, 68), floorMat);
    deck.position.y = -1.0;
    deck.receiveShadow = true;
    this.group.add(deck);

    // Perimeter Seawall Balustrades with Glowing Cyan/Amber Trim
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x161f2e,
      roughness: 0.35,
      metalness: 0.65
    });
    const trimAmber = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const trimCyan = new THREE.MeshBasicMaterial({ color: 0x22d3ee });

    const borderDist = 33.2;
    const borders = [
      { x: 0, z: -borderDist, w: 67.4, d: 1.4 },
      { x: 0, z: borderDist, w: 67.4, d: 1.4 },
      { x: -borderDist, z: 0, w: 1.4, d: 67.4 },
      { x: borderDist, z: 0, w: 1.4, d: 67.4 }
    ];
    borders.forEach((b, idx) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.w, 1.35, b.d), wallMat);
      m.position.set(b.x, 0.675, b.z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);

      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(b.w > b.d ? b.w : 0.14, 0.08, b.d > b.w ? b.d : 0.14),
        idx % 2 === 0 ? trimCyan : trimAmber
      );
      strip.position.set(b.x, 1.38, b.z);
      this.group.add(strip);
    });

    // Tactical Waist-High Cover Barriers (height = 1.12m: blocks low enemy fire, player shoots cleanly over at y=1.7m!)
    const coverSpecs = [
      { x: -10.5, z: -9.5, w: 5.2, d: 1.2, h: 1.12 },
      { x: 10.5, z: -9.5, w: 5.2, d: 1.2, h: 1.12 },
      { x: -10.5, z: 10.5, w: 5.2, d: 1.2, h: 1.12 },
      { x: 10.5, z: 10.5, w: 5.2, d: 1.2, h: 1.12 },
      { x: -17.5, z: 0, w: 1.3, d: 6.0, h: 1.15 },
      { x: 17.5, z: 0, w: 1.3, d: 6.0, h: 1.15 },
      { x: 0, z: -17.0, w: 6.4, d: 1.3, h: 1.12 }
    ];

    const coverMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.72,
      roughness: 0.28
    });

    coverSpecs.forEach((c, i) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), coverMat);
      box.position.set(c.x, c.h * 0.5, c.z);
      box.castShadow = true;
      box.receiveShadow = true;
      this.group.add(box);

      const topCap = new THREE.Mesh(
        new THREE.BoxGeometry(c.w + 0.08, 0.07, c.d + 0.08),
        i % 2 === 0 ? trimAmber : trimCyan
      );
      topCap.position.set(c.x, c.h + 0.03, c.z);
      this.group.add(topCap);

      // Low cover blocks movement, but bullets at eye height pass over!
      this._addBoxCollider(c.x, c.z, c.w, c.d, c.h, false);
    });

    // 4 Tall Riviera Architectural Pillars (full-height tactical line-of-sight columns)
    const pillarMat = new THREE.MeshStandardMaterial({
      color: 0x253248,
      metalness: 0.62,
      roughness: 0.26
    });
    const pillarCoords = [
      { x: -15.5, z: -15.5 },
      { x: 15.5, z: -15.5 },
      { x: -15.5, z: 15.5 },
      { x: 15.5, z: 15.5 }
    ];
    pillarCoords.forEach(p => {
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.2, 5.4, 2.2), pillarMat);
      col.position.set(p.x, 2.7, p.z);
      col.castShadow = true;
      col.receiveShadow = true;
      this.group.add(col);

      const band = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.16, 2.32), trimAmber);
      band.position.set(p.x, 2.1, p.z);
      this.group.add(band);

      this._addBoxCollider(p.x, p.z, 2.2, 2.2, 5.4, true);
    });

    // 6 Enemy Holographic Spawn Gates around the Arena Perimeter
    const portalCoords = [
      { x: 0, z: -27.5 },
      { x: -22.5, z: -23.5 },
      { x: 22.5, z: -23.5 },
      { x: -26.5, z: 2.0 },
      { x: 26.5, z: 2.0 },
      { x: 0, z: 26.5 }
    ];
    portalCoords.forEach(pt => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(1.5, 1.9, 28),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pt.x, 0.04, pt.z);
      this.group.add(ring);
      this.spawnPortals.push({ x: pt.x, z: pt.z, ring });
    });

    // 2 Tactical Supply Pads (Armor Medkit & Shield Overcharge)
    const padDefs = [
      { x: -8.5, z: 1.5, type: 'heal', color: 0x10b981 },
      { x: 8.5, z: 1.5, type: 'overcharge', color: 0x22d3ee }
    ];
    padDefs.forEach(pd => {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.3, 0.12, 24),
        new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.8, roughness: 0.25 })
      );
      base.position.set(pd.x, 0.06, pd.z);
      this.group.add(base);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.85, 1.08, 24),
        new THREE.MeshBasicMaterial({ color: pd.color, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pd.x, 0.13, pd.z);
      this.group.add(ring);

      const crystal = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.36, 0),
        new THREE.MeshBasicMaterial({ color: pd.color })
      );
      crystal.position.set(pd.x, 0.95, pd.z);
      this.group.add(crystal);

      this.supplyPads.push({
        x: pd.x,
        z: pd.z,
        type: pd.type,
        mesh: crystal,
        ring,
        cooldown: 0
      });
    });
  }

  _buildShowroomPedestal() {
    // Marina Armory Display Pedestal at Center (0, 0, 0) — Visible during Armory Showroom Mode!
    this.showroomPedestal = new THREE.Group();

    const podium = new THREE.Mesh(
      new THREE.CylinderGeometry(1.55, 1.85, 0.92, 36),
      new THREE.MeshPhysicalMaterial({
        color: 0x0d1322,
        metalness: 0.82,
        roughness: 0.18,
        clearcoat: 0.9
      })
    );
    podium.position.y = 0.46;
    podium.receiveShadow = true;
    this.showroomPedestal.add(podium);

    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.58, 0.035, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 0.92;
    this.showroomPedestal.add(goldRing);

    const holoDisk = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.25, 36),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    holoDisk.rotation.x = -Math.PI / 2;
    holoDisk.position.y = 0.94;
    this.showroomPedestal.add(holoDisk);

    this.group.add(this.showroomPedestal);
  }

  _buildMarinaScenery() {
    // Sleek Superyachts moored in the Riviera Bay + Coastal Palm Silhouettes
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.25 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.85 });
    const accentMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const yachtSpots = [
      { x: -56, z: -38, rot: 0.35, scale: 1.15 },
      { x: 58, z: -44, rot: -0.45, scale: 1.0 },
      { x: -64, z: 32, rot: 0.8, scale: 0.95 }
    ];

    yachtSpots.forEach(ys => {
      const yGroup = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(7.5, 2.2, 22), hullMat);
      hull.position.y = -0.3;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.0, 12), glassMat);
      cabin.position.set(0, 1.6, 1.0);
      const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.1, 7.5), hullMat);
      upperDeck.position.set(0, 3.0, 1.8);
      const neon = new THREE.Mesh(new THREE.BoxGeometry(7.7, 0.14, 18), accentMat);
      neon.position.set(0, 0.65, 0);
      yGroup.add(hull, cabin, upperDeck, neon);
      yGroup.position.set(ys.x, -0.5, ys.z);
      yGroup.rotation.y = ys.rot;
      yGroup.scale.setScalar(ys.scale);
      this.group.add(yGroup);
    });

    // Palm Trees along the corners of the Marina Pier
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4b382a, roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.55, side: THREE.DoubleSide });
    [
      [-30.5, -30.5],
      [30.5, -30.5],
      [-30.5, 30.5],
      [30.5, 30.5]
    ].forEach(([px, pz]) => {
      const palm = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.38, 7.2, 8), trunkMat);
      trunk.position.y = 3.6;
      palm.add(trunk);
      for (let i = 0; i < 7; i++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3.4, 4), leafMat);
        frond.position.y = 7.2;
        frond.rotation.z = 1.08;
        frond.rotation.y = (i * Math.PI * 2) / 7;
        palm.add(frond);
      }
      palm.position.set(px, 0, pz);
      this.group.add(palm);
    });
  }

  applyTheme(preset) {
    if (this.skyMat) {
      this.skyMat.uniforms.uTopColor.value.setHex(preset.skyTop);
      this.skyMat.uniforms.uHorizonColor.value.setHex(preset.skyHorizon);
    }
    if (this.oceanMat) {
      this.oceanMat.uniforms.uDeepColor.value.setHex(preset.oceanDeep);
      this.oceanMat.uniforms.uShallowColor.value.setHex(preset.oceanShallow);
      this.oceanMat.uniforms.uHorizonColor.value.setHex(preset.oceanHorizon);
      this.oceanMat.uniforms.uSunDir.value.copy(preset.sunPos).normalize();
    }
  }

  update(dt, elapsed, supplyEnabled = true) {
    if (this.oceanMat) {
      this.oceanMat.uniforms.uTime.value = elapsed;
    }

    this.spawnPortals.forEach((p, idx) => {
      p.ring.rotation.z = elapsed * 0.8 * (idx % 2 === 0 ? 1 : -1);
    });

    this.supplyPads.forEach(pad => {
      if (!supplyEnabled) {
        pad.mesh.visible = false;
        pad.ring.visible = false;
        return;
      }
      if (pad.cooldown > 0) {
        pad.cooldown = Math.max(0, pad.cooldown - dt);
        pad.mesh.visible = false;
        pad.ring.material.opacity = 0.22;
        pad.ring.material.transparent = true;
      } else {
        pad.mesh.visible = true;
        pad.ring.visible = true;
        pad.ring.material.opacity = 0.9;
        pad.mesh.rotation.y += dt * 2.2;
        pad.mesh.position.y = 0.95 + Math.sin(elapsed * 3.2) * 0.14;
      }
    });
  }

  /**
   * Smooth wall-sliding circle collision against perimeter seawalls & interior tactical barriers.
   */
  resolveMovement(pos, radius = 0.65) {
    pos.x = Math.max(-ARENA_HALF_SIZE, Math.min(ARENA_HALF_SIZE, pos.x));
    pos.z = Math.max(-ARENA_HALF_SIZE, Math.min(ARENA_HALF_SIZE, pos.z));

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const closestX = Math.max(c.minX, Math.min(pos.x, c.maxX));
      const closestZ = Math.max(c.minZ, Math.min(pos.z, c.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          // Inside box fallback: push out along nearest axis
          const penLeft = Math.abs(pos.x - c.minX);
          const penRight = Math.abs(c.maxX - pos.x);
          const penTop = Math.abs(pos.z - c.minZ);
          const penBot = Math.abs(c.maxZ - pos.z);
          const minPen = Math.min(penLeft, penRight, penTop, penBot);
          if (minPen === penLeft) pos.x = c.minX - radius;
          else if (minPen === penRight) pos.x = c.maxX + radius;
          else if (minPen === penTop) pos.z = c.minZ - radius;
          else pos.z = c.maxZ + radius;
        }
      }
    }
  }

  /**
   * Ray-vs-AABB intersection distance for tall pillars (so pillars block shots realistically,
   * while waist-high cover barriers let eye-level shots pass right over!).
   */
  getBulletObstacleDistance(origin, dir, maxRange) {
    let closest = maxRange;
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      const tMinX = (c.minX - origin.x) / (dir.x || 1e-8);
      const tMaxX = (c.maxX - origin.x) / (dir.x || 1e-8);
      const t1 = Math.min(tMinX, tMaxX);
      const t2 = Math.max(tMinX, tMaxX);

      const tMinZ = (c.minZ - origin.z) / (dir.z || 1e-8);
      const tMaxZ = (c.maxZ - origin.z) / (dir.z || 1e-8);
      const t3 = Math.min(tMinZ, tMaxZ);
      const t4 = Math.max(tMinZ, tMaxZ);

      const tEnter = Math.max(t1, t3);
      const tExit = Math.min(t2, t4);

      if (tExit >= Math.max(0, tEnter) && tEnter < closest && tEnter > 0.1) {
        const hitY = origin.y + dir.y * tEnter;
        if (hitY >= 0 && hitY <= c.maxY) {
          closest = tEnter;
        }
      }
    }
    return closest;
  }
}
