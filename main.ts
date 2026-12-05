// Draw the Cutest Puppy — drawn entirely with code.
// A tiny golden puppy peeking out of a pastel teacup, steam curling
// into a little heart above it. Pure TypeScript, zero dependencies:
// a small software rasterizer plus a hand-rolled PNG encoder.
// Run:  node main.ts        (Node >= 22)
// Writes /output/entry.png and validates its own output loudly.

import { mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { deflateSync, inflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
const OUT = "/output/entry.png";

// ------------------------------------------------------------------
// Colour helpers
// ------------------------------------------------------------------
type RGBA = [number, number, number, number]; // r,g,b,a (0-255)

function rgba(r: number, g: number, b: number, a = 255): RGBA {
  return [r, g, b, a];
}

function hex(h: string, a = 255): RGBA {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}

function mix(c1: RGBA, c2: RGBA, t: number): RGBA {
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * t),
    Math.round(c1[1] + (c2[1] - c1[1]) * t),
    Math.round(c1[2] + (c2[2] - c1[2]) * t),
    Math.round(c1[3] + (c2[3] - c1[3]) * t),
  ];
}

// ------------------------------------------------------------------
// Canvas: an RGBA buffer with a tiny 2D drawing API.
// ------------------------------------------------------------------
class Canvas {
  readonly w: number;
  readonly h: number;
  readonly data: Uint8Array;

  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }

  // Source-over blend of one pixel.
  put(x: number, y: number, c: RGBA): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const o = (iy * this.w + ix) * 4;
    const sa = c[3] / 255;
    if (sa >= 1) {
      this.data[o] = c[0];
      this.data[o + 1] = c[1];
      this.data[o + 2] = c[2];
      this.data[o + 3] = 255;
      return;
    }
    if (sa <= 0) return;
    const da = this.data[o + 3] / 255;
    const out = sa + da * (1 - sa);
    if (out <= 0) return;
    this.data[o] = Math.round((c[0] * sa + this.data[o] * da * (1 - sa)) / out);
    this.data[o + 1] = Math.round((c[1] * sa + this.data[o + 1] * da * (1 - sa)) / out);
    this.data[o + 2] = Math.round((c[2] * sa + this.data[o + 2] * da * (1 - sa)) / out);
    this.data[o + 3] = Math.round(out * 255);
  }

  // Horizontal span fill (the workhorse for shapes).
  span(y: number, x0: number, x1: number, c: RGBA): void {
    const iy = Math.round(y);
    if (iy < 0 || iy >= this.h) return;
    const a = Math.max(0, Math.floor(x0));
    const b = Math.min(this.w - 1, Math.ceil(x1));
    for (let x = a; x <= b; x++) this.put(x, iy, c);
  }

  rect(x: number, y: number, w: number, h: number, c: RGBA): void {
    for (let iy = Math.round(y); iy < Math.round(y + h); iy++) {
      this.span(iy, x, x + w - 1, c);
    }
  }

  // Filled ellipse via scanlines.
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGBA): void {
    for (let iy = Math.floor(cy - ry); iy <= Math.ceil(cy + ry); iy++) {
      const dy = (iy - cy) / ry;
      if (Math.abs(dy) > 1) continue;
      const dx = rx * Math.sqrt(1 - dy * dy);
      this.span(iy, cx - dx, cx + dx, c);
    }
  }

  circle(cx: number, cy: number, r: number, c: RGBA): void {
    this.ellipse(cx, cy, r, r, c);
  }

  // Soft radial glow: many concentric ellipses fading out.
  glow(cx: number, cy: number, rx: number, ry: number, c: RGBA, steps = 26): void {
    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const col: RGBA = [c[0], c[1], c[2], Math.round(c[3] * (1 - t) * 0.55)];
      this.ellipse(cx, cy, rx * t, ry * t, col);
    }
  }

  // Even-odd scanline fill of a polygon (points as [x, y]).
  fillPath(pts: [number, number][], c: RGBA): void {
    if (pts.length < 3) return;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of pts) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const ys = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        if ((y1 <= ys && y2 > ys) || (y2 <= ys && y1 > ys)) {
          xs.push(x1 + ((ys - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        this.span(y, xs[k], xs[k + 1], c);
      }
    }
  }

  // Stroke a polyline by stamping circles along it.
  stroke(pts: [number, number][], width: number, c: RGBA): void {
    const r = width / 2;
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      const len = Math.hypot(x2 - x1, y2 - y1);
      const steps = Math.max(1, Math.ceil(len / (r * 0.6)));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        this.circle(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, r, c);
      }
    }
  }

  // Flatten a cubic bezier into points.
  bezier(
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    p3: [number, number],
    steps = 22,
  ): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      out.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ]);
    }
    return out;
  }

  // A smooth closed blob from a list of anchor points (catmull-rom -> bezier).
  blob(anchors: [number, number][]): [number, number][] {
    const pts: [number, number][] = [];
    const n = anchors.length;
    for (let i = 0; i < n; i++) {
      const p0 = anchors[(i - 1 + n) % n];
      const p1 = anchors[i];
      const p2 = anchors[(i + 1) % n];
      const p3 = anchors[(i + 2) % n];
      const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      pts.push(...this.bezier(p1, c1, c2, p2, 14));
    }
    return pts;
  }

  // Heart shape centred at (cx, cy) with size s.
  heart(cx: number, cy: number, s: number, c: RGBA): void {
    const top: [number, number][] = [
      [cx, cy + s * 0.95],
      [cx - s * 1.05, cy - s * 0.1],
      [cx - s * 0.62, cy - s * 0.85],
      [cx, cy - s * 0.28],
      [cx + s * 0.62, cy - s * 0.85],
      [cx + s * 1.05, cy - s * 0.1],
    ];
    this.fillPath(this.blob(top), c);
  }

  // Vertical gradient background, drawn as 1px bands.
  vgrad(top: RGBA, bottom: RGBA): void {
    for (let y = 0; y < this.h; y++) {
      this.span(y, 0, this.w - 1, mix(top, bottom, y / (this.h - 1)));
    }
  }
}

