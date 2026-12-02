import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { buildMannequinPrimitives } from '../public/mannequin_render.js';

class Canvas {
  constructor(w, h, bg = [248, 247, 243, 255]) {
    this.w = w;
    this.h = h;
    this.buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      this.buf[o] = bg[0];
      this.buf[o + 1] = bg[1];
      this.buf[o + 2] = bg[2];
      this.buf[o + 3] = bg[3];
    }
  }

  blend(x, y, r, g, b, a = 1) {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= this.w || iy < 0 || iy >= this.h || a <= 0) return;
    const o = (iy * this.w + ix) * 4;
    const sa = Math.min(1, Math.max(0, a));
    const da = 1 - sa;
    this.buf[o] = Math.round(r * sa + this.buf[o] * da);
    this.buf[o + 1] = Math.round(g * sa + this.buf[o + 1] * da);
    this.buf[o + 2] = Math.round(b * sa + this.buf[o + 2] * da);
    this.buf[o + 3] = 255;
  }

  fillCircle(cx, cy, rad, color) {
    const [r, g, b, a = 1] = color;
    const x0 = Math.max(0, Math.floor(cx - rad - 1));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rad + 1));
    const y0 = Math.max(0, Math.floor(cy - rad - 1));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + rad + 1));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.hypot(x - cx, y - cy) - rad;
        if (d < 1) this.blend(x, y, r, g, b, a * Math.max(0, Math.min(1, 1 - d)));
      }
    }
  }

  strokeCircle(cx, cy, rad, width, color) {
    const [r, g, b, a = 1] = color;
    const half = width / 2;
    const x0 = Math.max(0, Math.floor(cx - rad - half - 2));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rad + half + 2));
    const y0 = Math.max(0, Math.floor(cy - rad - half - 2));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + rad + half + 2));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d = Math.abs(Math.hypot(x - cx, y - cy) - rad) - half;
        if (d < 1) this.blend(x, y, r, g, b, a * Math.max(0, Math.min(1, 1 - d)));
      }
    }
  }

  capsule(x1, y1, x2, y2, r1, r2, color) {
    const [r, g, b, a = 1] = color;
    const maxR = Math.max(r1, r2) + 2;
    const minX = Math.max(0, Math.floor(Math.min(x1, x2) - maxR));
    const maxX = Math.min(this.w - 1, Math.ceil(Math.max(x1, x2) + maxR));
    const minY = Math.max(0, Math.floor(Math.min(y1, y2) - maxR));
    const maxY = Math.min(this.h - 1, Math.ceil(Math.max(y1, y2) + maxR));
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy || 1;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        let t = ((x - x1) * dx + (y - y1) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const px = x1 + t * dx;
        const py = y1 + t * dy;
        const rad = r1 + (r2 - r1) * t;
        const d = Math.hypot(x - px, y - py) - rad;
        if (d < 1) this.blend(x, y, r, g, b, a * Math.max(0, Math.min(1, 1 - d)));
      }
    }
  }

  line(x1, y1, x2, y2, width, color) {
    this.capsule(x1, y1, x2, y2, width / 2, width / 2, color);
  }

  fillPoly(pts, color) {
    const [r, g, b, a = 1] = color;
    let minY = this.h - 1;
    let maxY = 0;
    for (const [, y] of pts) {
      if (y < minY) minY = Math.floor(y);
      if (y > maxY) maxY = Math.ceil(y);
    }
    minY = Math.max(0, minY);
    maxY = Math.min(this.h - 1, maxY);
    for (let y = minY; y <= maxY; y++) {
      const xs = [];
      for (let i = 0; i < pts.length; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
          xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
      xs.sort((u, v) => u - v);
      for (let k = 0; k < xs.length; k += 2) {
        const xStart = Math.max(0, Math.ceil(xs[k]));
        const xEnd = Math.min(this.w - 1, Math.floor(xs[k + 1] ?? xs[k]));
        for (let x = xStart; x <= xEnd; x++) this.blend(x, y, r, g, b, a);
      }
    }
  }

  strokePoly(pts, width, color) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      this.line(a[0], a[1], b[0], b[1], width, color);
    }
  }

  polyline(pts, width, color) {
    for (let i = 0; i < pts.length - 1; i++) {
      this.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], width, color);
    }
  }

  fillEllipse(cx, cy, rx, ry, rot = 0, color) {
    const [r, g, b, a = 1] = color;
    const rad = Math.max(rx, ry) + 2;
    const x0 = Math.max(0, Math.floor(cx - rad));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rad));
    const y0 = Math.max(0, Math.floor(cy - rad));
    const y1 = Math.min(this.h - 1, Math.ceil(cy + rad));
    const c = Math.cos(-rot);
    const s = Math.sin(-rot);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const tx = (dx * c - dy * s) / (rx || 1);
        const ty = (dx * s + dy * c) / (ry || 1);
        const d = (Math.hypot(tx, ty) - 1) * Math.min(rx, ry);
        if (d < 1) this.blend(x, y, r, g, b, a * Math.max(0, Math.min(1, 1 - d)));
      }
    }
  }

  strokeEllipse(cx, cy, rx, ry, rot = 0, width = 2, color) {
    const steps = 28;
    const pts = [];
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    for (let i = 0; i < steps; i++) {
      const th = (i / steps) * Math.PI * 2;
      const lx = Math.cos(th) * rx;
      const ly = Math.sin(th) * ry;
      pts.push([cx + lx * c - ly * s, cy + lx * s + ly * c]);
    }
    this.strokePoly(pts, width, color);
  }

  drawGrid() {
    const grid = [190, 205, 222, 0.45];
    for (let i = 1; i <= 2; i++) {
      this.line((this.w * i) / 3, 0, (this.w * i) / 3, this.h, 1.5, grid);
      this.line(0, (this.h * i) / 3, this.w, (this.h * i) / 3, 1.5, grid);
    }
  }

  toPNG() {
    const stride = this.w * 4 + 1;
    const raw = Buffer.alloc(stride * this.h);
    for (let y = 0; y < this.h; y++) {
      raw[y * stride] = 0;
      this.buf.copy(raw, y * stride + 1, y * this.w * 4, (y + 1) * this.w * 4);
    }
    const idat = zlib.deflateSync(raw, { level: 6 });
    const crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
    const crc32 = (buf) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const t = Buffer.from(type, 'ascii');
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
      return Buffer.concat([len, t, data, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.w, 0);
    ihdr.writeUInt32BE(this.h, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    return Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk('IHDR', ihdr),
      chunk('IDAT', idat),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  }
}

export const POSE_PRESETS = {
  meditate: {
    id: 'meditate',
    name: '가부좌 명상 (와이드 정적)',
    aspect: '3:4',
    cameraTag: 'WS · 평면 관조',
    horizonY: 560,
    speedLines: false,
    fistScale: 1,
    headScale: 0.6,
    gazeDx: 1,
    headYaw: 72,
    headPitch: -5,
    torsoYaw: 35,
    mouthOpen: 0,
    joints: {
      head: [370, 515],
      lShoulder: [315, 585],
      rShoulder: [418, 588],
      lElbow: [295, 675],
      rElbow: [432, 675],
      lHand: [358, 705],
      rHand: [374, 705],
      hip: [365, 690],
      lKnee: [285, 755],
      rKnee: [445, 755],
      lFoot: [355, 770],
      rFoot: [375, 770],
    },
  },
  turn_beads: {
    id: 'turn_beads',
    name: '로우 앵글 시선 전환 + 전경 손',
    aspect: '3:4',
    cameraTag: '20mm 로우 앵글',
    horizonY: 540,
    speedLines: false,
    fistScale: 1.5,
    headScale: 1.45,
    gazeDx: -0.6,
    headYaw: -42,
    headPitch: 12,
    torsoYaw: -20,
    mouthOpen: 0,
    joints: {
      head: [365, 265],
      lShoulder: [200, 435],
      rShoulder: [585, 465],
      lElbow: [130, 695],
      rElbow: [650, 690],
      lHand: [255, 850],
      rHand: [445, 645],
      hip: [385, 765],
      lKnee: [230, 860],
      rKnee: [540, 875],
      lFoot: [360, 910],
      rFoot: [425, 920],
    },
  },
  fisheye_punch: {
    id: 'fisheye_punch',
    name: '14mm 광각 거대 주먹 + 포효',
    aspect: '3:4',
    cameraTag: '14mm 어안 과장',
    horizonY: 640,
    speedLines: true,
    fistScale: 3.4,
    headScale: 1.65,
    gazeDx: 0.15,
    headYaw: 12,
    headPitch: 8,
    torsoYaw: -15,
    mouthOpen: 1,
    joints: {
      head: [280, 230],
      lShoulder: [130, 440],
      rShoulder: [495, 405],
      lElbow: [55, 645],
      rElbow: [565, 515],
      lHand: [35, 740],
      rHand: [490, 685],
      hip: [295, 780],
      lKnee: [200, 900],
      rKnee: [410, 900],
      lFoot: [175, 965],
      rFoot: [430, 965],
    },
  },
  portal_overlook: {
    id: 'portal_overlook',
    name: '파괴된 암벽 너머 조망 (전신)',
    aspect: '3:4',
    cameraTag: '영웅 전신 조망',
    horizonY: 620,
    speedLines: false,
    fistScale: 0.9,
    headScale: 0.72,
    gazeDx: 0.95,
    headYaw: 105,
    headPitch: 5,
    torsoYaw: 145,
    mouthOpen: 0.2,
    joints: {
      head: [278, 468],
      lShoulder: [210, 555],
      rShoulder: [342, 560],
      lElbow: [165, 655],
      rElbow: [388, 675],
      lHand: [220, 705],
      rHand: [412, 775],
      hip: [270, 708],
      lKnee: [225, 810],
      rKnee: [330, 812],
      lFoot: [215, 905],
      rFoot: [355, 905],
    },
  },
  slit_glare: {
    id: 'slit_glare',
    name: '가로 슬릿 눈빛 클로즈업',
    aspect: '16:9',
    cameraTag: '와이드 슬릿 ECU',
    horizonY: 480,
    speedLines: true,
    fistScale: 0.8,
    headScale: 2.3,
    gazeDx: -0.25,
    mouthOpen: 0,
    joints: {
      head: [400, 495],
      lShoulder: [150, 760],
      rShoulder: [650, 760],
      lElbow: [95, 920],
      rElbow: [705, 920],
      lHand: [120, 980],
      rHand: [680, 980],
      hip: [400, 960],
      lKnee: [240, 990],
      rKnee: [560, 990],
      lFoot: [240, 995],
      rFoot: [560, 995],
    },
  },
  weapon_draw: {
    id: 'weapon_draw',
    name: '대각 발검·돌진 구도',
    aspect: '3:4',
    cameraTag: '사선 다이나믹',
    horizonY: 590,
    speedLines: true,
    fistScale: 1.8,
    headScale: 1.15,
    gazeDx: 0.7,
    mouthOpen: 0.4,
    joints: {
      head: [450, 290],
      lShoulder: [330, 415],
      rShoulder: [535, 435],
      lElbow: [215, 535],
      rElbow: [645, 550],
      lHand: [140, 450],
      rHand: [590, 690],
      hip: [410, 675],
      lKnee: [275, 815],
      rKnee: [555, 810],
      lFoot: [200, 935],
      rFoot: [635, 935],
    },
  },
};

export function renderPosePNG(poseSpec, outPath) {
  const w = 800;
  const h = 1000;
  const c = new Canvas(w, h);
  c.drawGrid();

  const prims = buildMannequinPrimitives(poseSpec, 1);
  for (const p of prims) {
    if (p.type === 'line') c.line(p.x1, p.y1, p.x2, p.y2, p.width, p.color);
    else if (p.type === 'polyline') c.polyline(p.pts, p.width, p.color);
    else if (p.type === 'poly') {
      if (p.fill) c.fillPoly(p.pts, p.fill);
      if (p.stroke) c.strokePoly(p.pts, p.strokeWidth || 2, p.stroke);
    } else if (p.type === 'circle') c.fillCircle(p.cx, p.cy, p.r, p.color);
    else if (p.type === 'strokeCircle') c.strokeCircle(p.cx, p.cy, p.r, p.width, p.color);
    else if (p.type === 'ellipse') {
      if (p.fill) c.fillEllipse(p.cx, p.cy, p.rx, p.ry, p.rot || 0, p.fill);
      if (p.stroke) c.strokeEllipse(p.cx, p.cy, p.rx, p.ry, p.rot || 0, p.strokeWidth || 2, p.stroke);
    } else if (p.type === 'capsule') c.capsule(p.x1, p.y1, p.x2, p.y2, p.r1, p.r2, p.color);
  }

  const png = c.toPNG();
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, png);
  }
  return png;
}
