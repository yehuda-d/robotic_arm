// Renders the app icon, Android adaptive foreground, splash image and favicon from the
// logo-v2.html mockup geometry (same as src/components/brand). Run: npm run generate-icons
import { Buffer } from 'node:buffer';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'images');
mkdirSync(out, { recursive: true });

const NAVY = '#123a6b';
const TEAL = '#3fd0c0';
const WHITE = '#ffffff';
const BINS = [
  ['#2f6fd6', '#1d4f9e'],
  ['#f2b705', '#b88700'],
  ['#9a6238', '#6d4224'],
];

const arm = (c, joint, bolt) => `
  <rect x="16" y="86" width="52" height="6" rx="3" fill="${c}"/>
  <path d="M26 86 L30 76 H54 L58 86 Z" fill="${c}"/>
  <rect x="32" y="64" width="20" height="14" rx="4" fill="${c}"/>
  <line x1="42" y1="66" x2="33" y2="36" stroke="${c}" stroke-width="12" stroke-linecap="round"/>
  <line x1="33" y1="36" x2="64" y2="25" stroke="${c}" stroke-width="10" stroke-linecap="round"/>
  <line x1="64" y1="25" x2="72" y2="34" stroke="${c}" stroke-width="8" stroke-linecap="round"/>
  <path d="M69 37 L66 45 L70 48" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M76 32 L84 35 L84 40" stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="42" cy="66" r="7.5" fill="${joint}"/><circle cx="42" cy="66" r="2.6" fill="${bolt}"/>
  <circle cx="33" cy="36" r="6.5" fill="${joint}"/><circle cx="33" cy="36" r="2.2" fill="${bolt}"/>
  <circle cx="64" cy="25" r="5" fill="${joint}"/><circle cx="64" cy="25" r="1.8" fill="${bolt}"/>`;

const bin = (c, s) => `
  <rect x="15" y="0.5" width="10" height="4" rx="1.6" fill="${s}"/>
  <rect x="1.5" y="4" width="37" height="7" rx="2.2" fill="${c}"/>
  <rect x="1.5" y="9" width="37" height="2" fill="${s}" opacity=".55"/>
  <path d="M5 11 H35 L32.2 45 Q32 47 30 47 H10 Q8 47 7.8 45 Z" fill="${c}"/>
  <path d="M5 11 H9.5 L11.5 47 H10 Q8 47 7.8 45 Z" fill="#fff" opacity=".16"/>
  <path d="M13.5 24 L20 19 L26.5 24" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M26.5 29 L20 34 L13.5 29" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="20" cy="26.5" r="1.6" fill="#fff"/>
  <circle cx="11" cy="47.5" r="3.6" fill="#1c2430"/><circle cx="11" cy="47.5" r="1.3" fill="#8a96a8"/>
  <circle cx="29" cy="47.5" r="3.6" fill="#1c2430"/><circle cx="29" cy="47.5" r="1.3" fill="#8a96a8"/>`;

// #mark on dark: white arm, teal joints, navy bolts, three bins (160x100 space; viewBox 164 wide
// so the third bin lid is not clipped).
const mark = () =>
  arm(WHITE, TEAL, NAVY) +
  [82, 108, 134].map((x, i) => `<g transform="translate(${x},52) scale(.72)">${bin(...BINS[i])}</g>`).join('');

// Icon mark placement from the mockup's "stacked icon" (100x100 space).
const iconMark = `<g transform="translate(4,10) scale(.58)">${mark()}</g>`;

const svg = (viewBox, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${body}</svg>`;

const files = {
  // Full-bleed navy: the OS applies its own corner mask.
  'icon.png': [1024, 1024, svg('0 0 100 100', `<rect width="100" height="100" fill="${NAVY}"/>${iconMark}`)],
  // Adaptive foreground: mark kept inside the central 66% safe zone; background color in app.json.
  'android-icon-foreground.png': [1024, 1024, svg('-25 -25 150 150', iconMark)],
  // Splash image: the on-dark mark, centered on the #0b1f3a splash background.
  'splash-icon.png': [1050, 640, svg('0 0 164 100', mark())],
  'favicon.png': [48, 48, svg('0 0 100 100', `<rect width="100" height="100" rx="23" fill="${NAVY}"/>${iconMark}`)],
};

for (const [name, [w, h, s]] of Object.entries(files)) {
  await sharp(Buffer.from(s), { density: 1200 }).resize(w, h).png().toFile(path.join(out, name));
  console.log('wrote', name, `${w}x${h}`);
}
