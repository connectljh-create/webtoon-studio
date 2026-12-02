// Shared 3D Volumetric Anatomical Mannequin Renderer
// Emits ordered 2D geometric primitives consumed identically by both
// Browser CanvasRenderingContext2D (app.js) and Server PNG Rasterizer (pose_render.mjs).

function clamp(v, min, max, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function getEffectiveHeadAngles(poseSpec = {}) {
  const headYaw =
    poseSpec.headYaw != null
      ? clamp(poseSpec.headYaw, -180, 180, 0)
      : Math.round(clamp(poseSpec.gazeDx, -1, 1, 0) * 65);
  const headPitch = clamp(poseSpec.headPitch, -45, 45, 0);
  const torsoYaw = clamp(poseSpec.torsoYaw, -180, 180, 0);
  return { headYaw, headPitch, torsoYaw };
}

export function computePoseSummary(poseSpec = {}) {
  const { headYaw, headPitch, torsoYaw } = getEffectiveHeadAngles(poseSpec);
  const dirLabel = (deg) => {
    const a = Math.abs(deg);
    if (a <= 15) return '정면';
    if (a >= 120) return deg < 0 ? '좌측 뒷면(뒤통수)' : '우측 뒷면(뒤통수)';
    if (a >= 75) return deg < 0 ? '완전 좌측면' : '완전 우측면';
    return deg < 0 ? `좌측 ${Math.round(a)}°` : `우측 ${Math.round(a)}°`;
  };
  const pitchTxt = headPitch > 10 ? ' · 위 올려다봄' : headPitch < -10 ? ' · 아래 내려다봄' : '';
  const torsoTxt = Math.abs(torsoYaw) > 95 ? '뒷모습(등/견갑골)' : Math.abs(torsoYaw) > 35 ? (torsoYaw < 0 ? '좌측면 몸통' : '우측면 몸통') : '앞모습(가슴/쇄골)';
  return {
    headText: `${dirLabel(headYaw)}${pitchTxt}`,
    torsoText: torsoTxt,
    headYaw,
    headPitch,
    torsoYaw,
  };
}

function perpUnit(x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  return [-dy / len, dx / len];
}

function addTaperedLimb(prims, x1, y1, x2, y2, r1, r2, fill, outline, highlight) {
  // Dark ink contour first (capsule slightly wider), then wood/mannequin fill, then subtle highlight core
  prims.push({ type: 'capsule', x1, y1, x2, y2, r1: r1 + 2.5, r2: r2 + 2.5, color: outline });
  prims.push({ type: 'capsule', x1, y1, x2, y2, r1, r2, color: fill });
  const [nx, ny] = perpUnit(x1, y1, x2, y2);
  const shift = Math.min(r1, r2) * 0.25;
  prims.push({
    type: 'capsule',
    x1: x1 + nx * shift,
    y1: y1 + ny * shift,
    x2: x2 + nx * shift,
    y2: y2 + ny * shift,
    r1: r1 * 0.42,
    r2: r2 * 0.42,
    color: highlight,
  });
}

function addSphereJoint(prims, x, y, r, fill, outline) {
  prims.push({ type: 'circle', cx: x, cy: y, r: r + 2, color: outline });
  prims.push({ type: 'circle', cx: x, cy: y, r, color: fill });
  prims.push({ type: 'circle', cx: x - r * 0.28, cy: y - r * 0.28, r: r * 0.34, color: [255, 255, 255, 0.55] });
}

export const DEFAULT_LAYER_ORDER = ['lLeg', 'rLeg', 'torso', 'head', 'lArm', 'rArm'];

export const LAYER_LABELS = {
  lLeg: '왼다리·발 (L)',
  rLeg: '오른다리·발 (R)',
  torso: '몸통·골반',
  head: '머리·목',
  lArm: '왼팔·왼손 (L)',
  rArm: '오른팔·오른주먹 (R)',
};

export function normalizeLayerOrder(order) {
  const seen = new Set();
  const out = [];
  if (Array.isArray(order)) {
    for (const k of order) {
      if (DEFAULT_LAYER_ORDER.includes(k) && !seen.has(k)) {
        seen.add(k);
        out.push(k);
      }
    }
  }
  for (const k of DEFAULT_LAYER_ORDER) {
    if (!seen.has(k)) out.push(k);
  }
  return out;
}

export function buildMannequinPrimitives(poseSpec, scale = 1) {
  const bgPrims = [];
  const buckets = {
    lLeg: [],
    rLeg: [],
    torso: [],
    head: [],
    lArm: [],
    rArm: [],
  };
  const s = scale;
  const jRaw = poseSpec?.joints || {};
  const J = {};
  for (const k of Object.keys(jRaw)) {
    J[k] = [jRaw[k][0] * s, jRaw[k][1] * s];
  }

  const { headYaw, headPitch, torsoYaw } = getEffectiveHeadAngles(poseSpec);
  const headScale = clamp(poseSpec?.headScale, 0.4, 2.8, 1);
  const fistScale = clamp(poseSpec?.fistScale, 0.5, 4.5, 1);
  const mouthOpen = clamp(poseSpec?.mouthOpen, 0, 1, 0);

  // Palette (Left = Teal/Blue, Right = Coral/Orange, Torso = Warm Wooden Ivory/Slate)
  const INK = [32, 40, 56, 0.94];
  const WOOD_BASE = [232, 222, 206, 0.96];
  const WOOD_SHADE = [196, 182, 162, 0.96];
  const LEFT_FILL = [64, 148, 198, 0.9];
  const LEFT_HIGHLIGHT = [152, 214, 245, 0.55];
  const LEFT_JOINT = [38, 126, 184, 0.98];
  const RIGHT_FILL = [228, 114, 72, 0.9];
  const RIGHT_HIGHLIGHT = [252, 188, 152, 0.55];
  const RIGHT_JOINT = [212, 82, 48, 0.98];
  const FRONT_ACCENT = [204, 64, 48, 0.92];
  const BACK_ACCENT = [62, 82, 128, 0.9];

  // Horizon & optional speed lines (always background)
  const horizonY = Number(poseSpec?.horizonY ?? 580) * s;
  bgPrims.push({ type: 'line', x1: 0, y1: horizonY, x2: 800 * s, y2: horizonY, width: Math.max(1, 2 * s), color: [160, 175, 195, 0.65] });

  if (poseSpec?.speedLines && J.rHand) {
    const [fx, fy] = J.rHand;
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      bgPrims.push({
        type: 'line',
        x1: fx + Math.cos(ang) * 140 * s,
        y1: fy + Math.sin(ang) * 140 * s,
        x2: fx + Math.cos(ang) * 850 * s,
        y2: fy + Math.sin(ang) * 850 * s,
        width: Math.max(1, 2 * s),
        color: [212, 82, 52, 0.42],
      });
    }
  }

  const [lsx, lsy] = J.lShoulder || [320 * s, 400 * s];
  const [rsx, rsy] = J.rShoulder || [480 * s, 400 * s];
  const [hx, hy] = J.hip || [400 * s, 680 * s];
  const [headX, headY] = J.head || [400 * s, 260 * s];

  const shoulderSpan = Math.hypot(rsx - lsx, rsy - lsy) || 120 * s;
  const midSx = (lsx + rsx) / 2;
  const midSy = (lsy + rsy) / 2;
  const torsoVecLen = Math.hypot(hx - midSx, hy - midSy) || 180 * s;
  const headR = Math.max(26, 56 * headScale) * s;

  // Hip socket left/right offsets aligned along shoulder axis
  const sxUnitX = (rsx - lsx) / shoulderSpan;
  const sxUnitY = (rsy - lsy) / shoulderSpan;
  const hipHalf = Math.max(36 * s, shoulderSpan * 0.34);
  const lHipX = hx - sxUnitX * hipHalf * 0.68;
  const lHipY = hy - sxUnitY * hipHalf * 0.68;
  const rHipX = hx + sxUnitX * hipHalf * 0.68;
  const rHipY = hy + sxUnitY * hipHalf * 0.68;

  const legR = Math.max(16 * s, 28 * headScale * 0.68 * s);
  const armR = Math.max(13 * s, 24 * headScale * 0.72 * s);
  const fistR = Math.max(16 * s, 46 * fistScale * s);

  const torsoRad = (torsoYaw * Math.PI) / 180;
  const isTorsoBack = Math.abs(torsoYaw) > 95;
  const torsoTwistX = Math.sin(torsoRad); // +right facing, -left facing

  // 1. TORSO & PELVIS BUCKET (Pelvis + Spine + Ribcage + Front/Back Markings)
  const waistX = midSx + (hx - midSx) * 0.66;
  const waistY = midSy + (hy - midSy) * 0.66;
  const waistHalf = Math.max(26 * s, shoulderSpan * 0.25);
  const pelvisPts = [
    [waistX - sxUnitX * waistHalf, waistY - sxUnitY * waistHalf],
    [waistX + sxUnitX * waistHalf, waistY + sxUnitY * waistHalf],
    [hx + sxUnitX * hipHalf, hy + sxUnitY * hipHalf],
    [hx - sxUnitX * hipHalf * 0.35 + (hx - midSx) * 0.14, hy + sxUnitY * hipHalf * 0.1 + (hy - midSy) * 0.14],
    [hx - sxUnitX * hipHalf, hy - sxUnitY * hipHalf],
  ];
  buckets.torso.push({ type: 'poly', pts: pelvisPts, fill: WOOD_SHADE, stroke: INK, strokeWidth: Math.max(2, 3.5 * s) });

  const ribH = torsoVecLen * 0.64;
  const chestWTop = shoulderSpan * 0.52;
  const chestMidX = midSx + (hx - midSx) * 0.34;
  const chestMidY = midSy + (hy - midSy) * 0.34;
  const sternumShiftX = sxUnitX * chestWTop * 0.42 * torsoTwistX;

  addTaperedLimb(buckets.torso, chestMidX, chestMidY, hx, hy, waistHalf * 0.85, waistHalf * 0.78, WOOD_SHADE, INK, WOOD_BASE);

  const ribPts = [
    [lsx, lsy - 6 * s],
    [midSx, midSy - 10 * s],
    [rsx, rsy - 6 * s],
    [waistX + sxUnitX * waistHalf * 1.08, waistY + sxUnitY * waistHalf * 1.08],
    [waistX - sxUnitX * waistHalf * 1.08, waistY - sxUnitY * waistHalf * 1.08],
  ];
  buckets.torso.push({ type: 'poly', pts: ribPts, fill: isTorsoBack ? WOOD_SHADE : WOOD_BASE, stroke: INK, strokeWidth: Math.max(2.5, 4 * s) });

  const centerTopX = midSx + sternumShiftX * 0.55;
  const centerTopY = midSy;
  const centerBotX = waistX + sternumShiftX * 0.4;
  const centerBotY = waistY;

  if (!isTorsoBack) {
    buckets.torso.push({ type: 'line', x1: lsx, y1: lsy + 2 * s, x2: centerTopX, y2: centerTopY + 14 * s, width: Math.max(2, 3 * s), color: LEFT_JOINT });
    buckets.torso.push({ type: 'line', x1: rsx, y1: rsy + 2 * s, x2: centerTopX, y2: centerTopY + 14 * s, width: Math.max(2, 3 * s), color: RIGHT_JOINT });
    buckets.torso.push({ type: 'line', x1: centerTopX, y1: centerTopY + 10 * s, x2: centerBotX, y2: centerBotY, width: Math.max(2, 3.2 * s), color: FRONT_ACCENT });
    const pecY = centerTopY + ribH * 0.5;
    buckets.torso.push({
      type: 'line',
      x1: lsx + (centerBotX - lsx) * 0.28,
      y1: pecY,
      x2: rsx + (centerBotX - rsx) * 0.28,
      y2: pecY,
      width: Math.max(1.8, 2.5 * s),
      color: [110, 96, 80, 0.72],
    });
  } else {
    buckets.torso.push({ type: 'line', x1: centerTopX, y1: centerTopY, x2: hx, y2: hy, width: Math.max(2.5, 4 * s), color: BACK_ACCENT });
    const scapY = centerTopY + ribH * 0.58;
    buckets.torso.push({ type: 'line', x1: lsx + (centerTopX - lsx) * 0.25, y1: lsy + 14 * s, x2: centerTopX - shoulderSpan * 0.14, y2: scapY, width: Math.max(2, 3 * s), color: BACK_ACCENT });
    buckets.torso.push({ type: 'line', x1: rsx + (centerTopX - rsx) * 0.25, y1: rsy + 14 * s, x2: centerTopX + shoulderSpan * 0.14, y2: scapY, width: Math.max(2, 3 * s), color: BACK_ACCENT });
  }

  // 2. LEGS BUCKETS (Left & Right separately)
  const drawLeg = (out, hipX, hipY, knee, foot, fill, high, jointCol) => {
    if (!knee || !foot) return;
    addTaperedLimb(out, hipX, hipY, knee[0], knee[1], legR, legR * 0.78, fill, INK, high);
    addTaperedLimb(out, knee[0], knee[1], foot[0], foot[1], legR * 0.76, legR * 0.48, fill, INK, high);
    addSphereJoint(out, knee[0], knee[1], legR * 0.66, jointCol, INK);
    const footDir = Math.sign(foot[0] - knee[0]) || (hipX < hx ? -1 : 1);
    const fx = foot[0] + footDir * legR * 1.15;
    const fy = foot[1] + legR * 0.35;
    addTaperedLimb(out, foot[0], foot[1], fx, fy, legR * 0.52, legR * 0.34, fill, INK, high);
    addSphereJoint(out, foot[0], foot[1], legR * 0.44, jointCol, INK);
  };
  drawLeg(buckets.lLeg, lHipX, lHipY, J.lKnee, J.lFoot, LEFT_FILL, LEFT_HIGHLIGHT, LEFT_JOINT);
  drawLeg(buckets.rLeg, rHipX, rHipY, J.rKnee, J.rFoot, RIGHT_FILL, RIGHT_HIGHLIGHT, RIGHT_JOINT);

  // 3. ARMS BUCKETS (Left & Right separately so either arm can sit cleanly behind or in front of torso/head!)
  const drawArm = (out, shX, shY, elbow, hand, fill, high, jointCol, isFist = false) => {
    if (!elbow || !hand) return;
    addTaperedLimb(out, shX, shY, elbow[0], elbow[1], armR * 1.02, armR * 0.82, fill, INK, high);
    const wristR = isFist ? Math.min(110 * s, Math.max(armR * 0.72, fistR * 0.62)) : armR * 0.68;
    addTaperedLimb(out, elbow[0], elbow[1], hand[0], hand[1], armR * 0.82, wristR, fill, INK, high);
    addSphereJoint(out, shX, shY, armR * 1.05, jointCol, INK);
    addSphereJoint(out, elbow[0], elbow[1], armR * 0.76, jointCol, INK);
  };
  drawArm(buckets.lArm, lsx, lsy, J.lElbow, J.lHand, LEFT_FILL, LEFT_HIGHLIGHT, LEFT_JOINT, false);
  if (J.lHand) {
    addSphereJoint(buckets.lArm, J.lHand[0], J.lHand[1], Math.max(12 * s, armR * 0.85), LEFT_JOINT, INK);
  }

  drawArm(buckets.rArm, rsx, rsy, J.rElbow, J.rHand, RIGHT_FILL, RIGHT_HIGHLIGHT, RIGHT_JOINT, true);
  if (J.rHand) {
    buckets.rArm.push({ type: 'circle', cx: J.rHand[0], cy: J.rHand[1], r: fistR + 3, color: INK });
    buckets.rArm.push({ type: 'circle', cx: J.rHand[0], cy: J.rHand[1], r: fistR, color: [248, 224, 210, 0.94] });
    buckets.rArm.push({ type: 'strokeCircle', cx: J.rHand[0], cy: J.rHand[1], r: fistR, width: Math.max(2.5, 4 * s), color: RIGHT_JOINT });
    if (fistR >= 44 * s) {
      for (let k = -1.5; k <= 1.5; k += 1) {
        buckets.rArm.push({
          type: 'circle',
          cx: J.rHand[0] + k * fistR * 0.36,
          cy: J.rHand[1] - fistR * 0.34,
          r: fistR * 0.16,
          color: RIGHT_FILL,
        });
      }
    }
  }

  // 4. HEAD & NECK BUCKET
  const neckBaseY = midSy + 4 * s;
  const headYawRad = (headYaw * Math.PI) / 180;
  const headPitchRad = (headPitch * Math.PI) / 180;
  const neckTopY = headY + headR * 0.56;
  addTaperedLimb(buckets.head, midSx, neckBaseY, headX, neckTopY, headR * 0.36, headR * 0.31, WOOD_SHADE, INK, WOOD_BASE);

  const yawSin = Math.sin(headYawRad);
  const yawCos = Math.cos(headYawRad);
  const pitchSin = Math.sin(headPitchRad);

  const jawTipX = headX + yawSin * headR * 0.72;
  const jawTipY = headY + headR * (1.1 - pitchSin * 0.16);
  const backCheekX = headX - yawSin * headR * 0.35 - Math.sign(yawSin || 1) * Math.abs(yawCos) * headR * 0.52;
  const frontCheekX = headX + yawSin * headR * 0.82 + Math.sign(yawSin || 1) * Math.abs(yawCos) * headR * 0.14;
  const jawPts =
    Math.abs(headYaw) > 35
      ? [
          [backCheekX, headY + headR * 0.18],
          [frontCheekX, headY - headR * 0.04],
          [jawTipX, jawTipY],
          [backCheekX + yawSin * headR * 0.18, headY + headR * 0.72],
        ]
      : [
          [headX - headR * 0.84, headY - headR * 0.05],
          [headX + headR * 0.84, headY - headR * 0.05],
          [jawTipX + headR * 0.34, jawTipY - headR * 0.08],
          [jawTipX, jawTipY],
          [jawTipX - headR * 0.34, jawTipY - headR * 0.08],
        ];
  buckets.head.push({ type: 'poly', pts: jawPts, fill: WOOD_BASE, stroke: INK, strokeWidth: Math.max(2, 3.5 * s) });

  buckets.head.push({ type: 'circle', cx: headX, cy: headY - headR * 0.08, r: headR * 0.94 + 2.5, color: INK });
  buckets.head.push({ type: 'circle', cx: headX, cy: headY - headR * 0.08, r: headR * 0.94, color: [246, 242, 234, 0.98] });

  const earR = headR * 0.22;
  const earY = headY + headR * (0.04 + pitchSin * 0.18);
  const rEarZ = yawSin;
  const lEarZ = -yawSin;
  if (lEarZ >= -0.15) {
    const earX = headX + headR * 0.88 * yawCos;
    const earW = earR * (0.45 + 0.35 * Math.max(0, lEarZ));
    buckets.head.push({ type: 'ellipse', cx: earX, cy: earY, rx: earW, ry: earR, rot: 0, fill: LEFT_JOINT, stroke: INK, strokeWidth: Math.max(1.5, 2.5 * s) });
  }
  if (rEarZ >= -0.15) {
    const earX = headX - headR * 0.88 * yawCos;
    const earW = earR * (0.45 + 0.35 * Math.max(0, rEarZ));
    buckets.head.push({ type: 'ellipse', cx: earX, cy: earY, rx: earW, ry: earR, rot: 0, fill: RIGHT_JOINT, stroke: INK, strokeWidth: Math.max(1.5, 2.5 * s) });
  }

  const faceVisible = Math.abs(headYaw) <= 108;
  const eyeLineY = headY - headR * (0.06 + pitchSin * 0.42);
  const meridianShift = yawSin * headR * 0.86;

  if (faceVisible) {
    const eyeArcSideY = eyeLineY + pitchSin * headR * 0.18;
    buckets.head.push({
      type: 'polyline',
      pts: [
        [headX - headR * 0.86, eyeArcSideY],
        [headX + meridianShift * 0.65, eyeLineY - pitchSin * headR * 0.12],
        [headX + headR * 0.86, eyeArcSideY],
      ],
      width: Math.max(2, 2.8 * s),
      color: FRONT_ACCENT,
    });

    buckets.head.push({
      type: 'polyline',
      pts: [
        [headX + meridianShift * 0.35, headY - headR * 0.92],
        [headX + meridianShift, eyeLineY],
        [headX + meridianShift * 0.95, headY + headR * 0.48],
        [jawTipX, jawTipY],
      ],
      width: Math.max(2, 3 * s),
      color: FRONT_ACCENT,
    });

    const noseTipX = headX + meridianShift + yawSin * headR * 0.36;
    const noseTipY = eyeLineY + headR * 0.28;
    buckets.head.push({
      type: 'poly',
      pts: [
        [headX + meridianShift * 0.92, eyeLineY + headR * 0.04],
        [noseTipX, noseTipY],
        [headX + meridianShift * 0.92, eyeLineY + headR * 0.34],
      ],
      fill: FRONT_ACCENT,
      stroke: INK,
      strokeWidth: Math.max(1.2, 2 * s),
    });

    buckets.head.push({
      type: 'circle',
      cx: headX + meridianShift * 0.85,
      cy: eyeLineY - headR * 0.24,
      r: Math.max(3, headR * 0.075),
      color: FRONT_ACCENT,
    });

    const eyeScale = Math.max(0.15, Math.max(0, yawCos));
    const lEyeX = headX + meridianShift - headR * 0.32 * eyeScale;
    const rEyeX = headX + meridianShift + headR * 0.32 * eyeScale;
    if (headYaw < 75) {
      buckets.head.push({ type: 'circle', cx: lEyeX, cy: eyeLineY + headR * 0.04, r: Math.max(3, headR * 0.085), color: INK });
    }
    if (headYaw > -75) {
      buckets.head.push({ type: 'circle', cx: rEyeX, cy: eyeLineY + headR * 0.04, r: Math.max(3, headR * 0.085), color: INK });
    }

    if (mouthOpen > 0.1) {
      const mr = headR * 0.28 * Math.min(1, mouthOpen);
      buckets.head.push({ type: 'circle', cx: headX + meridianShift * 0.92, cy: headY + headR * 0.62, r: mr, color: [212, 82, 52, 0.36] });
      buckets.head.push({ type: 'strokeCircle', cx: headX + meridianShift * 0.92, cy: headY + headR * 0.62, r: mr, width: Math.max(2, 2.8 * s), color: FRONT_ACCENT });
    } else {
      buckets.head.push({
        type: 'line',
        x1: headX + meridianShift * 0.9 - headR * 0.16 * eyeScale,
        y1: headY + headR * 0.56,
        x2: headX + meridianShift * 0.9 + headR * 0.16 * eyeScale,
        y2: headY + headR * 0.56,
        width: Math.max(1.8, 2.5 * s),
        color: INK,
      });
    }
  } else {
    const backShift = -Math.sign(yawSin || 1) * (1 - Math.abs(yawSin)) * headR * 0.4;
    buckets.head.push({
      type: 'polyline',
      pts: [
        [headX - headR * 0.72, headY + headR * 0.15],
        [headX + backShift, headY + headR * 0.28],
        [headX + headR * 0.72, headY + headR * 0.15],
      ],
      width: Math.max(2, 3 * s),
      color: BACK_ACCENT,
    });
    buckets.head.push({
      type: 'line',
      x1: headX + backShift,
      y1: headY - headR * 0.85,
      x2: headX + backShift,
      y2: jawTipY - headR * 0.1,
      width: Math.max(2, 3 * s),
      color: BACK_ACCENT,
    });
  }

  // Emit primitives strictly ordered by user's back-to-front layerOrder
  const layerOrder = normalizeLayerOrder(poseSpec?.layerOrder);
  const prims = [...bgPrims];
  for (const partKey of layerOrder) {
    if (buckets[partKey]?.length) {
      prims.push(...buckets[partKey]);
    }
  }
  return prims;
}

