import * as THREE from 'three';
import { createCarbonWeaveTexture } from './textures.js?v=1.0';

let sharedCarbonTex = null;
function getCarbonTex() {
  if (!sharedCarbonTex) sharedCarbonTex = createCarbonWeaveTexture();
  return sharedCarbonTex;
}

/**
 * Builds a high-detail procedural PBR 3D Hero Firearm (barrel points along -Z).
 * Exposes:
 *  - group: root THREE.Group
 *  - paintMat: MeshPhysicalMaterial (clearcoat metallic anodized finish, live-repaintable!)
 *  - boltMesh: reciprocating slide/bolt mesh for blowback animation
 *  - magMesh: detachable magazine mesh for reload animation
 *  - muzzleAnchor: Object3D at exact barrel tip
 *  - flashGroup: 3D multi-plane additive muzzle flash star
 */
export function buildWeaponMesh(weaponDef, customPaintHex = null) {
  const group = new THREE.Group();
  const paintHex = typeof customPaintHex === 'number' ? customPaintHex : weaponDef.paintColor;

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintHex,
    metalness: 0.78,
    roughness: 0.22,
    clearcoat: 0.92,
    clearcoatRoughness: 0.14
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x1a2232,
    map: getCarbonTex(),
    metalness: 0.45,
    roughness: 0.42
  });

  const darkSteelMat = new THREE.MeshStandardMaterial({
    color: 0x0f1522,
    metalness: 0.88,
    roughness: 0.26
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.95,
    roughness: 0.16
  });

  const glowCyanMat = new THREE.MeshBasicMaterial({
    color: weaponDef.accentColor || 0x22d3ee
  });

  const glowAmberMat = new THREE.MeshBasicMaterial({
    color: 0xfbbf24
  });

  const style = weaponDef.bodyStyle; // 'rifle' | 'shotgun' | 'railgun'

  // 1) Upper Anodized Receiver (Hero Painted Part)
  const recLen = style === 'shotgun' ? 0.46 : (style === 'railgun' ? 0.54 : 0.48);
  const recW = style === 'shotgun' ? 0.072 : 0.064;
  const recH = style === 'railgun' ? 0.082 : 0.074;
  const upperRec = new THREE.Mesh(new THREE.BoxGeometry(recW, recH, recLen), paintMat);
  upperRec.position.set(0, 0.02, -0.04);
  upperRec.castShadow = true;
  group.add(upperRec);

  // Lower Carbon Receiver & Trigger Guard
  const lowerRec = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.92, 0.055, recLen * 0.78), carbonMat);
  lowerRec.position.set(0, -0.036, 0.0);
  group.add(lowerRec);

  // Ergonomic Pistol Grip
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.14, 0.062), carbonMat);
  grip.position.set(0, -0.11, 0.11);
  grip.rotation.x = 0.28;
  group.add(grip);

  // Buttstock
  const stock = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.86, 0.088, 0.22), darkSteelMat);
  stock.position.set(0, -0.005, 0.28);
  group.add(stock);
  const cheekPad = new THREE.Mesh(new THREE.BoxGeometry(recW * 0.9, 0.022, 0.17), paintMat);
  cheekPad.position.set(0, 0.044, 0.27);
  group.add(cheekPad);

  // Reciprocating Chrome Bolt / Slide (animates backward along +Z on every shot!)
  const boltMesh = new THREE.Mesh(new THREE.BoxGeometry(recW + 0.005, 0.026, 0.13), chromeMat);
  boltMesh.position.set(0, 0.028, -0.01);
  group.add(boltMesh);

  // Detachable Magazine
  const magH = style === 'shotgun' ? 0.09 : (style === 'railgun' ? 0.13 : 0.165);
  const magMesh = new THREE.Mesh(new THREE.BoxGeometry(0.044, magH, 0.072), darkSteelMat);
  magMesh.position.set(0, -0.10, -0.07);
  magMesh.rotation.x = style === 'rifle' ? -0.18 : 0.0;
  const magStripe = new THREE.Mesh(new THREE.BoxGeometry(0.047, 0.018, 0.074), paintMat);
  magStripe.position.set(0, -magH * 0.36, 0);
  magMesh.add(magStripe);
  group.add(magMesh);

  // Forend Handguard & Barrel Assembly
  let muzzleZ = -0.64;

  if (style === 'shotgun') {
    // Twin Over-Under Heavy Combat Shotgun Barrel + Pump Shroud
    const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.076, 0.34), paintMat);
    shroud.position.set(0, 0.014, -0.40);
    group.add(shroud);

    const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.24, 14), carbonMat);
    pump.rotation.x = Math.PI / 2;
    pump.position.set(0, -0.032, -0.39);
    group.add(pump);

    const topBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.44, 16), darkSteelMat);
    topBarrel.rotation.x = Math.PI / 2;
    topBarrel.position.set(0, 0.028, -0.47);
    group.add(topBarrel);

    const tubeMag = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.40, 14), chromeMat);
    tubeMag.rotation.x = Math.PI / 2;
    tubeMag.position.set(0, -0.014, -0.45);
    group.add(tubeMag);

    // Glowing Breacher Side Strips
    const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.010, 0.28), glowAmberMat);
    stripL.position.set(-0.043, 0.02, -0.40);
    const stripR = stripL.clone();
    stripR.position.x = 0.043;
    group.add(stripL, stripR);

    muzzleZ = -0.70;
  } else if (style === 'railgun') {
    // Split Twin-Rail Electromagnetic Accelerator Barrel with Glowing Cyan Coils
    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.026, 0.52), paintMat);
    upperRail.position.set(0, 0.042, -0.49);
    const lowerRail = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.024, 0.48), darkSteelMat);
    lowerRail.position.set(0, -0.008, -0.47);
    group.add(upperRail, lowerRail);

    // Glowing plasma core channel between the twin rails
    const coreBeam = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.48), glowCyanMat);
    coreBeam.position.set(0, 0.017, -0.48);
    group.add(coreBeam);

    for (let i = 0; i < 5; i++) {
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.058, 0.018), glowAmberMat);
      coil.position.set(0, 0.017, -0.30 - i * 0.09);
      group.add(coil);
    }

    muzzleZ = -0.76;
  } else {
    // Tactical Pulse Carbine Handguard + Compensated Barrel
    const handguard = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.072, 0.32), carbonMat);
    handguard.position.set(0, 0.016, -0.41);
    group.add(handguard);

    const railTop = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.014, 0.32), paintMat);
    railTop.position.set(0, 0.056, -0.41);
    group.add(railTop);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.24, 16), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.022, -0.62);
    group.add(barrel);

    const muzzleBrake = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.032, 0.065), chromeMat);
    muzzleBrake.position.set(0, 0.022, -0.73);
    group.add(muzzleBrake);

    const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.008, 0.26), glowCyanMat);
    stripL.position.set(-0.036, 0.020, -0.41);
    const stripR = stripL.clone();
    stripR.position.x = 0.036;
    group.add(stripL, stripR);

    muzzleZ = -0.77;
  }

  // Holographic Reflex Sight on Top Picatinny Rail
  const opticGroup = new THREE.Group();
  opticGroup.position.set(0, 0.078, -0.05);

  const opticBase = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.018, 0.11), darkSteelMat);
  opticGroup.add(opticBase);

  const hoodL = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.044, 0.075), paintMat);
  hoodL.position.set(-0.024, 0.026, 0);
  const hoodR = hoodL.clone();
  hoodR.position.x = 0.024;
  const hoodTop = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.006, 0.075), paintMat);
  hoodTop.position.set(0, 0.048, 0);
  opticGroup.add(hoodL, hoodR, hoodTop);

  // Translucent Holo Glass + Glowing Reticle Ring & Dot
  const glassMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.14,
    depthWrite: false
  });
  const holoGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.036), glassMat);
  holoGlass.position.set(0, 0.026, -0.005);
  opticGroup.add(holoGlass);

  const reticleRing = new THREE.Mesh(new THREE.RingGeometry(0.0075, 0.0095, 20), glowCyanMat);
  reticleRing.position.set(0, 0.026, -0.004);
  const reticleDot = new THREE.Mesh(new THREE.CircleGeometry(0.0022, 12), glowAmberMat);
  reticleDot.position.set(0, 0.026, -0.003);
  opticGroup.add(reticleRing, reticleDot);

  group.add(opticGroup);

  // Muzzle Anchor & 3D Volumetric Multi-Plane Muzzle Flash
  const muzzleAnchor = new THREE.Object3D();
  muzzleAnchor.position.set(0, 0.022, muzzleZ);
  group.add(muzzleAnchor);

  const flashGroup = new THREE.Group();
  flashGroup.visible = false;
  const flashMat = new THREE.MeshBasicMaterial({
    color: style === 'railgun' ? 0x38bdf8 : 0xfde047,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const coreCone = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.24, 8), flashMat);
  coreCone.rotation.x = -Math.PI / 2;
  coreCone.position.z = -0.11;
  flashGroup.add(coreCone);

  for (let i = 0; i < 3; i++) {
    const fin = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.065), flashMat);
    fin.rotation.z = (i * Math.PI) / 3;
    fin.position.z = -0.03;
    flashGroup.add(fin);
  }
  muzzleAnchor.add(flashGroup);

  return {
    group,
    paintMat,
    boltMesh,
    boltRestZ: boltMesh.position.z,
    magMesh,
    magRestY: magMesh.position.y,
    muzzleAnchor,
    flashGroup
  };
}
