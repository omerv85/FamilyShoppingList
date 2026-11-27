// Generates the app icons (PNG) into public/icons/ with no image libraries:
// the checklist brand mark in white on the dark ink color, anti-aliased by supersampling.
// Run: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const BG = [0x1c, 0x1b, 0x18];
const FG = [0xff, 0xff, 0xff];

// The mark on a 24×24 grid (same paths as the sign-in screen), stroke width 2, round caps.
const SEGMENTS = [
  [4, 7, 5.6, 8.6], [5.6, 8.6, 8.5, 5.7], [11.5, 7, 20, 7],
  [4, 13, 5.6, 14.6], [5.6, 14.6, 8.5, 11.7], [11.5, 13, 20, 13],
  [5, 19, 6, 19], [11.5, 19, 20, 19],
];
const HALF_STROKE = 1;
const GLYPH_CENTER = [12, 12.35];

function distToSegment(px, py, [x1, y1, x2, y2]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// `scale`: how much of the icon the 24-unit grid spans (maskable icons need a safe margin).
function render(size, scale) {
  const unit = (size * scale) / 24;
  const ss = 4; // 4×4 samples per pixel
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3); // filter byte 0 + RGB
    for (let x = 0; x < size; x++) {
      let hits = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const gx = (x + (sx + 0.5) / ss - size / 2) / unit + GLYPH_CENTER[0];
          const gy = (y + (sy + 0.5) / ss - size / 2) / unit + GLYPH_CENTER[1];
          if (SEGMENTS.some((s) => distToSegment(gx, gy, s) <= HALF_STROKE)) hits++;
        }
      }
      const a = hits / (ss * ss);
      for (let c = 0; c < 3; c++) row[1 + x * 3 + c] = Math.round(BG[c] * (1 - a) + FG[c] * a);
    }
    rows.push(row);
  }
  return png(size, size, Buffer.concat(rows));
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(width, height, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const out = new URL("../public/icons/", import.meta.url);
mkdirSync(out, { recursive: true });
const icons = {
  "icon-192.png": [192, 0.62],
  "icon-512.png": [512, 0.62],
  "maskable-512.png": [512, 0.5], // stays inside the 80% safe zone when the launcher crops it
  "apple-touch-icon.png": [180, 0.62],
};
for (const [name, [size, scale]] of Object.entries(icons)) {
  writeFileSync(new URL(name, out), render(size, scale));
  console.log("wrote public/icons/" + name);
}