function rgba(col) {
  const [r, g, b, a = 1] = col;
  return `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
}

export function drawMannequinPrimitivesToCtx(ctx, prims) {
  for (const p of prims) {
    if (p.type === 'line') {
      ctx.strokeStyle = rgba(p.color);
      ctx.lineWidth = p.width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x1, p.y1);
      ctx.lineTo(p.x2, p.y2);
      ctx.stroke();
    } else if (p.type === 'polyline') {
      if (!p.pts?.length) continue;
      ctx.strokeStyle = rgba(p.color);
      ctx.lineWidth = p.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(p.pts[0][0], p.pts[0][1]);
      for (let i = 1; i < p.pts.length; i++) ctx.lineTo(p.pts[i][0], p.pts[i][1]);
      ctx.stroke();
    } else if (p.type === 'poly') {
      if (!p.pts?.length) continue;
      ctx.beginPath();
      ctx.moveTo(p.pts[0][0], p.pts[0][1]);
      for (let i = 1; i < p.pts.length; i++) ctx.lineTo(p.pts[i][0], p.pts[i][1]);
      ctx.closePath();
      if (p.fill) {
        ctx.fillStyle = rgba(p.fill);
        ctx.fill();
      }
      if (p.stroke) {
        ctx.strokeStyle = rgba(p.stroke);
        ctx.lineWidth = p.strokeWidth || 2;
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
    } else if (p.type === 'circle') {
      ctx.fillStyle = rgba(p.color);
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, p.r, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.type === 'strokeCircle') {
      ctx.strokeStyle = rgba(p.color);
      ctx.lineWidth = p.width;
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, p.r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.type === 'ellipse') {
      ctx.beginPath();
      ctx.ellipse(p.cx, p.cy, Math.max(1, p.rx), Math.max(1, p.ry), p.rot || 0, 0, Math.PI * 2);
      if (p.fill) {
        ctx.fillStyle = rgba(p.fill);
        ctx.fill();
      }
      if (p.stroke) {
        ctx.strokeStyle = rgba(p.stroke);
        ctx.lineWidth = p.strokeWidth || 2;
        ctx.stroke();
      }
    } else if (p.type === 'capsule') {
      const dx = p.x2 - p.x1;
      const dy = p.y2 - p.y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.5) {
        ctx.fillStyle = rgba(p.color);
        ctx.beginPath();
        ctx.arc(p.x1, p.y1, Math.max(p.r1, p.r2), 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const ang = Math.atan2(dy, dx);
      ctx.fillStyle = rgba(p.color);
      ctx.beginPath();
      ctx.arc(p.x1, p.y1, p.r1, ang + Math.PI / 2, ang - Math.PI / 2, false);
      ctx.arc(p.x2, p.y2, p.r2, ang - Math.PI / 2, ang + Math.PI / 2, false);
      ctx.closePath();
      ctx.fill();
    }
  }
}
