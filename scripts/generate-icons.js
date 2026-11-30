const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

/**
 * Pure-Node lossless RGBA PNG + multi-resolution Windows ICO generator
 * with crisp nearest-neighbor pixel-art scaling.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function encodeIco(pngFrames) {
  const count = pngFrames.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // ICON
  header.writeUInt16LE(count, 4);

  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  for (let i = 0; i < count; i += 1) {
    const { size, png } = pngFrames[i];
    const entryOffset = i * 16;
    dir[entryOffset] = size >= 256 ? 0 : size;
    dir[entryOffset + 1] = size >= 256 ? 0 : size;
    dir[entryOffset + 2] = 0;
    dir[entryOffset + 3] = 0;
    dir.writeUInt16LE(1, entryOffset + 4);
    dir.writeUInt16LE(32, entryOffset + 6);
    dir.writeUInt32LE(png.length, entryOffset + 8);
    dir.writeUInt32LE(offset, entryOffset + 12);
    offset += png.length;
  }

  return Buffer.concat([header, dir, ...pngFrames.map((f) => f.png)]);
}

function parseHex(hex) {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const a = clean.length === 8 ? Number.parseInt(clean.slice(6, 8), 16) : 255;
  return [r, g, b, a];
}

class PixelCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 4);
  }

  px(x, y, hex) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    const [r, g, b, a] = parseHex(hex);
    const idx = (y * this.width + x) * 4;
    if (a === 255) {
      this.data[idx] = r;
      this.data[idx + 1] = g;
      this.data[idx + 2] = b;
      this.data[idx + 3] = 255;
      return;
    }
    if (a === 0) return;
    const srcA = a / 255;
    const dstA = this.data[idx + 3] / 255;
    const outA = srcA + dstA * (1 - srcA);
    if (outA <= 0) return;
    this.data[idx] = Math.round((r * srcA + this.data[idx] * dstA * (1 - srcA)) / outA);
    this.data[idx + 1] = Math.round((g * srcA + this.data[idx + 1] * dstA * (1 - srcA)) / outA);
    this.data[idx + 2] = Math.round((b * srcA + this.data[idx + 2] * dstA * (1 - srcA)) / outA);
    this.data[idx + 3] = Math.round(outA * 255);
  }

  rect(x, y, w, h, hex) {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.px(x + dx, y + dy, hex);
      }
    }
  }

  outlinedRect(x, y, w, h, fill, outline = '#1b1410') {
    this.rect(x, y, w, h, outline);
    if (w > 2 && h > 2) {
      this.rect(x + 1, y + 1, w - 2, h - 2, fill);
    }
  }

  roundedRect(x, y, w, h, r, fill, outline = null) {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        const cx = dx < r ? r - dx - 0.5 : dx >= w - r ? dx - (w - r) + 0.5 : 0;
        const cy = dy < r ? r - dy - 0.5 : dy >= h - r ? dy - (h - r) + 0.5 : 0;
        const dist = Math.hypot(cx, cy);
        if (cx > 0 && cy > 0 && dist > r) continue;
        const isEdge =
          dx === 0 ||
          dy === 0 ||
          dx === w - 1 ||
          dy === h - 1 ||
          (cx > 0 && cy > 0 && dist > r - 1.15);
        this.px(x + dx, y + dy, outline && isEdge ? outline : fill);
      }
    }
  }

  drawPattern(x0, y0, rows, palette) {
    for (let y = 0; y < rows.length; y += 1) {
      const row = rows[y];
      for (let x = 0; x < row.length; x += 1) {
        const ch = row[x];
        const color = palette[ch];
        if (color) {
          this.px(x0 + x, y0 + y, color);
        }
      }
    }
  }

  scaleNearest(targetSize) {
    const out = Buffer.alloc(targetSize * targetSize * 4);
    for (let y = 0; y < targetSize; y += 1) {
      const sy = Math.floor((y * this.height) / targetSize);
      for (let x = 0; x < targetSize; x += 1) {
        const sx = Math.floor((x * this.width) / targetSize);
        const sIdx = (sy * this.width + sx) * 4;
        const dIdx = (y * targetSize + x) * 4;
        out[dIdx] = this.data[sIdx];
        out[dIdx + 1] = this.data[sIdx + 1];
        out[dIdx + 2] = this.data[sIdx + 2];
        out[dIdx + 3] = this.data[sIdx + 3];
      }
    }
    return out;
  }

  scaleDownBox(targetSize) {
    if (targetSize >= this.width) {
      return this.scaleNearest(targetSize);
    }
    const out = Buffer.alloc(targetSize * targetSize * 4);
    const scaleX = this.width / targetSize;
    const scaleY = this.height / targetSize;
    for (let y = 0; y < targetSize; y += 1) {
      const sy0 = Math.floor(y * scaleY);
      const sy1 = Math.max(sy0 + 1, Math.floor((y + 1) * scaleY));
      for (let x = 0; x < targetSize; x += 1) {
        const sx0 = Math.floor(x * scaleX);
        const sx1 = Math.max(sx0 + 1, Math.floor((x + 1) * scaleX));
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let count = 0;
        for (let sy = sy0; sy < sy1; sy += 1) {
          for (let sx = sx0; sx < sx1; sx += 1) {
            const idx = (sy * this.width + sx) * 4;
            const alpha = this.data[idx + 3] / 255;
            r += this.data[idx] * alpha;
            g += this.data[idx + 1] * alpha;
            b += this.data[idx + 2] * alpha;
            a += alpha;
            count += 1;
          }
        }
        const dIdx = (y * targetSize + x) * 4;
        if (a > 0) {
          out[dIdx] = Math.round(r / a);
          out[dIdx + 1] = Math.round(g / a);
          out[dIdx + 2] = Math.round(b / a);
          out[dIdx + 3] = Math.round((a / count) * 255);
        }
      }
    }
    return out;
  }
}

const C = {
  O: '#1b1410',
  FUR_MID: '#d98236',
  FUR_DARK: '#b86322',
  FUR_LIGHT: '#f0ad5e',
  FUR_HI: '#f7c583',
  FUR_STRIPE: '#994916',
  CREAM: '#fff1cc',
  CREAM_SHADE: '#e3d6af',
  PAPER: '#fff6de',
  CHEEK: '#f28482',
  EAR_IN: '#f3b888',
  HP_DARK: '#25291e',
  HP_MID: '#4c523e',
  HP_SAGE: '#6c7557',
  HP_LIGHT: '#8e9972',
  HP_SPEC: '#b4bf96',
  CRT_LIGHT: '#e3d6af',
  CRT_HI: '#f0e7ca',
  CRT_MID: '#b8a77d',
  CRT_DARK: '#6e6045',
  DESK_TOP: '#7d482d',
  DESK_HI: '#96593a',
  DESK_DARK: '#5b301b',
  DESK_FRONT: '#4d2817',
  TOMATO: '#e0533c',
  TOMATO_HI: '#ff8a6b',
  TOMATO_DARK: '#a83320',
  TOMATO_LEAF: '#7cd964',
  CRT_GREEN: '#8cf09a',
  CRT_DIM: '#2a5c34',
  TOP_BG: '#211e1c',
  ROLLER: '#37312d',
  ROLLER_HI: '#524943',
  ACCENT: '#b84a24',
  GOLD: '#ffd700',
  BADGE_BG: '#241b16',
  BADGE_RIM: '#423026'
};

/**
 * Builds a high-detail 48x48 Gatodoro icon:
 * rounded dark espresso badge, ginger chibi cat with sage headphones,
 * cute muzzle + blush cheeks, perched behind a glowing retro CRT displaying
 * a pixel tomato & timer, resting on a warm wood desk.
 */
