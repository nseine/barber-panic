import type { CustomerAppearance, HaircutSpec, HairLayer } from './types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export const HAIRCUTS: HaircutSpec[] = [
  {
    id: 'buzz',
    name: 'THE CLEAN BUZZ',
    shortName: 'BUZZ CUT',
    promptQuote: '"Take it all down short and even! Warm-up round!"',
    tipText: 'Use Clippers to buzz everything nice and short.',
    baseTimeSec: 28,
    basePassScore: 65,
    targetForStrand: (layer: HairLayer) => {
      if (layer === 'crown') return 0.14;
      if (layer === 'bangs') return 0.1;
      return 0.09;
    },
  },
  {
    id: 'mohawk',
    name: 'PUNK MOHAWK',
    shortName: 'MOHAWK',
    promptQuote: '"Shave the sides slick, keep the center sky-high!"',
    tipText: 'Razor/Clippers on sides — DO NOT chop the center ridge!',
    baseTimeSec: 25,
    basePassScore: 66,
    targetForStrand: (layer: HairLayer, zone: number) => {
      if (layer === 'crown') {
        const dist = Math.abs(zone - 0.5);
        if (dist < 0.18) return 0.94;
        if (dist < 0.25) return 0.2;
        return 0.0;
      }
      if (layer === 'bangs') {
        return Math.abs(zone - 0.5) < 0.16 ? 0.55 : 0.0;
      }
      return 0.0;
    },
  },
  {
    id: 'bowl',
    name: 'CLASSIC BOWL CUT',
    shortName: 'BOWL CUT',
    promptQuote: '"Give me that crisp mushroom lid and straight bangs!"',
    tipText: 'Scissors across the forehead; buzz underneath the ears.',
    baseTimeSec: 26,
    basePassScore: 66,
    targetForStrand: (layer: HairLayer, zone: number) => {
      if (layer === 'crown') return 0.58;
      if (layer === 'bangs') return 0.48;
      if (layer === 'leftSide' || layer === 'rightSide') {
        return zone < 0.45 ? 0.55 : 0.1;
      }
      return 0.1;
    },
  },
  {
    id: 'fade',
    name: 'HIGH & TIGHT FADE',
    shortName: 'HIGH FADE',
    promptQuote: '"Skin-tight on the sides, neat medium top!"',
    tipText: 'Shave sides close, trim the top to medium with Scissors.',
    baseTimeSec: 25,
    basePassScore: 67,
    targetForStrand: (layer: HairLayer, zone: number) => {
      if (layer === 'crown') {
        const edge = Math.abs(zone - 0.5) * 2; // 0 center, 1 edges
        return clamp01(0.56 - edge * 0.24);
      }
      if (layer === 'bangs') return 0.24;
      if (layer === 'leftSide' || layer === 'rightSide') {
        return clamp01(0.24 * (1 - zone) + 0.04);
      }
      return 0.04;
    },
  },
  {
    id: 'swoop',
    name: 'SIDE-SWEPT SWOOP',
    shortName: 'SIDE SWOOP',
    promptQuote: '"Buzz my right side, keep a long dramatic swoop on the left!"',
    tipText: 'Buzz the right side short; leave the left side & swoop long!',
    baseTimeSec: 24,
    basePassScore: 67,
    targetForStrand: (layer: HairLayer, zone: number) => {
      if (layer === 'rightSide') return 0.08;
      if (layer === 'leftSide') return 0.82;
      if (layer === 'crown') {
        // zone 0 = left, 1 = right
        return clamp01(0.9 - zone * 0.74);
      }
      if (layer === 'bangs') {
        return clamp01(0.84 - zone * 0.72);
      }
      return 0.12;
    },
  },
  {
    id: 'bob',
    name: 'CHIC BOB',
    shortName: 'CHIC BOB',
    promptQuote: '"Trim the bangs neat and tidy the top — keep my length!"',
    tipText: 'Use Scissors carefully! Keep the sides & back long and full.',
    baseTimeSec: 24,
    basePassScore: 68,
    targetForStrand: (layer: HairLayer) => {
      if (layer === 'back') return 0.82;
      if (layer === 'leftSide' || layer === 'rightSide') return 0.8;
      if (layer === 'crown') return 0.48;
      return 0.42;
    },
  },
  {
    id: 'flattop',
    name: 'SHARP FLAT-TOP',
    shortName: 'FLAT-TOP',
    promptQuote: '"I want a table-flat top and razor-clean sides!"',
    tipText: 'Shave the sides tight and snip a crisp flat line across the top.',
    baseTimeSec: 23,
    basePassScore: 68,
    targetForStrand: (
      layer: HairLayer,
      zone: number,
      _rootX: number,
      rootY: number,
      maxPx: number,
      baseAngle: number
    ) => {
      if (layer === 'crown') {
        if (zone < 0.14 || zone > 0.86) return 0.08;
        const targetY = -142;
        const upFactor = Math.max(0.45, -Math.sin(baseAngle));
        const neededPx = Math.max(10, (rootY - targetY) / upFactor);
        return clamp01(neededPx / maxPx);
      }
      if (layer === 'bangs') return 0.12;
      return 0.04;
    },
  },
  {
    id: 'mullet',
    name: 'PARTY MULLET',
    shortName: 'MULLET',
    promptQuote: '"Business in the front, FULL PARTY in the back!"',
    tipText: 'Short bangs, top & sides — DO NOT chop the long hair behind the ears!',
    baseTimeSec: 23,
    basePassScore: 68,
    targetForStrand: (layer: HairLayer) => {
      if (layer === 'back') return 0.94;
      if (layer === 'leftSide' || layer === 'rightSide') return 0.1;
      if (layer === 'crown') return 0.3;
      return 0.2;
    },
  },
  {
    id: 'bald',
    name: 'THE SHINY CUE-BALL',
    shortName: 'FULL BALD',
    promptQuote: '"Shave it ALL off! I want that aerodynamic mirror shine!"',
    tipText: 'Use the Razor (try Size L!) to shave EVERY strand down to glossy bald!',
    baseTimeSec: 25,
    basePassScore: 70,
    targetForStrand: () => 0.0,
  },
];

