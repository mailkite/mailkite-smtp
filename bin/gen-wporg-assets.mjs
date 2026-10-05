#!/usr/bin/env node
// Generate the WordPress.org plugin directory assets (icon + banner) from the
// real MailKite brand mark (website/public/favicon.svg — the two-tone kite with
// its webhook tether). Run: node bin/gen-wporg-assets.mjs
//
// Output: assets-wporg/{icon-128x128,icon-256x256,banner-772x250,banner-1544x500}.png
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// sharp is not a dependency of this plugin (it ships no JS build step), so fall
// back to the website workspace's copy when it is not resolvable locally.
const sharp = (
  await import("sharp").catch(() =>
    import(
      pathToFileURL(
        join(import.meta.dirname, "../../web-monorepo/website/node_modules/sharp/lib/index.js"),
      ).href
    ),
  )
).default;

const OUT = join(import.meta.dirname, "../assets-wporg");
mkdirSync(OUT, { recursive: true });

// Brand palette (docs/brand/logo-research.md)
const BLUE = "#5b9bff";
const VIOLET = "#7c6cff";
const CANVAS = "#0b0d12";
const INK = "#f2f4f8";
const MUTED = "#8892a4";
const SANS = "Helvetica Neue, Helvetica, Arial, DejaVu Sans, sans-serif";

// The mark lives on a 64-unit grid. Art bbox: x 13→47.8, y 6→60.8.
const MARK = { x0: 13, y0: 6, x1: 47.8, y1: 60.8 };

// Kite mark, drawn at `scale` with its bbox top-left at (x, y).
// `fill` = "flat" (solid two-tone) or a gradient id pair for the duotone wash.
function mark(x, y, scale, { stroke = BLUE, left = BLUE, right = VIOLET, opacity = 1 } = {}) {
  const tx = x - MARK.x0 * scale;
  const ty = y - MARK.y0 * scale;
  return `<g transform="translate(${tx.toFixed(2)},${ty.toFixed(2)}) scale(${scale})" opacity="${opacity}">
    <path d="M32 6 L32 46 L13 23 Z" fill="${left}"/>
    <path d="M32 6 L51 23 L32 46 Z" fill="${right}"/>
    <path d="M32 46 C 35 52, 41 53, 45 58" fill="none" stroke="${stroke}" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="45" cy="58" r="2.8" fill="${stroke}"/>
  </g>`;
}
const markW = (scale) => (MARK.x1 - MARK.x0) * scale;
const markH = (scale) => (MARK.y1 - MARK.y0) * scale;

// ---------------------------------------------------------------- icon
// Rounded dark tile so the mark reads on the directory's white listing rows,
// matching the app icon in website/public/brand/icon-512.png.
function iconSVG(size) {
  const r = Math.round(size * 0.22);
  const s = (size * 0.62) / (MARK.y1 - MARK.y0); // mark occupies 62% of the tile height
  const w = markW(s);
  const h = markH(s);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#141a2b"/>
      <stop offset="100%" stop-color="${CANVAS}"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#tile)"/>
  ${mark((size - w) / 2, (size - h) / 2, s)}
</svg>`;
}

// -------------------------------------------------------------- banner
// One design, rendered at both directory sizes. Layout is expressed in
// 1544x500 units and scaled, so the two banners are pixel-consistent.
function bannerSVG(width) {
  const W = 1544;
  const H = 500;
  const k = width / W; // 1 for the large banner, 0.5 for the small one
  const height = Math.round(H * k);

  // The hero mark on the right carries the brand, so the left block is type
  // only — a second, smaller kite beside the wordmark just reads as noise.
  const textX = 96;

  const heroScale = 5.8;
  const heroX = W - markW(heroScale) - 150;
  const heroY = (H - markH(heroScale)) / 2 + 4;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="rule" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${BLUE}"/>
      <stop offset="100%" stop-color="${VIOLET}"/>
    </linearGradient>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#151c2f"/>
      <stop offset="55%" stop-color="#0e1220"/>
      <stop offset="100%" stop-color="${CANVAS}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.78" cy="0.45" r="0.5">
      <stop offset="0%" stop-color="${VIOLET}" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="${VIOLET}" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  <rect width="${W}" height="6" fill="url(#rule)"/>

  ${mark(heroX, heroY, heroScale, { opacity: 0.95 })}

  <text x="${textX}" y="232" font-family="${SANS}" font-size="92" font-weight="700"
        letter-spacing="-3" fill="${INK}">MailKite SMTP</text>
  <text x="${textX}" y="296" font-family="${SANS}" font-size="31" font-weight="500"
        letter-spacing="-0.2" fill="${MUTED}">Multi-provider SMTP with failover, free email logs, and inbound email.</text>
  <text x="${textX}" y="366" font-family="${SANS}" font-size="27" font-weight="700"
        letter-spacing="0.4" fill="${BLUE}">mailkite.dev</text>
</svg>`;
}

const jobs = [
  ["icon-128x128.png", iconSVG(128)],
  ["icon-256x256.png", iconSVG(256)],
  ["banner-772x250.png", bannerSVG(772)],
  ["banner-1544x500.png", bannerSVG(1544)],
];

for (const [name, svg] of jobs) {
  const buf = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  writeFileSync(join(OUT, name), buf);
  console.log(`${name}  ${buf.length} bytes`);
}
