import * as THREE from 'three';

export function createFlareTextures() {
  // 1) Main Sun / Muzzle Glow Core
  const c1 = document.createElement('canvas');
  c1.width = 256;
  c1.height = 256;
  const ctx1 = c1.getContext('2d');
  const g1 = ctx1.createRadialGradient(128, 128, 2, 128, 128, 128);
  g1.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g1.addColorStop(0.16, 'rgba(255, 236, 190, 0.85)');
  g1.addColorStop(0.45, 'rgba(255, 180, 95, 0.28)');
  g1.addColorStop(1.0, 'rgba(255, 140, 60, 0.0)');
  ctx1.fillStyle = g1;
  ctx1.fillRect(0, 0, 256, 256);
  const mainTex = new THREE.CanvasTexture(c1);
  mainTex.colorSpace = THREE.SRGBColorSpace;

  // 2) Anamorphic Horizontal Lens Streak
  const c2 = document.createElement('canvas');
  c2.width = 512;
  c2.height = 64;
  const ctx2 = c2.getContext('2d');
  const g2 = ctx2.createRadialGradient(256, 32, 2, 256, 32, 256);
  g2.addColorStop(0.0, 'rgba(255, 250, 230, 0.72)');
  g2.addColorStop(0.35, 'rgba(56, 189, 248, 0.24)');
  g2.addColorStop(1.0, 'rgba(56, 189, 248, 0.0)');
  ctx2.fillStyle = g2;
  ctx2.fillRect(0, 0, 512, 64);
  const streakTex = new THREE.CanvasTexture(c2);
  streakTex.colorSpace = THREE.SRGBColorSpace;

  // 3) Optical Aperture Ghost Ring
  const c3 = document.createElement('canvas');
  c3.width = 128;
  c3.height = 128;
  const ctx3 = c3.getContext('2d');
  const g3 = ctx3.createRadialGradient(64, 64, 18, 64, 64, 62);
  g3.addColorStop(0.0, 'rgba(255, 255, 255, 0.04)');
  g3.addColorStop(0.72, 'rgba(255, 210, 140, 0.26)');
  g3.addColorStop(0.92, 'rgba(56, 189, 248, 0.18)');
  g3.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx3.fillStyle = g3;
  ctx3.fillRect(0, 0, 128, 128);
  const ghostTex = new THREE.CanvasTexture(c3);
  ghostTex.colorSpace = THREE.SRGBColorSpace;

  return { mainTex, streakTex, ghostTex };
}

export function createArenaFloorTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Luxury Riviera Marina Slate & Architectural Travertine Tiles
  ctx.fillStyle = '#1b2230';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle architectural tile blocks
  const tile = 128;
  for (let y = 0; y < 512; y += tile) {
    for (let x = 0; x < 512; x += tile) {
      const shade = ((x + y) / tile) % 2 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.05)';
      ctx.fillStyle = shade;
      ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
    }
  }

  // Fine stone speckle noise
  for (let i = 0; i < 3200; i++) {
    const px = Math.random() * 512;
    const py = Math.random() * 512;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Clean tactical seam lines & subtle golden-cyan corner ticks
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += tile) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(56, 189, 248, 0.30)';
  for (let y = 0; y < 512; y += tile) {
    for (let x = 0; x < 512; x += tile) {
      ctx.fillRect(x - 2, y - 2, 5, 5);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCarbonWeaveTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#121722';
  ctx.fillRect(0, 0, 64, 64);

  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      const alt = ((x + y) / 8) % 2 === 0;
      ctx.fillStyle = alt ? '#1e2636' : '#0b0f18';
      ctx.fillRect(x, y, 7, 7);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

export function createNameTagSprite(name, accentHex = 0x22d3ee) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(7, 11, 19, 0.82)';
  ctx.beginPath();
  ctx.roundRect(14, 10, 228, 44, 18);
  ctx.fill();

  const hexStr = '#' + (accentHex >>> 0).toString(16).padStart(6, '0');
  ctx.strokeStyle = hexStr;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 22px Orbitron, Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText((name || 'AGENT').slice(0, 12), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.9, 0.48, 1);
  return sprite;
}