function buildGatoIcon48() {
  const c = new PixelCanvas(48, 48);

  // Outer pixel badge background
  c.roundedRect(2, 2, 44, 44, 8, C.BADGE_BG, C.O);
  c.roundedRect(3, 3, 42, 42, 7, C.BADGE_BG, C.BADGE_RIM);
  c.rect(5, 4, 38, 1, '#584134');

  // Subtle warm background glow behind cat & CRT
  c.rect(6, 6, 36, 26, '#2d211a');
  c.rect(8, 8, 32, 22, '#36271e');

  // Wood desk across bottom of badge
  c.rect(4, 35, 40, 1, C.O);
  c.rect(4, 36, 40, 1, C.DESK_HI);
  c.rect(4, 37, 40, 3, C.DESK_TOP);
  c.rect(4, 40, 40, 1, C.DESK_DARK);
  c.rect(5, 41, 38, 3, C.DESK_FRONT);
  c.rect(6, 38, 10, 1, C.DESK_DARK);
  c.rect(28, 37, 8, 1, C.DESK_HI);

  // Curled striped cat tail on the left
  c.rect(5, 22, 5, 13, C.O);
  c.rect(6, 20, 4, 4, C.O);
  c.rect(6, 23, 3, 11, C.FUR_MID);
  c.rect(7, 21, 2, 3, C.FUR_LIGHT);
  c.rect(7, 21, 2, 1, C.CREAM);
  c.rect(6, 26, 2, 1, C.FUR_STRIPE);
  c.rect(6, 30, 2, 1, C.FUR_STRIPE);

  // Headphone headband arch (sage green, top of cat head)
  c.rect(12, 6, 16, 4, C.O);
  c.rect(10, 8, 4, 6, C.O);
  c.rect(26, 8, 4, 6, C.O);
  c.rect(13, 7, 14, 2, C.HP_SAGE);
  c.rect(14, 7, 12, 1, C.HP_SPEC);
  c.rect(11, 9, 2, 4, C.HP_MID);
  c.rect(27, 9, 2, 4, C.HP_MID);

  // Left & Right triangular ginger cat ears peeking inside headband
  c.rect(11, 7, 6, 6, C.O);
  c.rect(12, 8, 4, 4, C.FUR_MID);
  c.rect(13, 9, 2, 2, C.EAR_IN);
  c.px(12, 8, C.FUR_HI);

  c.rect(23, 7, 6, 6, C.O);
  c.rect(24, 8, 4, 4, C.FUR_MID);
  c.rect(25, 9, 2, 2, C.EAR_IN);
  c.px(27, 8, C.FUR_HI);

  // Cat head outline + warm ginger fur
  c.rect(11, 10, 18, 15, C.O);
  c.rect(10, 12, 20, 11, C.O);
  c.rect(12, 11, 16, 13, C.FUR_MID);
  c.rect(11, 13, 18, 9, C.FUR_MID);
  // Top crown highlight & cheek shadow
  c.rect(14, 11, 12, 2, C.FUR_LIGHT);
  c.rect(15, 11, 10, 1, C.FUR_HI);
  c.rect(12, 22, 16, 2, C.FUR_DARK);
  // Forehead tabby stripes
  c.rect(19, 11, 2, 3, C.FUR_STRIPE);
  c.rect(16, 12, 1, 2, C.FUR_STRIPE);
  c.rect(23, 12, 1, 2, C.FUR_STRIPE);

  // Cream muzzle + blush cheeks + eyes + nose
  c.rect(15, 18, 10, 5, C.CREAM);
  c.rect(16, 22, 8, 1, C.CREAM_SHADE);
  c.rect(12, 19, 2, 2, C.CHEEK);
  c.rect(26, 19, 2, 2, C.CHEEK);
  // Crisp pixel eyes with bright specular glint
  c.rect(14, 15, 2, 3, C.O);
  c.px(14, 15, '#ffffff');
  c.rect(24, 15, 2, 3, C.O);
  c.px(24, 15, '#ffffff');
  // Little pink/espresso nose & ":3" smile
  c.rect(19, 18, 2, 1, C.FUR_STRIPE);
  c.px(18, 20, C.O);
  c.px(19, 21, C.O);
  c.px(20, 21, C.O);
  c.px(21, 20, C.O);

  // Sage-green earcups on both sides of head
  c.outlinedRect(8, 13, 5, 8, C.HP_SAGE, C.O);
  c.rect(9, 14, 2, 6, C.HP_LIGHT);
  c.px(9, 14, C.HP_SPEC);
  c.outlinedRect(27, 13, 5, 8, C.HP_SAGE, C.O);
  c.rect(28, 14, 2, 6, C.HP_LIGHT);
  c.px(28, 14, C.HP_SPEC);

  // Cat torso & cozy paws on desk
  c.outlinedRect(12, 24, 16, 11, C.FUR_MID, C.O);
  c.rect(15, 25, 10, 9, C.CREAM);
  c.outlinedRect(10, 32, 6, 4, C.CREAM, C.O);
  c.px(12, 34, C.FUR_DARK);
  c.outlinedRect(21, 32, 6, 4, C.CREAM, C.O);
  c.px(23, 34, C.FUR_DARK);

  // Retro 2000s CRT Monitor on right half of desk (x=25..44, y=17..35)
  // Monitor neck & base stand
  c.outlinedRect(31, 32, 8, 4, C.CRT_DARK, C.O);
  c.outlinedRect(29, 34, 12, 2, C.CRT_MID, C.O);
  // CRT chassis
  c.outlinedRect(25, 17, 19, 16, C.CRT_LIGHT, C.O);
  c.rect(26, 18, 17, 1, C.CRT_HI);
  c.rect(26, 30, 17, 2, C.CRT_MID);
  c.rect(41, 18, 2, 13, C.CRT_MID);
  // Black CRT glass bezel & screen
  c.outlinedRect(27, 19, 14, 11, '#090b08', C.CRT_DARK);
  c.rect(28, 20, 12, 9, '#07120a');
  // Scanline tint
  c.rect(28, 21, 12, 1, '#0d1d12');
  c.rect(28, 23, 12, 1, '#0d1d12');
  c.rect(28, 25, 12, 1, '#0d1d12');
  c.rect(28, 27, 12, 1, '#0d1d12');

  // Crisp pixel Tomato Pomodoro badge + green glow digits on CRT screen
  c.rect(31, 21, 6, 6, C.TOMATO);
  c.rect(32, 20, 4, 1, C.TOMATO_LEAF);
  c.px(33, 19, C.TOMATO_LEAF);
  c.rect(32, 22, 2, 2, C.TOMATO_HI);
  c.rect(31, 26, 6, 1, C.TOMATO_DARK);
  // Power LED on CRT bezel
  c.px(39, 31, C.CRT_GREEN);
  c.px(36, 31, C.CRT_DARK);
  c.px(37, 31, C.CRT_DARK);

  return c;
}

