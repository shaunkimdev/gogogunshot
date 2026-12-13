import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Lensflare, LensflareElement } from 'three/addons/objects/Lensflare.js';
import { createFlareTextures } from './textures.js?v=1.0';

// Custom Linear-Space ShaderPass: Muzzle Recoil Radial Punch + Armory Showroom DoF + Golden-Hour Grading
const TacticalCinemaShader = {
  uniforms: {
    tDiffuse: { value: null },
    uRecoilBlur: { value: 0.0 },
    uDofAmount: { value: 0.0 },
    uChromatic: { value: 0.0 },
    uWarmth: { value: 1.0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uRecoilBlur;
    uniform float uDofAmount;
    uniform float uChromatic;
    uniform float uWarmth;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, 0.5);
      vec2 dir = vUv - center;
      float dist = length(dir);

      // Keep crosshair center razor-sharp; pulse peripheral radial blur on gunshot & sprint
      float edgeMask = smoothstep(0.18, 0.88, dist);
      float blurStrength = uRecoilBlur * edgeMask * 0.045;

      vec3 acc = vec3(0.0);
      const int SAMPLES = 5;
      for (int i = 0; i < SAMPLES; i++) {
        float f = float(i) / float(SAMPLES - 1);
        vec2 sampleUv = clamp(vUv - dir * (f * blurStrength), vec2(0.001), vec2(0.999));
        acc += texture2D(tDiffuse, sampleUv).rgb;
      }
      vec3 col = acc / float(SAMPLES);

      // Subtle Armory Showroom DSLR Depth-of-Field peripheral bokeh
      if (uDofAmount > 0.001) {
        float dofMask = smoothstep(0.28, 0.80, dist) * uDofAmount;
        if (dofMask > 0.01) {
          vec2 off = vec2(0.0022, 0.0032) * dofMask;
          vec3 b1 = texture2D(tDiffuse, clamp(vUv + vec2(off.x, off.y), 0.001, 0.999)).rgb;
          vec3 b2 = texture2D(tDiffuse, clamp(vUv + vec2(-off.x, off.y), 0.001, 0.999)).rgb;
          vec3 b3 = texture2D(tDiffuse, clamp(vUv + vec2(off.x, -off.y), 0.001, 0.999)).rgb;
          vec3 b4 = texture2D(tDiffuse, clamp(vUv + vec2(-off.x, -off.y), 0.001, 0.999)).rgb;
          col = mix(col, (b1 + b2 + b3 + b4) * 0.25, clamp(dofMask * 0.62, 0.0, 0.65));
        }
      }

      // Chromatic shockwave on heavy firearm discharge or damage hit
      if (uChromatic > 0.001) {
        vec2 cOff = dir * edgeMask * uChromatic * 0.012;
        col.r = texture2D(tDiffuse, clamp(vUv + cOff, 0.001, 0.999)).r;
        col.b = texture2D(tDiffuse, clamp(vUv - cOff, 0.001, 0.999)).b;
      }

      // Riviera Golden-Hour Grading
      col *= mix(vec3(1.0), vec3(1.035, 1.005, 0.965), uWarmth * 0.45);

      gl_FragColor = vec4(col, 1.0);
    }
  `
};

export const COASTAL_LIGHTING_PRESETS = {
  golden: {
    label: '리비에라 골든아워',
    skyTop: 0x162c4e,
    skyHorizon: 0xf0a365,
    fogColor: 0x383030,
    fogDensity: 0.0035,
    hemiSky: 0xb2cdf0,
    hemiGround: 0x2e2722,
    hemiInt: 1.05,
    sunColor: 0xffcfa0,
    sunInt: 2.95,
    sunPos: new THREE.Vector3(-85, 48, -95),
    skySunWorld: new THREE.Vector3(-420, 115, -460),
    oceanDeep: 0x072640,
    oceanShallow: 0x0d7f91,
    oceanHorizon: 0xf4a868,
    bloomStrength: 0.36,
    bloomThreshold: 0.76,
    warmth: 1.0,
    exposure: 1.10,
    isNight: false
  },
  miami: {
    label: '마이애미 선셋',
    skyTop: 0x1e163b,
    skyHorizon: 0xff7b66,
    fogColor: 0x35223a,
    fogDensity: 0.0038,
    hemiSky: 0xc59bf0,
    hemiGround: 0x281c2b,
    hemiInt: 0.95,
    sunColor: 0xff9770,
    sunInt: 2.65,
    sunPos: new THREE.Vector3(-90, 38, -90),
    skySunWorld: new THREE.Vector3(-420, 92, -450),
    oceanDeep: 0x0f1a3c,
    oceanShallow: 0x116b85,
    oceanHorizon: 0xff8a66,
    bloomStrength: 0.44,
    bloomThreshold: 0.70,
    warmth: 0.85,
    exposure: 1.12,
    isNight: false
  },
  night: {
    label: '모나코 나이트',
    skyTop: 0x030712,
    skyHorizon: 0x10203b,
    fogColor: 0x060c1a,
    fogDensity: 0.0052,
    hemiSky: 0x2e487a,
    hemiGround: 0x080d16,
    hemiInt: 0.72,
    sunColor: 0x93c5fd,
    sunInt: 0.75,
    sunPos: new THREE.Vector3(-60, 85, 65),
    skySunWorld: new THREE.Vector3(-360, 180, 220),
    oceanDeep: 0x030b18,
    oceanShallow: 0x082e42,
    oceanHorizon: 0x162b4a,
    bloomStrength: 0.54,
    bloomThreshold: 0.60,
    warmth: 0.0,
    exposure: 1.20,
    isNight: true
  }
};

export class CoastalPostPipeline {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.enabled = true;

    const size = new THREE.Vector2();
    renderer.getDrawingBufferSize(size);

    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x), Math.max(1, size.y), {
      type: THREE.HalfFloatType,
      samples: 2
    });

    this.composer = new EffectComposer(renderer, rt);
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, size.x), Math.max(1, size.y)),
      0.36,
      0.55,
      0.76
    );
    this.composer.addPass(this.bloomPass);

    this.cinemaPass = new ShaderPass(TacticalCinemaShader);
    this.composer.addPass(this.cinemaPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this._buildLensFlareAndVolumetrics();
  }

  _buildLensFlareAndVolumetrics() {
    const { mainTex, streakTex, ghostTex } = createFlareTextures();

    this.flareAnchor = new THREE.PointLight(0xffd2a0, 0.05, 10);
    this.flareAnchor.position.set(-420, 115, -460);

    this.lensflare = new Lensflare();
    this.lensflare.addElement(new LensflareElement(mainTex, 320, 0.0, new THREE.Color(0xfff5e0)));
    this.lensflare.addElement(new LensflareElement(streakTex, 480, 0.0, new THREE.Color(0xffc880)));
    this.lensflare.addElement(new LensflareElement(ghostTex, 72, 0.35, new THREE.Color(0xffb86c)));
    this.lensflare.addElement(new LensflareElement(ghostTex, 110, 0.62, new THREE.Color(0x38bdf8)));
    this.lensflare.addElement(new LensflareElement(ghostTex, 54, 0.88, new THREE.Color(0xf59e0b)));
    this.flareAnchor.add(this.lensflare);
    this.scene.add(this.flareAnchor);

    this.volumetricGroup = new THREE.Group();
    const shaftCanvas = document.createElement('canvas');
    shaftCanvas.width = 64;
    shaftCanvas.height = 256;
    const sCtx = shaftCanvas.getContext('2d');
    const sg = sCtx.createLinearGradient(0, 0, 0, 256);
    sg.addColorStop(0.0, 'rgba(255, 224, 165, 0.22)');
    sg.addColorStop(0.45, 'rgba(255, 182, 105, 0.08)');
    sg.addColorStop(1.0, 'rgba(255, 150, 80, 0.0)');
    sCtx.fillStyle = sg;
    sCtx.fillRect(0, 0, 64, 256);
    const shaftTex = new THREE.CanvasTexture(shaftCanvas);
    shaftTex.colorSpace = THREE.SRGBColorSpace;

    this.shaftMat = new THREE.MeshBasicMaterial({
      map: shaftTex,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false
    });

    [-0.22, -0.08, 0.08, 0.22].forEach((ang, i) => {
      const cone = new THREE.Mesh(new THREE.PlaneGeometry(70 + i * 14, 340), this.shaftMat);
      cone.position.set(-260, 48, -260 + i * 38);
      cone.rotation.z = -0.68 + ang * 0.42;
      cone.rotation.y = 0.45;
      this.volumetricGroup.add(cone);
    });
    this.scene.add(this.volumetricGroup);
  }

  applyThemePreset(preset) {
    this.bloomPass.strength = preset.bloomStrength;
    this.bloomPass.threshold = preset.bloomThreshold;
    this.cinemaPass.uniforms.uWarmth.value = preset.warmth;

    this.flareAnchor.position.copy(preset.skySunWorld);
    this.lensflare.visible = !preset.isNight;
    this.volumetricGroup.visible = !preset.isNight;
    if (!preset.isNight) {
      this.shaftMat.color.setHex(preset.sunColor);
    }
  }

  updateDynamics({ recoilPulse = 0, damagePulse = 0, showroomMode = false }) {
    if (!this.enabled) return;
    this.cinemaPass.uniforms.uRecoilBlur.value = showroomMode ? 0.0 : Math.min(1.0, recoilPulse * 0.85);
    this.cinemaPass.uniforms.uDofAmount.value = showroomMode ? 0.65 : 0.0;
    this.cinemaPass.uniforms.uChromatic.value = showroomMode ? 0.0 : Math.min(1.0, recoilPulse * 0.55 + damagePulse * 0.85);
  }

  setSize(width, height) {
    const pixelRatio = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width * pixelRatio, height * pixelRatio);
  }

  render() {
    if (this.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