export function getHaircutById(id: string): HaircutSpec {
  return HAIRCUTS.find((h) => h.id === id) ?? HAIRCUTS[0];
}

export function getHaircutForCustomer(customerIndex: number): HaircutSpec {
  if (customerIndex <= HAIRCUTS.length) {
    return HAIRCUTS[customerIndex - 1];
  }
  // Endless escalation: deterministic-ish varied order avoiding immediate repeat
  const idx = (customerIndex * 5 + 3) % HAIRCUTS.length;
  return HAIRCUTS[idx];
}

const NAMES = [
  'Bruno',
  'Sasha',
  'Marco',
  'Vex',
  'Dante',
  'Zoe',
  'Rocco',
  'Mina',
  'Spike',
  'Gina',
  'Toby',
  'Cleo',
];

const SKIN_PALETTES = [
  { skin: '#f6c7a4', shadow: '#dda07a', ear: '#d48d6a' },
  { skin: '#e8b087', shadow: '#c88b61', ear: '#bd7a52' },
  { skin: '#c68454', shadow: '#9e6036', ear: '#91542d' },
  { skin: '#8c5334', shadow: '#693920', ear: '#5d311a' },
  { skin: '#fdd9be', shadow: '#e4b28f', ear: '#d99e7a' },
  { skin: '#d89b6e', shadow: '#b3764b', ear: '#a3663e' },
];

const HAIR_PALETTES = [
  { main: '#2a222d', hi: '#4c3f52', shadow: '#161118' }, // Jet Black
  { main: '#6b3e26', hi: '#945b3b', shadow: '#442414' }, // Chestnut
  { main: '#d89d38', hi: '#f4c561', shadow: '#a16e1c' }, // Golden Blonde
  { main: '#c44926', hi: '#e87043', shadow: '#872b12' }, // Ginger
  { main: '#9b2968', hi: '#d44b95', shadow: '#661642' }, // Punk Magenta
  { main: '#1e808a', hi: '#3db3bf', shadow: '#105259' }, // Electric Teal
  { main: '#b8bcc8', hi: '#e2e6f0', shadow: '#7f8494' }, // Silver Fox
];

const CAPE_PALETTES = [
  { primary: '#1e3a5f', stripe: '#f2efe9' },
  { primary: '#8f1d2c', stripe: '#f7e6c4' },
  { primary: '#1d5c4b', stripe: '#e8f4ee' },
  { primary: '#4a2b69', stripe: '#f2d974' },
  { primary: '#262b36', stripe: '#e05a47' },
];

const BROWS: CustomerAppearance['eyebrowStyle'][] = ['thick', 'arched', 'bushy', 'sharp'];
const GLASSES: CustomerAppearance['glassesStyle'][] = ['none', 'none', 'round', 'none', 'shades'];

export function generateCustomerAppearance(customerIndex: number): CustomerAppearance {
  const i = Math.max(0, customerIndex - 1);
  const skin = SKIN_PALETTES[(i * 3 + 1) % SKIN_PALETTES.length];
  const hair = HAIR_PALETTES[(i * 2 + (i >= 4 ? 1 : 0)) % HAIR_PALETTES.length];
  const cape = CAPE_PALETTES[i % CAPE_PALETTES.length];
  const isVip = customerIndex >= 5 && customerIndex % 3 === 2;

  return {
    name: NAMES[i % NAMES.length],
    skinColor: skin.skin,
    skinShadow: skin.shadow,
    earInnerColor: skin.ear,
    hairColor: hair.main,
    hairHighlight: hair.hi,
    hairShadow: hair.shadow,
    capePrimary: cape.primary,
    capeStripe: cape.stripe,
    eyebrowStyle: BROWS[i % BROWS.length],
    hasFreckles: i % 4 === 2,
    glassesStyle: GLASSES[i % GLASSES.length],
    irritability: Math.min(1.45, 0.92 + i * 0.055 + (isVip ? 0.14 : 0)),
    isVip,
  };
}