/**
 * Crisp 32x32 Gatodoro tray icon: zoomed-in ginger cat head + sage headphones
 * so it reads cleanly at 16px in the Windows notification area.
 */
function buildGatoTray32() {
  const c = new PixelCanvas(32, 32);

  // Headphone headband
  c.rect(6, 2, 20, 4, C.O);
  c.rect(4, 5, 4, 8, C.O);
  c.rect(24, 5, 4, 8, C.O);
  c.rect(7, 3, 18, 2, C.HP_SAGE);
  c.rect(9, 3, 14, 1, C.HP_SPEC);

  // Ears
  c.rect(5, 4, 7, 7, C.O);
  c.rect(6, 5, 5, 5, C.FUR_MID);
  c.rect(7, 6, 2, 3, C.EAR_IN);

  c.rect(20, 4, 7, 7, C.O);
  c.rect(21, 5, 5, 5, C.FUR_MID);
  c.rect(23, 6, 2, 3, C.EAR_IN);

  // Head silhouette
  c.rect(5, 9, 22, 19, C.O);
  c.rect(4, 11, 24, 15, C.O);
  c.rect(6, 10, 20, 17, C.FUR_MID);
  c.rect(5, 12, 22, 13, C.FUR_MID);
  c.rect(8, 10, 16, 2, C.FUR_LIGHT);
  c.rect(7, 25, 18, 2, C.FUR_DARK);

  // Tabby stripes
  c.rect(15, 10, 2, 4, C.FUR_STRIPE);
  c.rect(11, 11, 2, 3, C.FUR_STRIPE);
  c.rect(19, 11, 2, 3, C.FUR_STRIPE);

  // Sage earcups
  c.outlinedRect(1, 12, 5, 11, C.HP_SAGE, C.O);
  c.rect(2, 13, 2, 9, C.HP_SPEC);
  c.outlinedRect(26, 12, 5, 11, C.HP_SAGE, C.O);
  c.rect(27, 13, 2, 9, C.HP_SPEC);

  // Eyes, cheeks, cream muzzle
  c.rect(9, 16, 3, 4, C.O);
  c.px(9, 16, '#ffffff');
  c.rect(20, 16, 3, 4, C.O);
  c.px(20, 16, '#ffffff');
  c.rect(7, 20, 3, 2, C.CHEEK);
  c.rect(22, 20, 3, 2, C.CHEEK);

  c.rect(11, 19, 10, 7, C.CREAM);
  c.rect(12, 25, 8, 1, C.CREAM_SHADE);
  c.rect(15, 20, 2, 1, C.FUR_STRIPE);
  c.px(13, 22, C.O);
  c.rect(14, 23, 4, 1, C.O);
  c.px(18, 22, C.O);

  return c;
}

