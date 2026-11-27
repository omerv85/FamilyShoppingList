// Generates the app icons and the link-preview image (PNG) into public/ with no image libraries:
// a white wire shopping cart on the dark ink color, anti-aliased by supersampling.
// Run: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const BG = [0x1c, 0x1b, 0x18];
const FG = [0xff, 0xff, 0xff];

// The cart on a 24×24 grid. Keep in sync with public/icon.svg and the sign-in screen mark.
// Lines: [x1, y1, x2, y2, halfWidth]. Discs: [cx, cy, r].
const FRAME = 1; // stroke width 2
const WIRE = 0.6; // thinner basket wires
export const CART_LINES = [
  [1.5, 3.5, 4.3, 3.5, FRAME], // handle
  [4.3, 3.5, 6.9, 15.5, FRAME], // back of the frame
  [6.9, 15.5, 18.6, 15.5, FRAME], // bottom of the basket
  [18.6, 15.5, 21, 6.5, FRAME], // front of the basket
  [21, 6.5, 5.0, 6.5, FRAME], // top rim
  [5.85, 11, 19.8, 11, WIRE], // middle wire
  [10.2, 6.5, 10.8, 15.5, WIRE], // vertical wires
  [15.3, 6.5, 14.9, 15.5, WIRE],
  [6.9, 15.5, 6.2, 18.2, FRAME], // leg down to the wheel line
  [6.2, 18.2, 19, 18.2, FRAME], // lower bar
];
export const CART_DISCS = [
  [8.2, 20.8, 1.7],
  [17.2, 20.8, 1.7],
];
const GLYPH_CENTER = [11.25, 12.2];

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function inside(gx, gy) {
  for (const [x1, y1, x2, y2, hw] of CART_LINES) if (distToSegment(gx, gy, x1, y1, x2, y2) <= hw) return true;
  for (const [cx, cy, r] of CART_DISCS) if (Math.hypot(gx - cx, gy - cy) <= r) return true;
  return false;
}

// `glyphSize`: how many pixels the 24-unit grid spans (maskable icons need a safe margin).
function render(width, height, glyphSize) {
  const unit = glyphSize / 24;
  const ss = 4; // 4×4 samples per pixel
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3); // filter byte 0 + RGB
    for (let x = 0; x < width; x++) {
      let hits = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const gx = (x + (sx + 0.5) / ss - width / 2) / unit + GLYPH_CENTER[0];
          const gy = (y + (sy + 0.5) / ss - height / 2) / unit + GLYPH_CENTER[1];
          if (inside(gx, gy)) hits++;
        }
      }
      const a = hits / (ss * ss);
      for (let c = 0; c < 3; c++) row[1 + x * 3 + c] = Math.round(BG[c] * (1 - a) + FG[c] * a);
    }
    rows.push(row);
  }
  return png(width, height, Buffer.concat(rows));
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

const pub = new URL("../public/", import.meta.url);
mkdirSync(new URL("icons/", pub), { recursive: true });
const files = {
  "icons/icon-192.png": [192, 192, 192 * 0.68],
  "icons/icon-512.png": [512, 512, 512 * 0.68],
  "icons/maskable-512.png": [512, 512, 512 * 0.54], // stays inside the 80% safe zone when cropped
  "icons/apple-touch-icon.png": [180, 180, 180 * 0.68],
  "og-image.png": [1200, 630, 630 * 0.6], // link preview (WhatsApp, etc.)
};
for (const [name, [w, h, glyph]] of Object.entries(files)) {
  writeFileSync(new URL(name, pub), render(w, h, glyph));
  console.log("wrote public/" + name);
}
