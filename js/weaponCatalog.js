// GOGO GUNSHOT — Hero Firearm Catalog & Metallic Anodized Paint Finishes

export const PAINT_SWATCHES = [
  { name: 'Papaya Tactical', hex: 0xf97316, css: 'linear-gradient(135deg, #fdba74, #ea580c)' },
  { name: 'Riviera Cyan', hex: 0x06b6d4, css: 'linear-gradient(135deg, #67e8f9, #0284c7)' },
  { name: 'Solaris Gold', hex: 0xf59e0b, css: 'linear-gradient(135deg, #fde68a, #d97706)' },
  { name: 'Arctic Titanium', hex: 0xe2e8f0, css: 'linear-gradient(135deg, #ffffff, #94a3b8)' },
  { name: 'Crimson Viper', hex: 0xe11d48, css: 'linear-gradient(135deg, #fda4af, #be123c)' },
  { name: 'Emerald Spec-Ops', hex: 0x10b981, css: 'linear-gradient(135deg, #6ee7b7, #047857)' },
  { name: 'Monaco Violet', hex: 0x8b5cf6, css: 'linear-gradient(135deg, #c4b5fd, #6d28d9)' },
  { name: 'Obsidian Stealth', hex: 0x334155, css: 'linear-gradient(135deg, #64748b, #0f172a)' }
];

export const WEAPON_CATALOG = [
  {
    id: 'solaris-ar7',
    shortName: 'AR-7 PULSE',
    name: 'SOLARIS VANGUARD AR-7',
    heroBadge: 'WEAPON A · TACTICAL PULSE RIFLE',
    category: 'Holographic Smart-Burst Carbine',
    bodyStyle: 'rifle',
    paintColor: 0xf97316,
    accentColor: 0x22d3ee,
    tagline: '초경량 카본-티타늄 리시버 · 총구를 들어 올리는 즉시 2점사 스마트 버스트 격발 & 고속 재장전',
    traitSummary: '2-ROUND SMART BURST · AUTO ELEVATION · RAPID RELOAD',
    rpmLabel: '600 RPM',
    stats: {
      damage: 34,
      headshotMult: 1.85,
      pellets: 1,
      burstCount: 2,          // One upward muzzle flick fires a crisp 2-round tactical burst!
      burstIntervalSec: 0.068,
      fireCooldownSec: 0.22,
      spreadRad: 0.010,
      range: 95,
      magSize: 30,
      reloadSec: 1.25,
      moveSpeed: 8.8,
      recoilKick: 0.075,
      pierce: false,
      tracerColor: 0x38bdf8,
      hapticPattern: [32, 24, 26]
    },
    ratings: {
      damage: 82,
      firerate: 95,
      range: 88,
      mobility: 92,
      mag: 92
    }
  },
  {
    id: 'stuttgart-sg12',
    shortName: 'SG-12 BREACH',
    name: 'STUTTGART BREACHER SG-12',
    heroBadge: 'WEAPON B · HEAVY COMBAT SHOTGUN',
    category: '7-Pellet Kinetic Scattergun',
    bodyStyle: 'shotgun',
    paintColor: 0x06b6d4,
    accentColor: 0xf59e0b,
    tagline: '총구를 들어 올리는 손맛에 최적화된 7펠릿 중장갑 산탄총 · 근중거리 드론 군집 일격 분쇄',
    traitSummary: '7-PELLET WIDE BLAST · KNOCKBACK · HEAVY HAPTIC RECOIL',
    rpmLabel: '145 RPM',
    stats: {
      damage: 19,             // 7 pellets * 19 = 133 max close-range damage!
      headshotMult: 1.55,
      pellets: 7,
      burstCount: 1,
      burstIntervalSec: 0.0,
      fireCooldownSec: 0.42,
      spreadRad: 0.068,
      range: 52,
      magSize: 10,
      reloadSec: 1.45,
      moveSpeed: 8.4,
      recoilKick: 0.145,
      pierce: false,
      tracerColor: 0xfbbf24,
      hapticPattern: [58, 22, 38]
    },
    ratings: {
      damage: 98,
      firerate: 74,
      range: 68,
      mobility: 86,
      mag: 72
    }
  },
  {
    id: 'monaco-mr9',
    shortName: 'MR-9 RAIL',
    name: 'MONACO SPECTRE MR-9',
    heroBadge: 'WEAPON C · PRECISION RAIL CARBINE',
    category: 'Hyper-Velocity Piercing Railgun',
    bodyStyle: 'railgun',
    paintColor: 0xf59e0b,
    accentColor: 0x38bdf8,
    tagline: '전자기 가속 관통 슬러그 · 일직선상의 다수 적군 동시 관통 및 치명적인 헤드샷/코어 증폭',
    traitSummary: 'MULTI-TARGET PIERCE · 2.4x CRITICAL · ZERO SPREAD',
    rpmLabel: '210 RPM',
    stats: {
      damage: 78,
      headshotMult: 2.35,
      pellets: 1,
      burstCount: 1,
      burstIntervalSec: 0.0,
      fireCooldownSec: 0.32,
      spreadRad: 0.0015,
      range: 130,
      magSize: 14,
      reloadSec: 1.35,
      moveSpeed: 8.6,
      recoilKick: 0.115,
      pierce: true,
      tracerColor: 0x22d3ee,
      hapticPattern: [46, 16, 28]
    },
    ratings: {
      damage: 95,
      firerate: 80,
      range: 100,
      mobility: 89,
      mag: 78
    }
  }
];

export function getWeaponById(id) {
  return WEAPON_CATALOG.find(w => w.id === id) || WEAPON_CATALOG[0];
}