/**
 * Builds a high-detail 48x48 Typewriter icon:
 * rounded dark espresso badge, cream paper sheet with pixel checklist & green check,
 * dark platen roller with side carriage knobs, cozy ginger housing, status bar,
 * and three rows of pixel keycaps + spacebar.
 */
function buildTypewriterIcon48() {
  const c = new PixelCanvas(48, 48);

  // Outer pixel badge background
  c.roundedRect(2, 2, 44, 44, 8, C.BADGE_BG, C.O);
  c.roundedRect(3, 3, 42, 42, 7, C.BADGE_BG, C.BADGE_RIM);
  c.rect(5, 4, 38, 1, '#584134');

  // Cream Paper Sheet emerging from platen (x=11..36, y=5..19)
  c.outlinedRect(11, 5, 26, 15, C.PAPER, C.O);
  c.rect(12, 6, 24, 1, '#ffffff');
  c.rect(34, 6, 2, 12, C.CREAM_SHADE);
  // Header line & divider on paper
  c.rect(14, 8, 14, 2, C.O);
  c.rect(14, 11, 20, 1, C.CRT_MID);
  // Checked task row (green box + check + ink line)
  c.rect(14, 13, 3, 3, '#4f9c45');
  c.px(15, 14, '#ffffff');
  c.rect(19, 14, 13, 1, '#7a6c5d');
  // Active unchecked task row
  c.outlinedRect(14, 17, 3, 2, C.PAPER, C.O);
  c.rect(19, 17, 11, 1, C.O);

  // Side Carriage Knobs (left & right of platen)
  c.outlinedRect(4, 18, 4, 5, C.FUR_LIGHT, C.O);
  c.rect(5, 19, 2, 1, C.CREAM);
  c.outlinedRect(40, 18, 4, 5, C.FUR_LIGHT, C.O);
  c.rect(41, 19, 2, 1, C.CREAM);

  // Top Platen Housing & Cylindrical Roller (x=7..40, y=16..23)
  c.outlinedRect(7, 16, 34, 8, C.TOP_BG, C.O);
  c.outlinedRect(9, 17, 30, 5, C.ROLLER, C.O);
  c.rect(10, 18, 28, 1, C.ROLLER_HI);
  // Paper slot line
  c.rect(10, 22, 28, 1, '#090807');

  // Main Ginger Typewriter Chassis (x=5..42, y=23..43)
  c.outlinedRect(5, 23, 38, 20, C.FUR_MID, C.O);
  c.rect(6, 24, 36, 2, C.FUR_LIGHT); // top rim highlight
  c.rect(6, 24, 36, 1, C.FUR_HI);
  c.rect(6, 40, 36, 2, C.FUR_DARK); // bottom bevel
  c.rect(6, 42, 36, 1, '#7a3f12');

  // Mini cream status bar with badge accent
  c.outlinedRect(8, 26, 32, 4, C.CREAM, C.O);
  c.rect(10, 27, 4, 2, C.ACCENT);
  c.rect(16, 27, 10, 2, C.O);
  c.rect(34, 27, 4, 2, C.FUR_MID);

  // Keyboard recess shadow bed
  c.rect(8, 30, 32, 10, '#6e3814');

  // Row 1 of pixel keys (7 keys)
  for (let i = 0; i < 7; i += 1) {
    const kx = 9 + i * 4 + (i >= 4 ? 1 : 0);
    c.outlinedRect(kx, 30, 4, 3, C.CREAM, C.O);
    c.px(kx + 1, 31, '#ffffff');
  }
  // Row 2 of pixel keys (6 keys + return accent key)
  for (let i = 0; i < 6; i += 1) {
    const kx = 10 + i * 4;
    c.outlinedRect(kx, 33, 4, 3, C.CREAM, C.O);
    c.px(kx + 1, 34, '#ffffff');
  }
  c.outlinedRect(34, 33, 5, 3, C.ACCENT, C.O);
  c.rect(35, 34, 2, 1, C.FUR_HI);

  // Row 3: two flowing theme orbs + wide cream spacebar
  c.outlinedRect(9, 36, 4, 3, C.ACCENT, C.O);
  c.px(10, 37, C.GOLD);
  c.outlinedRect(14, 36, 20, 3, C.CREAM, C.O);
  c.rect(15, 37, 18, 1, '#ffffff');
  c.outlinedRect(35, 36, 4, 3, '#222222', C.O);
  c.px(36, 37, '#f59342');

  return c;
}

