import * as THREE from 'three';
import { WEAPON_CATALOG, getWeaponById } from './weaponCatalog.js?v=1.0';
import { buildWeaponMesh } from './weapons.js?v=1.0';
import { RivieraCitadelArena, ARENA_HALF_SIZE } from './arena.js?v=1.0';
import { EnemyManager } from './enemies.js?v=1.0';
import { CoastalPostPipeline, COASTAL_LIGHTING_PRESETS } from './postProcess.js?v=1.0';
import { createNameTagSprite } from './textures.js?v=1.0';

function wrapDeg(d) {
  let a = d;
  while (a > 180) a -= 360;
  while (a < -180) a += 360;
  return a;
}

export class GunshotGame {
  constructor({ sound, onTelemetry, onLocalState, onToast, onMatchFinish }) {
    this.sound = sound;
    this.onTelemetry = onTelemetry;
    this.onLocalState = onLocalState;
    this.onToast = onToast;
    this.onMatchFinish = onMatchFinish;

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.postPipeline = null;
    this.arena = null;
    this.enemyMgr = null;

    this.hemiLight = null;
    this.sunLight = null;
    this.themeKeys = ['golden', 'miami', 'night'];
    this.themeIdx = 0;

    // Weapon & Paint State
    this.selectedWeaponId = WEAPON_CATALOG[0].id;
    this.customPaints = new Map();
    this.viewmodelRig = null;
    this.viewmodelParts = null;
    this.showroomWeaponParts = null;
    this.adsMode = false; // Toggle via 'C' or Camera button: Tactical Hip vs Precision ADS

    // Showroom 360° Orbit Camera State
    this.showroomMode = true;
    this.orbitYaw = 0.55;
    this.orbitPitch = 0.24;
    this.orbitDragging = false;
    this.orbitLastX = 0;
    this.orbitLastY = 0;

    // Player Combat & Locomotion State
    this.playerPos = new THREE.Vector3(0, 0, 21.5);
    this.eyeHeight = 1.68;
    this.baseTurnYawDeg = 0;      // Accumulated 360° world heading (deg, + = right/clockwise)
    this.gyroAimOffsetDeg = 0;    // Direct 1:1 smartphone muzzle horizontal offset (deg)
    this.targetGyroYawDeg = 0;
    this.totalYawDeg = 0;         // baseTurnYawDeg + gyroAimOffsetDeg
    this.walkBobPhase = 0;
    this.currentMoveSpeed = 0;

    // Weapon Firing, Burst & Reload State
    this.ammo = 30;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.pendingBurstShots = 0;
    this.burstTimer = 0;
    this.recoilAmount = 0;
    this.muzzleFlashTimer = 0;
    this.barrelHeat = 0;

    // Visual Bullet Tracers & Impact Sparks
    this.tracers = [];

    // Game Loop & Mission Rules
    this.mode = 'time-assault';   // 'time-assault' | 'citadel-wave'
    this.supplyDropsEnabled = true;
    this.aimAssistEnabled = true;

    this.state = {
      started: false,
      finished: false,
      countdown: 0,
      wave: 1,
      maxWaves: 5,
      score: 0,
      bestScore: this._loadBestScore(),
      kills: 0,
      headshots: 0,
      shotsFired: 0,
      shotsHit: 0,
      streak: 0,
      streakTimer: 0,
      hp: 100,
      maxHp: 100,
      shield: 100,
      maxShield: 100,
      shieldRegenDelay: 0,
      timeLeft: 60.0,
      damagePulse: 0
    };

    // Keyboard / Mouse Local Input
    this.keyInput = {
      forward: false,
      backward: false,
      turnLeft: false,
      turnRight: false,
      fireHeld: false
    };

    // Smartphone Gyro Gun Remote Input
    this.remoteInput = {
      active: false,
      yawDeg: 0,
      forward: 0,
      backward: 0,
      fireHeld: false,
      lastFireSeq: 0,
      lastCalibrateSeq: 0,
      lastPacketAt: 0
    };

    // Multiplayer Remote Squad Avatars
    this.remoteSquad = new Map(); // playerId -> { group, tagName, score, kills, weaponId, paintColor }
    this.mpRole = 'solo';

    this._clock = new THREE.Clock();
    this._elapsed = 0;
    this._telemetryAcc = 0;
    this._mpStateAcc = 0;
    this._hitmarkerTimer = null;
    this._bonusTimer = null;
  }

  _loadBestScore() {
    try {
      return Number(localStorage.getItem('gogogunshot_best_score') || 0);
    } catch {
      return 0;
    }
  }

  _saveBestScore(sc) {
    if (sc > this.state.bestScore) {
      this.state.bestScore = sc;
      try {
        localStorage.setItem('gogogunshot_best_score', String(sc));
      } catch {}
    }
  }