// ------------------------------------------------------------------
// PNG encoder (stdlib only): signature + IHDR + IDAT (zlib) + IEND.
// ------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}

function encodePNG(cv: Canvas): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cv.w, 0);
  ihdr.writeUInt32BE(cv.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type 6 = RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Filter 0 (none) per scanline; RGBA rows.
  const raw = Buffer.alloc(cv.h * (1 + cv.w * 4));
  for (let y = 0; y < cv.h; y++) {
    raw[y * (1 + cv.w * 4)] = 0;
    raw.set(cv.data.subarray(y * cv.w * 4, (y + 1) * cv.w * 4), y * (1 + cv.w * 4) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------
// The drawing — a tiny golden puppy in a pastel teacup.
// ------------------------------------------------------------------
const C = {
  bgTop: hex("#FFF6E8"),
  bgBottom: hex("#FFDDBE"),
  bokeh: hex("#FFFFFF"),
  cup: hex("#A9DCC9"),
  cupDark: hex("#8CC9B2"),
  cupLight: hex("#C4EBDD"),
  tea: hex("#E9B96A"),
  saucer: hex("#96D3BC"),
  fur: hex("#F2C184"),
  furLight: hex("#FBE0B4"),
  furDark: hex("#D9984B"),
  earInner: hex("#E8AC68"),
  eye: hex("#33241A"),
  eyeBrown: hex("#5B3A24"),
  nose: hex("#E87A8C"),
  blush: hex("#F6A8A0"),
  tongue: hex("#F28BA0"),
  steam: hex("#FFFFFF"),
  heart: hex("#FF9FB0"),
  shadow: hex("#B07B4F"),
};

function draw(): Canvas {
  const cv = new Canvas(W, H);

  // ---- warm background -------------------------------------------------
  cv.vgrad(C.bgTop, C.bgBottom);

  // Soft bokeh dots, deterministic positions.
  const bokehDots: [number, number, number, number][] = [
    [120, 150, 46, 46], [880, 120, 58, 40], [950, 330, 34, 52], [80, 420, 30, 40],
    [150, 700, 40, 36], [905, 640, 44, 44], [240, 90, 26, 60], [760, 90, 30, 50],
    [60, 880, 52, 34], [960, 880, 40, 38], [330, 950, 30, 42], [700, 960, 36, 40],
  ];
  for (const [x, y, r, a] of bokehDots) {
    cv.glow(x, y, r, r, [255, 255, 255, a], 18);
  }
  // Tiny sparkle dots.
  const sparkles: [number, number][] = [
    [200, 260], [830, 250], [150, 520], [880, 480], [280, 820], [760, 830],
  ];
  for (const [x, y] of sparkles) {
    cv.circle(x, y, 5, hex("#FFFFFF", 200));
    cv.circle(x, y, 2, hex("#FFFFFF", 230));
  }

  // ---- ground shadow ---------------------------------------------------
  cv.ellipse(512, 902, 330, 34, hex("#B07B4F", 60));
  cv.ellipse(512, 898, 280, 26, hex("#B07B4F", 50));

  // ---- saucer ----------------------------------------------------------
  cv.ellipse(512, 856, 305, 52, C.saucer);
  cv.ellipse(512, 850, 305, 50, C.cupLight);
  cv.ellipse(512, 848, 265, 40, C.cup);

  // ---- cup body (tapered, rounded) -------------------------------------
  const cupBody = cv.blob([
    [246, 596], [300, 830], [360, 862], [664, 862], [724, 830], [778, 596],
  ]);
  cv.fillPath(cupBody, C.cup);
  // Cup shading: darker on the left, light band near the top.
  const cupShade = cv.blob([
    [246, 596], [300, 830], [352, 858], [470, 858], [420, 596],
  ]);
  cv.fillPath(cupShade, hex("#8CC9B2", 70));
  cv.ellipse(512, 610, 262, 26, C.cupLight);

  // Cup handle (right side): a stroked arc.
  const handlePts: [number, number][] = [];
  for (let a = -72; a <= 72; a += 4) {
    const rad = (a * Math.PI) / 180;
    handlePts.push([800 + 78 * Math.cos(rad), 700 + 78 * Math.sin(rad)]);
  }
  cv.stroke(handlePts, 36, C.cup);
  cv.stroke(handlePts, 20, C.cupLight);

  // Cup rim + tea surface.
  cv.ellipse(512, 596, 266, 44, C.cupDark);
  cv.ellipse(512, 594, 252, 38, C.tea);
  cv.ellipse(512, 592, 252, 38, hex("#EFC078"));

  // ---- steam curls (drawn BEFORE the puppy, so the head occludes
  //      their lower half and they read as rising from behind it) --------
  const steam1 = cv.bezier([455, 560], [415, 430], [485, 330], [438, 190]);
  cv.stroke(steam1, 12, hex("#FFFFFF", 110));
  const steam2 = cv.bezier([570, 560], [612, 440], [548, 340], [592, 200]);
  cv.stroke(steam2, 12, hex("#FFFFFF", 110));
  // The heart the steam curls into, floating clear above the head.
  cv.heart(512, 148, 36, hex("#FF9FB0", 235));
  cv.heart(512, 148, 25, hex("#FFC2CD", 220));
  // Two small floating hearts.
  cv.heart(268, 210, 20, hex("#FFB3C0", 200));
  cv.heart(776, 236, 16, hex("#FFB3C0", 200));

  // ---- puppy ears (behind the head, flopping down) ----------------------
  // Left ear — wide and floppy, clearly visible beside the head.
  const earL = cv.blob([
    [352, 318], [288, 322], [240, 410], [248, 520], [306, 580], [366, 530],
    [392, 430], [392, 350],
  ]);
  cv.fillPath(earL, C.furDark);
  const earLIn = cv.blob([
    [350, 352], [308, 372], [292, 440], [300, 520], [336, 536], [358, 470],
    [370, 400],
  ]);
  cv.fillPath(earLIn, C.earInner);
  // Right ear.
  const earR = cv.blob([
    [672, 318], [736, 322], [784, 410], [776, 520], [718, 580], [658, 530],
    [632, 430], [632, 350],
  ]);
  cv.fillPath(earR, C.furDark);
  const earRIn = cv.blob([
    [674, 352], [716, 372], [732, 440], [724, 520], [688, 536], [666, 470],
    [654, 400],
  ]);
  cv.fillPath(earRIn, C.earInner);

  // ---- puppy head ------------------------------------------------------
  const head = cv.blob([
    [512, 236], [640, 252], [716, 330], [724, 440], [676, 540], [580, 580],
    [444, 580], [348, 540], [300, 440], [308, 330], [384, 252],
  ]);
  cv.fillPath(head, C.fur);
  // Lighter face patch.
  const face = cv.blob([
    [512, 300], [620, 330], [668, 420], [640, 520], [560, 566], [464, 566],
    [384, 520], [356, 420], [404, 330],
  ]);
  cv.fillPath(face, C.furLight);

  // Forehead tuft: three little spikes.
  const tuft = cv.blob([
    [486, 252], [470, 208], [496, 236], [512, 196], [528, 236], [554, 208], [538, 252],
  ]);
  cv.fillPath(tuft, C.furDark);

  // ---- big glossy eyes -------------------------------------------------
  function eye(cx: number, cy: number): void {
    cv.circle(cx, cy, 54, C.eye); // dark base
    cv.circle(cx, cy, 46, C.eyeBrown);
    cv.circle(cx, cy, 40, C.eye);
    // Big white catchlight, upper-left.
    cv.circle(cx - 16, cy - 18, 15, hex("#FFFFFF", 245));
    cv.circle(cx + 14, cy + 16, 7, hex("#FFFFFF", 220));
    // Tiny sparkle.
    cv.circle(cx - 2, cy - 30, 4, hex("#FFFFFF", 200));
  }
  eye(428, 420);
  eye(596, 420);
  // Raised worried-cute brows.
  const browL = cv.bezier([392, 348], [410, 330], [440, 326], [462, 338]);
  cv.stroke(browL, 9, C.furDark);
  const browR = cv.bezier([562, 338], [584, 326], [614, 330], [632, 348]);
  cv.stroke(browR, 9, C.furDark);

  // ---- muzzle, nose, mouth ---------------------------------------------
  cv.ellipse(512, 516, 96, 58, C.furLight);
  // Nose: a soft rounded triangle.
  const nose = cv.blob([
    [512, 478], [542, 486], [548, 508], [512, 524], [476, 508], [482, 486],
  ]);
  cv.fillPath(nose, C.nose);
  cv.ellipse(498, 492, 10, 6, hex("#FFFFFF", 160)); // nose shine
  // Mouth: two little arcs meeting under the nose.
  const mouthL = cv.bezier([512, 524], [500, 542], [482, 548], [468, 540]);
  cv.stroke(mouthL, 7, C.eyeBrown);
  const mouthR = cv.bezier([512, 524], [524, 542], [542, 548], [556, 540]);
  cv.stroke(mouthR, 7, C.eyeBrown);
  // Tiny tongue peeking out — a little wider and rounder.
  const tongue = cv.blob([
    [498, 548], [526, 548], [532, 570], [526, 592], [498, 592], [492, 570],
  ]);
  cv.fillPath(tongue, C.tongue);
  cv.stroke([[512, 556], [512, 586]], 4, hex("#D96A84"));

  // ---- blush cheeks ----------------------------------------------------
  cv.ellipse(356, 512, 34, 20, hex("#F6A8A0", 150));
  cv.ellipse(668, 512, 34, 20, hex("#F6A8A0", 150));

  // ---- paws draped over the cup rim ------------------------------------
  function paw(cx: number, cy: number): void {
    // Soft contact shadow so the paw sits ON the rim, not floating.
    cv.ellipse(cx, cy + 26, 56, 12, hex("#B07B4F", 55));
    const p = cv.blob([
      [cx - 52, cy - 8], [cx - 46, cy - 34], [cx, cy - 42], [cx + 46, cy - 34],
      [cx + 52, cy - 8], [cx + 40, cy + 22], [cx, cy + 30], [cx - 40, cy + 22],
    ]);
    cv.fillPath(p, C.fur);
    // Toe lines.
    for (const dx of [-20, 0, 20]) {
      cv.stroke([[cx + dx, cy + 4], [cx + dx, cy + 22]], 6, C.furDark);
    }
  }
  paw(392, 606);
  paw(632, 606);

  // ---- butterfly resting on the rim (bigger wings, clearer antennae) ---
  const wingL = cv.blob([
    [742, 560], [704, 534], [696, 566], [718, 590], [744, 580],
  ]);
  cv.fillPath(wingL, hex("#C9A7EB", 235));
  const wingR = cv.blob([
    [748, 560], [786, 534], [794, 566], [772, 590], [746, 580],
  ]);
  cv.fillPath(wingR, hex("#E9A7D8", 235));
  cv.ellipse(745, 568, 5, 13, hex("#5B3A24"));
  cv.stroke([[743, 554], [732, 536]], 4, hex("#5B3A24"));
  cv.stroke([[747, 554], [758, 536]], 4, hex("#5B3A24"));

  return cv;
}

// ------------------------------------------------------------------
// Self-validation gate: the program must fail loudly if its output
// is not a whole, in-spec PNG.
// ------------------------------------------------------------------
function validate(path: string): void {
  const buf = readFileSync(path);
  const fail = (msg: string): never => {
    throw new Error(`VALIDATION FAILED: ${msg}`);
  };

  // 1. PNG signature.
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(sig)) fail("not a PNG file");
  // 2. IHDR dimensions.
  if (buf.length < 33 || buf.toString("ascii", 12, 16) !== "IHDR") {
    fail("missing IHDR chunk");
  }
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  if (w > 1024 || h > 1024) fail(`dimensions ${w}x${h} exceed 1024x1024`);
  if (w < 100 || h < 100) fail(`dimensions ${w}x${h} suspiciously small`);
  // 3. Size cap: at most 1 MiB.
  const size = statSync(path).size;
  if (size > 1_048_576) fail(`file size ${size} bytes exceeds 1 MiB`);
  if (size < 10_000) fail(`file size ${size} bytes suspiciously small`);
  // 4. Chunk walk: file must end with IEND, and IDAT payload must inflate
  //    to exactly one filter byte + w*4 bytes per row (a whole, intact PNG).
  let off = 8;
  let idat = Buffer.alloc(0);
  let sawIEND = false;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    if (off + 12 + len > buf.length) fail(`truncated ${type} chunk`);
    if (type === "IDAT") idat = Buffer.concat([idat, buf.subarray(off + 8, off + 8 + len)]);
    if (type === "IEND") {
      sawIEND = true;
      if (off + 12 + len !== buf.length) fail("trailing bytes after IEND");
      break;
    }
    off += 12 + len;
  }
  if (!sawIEND) fail("missing IEND chunk — file is truncated");
  if (idat.length === 0) fail("no IDAT pixel data");
  let raw: Buffer;
  try {
    raw = inflateSync(idat);
  } catch {
    fail("IDAT payload does not inflate — corrupt PNG data");
  }
  if (raw!.length !== h * (1 + w * 4)) {
    fail(`inflated pixel data ${raw!.length} bytes, expected ${h * (1 + w * 4)}`);
  }
  // 5. Not blank: sample the decoded pixels for colour variety.
  const colours = new Set<number>();
  const data = lastCanvas!.data;
  for (let i = 0; i < data.length; i += 4 * 997) {
    colours.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
  }
  if (colours.size < 12) fail(`only ${colours.size} distinct sampled colours — image looks blank`);
  // 6. The puppy must actually be in the picture: count pixels near the
  //    fur colour and near the dark eye colour; both must clear a floor.
  const near = (r: number, g: number, b: number, t: RGBA, tol: number): boolean =>
    Math.abs(r - t[0]) <= tol && Math.abs(g - t[1]) <= tol && Math.abs(b - t[2]) <= tol;
  let furPx = 0;
  let eyePx = 0;
  for (let i = 0; i < data.length; i += 16) {
    if (near(data[i], data[i + 1], data[i + 2], C.fur, 14)) furPx++;
    if (near(data[i], data[i + 1], data[i + 2], C.eye, 18)) eyePx++;
  }
  if (furPx < 2000) fail(`only ${furPx} sampled fur-colour pixels — puppy body missing`);
  if (eyePx < 200) fail(`only ${eyePx} sampled eye-colour pixels — puppy eyes missing`);
  console.log(
    `OK: ${path} — ${w}x${h} PNG, ${size} bytes, ${colours.size} sampled colours, ` +
      `fur ${furPx} px, eyes ${eyePx} px`,
  );
}

let lastCanvas: Canvas | null = null;

function main(): void {
  const cv = draw();
  lastCanvas = cv;
  mkdirSync("/output", { recursive: true });
  const png = encodePNG(cv);
  writeFileSync(OUT, png);
  validate(OUT);
  console.log("entry.png written and validated.");
}

main();