/**
 * Crisp 32x32 Typewriter tray icon: simplified paper + platen + ginger keys
 * so it remains sharp at 16px in the Windows notification area.
 */
function buildTypewriterTray32() {
  const c = new PixelCanvas(32, 32);

  // Paper emerging from top
  c.outlinedRect(7, 2, 18, 11, C.PAPER, C.O);
  c.rect(10, 5, 10, 2, C.O);
  c.rect(10, 8, 2, 2, '#4f9c45');
  c.rect(13, 8, 8, 2, '#7a6c5d');

  // Platen roller + knobs
  c.outlinedRect(1, 12, 3, 4, C.FUR_LIGHT, C.O);
  c.outlinedRect(28, 12, 3, 4, C.FUR_LIGHT, C.O);
  c.outlinedRect(4, 11, 24, 6, C.ROLLER, C.O);
  c.rect(5, 12, 22, 1, C.ROLLER_HI);

  // Ginger typewriter body
  c.outlinedRect(2, 16, 28, 14, C.FUR_MID, C.O);
  c.rect(3, 17, 26, 2, C.FUR_LIGHT);
  c.rect(3, 27, 26, 2, C.FUR_DARK);

  // Keys + spacebar
  for (let i = 0; i < 6; i += 1) {
    c.outlinedRect(4 + i * 4, 20, 4, 3, C.CREAM, C.O);
  }
  c.outlinedRect(5, 24, 22, 3, C.CREAM, C.O);

  return c;
}