  init() {
    const wrap = document.getElementById('game-canvas-wrap');
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.10;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    wrap.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x383030, 0.0035);

    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.08, 900);
    this.scene.add(this.camera);

    // Lighting
    this.hemiLight = new THREE.HemisphereLight(0xb2cdf0, 0x2e2722, 1.05);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffcfa0, 2.95);
    this.sunLight.position.set(-85, 48, -95);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 240;
    const d = 42;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);

    // Build Riviera Marina Citadel Arena & Enemy Manager
    this.arena = new RivieraCitadelArena(this.scene);
    this.enemyMgr = new EnemyManager(this.scene, this.arena, this.sound);

    // First-Person Viewmodel Rig attached to Camera
    this.viewmodelRig = new THREE.Group();
    this.camera.add(this.viewmodelRig);

    // Showroom Display Rig at Center Pedestal
    this.showroomRig = new THREE.Group();
    this.showroomRig.position.set(0, 1.38, 0);
    this.scene.add(this.showroomRig);

    // Post-Processing Pipeline
    this.postPipeline = new CoastalPostPipeline(this.renderer, this.scene, this.camera);
    this.applyLightingTheme(0);

    // Build initial hero weapon
    this.selectWeapon(this.selectedWeaponId, false);
    this.setShowroomMode(true);

    this._bindEvents();
    this._updateBestHUD();

    this.renderer.setAnimationLoop(() => this._tick());
  }

  getCurrentPaintHex() {
    const w = getWeaponById(this.selectedWeaponId);
    if (this.customPaints.has(w.id)) {
      return this.customPaints.get(w.id);
    }
    return w.paintColor;
  }

  selectWeapon(weaponId, toast = false) {
    const weapon = getWeaponById(weaponId);
    this.selectedWeaponId = weapon.id;
    const paintHex = this.getCurrentPaintHex();

    // Rebuild First-Person Viewmodel
    if (this.viewmodelParts) {
      this.viewmodelRig.remove(this.viewmodelParts.group);
    }
    this.viewmodelParts = buildWeaponMesh(weapon, paintHex);
    this.viewmodelRig.add(this.viewmodelParts.group);

    // Rebuild Showroom Display Model
    if (this.showroomWeaponParts) {
      this.showroomRig.remove(this.showroomWeaponParts.group);
    }
    this.showroomWeaponParts = buildWeaponMesh(weapon, paintHex);
    this.showroomWeaponParts.group.scale.setScalar(2.35);
    this.showroomWeaponParts.group.rotation.y = Math.PI * 0.5;
    this.showroomRig.add(this.showroomWeaponParts.group);

    // Reset Magazine to full capacity
    this.ammo = weapon.stats.magSize;
    this.reloading = false;
    this.pendingBurstShots = 0;

    const hudName = document.getElementById('hud-weapon-name');
    if (hudName) hudName.textContent = weapon.name;

    this._updateWeaponHUD();
    if (toast && this.onToast) {
      this.onToast(`${weapon.name} 장착 완료`);
    }
  }

  cycleWeapon() {
    const idx = WEAPON_CATALOG.findIndex(w => w.id === this.selectedWeaponId);
    const next = WEAPON_CATALOG[(idx + 1) % WEAPON_CATALOG.length];
    this.selectWeapon(next.id, true);
    return next;
  }

  setWeaponPaintColor(hexNum, labelName = '') {
    this.customPaints.set(this.selectedWeaponId, hexNum);
    if (this.viewmodelParts && this.viewmodelParts.paintMat) {
      this.viewmodelParts.paintMat.color.setHex(hexNum);
    }
    if (this.showroomWeaponParts && this.showroomWeaponParts.paintMat) {
      this.showroomWeaponParts.paintMat.color.setHex(hexNum);
    }
    if (labelName && this.onToast) {
      this.onToast(`메탈릭 도장 적용: ${labelName}`);
    }
  }

  setShowroomMode(flag) {
    this.showroomMode = Boolean(flag);
    const wrap = document.getElementById('game-canvas-wrap');
    if (wrap) wrap.classList.toggle('showroom-cursor', this.showroomMode);

    if (this.arena && this.arena.showroomPedestal) {
      this.arena.showroomPedestal.visible = this.showroomMode;
    }
    if (this.showroomRig) {
      this.showroomRig.visible = this.showroomMode;
    }
    if (this.viewmodelRig) {
      this.viewmodelRig.visible = !this.showroomMode;
    }

    const ch = document.getElementById('fps-crosshair');
    if (ch) ch.style.opacity = this.showroomMode ? '0' : '1';
  }

  toggleSightMode() {
    this.adsMode = !this.adsMode;
    const lbl = document.getElementById('camera-label');
    if (lbl) lbl.textContent = this.adsMode ? '정밀 조준 (ADS)' : '택티컬 1인칭';
    if (this.onToast) {
      this.onToast(this.adsMode ? '시점: 홀로그램 정밀 조준 (ADS)' : '시점: 택티컬 양손 파지 뷰');
    }
  }

  cycleLightingTheme() {
    this.themeIdx = (this.themeIdx + 1) % this.themeKeys.length;
    this.applyLightingTheme(this.themeIdx);
  }

  applyLightingTheme(idx) {
    const key = this.themeKeys[idx] || 'golden';
    const preset = COASTAL_LIGHTING_PRESETS[key];
    this.scene.fog.color.setHex(preset.fogColor);
    this.scene.fog.density = preset.fogDensity;
    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiInt;
    this.sunLight.color.setHex(preset.sunColor);
    this.sunLight.intensity = preset.sunInt;
    this.sunLight.position.copy(preset.sunPos);
    this.renderer.toneMappingExposure = preset.exposure;

    this.arena.applyTheme(preset);
    this.postPipeline.applyThemePreset(preset);

    const lbl = document.getElementById('theme-label');
    if (lbl) lbl.textContent = preset.label;
  }

  togglePostFX() {
    this.postPipeline.enabled = !this.postPipeline.enabled;
    const lbl = document.getElementById('quality-label');
    if (lbl) lbl.textContent = this.postPipeline.enabled ? '울트라 Post-FX' : '고프레임 표준';
    if (this.onToast) {
      this.onToast(this.postPipeline.enabled ? '울트라 Post-FX 활성화' : '표준 고프레임 렌더링 전환');
    }
  }

  toggleAimAssist() {
    this.aimAssistEnabled = !this.aimAssistEnabled;
    const lbl = document.getElementById('assist-label');
    if (lbl) lbl.textContent = this.aimAssistEnabled ? '조준 보정 ON' : '조준 보정 OFF';
    if (this.onToast) {
      this.onToast(this.aimAssistEnabled ? '수평 자석 에임 어시스트 ON' : '수평 에임 어시스트 OFF (순수 자이로)');
    }
  }

  setGameMode(mode) {
    this.mode = mode === 'citadel-wave' ? 'citadel-wave' : 'time-assault';
  }

  resetMission(withCountdown = true) {
    const weapon = getWeaponById(this.selectedWeaponId);
    this.enemyMgr.clearAll();
    this._clearTracers();

    this.playerPos.set(0, 0, 22.0);
    // Face North (-Z -> yaw 0°) toward the Citadel Plaza
    this.baseTurnYawDeg = 0;
    this.gyroAimOffsetDeg = this.remoteInput.active ? this.targetGyroYawDeg : 0;
    this.baseTurnYawDeg = -this.gyroAimOffsetDeg; // So initial totalYawDeg starts cleanly at 0° (facing North)!
    this.totalYawDeg = 0;

    this.ammo = weapon.stats.magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.pendingBurstShots = 0;
    this.barrelHeat = 0;
    this.recoilAmount = 0;

    this.state.started = !withCountdown;
    this.state.finished = false;
    this.state.countdown = withCountdown ? 2.4 : 0;
    this.state.wave = 1;
    this.state.maxWaves = this.mode === 'citadel-wave' ? 5 : 99;
    this.state.score = 0;
    this.state.kills = 0;
    this.state.headshots = 0;
    this.state.shotsFired = 0;
    this.state.shotsHit = 0;
    this.state.streak = 0;
    this.state.streakTimer = 0;
    this.state.hp = 100;
    this.state.shield = 100;
    this.state.shieldRegenDelay = 0;
    this.state.timeLeft = this.mode === 'citadel-wave' ? 180.0 : 60.0;
    this.state.damagePulse = 0;

    this.setShowroomMode(false);
    this._updateTopHUD();
    this._updateWeaponHUD();

    if (withCountdown) {
      this._runStartLightsCountdown();
    } else {
      this.enemyMgr.startWave(1, this.playerPos);
    }
  }

  _runStartLightsCountdown() {
    const overlay = document.getElementById('start-lights-overlay');
    const pods = document.querySelectorAll('#start-lights-bar .start-light-pod');
    const banner = document.getElementById('countdown-text');

    if (overlay) overlay.classList.remove('hidden');
    pods.forEach(p => { p.className = 'start-light-pod'; });

    let step = 0;
    const stepMs = 380;
    const timer = setInterval(() => {
      step++;
      if (step <= 5) {
        pods.forEach((p, idx) => {
          if (idx < step) p.classList.add('red');
        });
        this.sound.beep(440 + step * 35, 0.11);
        if (banner && step >= 3) {
          banner.textContent = String(6 - step);
          banner.style.opacity = '1';
        }
      } else {
        clearInterval(timer);
        pods.forEach(p => {
          p.classList.remove('red');
          p.classList.add('green');
        });
        this.sound.beep(980, 0.28);
        if (banner) {
          banner.textContent = 'WEAPONS FREE!';
          banner.style.opacity = '1';
        }
        this.state.started = true;
        this.state.countdown = 0;
        this.enemyMgr.startWave(1, this.playerPos);

        setTimeout(() => {
          if (overlay) overlay.classList.add('hidden');
          if (banner) banner.style.opacity = '0';
        }, 700);
      }
    }, stepMs);
  }

  /**
   * Receives 50Hz packets + immediate fire/calibrate action packets from Smartphone Gyro Gun Controller.
   */
  applyRemoteInput(pkt) {
    if (!pkt) return;
    this.remoteInput.active = true;
    this.remoteInput.lastPacketAt = performance.now();

    if (typeof pkt.yawDeg === 'number') {
      // Seamless recalibration: when user taps [정면 영점 맞춤], preserve current world facing without view snap!
      if (typeof pkt.calSeq === 'number' && pkt.calSeq !== this.remoteInput.lastCalibrateSeq) {
        this.remoteInput.lastCalibrateSeq = pkt.calSeq;
        this.baseTurnYawDeg = wrapDeg(this.totalYawDeg - pkt.yawDeg);
        this.gyroAimOffsetDeg = pkt.yawDeg;
      }
      this.targetGyroYawDeg = pkt.yawDeg;
    }

    this.remoteInput.forward = typeof pkt.forward === 'number' ? pkt.forward : (pkt.forward ? 1 : 0);
    this.remoteInput.backward = typeof pkt.backward === 'number' ? pkt.backward : (pkt.backward ? 1 : 0);
    this.remoteInput.fireHeld = Boolean(pkt.fireHeld);

    // Guaranteed single-shot / burst trigger whenever phone detects upward muzzle-lift gesture!
    if (typeof pkt.fireSeq === 'number' && pkt.fireSeq > this.remoteInput.lastFireSeq) {
      this.remoteInput.lastFireSeq = pkt.fireSeq;
      this._flashFireHUDPill();
      if (!this.showroomMode && this.state.started && !this.state.finished) {
        this.triggerFire();
      }
    }

    if (pkt.action === 'reload') {
      this.startReload();
    } else if (pkt.action === 'weapon') {
      this.cycleWeapon();
    } else if (pkt.action === 'camera') {
      this.toggleSightMode();
    } else if (pkt.action === 'restart') {
      this.resetMission(true);
    }
  }

  _flashFireHUDPill() {
    const pill = document.getElementById('hud-fire-pill');
    if (!pill) return;
    pill.textContent = 'BANG!';
    pill.className = 'font-mono-race text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 shadow-[0_0_12px_#fbbf24] transition-all duration-75';
    clearTimeout(this._firePillTimer);
    this._firePillTimer = setTimeout(() => {
      pill.textContent = 'LIFT FIRE';
      pill.className = 'font-mono-race text-[10px] font-black px-2 py-0.5 rounded-full bg-white/10 text-slate-300 transition-all duration-75';
    }, 170);
  }

  startReload() {
    const weapon = getWeaponById(this.selectedWeaponId);
    if (this.reloading || this.ammo >= weapon.stats.magSize) return;
    this.reloading = true;
    this.reloadTimer = weapon.stats.reloadSec;
    this.pendingBurstShots = 0;
    this.sound.playReload();
    this._updateWeaponHUD();
  }

  triggerFire() {
    if (this.showroomMode || !this.state.started || this.state.finished) return;
    this.sound.init();

    const weapon = getWeaponById(this.selectedWeaponId);
    if (this.reloading) return;

    if (this.ammo <= 0) {
      this.sound.playEmptyClick();
      this.startReload();
      return;
    }

    if (this.fireCooldown > 0) return;

    this.fireCooldown = weapon.stats.fireCooldownSec;
    this._executeSingleDischarge(weapon);

    if (weapon.stats.burstCount > 1 && this.ammo > 0) {
      this.pendingBurstShots = weapon.stats.burstCount - 1;
      this.burstTimer = weapon.stats.burstIntervalSec;
    }
  }

  _executeSingleDischarge(weapon) {
    if (this.ammo <= 0) return;
    this.ammo--;
    this.state.shotsFired++;

    this.sound.playGunshot(weapon.bodyStyle);
    this.recoilAmount = Math.min(0.28, this.recoilAmount + weapon.stats.recoilKick);
    this.muzzleFlashTimer = 0.065;
    this.barrelHeat = Math.min(1.0, this.barrelHeat + (weapon.bodyStyle === 'rifle' ? 0.16 : 0.30));

    // Flash full-screen subtle muzzle glow & expand dynamic reticle
    const mf = document.getElementById('muzzle-flash-overlay');
    if (mf) {
      mf.style.opacity = '1';
      setTimeout(() => { mf.style.opacity = '0'; }, 60);
    }
    this._pulseCrosshair(10);

    // Notify connected smartphone gun controller for instant haptic recoil!
    if (this.onTelemetry) {
      this.onTelemetry({
        shotFired: true,
        haptic: weapon.stats.hapticPattern,
        ammo: this.ammo,
        hp: Math.round(this.state.hp),
        wave: this.state.wave,
        score: this.state.score,
        heatPct: Math.round(this.barrelHeat * 100)
      });
    }

    // Compute Ballistic Aim Direction:
    // 1) Horizontal direction comes from player's gyro muzzle yaw (+ optional gentle horizontal snap assist!)
    // 2) Vertical elevation automatically aligns to enemy in horizontal line-of-sight so upward muzzle-lift gesture NEVER shoots over enemies!
    const eyeOrigin = new THREE.Vector3(this.playerPos.x, this.eyeHeight, this.playerPos.z);
    const threeYawRad = -THREE.MathUtils.degToRad(this.totalYawDeg);

    const lockedTarget = this.enemyMgr.findTargetInSight(
      eyeOrigin,
      threeYawRad,
      weapon.stats.range,
      this.aimAssistEnabled
    );

    let baseAimDir;
    if (lockedTarget) {
      const targetPt = this.enemyMgr.getEnemyAimPoint(lockedTarget);
      if (this.aimAssistEnabled) {
        // Blend horizontal angle 70% toward target center + 100% vertical auto-elevation
        const toTarget = targetPt.clone().sub(eyeOrigin);
        const horizDist = Math.hypot(toTarget.x, toTarget.z) || 1;
        const pureHorizX = -Math.sin(threeYawRad) * horizDist;
        const pureHorizZ = -Math.cos(threeYawRad) * horizDist;
        baseAimDir = new THREE.Vector3(
          THREE.MathUtils.lerp(pureHorizX, toTarget.x, 0.72),
          toTarget.y,
          THREE.MathUtils.lerp(pureHorizZ, toTarget.z, 0.72)
        ).normalize();
      } else {
        // Pure gyro horizontal angle + smart vertical auto-elevation only!
        const toTarget = targetPt.clone().sub(eyeOrigin);
        const horizDist = Math.hypot(toTarget.x, toTarget.z) || 1;
        baseAimDir = new THREE.Vector3(
          -Math.sin(threeYawRad) * horizDist,
          toTarget.y,
          -Math.cos(threeYawRad) * horizDist
        ).normalize();
      }
    } else {
      baseAimDir = new THREE.Vector3(-Math.sin(threeYawRad), 0, -Math.cos(threeYawRad)).normalize();
    }

    // World muzzle position for visual tracer beam
    const muzzleWorld = new THREE.Vector3();
    if (this.viewmodelParts && this.viewmodelParts.muzzleAnchor) {
      this.camera.updateMatrixWorld(true);
      this.viewmodelParts.muzzleAnchor.getWorldPosition(muzzleWorld);
    } else {
      muzzleWorld.copy(eyeOrigin);
    }

    let anyHit = false;
    let anyCrit = false;

    for (let p = 0; p < weapon.stats.pellets; p++) {
      const spread = weapon.stats.spreadRad;
      const pelletDir = baseAimDir.clone();
      if (spread > 0) {
        pelletDir.x += (Math.random() - 0.5) * spread * 2;
        pelletDir.y += (Math.random() - 0.5) * spread * 1.4;
        pelletDir.z += (Math.random() - 0.5) * spread * 2;
        pelletDir.normalize();
      }

      const maxWallDist = this.arena.getBulletObstacleDistance(eyeOrigin, pelletDir, weapon.stats.range);
      const hits = this.enemyMgr.castBallisticRay(
        eyeOrigin,
        pelletDir,
        maxWallDist,
        weapon.stats.damage,
        weapon.stats.headshotMult,
        weapon.stats.pierce
      );

      let tracerEnd;
      if (hits.length > 0) {
        anyHit = true;
        const lastHit = hits[hits.length - 1];
        tracerEnd = weapon.stats.pierce
          ? eyeOrigin.clone().addScaledVector(pelletDir, maxWallDist)
          : lastHit.point;

        hits.forEach(h => {
          if (h.isCritical) anyCrit = true;
          if (h.killed) {
            this._registerEnemyKill(h.enemy, h.isCritical);
          }
        });
      } else {
        tracerEnd = eyeOrigin.clone().addScaledVector(pelletDir, maxWallDist);
      }

      this._spawnTracer(muzzleWorld, tracerEnd, weapon.stats.tracerColor, weapon.bodyStyle === 'railgun');
    }

    if (anyHit) {
      this.state.shotsHit++;
      this.sound.playHitmarker(anyCrit);
      this._showHitmarker(anyCrit);
    }

    if (this.ammo <= 0) {
      // Smooth automatic tactical reload when magazine empties!
      setTimeout(() => {
        if (this.ammo <= 0 && !this.reloading) this.startReload();
      }, 160);
    }

    this._updateWeaponHUD();
  }

  _registerEnemyKill(enemy, isCritical) {
    this.state.kills++;
    if (isCritical) this.state.headshots++;

    this.state.streak++;
    this.state.streakTimer = 5.5;
    const streakMult = Math.min(3.0, 1.0 + (this.state.streak - 1) * 0.20);
    const critBonus = isCritical ? 50 : 0;
    const earned = Math.round((enemy.def.score + critBonus) * streakMult);
    this.state.score += earned;
    this._saveBestScore(this.state.score);

    if (this.mode === 'time-assault') {
      this.state.timeLeft = Math.min(99.9, this.state.timeLeft + enemy.def.timeBonus);
      this._flashTimeBonus(`+${enemy.def.timeBonus.toFixed(1)}s`);
    }

    this._pushKillFeed(enemy.def.label, earned, isCritical);
    this._updateTopHUD();
    this._updateBestHUD();
  }

  _pushKillFeed(label, pts, isCrit) {
    const feed = document.getElementById('kill-feed');
    if (!feed) return;
    const item = document.createElement('div');
    item.className = `glass-panel rounded-xl px-3 py-1 text-[11px] font-mono-race font-bold flex items-center gap-2 transition-all duration-200 ${
      isCrit ? 'border-amber-400/60 text-amber-300' : 'border-cyan-400/35 text-slate-100'
    }`;
    item.innerHTML = `<span>${isCrit ? '★ CRITICAL' : 'ELIMINATED'} · ${label}</span><span class="text-emerald-300">+${pts}</span>`;
    feed.prepend(item);
    while (feed.children.length > 4) {
      feed.removeChild(feed.lastChild);
    }
    setTimeout(() => {
      item.style.opacity = '0';
      setTimeout(() => item.remove(), 220);
    }, 1800);
  }

  _flashTimeBonus(txt) {
    const el = document.getElementById('hud-time-bonus');
    if (!el) return;
    el.textContent = txt;
    el.style.opacity = '1';
    clearTimeout(this._bonusTimer);
    this._bonusTimer = setTimeout(() => {
      el.style.opacity = '0';
    }, 850);
  }

  _showHitmarker(isCrit) {
    const hm = document.getElementById('fps-hitmarker');
    if (!hm) return;
    hm.classList.remove('critical');
    if (isCrit) hm.classList.add('critical');
    hm.classList.add('active');
    clearTimeout(this._hitmarkerTimer);
    this._hitmarkerTimer = setTimeout(() => {
      hm.classList.remove('active');
    }, 110);
  }

  _pulseCrosshair(px) {
    const t = document.getElementById('ch-top');
    const b = document.getElementById('ch-bottom');
    const l = document.getElementById('ch-left');
    const r = document.getElementById('ch-right');
    const ring = document.getElementById('crosshair-ring');
    if (t) t.style.transform = `translateY(${-px}px)`;
    if (b) b.style.transform = `translateY(${px}px)`;
    if (l) l.style.transform = `translateX(${-px}px)`;
    if (r) r.style.transform = `translateX(${px}px)`;
    if (ring) ring.style.transform = 'scale(1.22)';
    setTimeout(() => {
      if (t) t.style.transform = '';
      if (b) b.style.transform = '';
      if (l) l.style.transform = '';
      if (r) r.style.transform = '';
      if (ring) ring.style.transform = '';
    }, 75);
  }

  _spawnTracer(start, end, colorHex, isRail = false) {
    const dist = start.distanceTo(end);
    if (dist < 0.2) return;
    const mid = start.clone().lerp(end, 0.5);
    const radius = isRail ? 0.036 : 0.016;
    const geo = new THREE.CylinderGeometry(radius, radius, dist, 6);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: isRail ? 0.95 : 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const beam = new THREE.Mesh(geo, mat);
    beam.position.copy(mid);
    beam.lookAt(end);
    this.scene.add(beam);

    // Impact spark sphere
    const spark = new THREE.Mesh(
      new THREE.SphereGeometry(isRail ? 0.22 : 0.11, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending })
    );
    spark.position.copy(end);
    this.scene.add(spark);

    this.tracers.push({
      beam,
      spark,
      mat,
      life: isRail ? 0.18 : 0.085,
      maxLife: isRail ? 0.18 : 0.085
    });
  }

  _clearTracers() {
    this.tracers.forEach(t => {
      this.scene.remove(t.beam);
      this.scene.remove(t.spark);
    });
    this.tracers = [];
  }

  _onPlayerDamaged(dmg) {
    if (this.state.finished || !this.state.started) return;

    this.state.shieldRegenDelay = 3.6;
    let rem = dmg;
    if (this.state.shield > 0) {
      const absorbed = Math.min(this.state.shield, rem * 0.75);
      this.state.shield -= absorbed;
      rem -= absorbed;
    }
    this.state.hp = Math.max(0, this.state.hp - rem);
    this.state.damagePulse = 0.85;
    this.sound.playDamageHit();

    const df = document.getElementById('damage-flash');
    if (df) {
      df.style.opacity = '1';
      setTimeout(() => { df.style.opacity = '0'; }, 135);
    }

    if (this.onTelemetry) {
      this.onTelemetry({
        damaged: true,
        hp: Math.round(this.state.hp),
        ammo: this.ammo
      });
    }

    this._updateWeaponHUD();

    if (this.state.hp <= 0) {
      this._finishMission(false, '장갑 내구도 소진 — 작전 종료');
    }
  }

  _finishMission(victory, subtitle) {
    if (this.state.finished) return;
    this.state.finished = true;
    this.state.started = false;
    this._saveBestScore(this.state.score);
    this._updateBestHUD();

    if (victory) {
      this.sound.waveClearChime();
    }

    const acc = this.state.shotsFired > 0
      ? Math.round((this.state.shotsHit / this.state.shotsFired) * 100)
      : 0;

    if (this.onMatchFinish) {
      this.onMatchFinish({
        victory,
        subtitle,
        score: this.state.score,
        kills: this.state.kills,
        headshots: this.state.headshots,
        accuracy: acc
      });
    }
  }

  _tick() {
    const dt = Math.min(0.05, this._clock.getDelta());
    this._elapsed += dt;

    this.arena.update(dt, this._elapsed, this.supplyDropsEnabled);

    if (this.showroomMode) {
      this._updateShowroomCamera(dt);
    } else {
      this._updateCombatFPS(dt);
    }

    // Fade tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.beam);
        this.scene.remove(t.spark);
        this.tracers.splice(i, 1);
      } else {
        const r = t.life / t.maxLife;
        t.mat.opacity = r * 0.9;
        t.spark.scale.setScalar(r);
      }
    }

    this.state.damagePulse = Math.max(0, this.state.damagePulse - dt * 2.8);
    this.postPipeline.updateDynamics({
      recoilPulse: this.recoilAmount * 4.2,
      damagePulse: this.state.damagePulse,
      showroomMode: this.showroomMode
    });

    this.postPipeline.render();
  }

  _updateShowroomCamera(dt) {
    if (!this.orbitDragging) {
      this.orbitYaw += dt * 0.28;
    }
    if (this.showroomWeaponParts) {
      this.showroomWeaponParts.group.position.y = Math.sin(this._elapsed * 2.1) * 0.05;
    }

    const radius = 3.65;
    const camX = Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * radius;
    const camY = 1.45 + Math.sin(this.orbitPitch) * radius * 0.65;
    const camZ = Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * radius;

    this.camera.position.set(camX, Math.max(0.65, camY), camZ);
    this.camera.lookAt(0, 1.35, 0);
  }

  _updateCombatFPS(dt) {
    const weapon = getWeaponById(this.selectedWeaponId);

    // 1) Horizontal Rotation (Smartphone Gyro Muzzle Direction + Edge-Turn 360° + PC Key/Mouse Fallback)
    const remoteFresh = this.remoteInput.active && (performance.now() - this.remoteInput.lastPacketAt < 2500);
    if (remoteFresh) {
      // Smooth direct 1:1 tracking of smartphone muzzle angle
      let diff = wrapDeg(this.targetGyroYawDeg - this.gyroAimOffsetDeg);
      this.gyroAimOffsetDeg = wrapDeg(this.gyroAimOffsetDeg + diff * Math.min(1, dt * 22));

      // Continuous 360° Arena Edge-Turn when pointing muzzle past ±27° toward left/right edge of PC screen!
      const edgeThreshold = 27;
      if (Math.abs(this.gyroAimOffsetDeg) > edgeThreshold && Math.abs(this.gyroAimOffsetDeg) < 110) {
        const excess = (Math.abs(this.gyroAimOffsetDeg) - edgeThreshold) / 32;
        const turnRateDegPerSec = Math.min(1.6, excess) * 88;
        this.baseTurnYawDeg = wrapDeg(this.baseTurnYawDeg + Math.sign(this.gyroAimOffsetDeg) * turnRateDegPerSec * dt);
      }
    }

    if (this.keyInput.turnLeft) {
      this.baseTurnYawDeg = wrapDeg(this.baseTurnYawDeg - 118 * dt);
    }
    if (this.keyInput.turnRight) {
      this.baseTurnYawDeg = wrapDeg(this.baseTurnYawDeg + 118 * dt);
    }

    this.totalYawDeg = wrapDeg(this.baseTurnYawDeg + (remoteFresh ? this.gyroAimOffsetDeg : 0));
    const threeYawRad = -THREE.MathUtils.degToRad(this.totalYawDeg);

    // 2) Forward / Backward Movement along Muzzle Direction (Thumb buttons on upper phone screen or W/S)
    const fwdAxis = Math.max(this.keyInput.forward ? 1 : 0, remoteFresh ? this.remoteInput.forward : 0);
    const backAxis = Math.max(this.keyInput.backward ? 1 : 0, remoteFresh ? this.remoteInput.backward : 0);
    const moveIntent = fwdAxis - backAxis; // +1 forward, -1 backward

    if (this.state.started && !this.state.finished) {
      const targetSpd = moveIntent * weapon.stats.moveSpeed * (moveIntent < 0 ? 0.82 : 1.0);
      this.currentMoveSpeed += (targetSpd - this.currentMoveSpeed) * Math.min(1, dt * 13);

      const fwdVecX = -Math.sin(threeYawRad);
      const fwdVecZ = -Math.cos(threeYawRad);
      this.playerPos.x += fwdVecX * this.currentMoveSpeed * dt;
      this.playerPos.z += fwdVecZ * this.currentMoveSpeed * dt;
      this.arena.resolveMovement(this.playerPos, 0.72);

      // Check Supply Pads (Heal / Shield Overcharge)
      if (this.supplyDropsEnabled) {
        this.arena.supplyPads.forEach(pad => {
          if (pad.cooldown <= 0) {
            const d = Math.hypot(this.playerPos.x - pad.x, this.playerPos.z - pad.z);
            if (d < 1.55) {
              if (pad.type === 'heal' && this.state.hp < 100) {
                this.state.hp = Math.min(100, this.state.hp + 45);
                pad.cooldown = 14.0;
                this.sound.pickupChime();
                if (this.onToast) this.onToast('메디킷 보급: ARMOR HP +45');
                this._updateWeaponHUD();
              } else if (pad.type === 'overcharge' && (this.state.shield < 100 || this.ammo < weapon.stats.magSize)) {
                this.state.shield = 100;
                this.ammo = weapon.stats.magSize;
                this.reloading = false;
                pad.cooldown = 12.0;
                this.sound.pickupChime();
                if (this.onToast) this.onToast('택티컬 오버차지: 실드 100% & 즉시 장전!');
                this._updateWeaponHUD();
              }
            }
          }
        });
      }
    } else {
      this.currentMoveSpeed = 0;
    }

    // Camera Transform with subtle head-bob & gunshot pitch kick
    if (Math.abs(this.currentMoveSpeed) > 0.35) {
      this.walkBobPhase += dt * 9.5;
    }
    const bobY = Math.abs(this.currentMoveSpeed) > 0.35 ? Math.sin(this.walkBobPhase) * 0.035 : 0;
    this.camera.position.set(this.playerPos.x, this.eyeHeight + bobY, this.playerPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = threeYawRad;
    this.camera.rotation.x = this.recoilAmount * 0.28; // Subtle upward visual recoil kick
    this.camera.rotation.z = 0;

    // 3) Weapon Cooldowns, Smart Burst, Reload & Viewmodel Animation
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.barrelHeat = Math.max(0, this.barrelHeat - dt * 0.38);
    this.recoilAmount = Math.max(0, this.recoilAmount - dt * 0.85);

    if (this.pendingBurstShots > 0 && !this.reloading) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.pendingBurstShots--;
        this.burstTimer = weapon.stats.burstIntervalSec;
        this._executeSingleDischarge(weapon);
      }
    }

    if ((this.keyInput.fireHeld || (remoteFresh && this.remoteInput.fireHeld)) && this.fireCooldown <= 0 && !this.reloading) {
      this.triggerFire();
    }

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.ammo = weapon.stats.magSize;
        this._updateWeaponHUD();
      } else {
        // Update reload progress bar in HUD
        const pct = Math.round((1 - this.reloadTimer / weapon.stats.reloadSec) * 100);
        const shBar = document.getElementById('hud-shield-bar');
        const shLbl = document.getElementById('hud-shield-label');
        if (shLbl) shLbl.textContent = 'RLD';
        if (shBar) shBar.style.width = `${pct}%`;
      }
    }

    // Animate 3D First-Person Weapon Viewmodel
    if (this.viewmodelParts) {
      const targetX = this.adsMode ? 0.0 : 0.23;
      const targetY = this.adsMode ? -0.145 : -0.205;
      const targetZ = (this.adsMode ? -0.34 : -0.43) + this.recoilAmount * 0.55;
      const bobSwayX = Math.cos(this.walkBobPhase * 0.5) * 0.008 * Math.min(1, Math.abs(this.currentMoveSpeed) / 5);

      const g = this.viewmodelParts.group;
      g.position.x += (targetX + bobSwayX - g.position.x) * Math.min(1, dt * 18);
      g.position.y += (targetY - (this.reloading ? 0.07 : 0) - g.position.y) * Math.min(1, dt * 16);
      g.position.z += (targetZ - g.position.z) * Math.min(1, dt * 24);
      g.rotation.x = this.recoilAmount * 0.65 - (this.reloading ? 0.35 : 0);
      g.rotation.z = this.reloading ? 0.28 : 0;

      // Reciprocating chrome bolt blowback
      this.viewmodelParts.boltMesh.position.z =
        this.viewmodelParts.boltRestZ + Math.min(0.09, this.recoilAmount * 0.65);

      // Muzzle flash visibility
      if (this.muzzleFlashTimer > 0) {
        this.muzzleFlashTimer -= dt;
        this.viewmodelParts.flashGroup.visible = true;
        this.viewmodelParts.flashGroup.rotation.z = Math.random() * Math.PI;
      } else {
        this.viewmodelParts.flashGroup.visible = false;
      }
    }

    // Highlight dynamic reticle when an enemy is locked in horizontal sight!
    const eyeOrigin = new THREE.Vector3(this.playerPos.x, this.eyeHeight, this.playerPos.z);
    const hasTarget = Boolean(
      this.enemyMgr.findTargetInSight(eyeOrigin, threeYawRad, weapon.stats.range, this.aimAssistEnabled)
    );
    const ch = document.getElementById('fps-crosshair');
    if (ch) ch.classList.toggle('locked', hasTarget);

    // 4) Combat Wave Progression, Timer, Shield Regen & Enemy Updates
    if (this.state.started && !this.state.finished) {
      // Passive shield regeneration after avoiding hits
      if (this.state.shieldRegenDelay > 0) {
        this.state.shieldRegenDelay -= dt;
      } else if (this.state.shield < 100) {
        this.state.shield = Math.min(100, this.state.shield + 14 * dt);
        if (!this.reloading) this._updateShieldBarOnly();
      }

      if (this.state.streakTimer > 0) {
        this.state.streakTimer -= dt;
        if (this.state.streakTimer <= 0) {
          this.state.streak = 0;
          this._updateStreakBadge();
        }
      }

      this.state.timeLeft = Math.max(0, this.state.timeLeft - dt);
      if (this.state.timeLeft <= 0) {
        this._finishMission(
          this.mode === 'time-assault' && this.state.wave >= 3,
          this.mode === 'time-assault'
            ? `타임 어썰트 종료! (도달 웨이브 W${this.state.wave})`
            : '작전 제한 시간 초과'
        );
        return;
      }

      this.enemyMgr.update(dt, this._elapsed, this.playerPos, this.camera.quaternion, dmg => {
        this._onPlayerDamaged(dmg);
      });

      // Check Wave Clear!
      if (this.enemyMgr.getRemainingHostiles() === 0) {
        if (this.mode === 'citadel-wave' && this.state.wave >= this.state.maxWaves) {
          this.state.score += 1000 + Math.round(this.state.hp * 5);
          this._finishMission(true, '리비에라 시타델 5웨이브 완벽 제압!');
          return;
        }
        this.state.wave++;
        this.state.score += 300;
        this.sound.waveClearChime();
        if (this.mode === 'time-assault') {
          this.state.timeLeft = Math.min(99.9, this.state.timeLeft + 12.0);
          this._flashTimeBonus('+12.0s WAVE');
        }
        if (this.onToast) {
          this.onToast(`WAVE ${this.state.wave} 적군 출현! (+300 PTS)`);
        }
        this.enemyMgr.startWave(this.state.wave, this.playerPos);
      }
    }

    // 5) HUD Telemetry, Radar Minimap & Network Sync
    this._updateLiveTelemetryHUD(fwdAxis, backAxis, remoteFresh ? this.gyroAimOffsetDeg : this.totalYawDeg);
    this._updateTopTimerHUD();
    this._updateHeatLEDs();
    this._renderRadarMinimap(threeYawRad);

    this._telemetryAcc += dt;
    if (this._telemetryAcc >= 0.12) {
      this._telemetryAcc = 0;
      if (this.onTelemetry) {
        this.onTelemetry({
          ammo: this.ammo,
          hp: Math.round(this.state.hp),
          wave: this.state.wave,
          score: this.state.score,
          heatPct: Math.round(this.barrelHeat * 100)
        });
      }
    }

    this._mpStateAcc += dt;
    if (this._mpStateAcc >= 0.06 && this.onLocalState) {
      this._mpStateAcc = 0;
      this.onLocalState({
        x: Number(this.playerPos.x.toFixed(2)),
        z: Number(this.playerPos.z.toFixed(2)),
        yaw: Number(this.totalYawDeg.toFixed(1)),
        score: this.state.score,
        kills: this.state.kills,
        hp: Math.round(this.state.hp)
      });
    }
  }

  _updateTopHUD() {
    const set = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = String(v);
    };
    set('hud-wave', this.state.wave);
    const maxEl = document.getElementById('hud-wave-max');
    if (maxEl) maxEl.textContent = this.mode === 'citadel-wave' ? `/${this.state.maxWaves}` : '∞';
    set('hud-score', this.state.score.toLocaleString());
    set('hud-kills', this.state.kills);
    this._updateStreakBadge();
  }

  _updateTopTimerHUD() {
    const tEl = document.getElementById('hud-timer');
    if (tEl) {
      tEl.textContent = `${this.state.timeLeft.toFixed(1)}s`;
      tEl.classList.toggle('text-rose-400', this.state.timeLeft < 10.0);
      tEl.classList.toggle('text-white', this.state.timeLeft >= 10.0);
    }
    const hEl = document.getElementById('hud-hostiles-left');
    if (hEl && this.enemyMgr) {
      hEl.textContent = `HOSTILES ${this.enemyMgr.getRemainingHostiles()}`;
    }
  }

  _updateStreakBadge() {
    const badge = document.getElementById('hud-streak-badge');
    if (!badge) return;
    if (this.state.streak >= 2) {
      badge.textContent = `STREAK x${this.state.streak}`;
      badge.style.opacity = '1';
    } else {
      badge.style.opacity = '0';
    }
  }

  _updateWeaponHUD() {
    const weapon = getWeaponById(this.selectedWeaponId);
    const ammoEl = document.getElementById('hud-ammo');
    const maxEl = document.getElementById('hud-ammo-max');
    const statusEl = document.getElementById('hud-ammo-status');
    const hpNum = document.getElementById('hud-hp-num');
    const hpBar = document.getElementById('hud-hp-bar');

    if (ammoEl) {
      ammoEl.textContent = this.reloading ? '--' : String(this.ammo);
      ammoEl.classList.toggle('text-rose-400', !this.reloading && this.ammo <= 5);
      ammoEl.classList.toggle('text-white', this.reloading || this.ammo > 5);
    }
    if (maxEl) maxEl.textContent = `/ ${weapon.stats.magSize}`;
    if (statusEl) {
      statusEl.textContent = this.reloading ? 'RELOADING MAGAZINE...' : 'MAGAZINE · ∞ RESERVE';
    }
    if (hpNum) hpNum.textContent = String(Math.round(this.state.hp));
    if (hpBar) hpBar.style.width = `${Math.max(0, Math.min(100, this.state.hp))}%`;

    if (!this.reloading) this._updateShieldBarOnly();
  }

  _updateShieldBarOnly() {
    const shLbl = document.getElementById('hud-shield-label');
    const shBar = document.getElementById('hud-shield-bar');
    if (shLbl) shLbl.textContent = 'SHD';
    if (shBar) shBar.style.width = `${Math.max(0, Math.min(100, this.state.shield))}%`;
  }

  _updateHeatLEDs() {
    const leds = document.querySelectorAll('#shift-leds .shift-led');
    const pct = this.barrelHeat * 100;
    leds.forEach((led, i) => {
      const th = 10 + i * 11;
      led.className = 'shift-led';
      if (pct >= th) {
        led.classList.add(i < 3 ? 'on-g' : (i < 6 ? 'on-y' : 'on-r'));
      }
    });
  }

  _updateLiveTelemetryHUD(fwd, back, displayYawDeg) {
    const fBar = document.getElementById('hud-fwd-bar');
    const bBar = document.getElementById('hud-back-bar');
    const dot = document.getElementById('hud-yaw-dot');
    const degTxt = document.getElementById('hud-yaw-deg');

    if (fBar) fBar.style.width = `${Math.round(fwd * 100)}%`;
    if (bBar) bBar.style.width = `${Math.round(back * 100)}%`;

    const clampedNorm = Math.max(-1, Math.min(1, displayYawDeg / 45));
    if (dot) dot.style.left = `calc(${50 + clampedNorm * 44}% - 6px)`;
    if (degTxt) {
      const d = Math.round(displayYawDeg);
      degTxt.textContent = `${d > 0 ? '+' : ''}${d}°`;
    }
  }

  _updateBestHUD() {
    const el = document.getElementById('hud-best');
    if (el) el.textContent = `BEST ${this.state.bestScore.toLocaleString()}`;
  }

  _renderRadarMinimap(threeYawRad) {
    const canvas = document.getElementById('minimap-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    // Radar Grid Background
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 26, 0, Math.PI * 2);
    ctx.arc(W / 2, H / 2, 52, 0, Math.PI * 2);
    ctx.stroke();

    const scale = (Math.min(W, H) * 0.44) / ARENA_HALF_SIZE;
    const toMapX = wx => W * 0.5 + wx * scale;
    const toMapY = wz => H * 0.5 + wz * scale;

    // Arena Cover Blocks
    ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
    this.arena.colliders.forEach(c => {
      ctx.fillRect(
        toMapX(c.minX),
        toMapY(c.minZ),
        Math.max(2, c.w * scale),
        Math.max(2, c.d * scale)
      );
    });

    // Supply Pads
    if (this.supplyDropsEnabled) {
      this.arena.supplyPads.forEach(pad => {
        if (pad.cooldown <= 0) {
          ctx.fillStyle = pad.type === 'heal' ? '#10b981' : '#22d3ee';
          ctx.beginPath();
          ctx.arc(toMapX(pad.x), toMapY(pad.z), 3, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    // Squadmates (if Multiplayer)
    this.remoteSquad.forEach(sq => {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(toMapX(sq.group.position.x), toMapY(sq.group.position.z), 3.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Hostile Enemies
    this.enemyMgr.enemies.forEach(e => {
      ctx.fillStyle = e.def.isBoss ? '#c084fc' : (e.typeKey === 'rusher' ? '#fbbf24' : '#f43f5e');
      ctx.beginPath();
      ctx.arc(toMapX(e.root.position.x), toMapY(e.root.position.z), e.def.isBoss ? 5 : 3.4, 0, Math.PI * 2);
      ctx.fill();
    });

    // Local Player Position & Muzzle View Cone
    const px = toMapX(this.playerPos.x);
    const py = toMapY(this.playerPos.z);
    const mapHeading = Math.atan2(-Math.cos(threeYawRad), -Math.sin(threeYawRad));
    // Note: fwd = (-sin(threeYawRad), -cos(threeYawRad)) -> in (X, Z) canvas coords: dx = -sin, dy = -cos -> angle = atan2(dy, dx)!
    const coneAngle = Math.atan2(-Math.cos(threeYawRad), -Math.sin(threeYawRad));

    ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, 24, coneAngle - 0.36, coneAngle + 0.36);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(px, py, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // =========================================================================
  // 8-PLAYER MULTIPLAYER SQUAD SYNC
  // =========================================================================
  syncMultiplayerLobby(snap) {
    this.mpRole = snap.role;
    const lb = document.getElementById('mp-leaderboard');
    if (lb) lb.classList.toggle('hidden', snap.role === 'solo');
  }

  updateRemoteSquadSnapshot(remoteStates, localScoreEntry = null) {
    const activeIds = new Set();

    remoteStates.forEach(st => {
      activeIds.add(st.id);
      let avatar = this.remoteSquad.get(st.id);
      if (!avatar) {
        avatar = this._createSquadAvatar(st);
        this.remoteSquad.set(st.id, avatar);
      }
      if (typeof st.x === 'number' && typeof st.z === 'number') {
        avatar.group.position.x += (st.x - avatar.group.position.x) * 0.35;
        avatar.group.position.z += (st.z - avatar.group.position.z) * 0.35;
      }
      if (typeof st.yaw === 'number') {
        avatar.group.rotation.y = -THREE.MathUtils.degToRad(st.yaw);
      }
      avatar.score = st.score || 0;
      avatar.kills = st.kills || 0;
      avatar.name = st.name || 'AGENT';
    });

    this.remoteSquad.forEach((av, id) => {
      if (!activeIds.has(id)) {
        this.scene.remove(av.group);
        this.remoteSquad.delete(id);
      }
    });

    // Update Live Top-Left Squad Scoreboard
    const listEl = document.getElementById('mp-leaderboard-list');
    if (listEl && this.mpRole !== 'solo') {
      const entries = [];
      if (localScoreEntry) {
        entries.push({ name: localScoreEntry.name + ' (나)', score: this.state.score, isMe: true });
      }
      this.remoteSquad.forEach(av => {
        entries.push({ name: av.name, score: av.score, isMe: false });
      });
      entries.sort((a, b) => b.score - a.score);
      listEl.innerHTML = entries
        .map(
          (e, idx) => `
          <div class="flex items-center justify-between text-[11px] px-2 py-1 rounded-lg ${
            e.isMe ? 'bg-amber-500/20 text-amber-200 font-bold' : 'bg-white/5 text-slate-200'
          }">
            <span class="truncate"><b class="font-mono-race mr-1">#${idx + 1}</b>${e.name}</span>
            <span class="font-mono-race font-bold text-cyan-300">${e.score.toLocaleString()}</span>
          </div>`
        )
        .join('');
    }
  }

  _createSquadAvatar(st) {
    const group = new THREE.Group();
    const paint = typeof st.paintColor === 'number' ? st.paintColor : 0x06b6d4;
    const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.35 });
    const trimMat = new THREE.MeshStandardMaterial({ color: paint, metalness: 0.75, roughness: 0.25 });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.85, 6, 12), suitMat);
    body.position.y = 0.95;
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.38), trimMat);
    chest.position.y = 1.18;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 14), trimMat);
    helmet.position.y = 1.66;

    const wDef = getWeaponById(st.weaponId);
    const gun = buildWeaponMesh(wDef, paint);
    gun.group.position.set(0.28, 1.22, -0.32);

    const tag = createNameTagSprite(st.name || 'AGENT', paint);
    tag.position.set(0, 2.25, 0);

    group.add(body, chest, helmet, gun.group, tag);
    group.position.set(st.x || 2.5, 0, st.z || 21.5);
    this.scene.add(group);

    return {
      group,
      name: st.name || 'AGENT',
      score: st.score || 0,
      kills: st.kills || 0
    };
  }

  // =========================================================================
  // PC KEYBOARD, MOUSE & SHOWROOM ORBIT INPUT BINDINGS
  // =========================================================================
  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.postPipeline.setSize(window.innerWidth, window.innerHeight);
    });

    const wrap = document.getElementById('game-canvas-wrap');
    if (wrap) {
      wrap.addEventListener('pointerdown', ev => {
        if (this.showroomMode) {
          this.orbitDragging = true;
          this.orbitLastX = ev.clientX;
          this.orbitLastY = ev.clientY;
        } else {
          // PC Mouse Click Fires & Drag/Pointer Lock Rotates Horizontally!
          this.orbitDragging = true;
          this.orbitLastX = ev.clientX;
          this.keyInput.fireHeld = true;
          this.triggerFire();
        }
      });

      window.addEventListener('pointermove', ev => {
        if (this.showroomMode && this.orbitDragging) {
          const dx = ev.clientX - this.orbitLastX;
          const dy = ev.clientY - this.orbitLastY;
          this.orbitLastX = ev.clientX;
          this.orbitLastY = ev.clientY;
          this.orbitYaw -= dx * 0.007;
          this.orbitPitch = Math.max(-0.18, Math.min(0.68, this.orbitPitch + dy * 0.005));
        } else if (!this.showroomMode && document.pointerLockElement === wrap) {
          this.baseTurnYawDeg = wrapDeg(this.baseTurnYawDeg + ev.movementX * 0.16);
        } else if (!this.showroomMode && this.orbitDragging) {
          const dx = ev.clientX - this.orbitLastX;
          this.orbitLastX = ev.clientX;
          this.baseTurnYawDeg = wrapDeg(this.baseTurnYawDeg + dx * 0.24);
        }
      });

      window.addEventListener('pointerup', () => {
        this.orbitDragging = false;
        this.keyInput.fireHeld = false;
      });
    }

    window.addEventListener('keydown', ev => {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
      const code = ev.code;
      if (code === 'KeyW' || code === 'ArrowUp') this.keyInput.forward = true;
      else if (code === 'KeyS' || code === 'ArrowDown') this.keyInput.backward = true;
      else if (code === 'KeyA' || code === 'ArrowLeft') this.keyInput.turnLeft = true;
      else if (code === 'KeyD' || code === 'ArrowRight') this.keyInput.turnRight = true;
      else if (code === 'Space') {
        ev.preventDefault();
        if (!this.keyInput.fireHeld) {
          this.keyInput.fireHeld = true;
          this.triggerFire();
        }
      } else if (code === 'KeyR') {
        this.startReload();
      } else if (code === 'KeyC') {
        this.toggleSightMode();
      } else if (code === 'KeyL') {
        this.cycleLightingTheme();
      } else if (code === 'Digit1') {
        this.selectWeapon(WEAPON_CATALOG[0].id, true);
      } else if (code === 'Digit2') {
        this.selectWeapon(WEAPON_CATALOG[1].id, true);
      } else if (code === 'Digit3') {
        this.selectWeapon(WEAPON_CATALOG[2].id, true);
      }
    });

    window.addEventListener('keyup', ev => {
      const code = ev.code;
      if (code === 'KeyW' || code === 'ArrowUp') this.keyInput.forward = false;
      else if (code === 'KeyS' || code === 'ArrowDown') this.keyInput.backward = false;
      else if (code === 'KeyA' || code === 'ArrowLeft') this.keyInput.turnLeft = false;
      else if (code === 'KeyD' || code === 'ArrowRight') this.keyInput.turnRight = false;
      else if (code === 'Space') this.keyInput.fireHeld = false;
    });

    // On-screen touch fallback buttons for single-device mobile play
    const bindHold = (id, field, onTap = null) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', e => {
        e.preventDefault();
        this.keyInput[field] = true;
        if (onTap) onTap();
      });
      const stop = () => { this.keyInput[field] = false; };
      el.addEventListener('pointerup', stop);
      el.addEventListener('pointercancel', stop);
    };
    bindHold('host-left', 'turnLeft');
    bindHold('host-right', 'turnRight');
    bindHold('host-fwd', 'forward');
    bindHold('host-back', 'backward');
    bindHold('host-fire', 'fireHeld', () => this.triggerFire());
  }
}