/**
 * Combined 48x48 Suite Installer Icon:
 * Gatodoro cat head + Typewriter paper & keys side by side on a cozy dark badge.
 */
function buildSuiteIcon48() {
  const c = new PixelCanvas(48, 48);

  // Outer pixel badge background
  c.roundedRect(2, 2, 44, 44, 8, C.BADGE_BG, C.O);
  c.roundedRect(3, 3, 42, 42, 7, C.BADGE_BG, C.BADGE_RIM);
  c.rect(5, 4, 38, 1, '#584134');

  // Warm backdrop banner
  c.rect(5, 6, 38, 22, '#34251c');

  // Typewriter on bottom-right (x=18..43, y=14..42)
  c.outlinedRect(23, 8, 16, 12, C.PAPER, C.O);
  c.rect(25, 10, 9, 2, C.O);
  c.rect(25, 13, 3, 2, '#4f9c45');
  c.rect(29, 13, 8, 1, '#7a6c5d');
  c.outlinedRect(20, 18, 22, 6, C.ROLLER, C.O);
  c.rect(21, 19, 20, 1, C.ROLLER_HI);
  c.outlinedRect(18, 23, 25, 18, C.FUR_MID, C.O);
  c.rect(19, 24, 23, 2, C.FUR_LIGHT);
  c.rect(19, 38, 23, 2, C.FUR_DARK);
  c.outlinedRect(20, 26, 21, 3, C.CREAM, C.O);
  c.rect(22, 27, 4, 1, C.ACCENT);
  for (let i = 0; i < 4; i += 1) {
    c.outlinedRect(21 + i * 5, 30, 4, 3, C.CREAM, C.O);
  }
  c.outlinedRect(21, 34, 19, 3, C.CREAM, C.O);

  // Gatodoro ginger cat head overlapping on top-left (x=5..26, y=11..35)
  c.rect(8, 10, 14, 3, C.O);
  c.rect(9, 11, 12, 1, C.HP_SAGE);
  c.rect(7, 11, 5, 5, C.O);
  c.rect(8, 12, 3, 3, C.FUR_MID);
  c.px(9, 13, C.EAR_IN);
  c.rect(18, 11, 5, 5, C.O);
  c.rect(19, 12, 3, 3, C.FUR_MID);
  c.px(20, 13, C.EAR_IN);

  c.rect(7, 14, 16, 13, C.O);
  c.rect(6, 16, 18, 9, C.O);
  c.rect(8, 15, 14, 11, C.FUR_MID);
  c.rect(7, 17, 16, 7, C.FUR_MID);
  c.rect(10, 15, 10, 2, C.FUR_LIGHT);
  c.rect(14, 15, 2, 2, C.FUR_STRIPE);
  c.outlinedRect(4, 16, 4, 7, C.HP_SAGE, C.O);
  c.rect(5, 17, 1, 5, C.HP_SPEC);
  c.outlinedRect(22, 16, 4, 7, C.HP_SAGE, C.O);
  c.rect(23, 17, 1, 5, C.HP_SPEC);
  c.rect(10, 18, 2, 3, C.O);
  c.px(10, 18, '#ffffff');
  c.rect(18, 18, 2, 3, C.O);
  c.px(18, 18, '#ffffff');
  c.rect(8, 21, 2, 2, C.CHEEK);
  c.rect(20, 21, 2, 2, C.CHEEK);
  c.rect(11, 21, 8, 4, C.CREAM);
  c.rect(14, 21, 2, 1, C.FUR_STRIPE);
  c.px(13, 23, C.O);
  c.rect(14, 24, 2, 1, C.O);
  c.px(16, 23, C.O);

  // Cute pixel tomato next to cat & typewriter bottom-left
  c.outlinedRect(6, 31, 10, 9, C.TOMATO, C.O);
  c.rect(8, 30, 6, 2, C.TOMATO_LEAF);
  c.px(10, 29, C.TOMATO_LEAF);
  c.rect(8, 33, 2, 2, C.TOMATO_HI);
  c.rect(7, 37, 8, 2, C.TOMATO_DARK);

  return c;
}

function writeAppIconSet(canvas, outDir, trayCanvas = null) {
  fs.mkdirSync(outDir, { recursive: true });
  const icoSizes = [16, 24, 32, 48, 64, 128, 256];
  const frames = icoSizes.map((size) => {
    const rgba = size < canvas.width ? canvas.scaleDownBox(size) : canvas.scaleNearest(size);
    return { size, png: encodePng(size, size, rgba) };
  });
  fs.writeFileSync(path.join(outDir, 'icon.ico'), encodeIco(frames));

  const mainPng = frames[frames.length - 1].png;
  fs.writeFileSync(path.join(outDir, 'icon.png'), mainPng);

  if (trayCanvas) {
    const trayRgba = trayCanvas.scaleNearest(32);
    fs.writeFileSync(path.join(outDir, 'tray.png'), encodePng(32, 32, trayRgba));
  }
}

function main() {
  const rootDir = path.resolve(__dirname, '..');
  writeAppIconSet(buildGatoIcon48(), path.join(rootDir, 'apps', 'gato', 'assets'), buildGatoTray32());
  writeAppIconSet(
    buildTypewriterIcon48(),
    path.join(rootDir, 'apps', 'typewriter', 'assets'),
    buildTypewriterTray32()
  );
  writeAppIconSet(buildSuiteIcon48(), path.join(rootDir, 'build'));
  console.log('Generated Gatodoro, Typewriter, and Suite pixel-art icons.');
}

main();
