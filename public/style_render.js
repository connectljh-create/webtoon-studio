export function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeColor(c, fallback = '#111216') {
  const s = String(c ?? '').trim();
  return /^(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|transparent|none)$/.test(s) ? s : fallback;
}

function safeNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export const BUILTIN_BUBBLE_STYLES = [
  {
    id: 'bubble',
    name: '일반 대사 (상업 웹툰 유기적 손선)',
    mode: 'webtoon-oval',
    bg: '#ffffff',
    textColor: '#121318',
    borderColor: '#161820',
    borderWidth: 2.3,
    tailMode: 'merged',
    fontWeight: 700,
    isCustom: false,
  },
  {
    id: 'thought',
    name: '생각 · 속마음 (비대칭 뭉게구름)',
    mode: 'webtoon-cloud',
    bg: '#ffffff',
    textColor: '#1b1f2a',
    borderColor: '#181b24',
    borderWidth: 2.2,
    tailMode: 'dots',
    fontWeight: 600,
    isCustom: false,
  },
  {
    id: 'monologue-mist',
    name: '현대 독백 · 백색 안개 페이드',
    mode: 'webtoon-mist',
    dark: false,
    bg: '#ffffff',
    textColor: '#14161e',
    borderColor: 'transparent',
    borderWidth: 0,
    tailMode: 'none',
    fontWeight: 600,
    isCustom: false,
  },
  {
    id: 'monologue-dark',
    name: '어두운 속마음 · 흑안개 반전',
    mode: 'webtoon-mist',
    dark: true,
    bg: '#0b0c12',
    textColor: '#f5f2ea',
    borderColor: 'transparent',
    borderWidth: 0,
    tailMode: 'none',
    fontWeight: 600,
    isCustom: false,
  },
  {
    id: 'shout',
    name: '외침 · 오목 베지어 가시 말풍선',
    mode: 'webtoon-concave-burst',
    bg: '#fffef9',
    textColor: '#101116',
    borderColor: '#111218',
    borderWidth: 2.8,
    tailMode: 'none',
    fontWeight: 900,
    isCustom: false,
  },
  {
    id: 'burst',
    name: '플래시 · 방사형 집중선 파열',
    mode: 'webtoon-flash',
    bg: '#ffffff',
    textColor: '#0e1015',
    borderColor: '#111218',
    borderWidth: 1.8,
    tailMode: 'none',
    fontWeight: 900,
    isCustom: false,
  },
  {
    id: 'aura',
    name: '살기 · 오오라 먹선 폭발 (무협/판타지)',
    mode: 'webtoon-aura',
    bg: '#ffffff',
    textColor: '#101116',
    borderColor: '#101116',
    borderWidth: 2.2,
    tailMode: 'none',
    fontWeight: 900,
    isCustom: false,
  },
  {
    id: 'tremble',
    name: '공포 · 전율 이중 손선 떨림',
    mode: 'webtoon-tremble',
    bg: '#faf8f2',
    textColor: '#14161e',
    borderColor: '#161820',
    borderWidth: 1.9,
    tailMode: 'merged',
    fontWeight: 700,
    isCustom: false,
  },
  {
    id: 'whisper',
    name: '속삭임 · 여린 점선 타원',
    mode: 'webtoon-oval',
    dashed: true,
    bg: 'rgba(255,255,255,0.92)',
    textColor: '#2c3342',
    borderColor: '#485063',
    borderWidth: 1.6,
    tailMode: 'merged',
    fontWeight: 600,
    isCustom: false,
  },
  {
    id: 'narration',
    name: '나레이션 (깔끔한 직각 암흑창)',
    mode: 'narration',
    bg: 'rgba(13, 14, 20, 0.90)',
    textColor: '#f5f2ea',
    borderColor: 'rgba(245, 242, 234, 0.28)',
    accentColor: '#c8a25a',
    borderWidth: 1.5,
    tailMode: 'none',
    fontWeight: 700,
    isCustom: false,
  },
  {
    id: 'narration-ornate',
    name: '나레이션 (고전·무협 이중선 족자)',
    mode: 'narration-ornate',
    bg: '#fcfaf4',
    textColor: '#14161e',
    borderColor: '#1a1d26',
    accentColor: '#9e7c44',
    borderWidth: 1.6,
    tailMode: 'none',
    fontWeight: 700,
    isCustom: false,
  },
  {
    id: 'sfx',
    name: '의성어 (SFX)',
    mode: 'sfx',
    bg: 'transparent',
    textColor: '#fff5d6',
    borderColor: '#0d0e12',
    accentColor: '#d93b2b',
    borderWidth: 0,
    tailMode: 'none',
    fontWeight: 900,
    isCustom: false,
  },
];

export const BUILTIN_FRAME_STYLES = [
  {
    id: 'framed',
    name: '표준 테두리 컷 (728px)',
    fullWidth: false,
    borderWidth: 3,
    borderColor: '#121318',
    slantMode: 'none',
    clipPoints: null,
    fadeTopPct: 0,
    fadeBottomPct: 0,
    defaultHeight: 900,
    defaultSlantDeg: 0,
    isCustom: false,
  },
  {
    id: 'slit',
    name: '와이드 시네마 슬릿 컷 (긴장감 압축)',
    fullWidth: true,
    borderWidth: 3,
    borderColor: '#121318',
    slantMode: 'none',
    clipPoints: null,
    fadeTopPct: 0,
    fadeBottomPct: 0,
    defaultHeight: 380,
    defaultSlantDeg: 0,
    isCustom: false,
  },
  {
    id: 'diagonal',
    name: '상·하 평행 사선 액션 프레임',
    fullWidth: true,
    borderWidth: 3,
    borderColor: '#121318',
    slantMode: 'parallel',
    clipPoints: null,
    fadeTopPct: 0,
    fadeBottomPct: 0,
    defaultHeight: 900,
    defaultSlantDeg: -3.5,
    isCustom: false,
  },
  {
    id: 'bottom-drop-right',
    name: '하단 우측 돌출 사선 (오른쪽이 내려감)',
    fullWidth: true,
    borderWidth: 3,
    borderColor: '#121318',
    slantMode: 'bottom-right',
    clipPoints: null,
    fadeTopPct: 0,
    fadeBottomPct: 0,
    defaultHeight: 900,
    defaultSlantDeg: 5,
    isCustom: false,
  },
  {
    id: 'bottom-drop-left',
    name: '하단 좌측 돌출 사선 (왼쪽이 내려감)',
    fullWidth: true,
    borderWidth: 3,
    borderColor: '#121318',
    slantMode: 'bottom-left',
    clipPoints: null,
    fadeTopPct: 0,
    fadeBottomPct: 0,
    defaultHeight: 900,
    defaultSlantDeg: -5,
    isCustom: false,
  },
  {
    id: 'fade-bottom',
    name: '하단 투명 그라데이션 페이드',
    fullWidth: true,
    borderWidth: 0,
    borderColor: '#121318',
    slantMode: 'none',
    clipPoints: null,
    fadeTopPct: 0,
    fadeBottomPct: 38,
    defaultHeight: 900,
    defaultSlantDeg: 0,
    isCustom: false,
  },
  {
    id: 'fade',
    name: '상·하 무테두리 투명 안개 페이드',
    fullWidth: true,
    borderWidth: 0,
    borderColor: '#121318',
    slantMode: 'none',
    clipPoints: null,
    fadeTopPct: 18,
    fadeBottomPct: 24,
    defaultHeight: 900,
    defaultSlantDeg: 0,
    isCustom: false,
  },
  {
    id: 'fullbleed',
    name: '800px 풀블리드 폭발 컷',
    fullWidth: true,
    borderWidth: 0,
    borderColor: '#121318',
    slantMode: 'none',
    clipPoints: null,
    fadeTopPct: 0,
    fadeBottomPct: 0,
    defaultHeight: 1000,
    defaultSlantDeg: 0,
    isCustom: false,
  },
];

export function resolveFrameStyle(frameType, frameStyles = BUILTIN_FRAME_STYLES) {
  return frameStyles.find((f) => f.id === frameType) || BUILTIN_FRAME_STYLES.find((f) => f.id === frameType) || BUILTIN_FRAME_STYLES[0];
}

export function resolveBubbleStyle(kind, bubbleStyles = BUILTIN_BUBBLE_STYLES) {
  return bubbleStyles.find((b) => b.id === kind) || BUILTIN_BUBBLE_STYLES.find((b) => b.id === kind) || BUILTIN_BUBBLE_STYLES[0];
}

export function computeFrameLayout(frameData = {}, frameStyles = BUILTIN_FRAME_STYLES, scale = 1) {
  const spec = resolveFrameStyle(frameData.type || 'framed', frameStyles);
  const baseWidth = Math.round(800 * scale);
  const padSide = spec.fullWidth ? 0 : Math.round(36 * scale);
  const boxWidth = baseWidth - padSide * 2;
  const height = Math.round(safeNum(frameData.height, 240, 1400, spec.defaultHeight || 900) * scale);
  const slantDeg = safeNum(frameData.slantDeg, -18, 18, 0);
  const slantPx = Math.round(Math.tan((slantDeg * Math.PI) / 180) * boxWidth);

  let polyPointsPct = null;
  if (Array.isArray(spec.clipPoints) && spec.clipPoints.length >= 3) {
    polyPointsPct = spec.clipPoints.map(([px, py]) => [safeNum(px, 0, 100, 0), safeNum(py, 0, 100, 0)]);
  } else if (spec.slantMode === 'parallel') {
    const s = Math.max(-75 * scale, Math.min(75 * scale, slantPx));
    const tL = s >= 0 ? (s / height) * 100 : 0;
    const tR = s >= 0 ? 0 : (-s / height) * 100;
    const bR = s >= 0 ? 100 - (s / height) * 100 : 100;
    const bL = s >= 0 ? 100 : 100 - (-s / height) * 100;
    polyPointsPct = [[0, tL], [100, tR], [100, bR], [0, bL]];
  } else if (spec.slantMode === 'bottom-right') {
    const dropPx = Math.max(24 * scale, Math.min(height * 0.45, Math.abs(slantPx || Math.round(70 * scale))));
    const raisePct = (dropPx / height) * 100;
    polyPointsPct = [[0, 0], [100, 0], [100, 100], [0, 100 - raisePct]];
  } else if (spec.slantMode === 'bottom-left') {
    const dropPx = Math.max(24 * scale, Math.min(height * 0.45, Math.abs(slantPx || Math.round(70 * scale))));
    const raisePct = (dropPx / height) * 100;
    polyPointsPct = [[0, 0], [100, 0], [100, 100 - raisePct], [0, 100]];
  }

  let clipCss = '';
  let borderSvgOverlay = '';
  const borderW = safeNum(spec.borderWidth, 0, 12, 0);
  const borderCol = safeColor(spec.borderColor, '#121318');
  let borderCss = '';

  if (polyPointsPct) {
    const polyStr = polyPointsPct.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(', ');
    clipCss = `clip-path: polygon(${polyStr}); -webkit-clip-path: polygon(${polyStr});`;
    if (borderW > 0) {
      const svgPts = polyPointsPct.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
      const strokePx = Math.max(1.5, borderW * scale);
      borderSvgOverlay = `<svg style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:5;" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${svgPts}" fill="none" stroke="${borderCol}" stroke-width="${strokePx}" vector-effect="non-scaling-stroke" stroke-linejoin="miter" /></svg>`;
    }
  } else if (borderW > 0) {
    borderCss = `border: ${Math.max(1.5, borderW * scale)}px solid ${borderCol};`;
  }

  const fTop = safeNum(spec.fadeTopPct, 0, 60, 0);
  const fBot = safeNum(spec.fadeBottomPct, 0, 80, 0);
  const fLeft = safeNum(spec.fadeLeftPct, 0, 45, 0);
  const fRight = safeNum(spec.fadeRightPct, 0, 45, 0);

  let vMaskCss = '';
  if (fTop > 0 || fBot > 0) {
    const stops = [];
    if (fTop > 0) {
      stops.push('rgba(0,0,0,0) 0%', `rgba(0,0,0,1) ${fTop}%`);
    } else {
      stops.push('rgba(0,0,0,1) 0%');
    }
    if (fBot > 0) {
      stops.push(`rgba(0,0,0,1) ${100 - fBot}%`, 'rgba(0,0,0,0) 100%');
    } else {
      stops.push('rgba(0,0,0,1) 100%');
    }
    const grad = `linear-gradient(180deg, ${stops.join(', ')})`;
    vMaskCss = `-webkit-mask-image:${grad}; mask-image:${grad};`;
  }

  let hMaskCss = '';
  if (fLeft > 0 || fRight > 0) {
    const stops = [];
    if (fLeft > 0) stops.push('rgba(0,0,0,0) 0%', `rgba(0,0,0,1) ${fLeft}%`);
    else stops.push('rgba(0,0,0,1) 0%');
    if (fRight > 0) stops.push(`rgba(0,0,0,1) ${100 - fRight}%`, 'rgba(0,0,0,0) 100%');
    else stops.push('rgba(0,0,0,1) 100%');
    const grad = `linear-gradient(90deg, ${stops.join(', ')})`;
    hMaskCss = `-webkit-mask-image:${grad}; mask-image:${grad};`;
  }

  return {
    spec,
    baseWidth,
    padSide,
    boxWidth,
    height,
    clipCss,
    borderCss,
    vMaskCss,
    hMaskCss,
    borderSvgOverlay,
    hasFade: fTop > 0 || fBot > 0 || fLeft > 0 || fRight > 0,
  };
}

function renderSvgShapes(paths = []) {
  return (paths || [])
    .map((el) => {
      const tag = String(el?.tag || '').toLowerCase();
      const fill = safeColor(el.fill, '#ffffff');
      const stroke = safeColor(el.stroke, '#111216');
      const sw = safeNum(el.strokeWidth, 0, 16, 4);
      const dash = el.strokeDasharray ? ` stroke-dasharray="${escHtml(String(el.strokeDasharray))}"` : '';
      const op = el.opacity != null ? ` opacity="${safeNum(el.opacity, 0, 1, 1)}"` : '';
      if (tag === 'path' && el.d) {
        return `<path d="${escHtml(el.d)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"${dash}${op} />`;
      }
      if (tag === 'polygon' && el.points) {
        return `<polygon points="${escHtml(el.points)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round"${dash}${op} />`;
      }
      if (tag === 'rect') {
        return `<rect x="${safeNum(el.x, -50, 400, 10)}" y="${safeNum(el.y, -50, 400, 10)}" width="${safeNum(el.width, 10, 500, 280)}" height="${safeNum(el.height, 10, 400, 130)}" rx="${safeNum(el.rx, 0, 100, 12)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash}${op} />`;
      }
      if (tag === 'circle') {
        return `<circle cx="${safeNum(el.cx, -50, 400, 150)}" cy="${safeNum(el.cy, -50, 400, 75)}" r="${safeNum(el.r, 2, 250, 40)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash}${op} />`;
      }
      if (tag === 'ellipse') {
        return `<ellipse cx="${safeNum(el.cx, -50, 400, 150)}" cy="${safeNum(el.cy, -50, 400, 75)}" rx="${safeNum(el.rx, 4, 250, 120)}" ry="${safeNum(el.ry, 4, 250, 55)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash}${op} />`;
      }
      return '';
    })
    .join('');
}

function renderThoughtDots(tail, scale, borderColor, bg) {
  if (!tail || tail === 'none') return '';
  const r1 = Math.round(9 * scale);
  const r2 = Math.round(6 * scale);
  const r3 = Math.round(3.5 * scale);
  const col = safeColor(borderColor, '#111216');
  const fill = safeColor(bg, '#ffffff');
  const dot = (r, tx, ty) =>
    `<span style="position:absolute; ${tx}; ${ty}; width:${r * 2}px; height:${r * 2}px; border-radius:50%; background:${fill}; border:${Math.max(1.5, 2.5 * scale)}px solid ${col}; box-shadow:2px 2px 0 rgba(0,0,0,0.16); pointer-events:none;"></span>`;
  if (tail === 'right') return dot(r1, `right:${-10 * scale}px`, 'top:42%') + dot(r2, `right:${-24 * scale}px`, 'top:54%') + dot(r3, `right:${-34 * scale}px`, 'top:64%');
  if (tail === 'left') return dot(r1, `left:${-10 * scale}px`, 'top:42%') + dot(r2, `left:${-24 * scale}px`, 'top:54%') + dot(r3, `left:${-34 * scale}px`, 'top:64%');
  if (tail === 'top-right') return dot(r1, `right:${40 * scale}px`, `top:${-10 * scale}px`) + dot(r2, `right:${26 * scale}px`, `top:${-24 * scale}px`) + dot(r3, `right:${14 * scale}px`, `top:${-34 * scale}px`);
  if (tail === 'bottom-left') return dot(r1, `left:${42 * scale}px`, `bottom:${-10 * scale}px`) + dot(r2, `left:${28 * scale}px`, `bottom:${-24 * scale}px`) + dot(r3, `left:${16 * scale}px`, `bottom:${-34 * scale}px`);
  return dot(r1, `right:${38 * scale}px`, `bottom:${-10 * scale}px`) + dot(r2, `right:${24 * scale}px`, `bottom:${-24 * scale}px`) + dot(r3, `right:${12 * scale}px`, `bottom:${-34 * scale}px`);
}

function renderBoxTail(tail, scale, borderColor, bg) {
  if (!tail || tail === 'none') return '';
  const col = safeColor(borderColor, '#111216');
  const fill = safeColor(bg, '#ffffff');
  if (tail === 'right') {
    const o = Math.round(18 * scale), i = Math.round(11 * scale);
    return `<span style="position:absolute; right:-${o}px; top:34%; border-style:solid; border-width:${Math.round(9 * scale)}px 0 ${Math.round(11 * scale)}px ${Math.round(20 * scale)}px; border-color:transparent transparent transparent ${col};"></span>` +
           `<span style="position:absolute; right:-${i}px; top:calc(34% + ${Math.round(3 * scale)}px); border-style:solid; border-width:${Math.round(6 * scale)}px 0 ${Math.round(8 * scale)}px ${Math.round(15 * scale)}px; border-color:transparent transparent transparent ${fill};"></span>`;
  }
  if (tail === 'left') {
    const o = Math.round(18 * scale), i = Math.round(11 * scale);
    return `<span style="position:absolute; left:-${o}px; top:34%; border-style:solid; border-width:${Math.round(9 * scale)}px ${Math.round(20 * scale)}px ${Math.round(11 * scale)}px 0; border-color:transparent ${col} transparent transparent;"></span>` +
           `<span style="position:absolute; left:-${i}px; top:calc(34% + ${Math.round(3 * scale)}px); border-style:solid; border-width:${Math.round(6 * scale)}px ${Math.round(15 * scale)}px ${Math.round(8 * scale)}px 0; border-color:transparent ${fill} transparent transparent;"></span>`;
  }
  if (tail === 'top-right') {
    return `<span style="position:absolute; right:${Math.round(40 * scale)}px; top:-${Math.round(20 * scale)}px; border-style:solid; border-width:0 ${Math.round(12 * scale)}px ${Math.round(21 * scale)}px ${Math.round(6 * scale)}px; border-color:transparent transparent ${col} transparent;"></span>` +
           `<span style="position:absolute; right:${Math.round(43 * scale)}px; top:-${Math.round(14 * scale)}px; border-style:solid; border-width:0 ${Math.round(9 * scale)}px ${Math.round(16 * scale)}px ${Math.round(4 * scale)}px; border-color:transparent transparent ${fill} transparent;"></span>`;
  }
  if (tail === 'bottom-left') {
    return `<span style="position:absolute; left:${Math.round(46 * scale)}px; bottom:-${Math.round(20 * scale)}px; border-style:solid; border-width:${Math.round(21 * scale)}px ${Math.round(12 * scale)}px 0 ${Math.round(6 * scale)}px; border-color:${col} transparent transparent transparent;"></span>` +
           `<span style="position:absolute; left:${Math.round(49 * scale)}px; bottom:-${Math.round(14 * scale)}px; border-style:solid; border-width:${Math.round(16 * scale)}px ${Math.round(9 * scale)}px 0 ${Math.round(4 * scale)}px; border-color:${fill} transparent transparent transparent;"></span>`;
  }
  return `<span style="position:absolute; right:${Math.round(34 * scale)}px; bottom:-${Math.round(20 * scale)}px; border-style:solid; border-width:${Math.round(21 * scale)}px ${Math.round(6 * scale)}px 0 ${Math.round(12 * scale)}px; border-color:${col} transparent transparent transparent;"></span>` +
         `<span style="position:absolute; right:${Math.round(37 * scale)}px; bottom:-${Math.round(14 * scale)}px; border-style:solid; border-width:${Math.round(16 * scale)}px ${Math.round(4 * scale)}px 0 ${Math.round(9 * scale)}px; border-color:${fill} transparent transparent transparent;"></span>`;
}

function seedHash(str) {
  let h = 2166136261;
  const s = String(str || 'wt');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 10000;
}

function wrapWebtoonLines(rawText, maxChars = 11) {
  const inputLines = String(rawText ?? '').split('\n');
  const out = [];
  for (const line of inputLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      out.push('');
      continue;
    }
    if (trimmed.length <= maxChars + 2 || !trimmed.includes(' ')) {
      out.push(trimmed);
      continue;
    }
    const words = trimmed.split(/\s+/);
    let cur = '';
    for (const w of words) {
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= maxChars) cur += ' ' + w;
      else {
        out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
  }
  return out.length ? out : [''];
}

function measureBubbleBox(lines, rawFs, scale, { minW = 148, maxW = 360, extraPadX = 64, extraPadY = 48, boxWidth = null, boxHeight = null } = {}) {
  let maxVisualChars = 2;
  for (const l of lines) {
    let score = 0;
    for (const ch of l) {
      score += /[\u3131-\uD79D\u4E00-\u9FFF]/.test(ch) ? 1 : 0.62;
    }
    if (score > maxVisualChars) maxVisualChars = score;
  }
  const wRaw = Number(boxWidth) > 0
    ? safeNum(boxWidth, 68, 760, 220)
    : Math.max(minW, Math.min(maxW, Math.round(maxVisualChars * rawFs * 1.02 + extraPadX)));
  const hRaw = Number(boxHeight) > 0
    ? safeNum(boxHeight, 44, 680, 100)
    : Math.max(88, Math.round(lines.length * rawFs * 1.38 + extraPadY));
  return { w: Math.round(wRaw * scale), h: Math.round(hRaw * scale), lines };
}

function tailAngleOf(tail) {
  switch (tail) {
    case 'right': return 0.14;
    case 'left': return Math.PI - 0.14;
    case 'top-right': return -0.82;
    case 'bottom-left': return Math.PI - 0.88;
    case 'bottom-right': return 0.88;
    default: return null;
  }
}

function smoothClosedSpline(pts) {
  const n = pts.length;
  let d = '';
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    if (i === 0) d += `M${p1[0].toFixed(1)},${p1[1].toFixed(1)}`;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d + ' Z';
}

function buildOrganicOvalPath(w, h, tail, scale, seed, jitterAmp = 1.5) {
  const cx = w / 2, cy = h / 2;
  const rx = w / 2, ry = h / 2;
  const N = 26;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    // Slight squircle bias (0.04 cos(4th)) + subtle organic hand-ink ripple
    const squircle = 1 + 0.045 * Math.cos(4 * th) + (jitterAmp * scale * Math.sin(3 * th + seed * 0.7)) / Math.max(40, rx);
    const px = cx + Math.cos(th) * rx * squircle;
    const py = cy + Math.sin(th) * ry * squircle;
    pts.push({ th, x: px, y: py });
  }

  const tailAng = tailAngleOf(tail);
  if (tailAng == null) {
    return smoothClosedSpline(pts.map((p) => [p.x, p.y]));
  }

  // Find closest perimeter index to tail angle and splice seamless curved horn tail
  let bestIdx = 0, bestDiff = 99;
  for (let i = 0; i < N; i++) {
    let diff = Math.abs(pts[i].th - tailAng);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
  }
  const prev = pts[(bestIdx - 1 + N) % N];
  const next = pts[(bestIdx + 1) % N];
  const tipDist = 22 * scale;
  const bendAngle = tailAng + (tailAng > Math.PI / 2 || tailAng < 0 ? -0.22 : 0.22);
  const tipX = pts[bestIdx].x + Math.cos(bendAngle) * tipDist;
  const tipY = pts[bestIdx].y + Math.sin(bendAngle) * tipDist;

  // Build path smoothly around the oval, inserting curved horn tail across [prev -> tip -> next]
  const rotated = [];
  for (let k = 1; k < N - 1; k++) {
    rotated.push(pts[(bestIdx + k) % N]);
  }
  // Smooth spline on non-tail arc
  let d = `M${next.x.toFixed(1)},${next.y.toFixed(1)}`;
  for (let i = 0; i < rotated.length - 1; i++) {
    const p0 = i === 0 ? next : rotated[i - 1];
    const p1 = rotated[i];
    const p2 = rotated[i + 1];
    const p3 = i + 2 < rotated.length ? rotated[i + 2] : prev;
    if (i === 0) {
      const c1x = next.x + (p1.x - tipX) * 0.16;
      const c1y = next.y + (p1.y - tipY) * 0.16;
      const c2x = p1.x - (p2.x - next.x) / 6;
      const c2y = p1.y - (p2.y - next.y) / 6;
      d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)}`;
    }
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  const midCurve1X = (prev.x + tipX) / 2 + Math.cos(tailAng + 1.2) * 5 * scale;
  const midCurve1Y = (prev.y + tipY) / 2 + Math.sin(tailAng + 1.2) * 5 * scale;
  const midCurve2X = (next.x + tipX) / 2 + Math.cos(tailAng + 0.9) * 3 * scale;
  const midCurve2Y = (next.y + tipY) / 2 + Math.sin(tailAng + 0.9) * 3 * scale;
  d += ` Q${midCurve1X.toFixed(1)},${midCurve1Y.toFixed(1)} ${tipX.toFixed(1)},${tipY.toFixed(1)}`;
  d += ` Q${midCurve2X.toFixed(1)},${midCurve2Y.toFixed(1)} ${next.x.toFixed(1)},${next.y.toFixed(1)} Z`;
  return d;
}

function buildOrganicCloudPath(w, h, scale, seed) {
  const cx = w / 2, cy = h / 2;
  const rx = w / 2, ry = h / 2;
  const lobes = 14;
  let d = '';
  const anchors = [];
  for (let i = 0; i < lobes; i++) {
    const th = (i / lobes) * Math.PI * 2;
    const jitter = 0.9 + 0.1 * Math.sin(i * 2.3 + seed * 0.17);
    anchors.push([cx + Math.cos(th) * rx * jitter, cy + Math.sin(th) * ry * jitter, th]);
  }
  d = `M${anchors[0][0].toFixed(1)},${anchors[0][1].toFixed(1)}`;
  for (let i = 0; i < lobes; i++) {
    const a = anchors[i];
    const b = anchors[(i + 1) % lobes];
    const midTh = a[2] + Math.PI / lobes;
    const bulge = 1.14 + 0.08 * Math.cos(i * 3.1 + seed * 0.31);
    const ctrlX = cx + Math.cos(midTh) * rx * bulge;
    const ctrlY = cy + Math.sin(midTh) * ry * bulge;
    d += ` Q${ctrlX.toFixed(1)},${ctrlY.toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}`;
  }
  return d + ' Z';
}

function buildConcaveBurstPath(w, h, spikes, scale, seed) {
  const cx = w / 2, cy = h / 2;
  const rx = w / 2, ry = h / 2;
  const tips = [];
  for (let i = 0; i < spikes; i++) {
    const th = (i / spikes) * Math.PI * 2 + (0.08 * Math.sin(i * 4.1 + seed));
    const amp = 1.18 + 0.18 * Math.sin(i * 2.7 + seed * 0.5);
    tips.push([cx + Math.cos(th) * rx * amp, cy + Math.sin(th) * ry * amp, th]);
  }
  let d = `M${tips[0][0].toFixed(1)},${tips[0][1].toFixed(1)}`;
  for (let i = 0; i < spikes; i++) {
    const a = tips[i];
    const b = tips[(i + 1) % spikes];
    const midTh = a[2] + (Math.PI / spikes);
    const valley = 0.72 + 0.06 * Math.cos(i * 3.7 + seed);
    const ctrlX = cx + Math.cos(midTh) * rx * valley;
    const ctrlY = cy + Math.sin(midTh) * ry * valley;
    d += ` Q${ctrlX.toFixed(1)},${ctrlY.toFixed(1)} ${b[0].toFixed(1)},${b[1].toFixed(1)}`;
  }
  return d + ' Z';
}

function buildRadialFlashPaths(w, h, scale, seed) {
  const cx = w / 2, cy = h / 2;
  const rx = w * 0.49, ry = h * 0.49;
  const rays = 74;
  const pts = [];
  for (let i = 0; i < rays; i++) {
    const th = (i / rays) * Math.PI * 2;
    const outLen = 1.2 + 0.22 * Math.abs(Math.sin(i * 3.9 + seed * 0.4));
    const inLen = 0.88 + 0.06 * Math.cos(i * 5.1 + seed);
    const ox = cx + Math.cos(th) * rx * outLen;
    const oy = cy + Math.sin(th) * ry * outLen;
    const thNext = ((i + 0.5) / rays) * Math.PI * 2;
    const ix = cx + Math.cos(thNext) * rx * inLen;
    const iy = cy + Math.sin(thNext) * ry * inLen;
    pts.push(`${ox.toFixed(1)},${oy.toFixed(1)} ${ix.toFixed(1)},${iy.toFixed(1)}`);
  }
  return pts.join(' ');
}

function buildAuraBurstPaths(w, h, scale, seed) {
  const cx = w / 2, cy = h / 2;
  const rx = w * 0.5, ry = h * 0.5;
  const blades = 36;
  let d = '';
  const startTh = 0;
  d += `M${(cx + rx * 1.22).toFixed(1)},${cy.toFixed(1)}`;
  for (let i = 0; i < blades; i++) {
    const th1 = (i / blades) * Math.PI * 2;
    const thMid = ((i + 0.5) / blades) * Math.PI * 2;
    const th2 = ((i + 1) / blades) * Math.PI * 2;
    const sweep = 0.14 * Math.sin(i * 2.3 + seed);
    const outR = 1.18 + 0.18 * Math.abs(Math.sin(i * 4.7 + seed));
    const inR = 0.82 + 0.06 * Math.cos(i * 3.1 + seed);
    const vx = cx + Math.cos(thMid) * rx * inR;
    const vy = cy + Math.sin(thMid) * ry * inR;
    const tx = cx + Math.cos(th2 + sweep) * rx * outR;
    const ty = cy + Math.sin(th2 + sweep) * ry * outR;
    const cx1 = cx + Math.cos(th1 + 0.04) * rx * ((outR + inR) / 2);
    const cy1 = cy + Math.sin(th1 + 0.04) * ry * ((outR + inR) / 2);
    d += ` Q${cx1.toFixed(1)},${cy1.toFixed(1)} ${vx.toFixed(1)},${vy.toFixed(1)} L${tx.toFixed(1)},${ty.toFixed(1)}`;
  }
  return d + ' Z';
}

export function renderOverlayMarkup(ov, bubbleStyles = BUILTIN_BUBBLE_STYLES, { scale = 1, interactiveIdx = null } = {}) {
  const st = resolveBubbleStyle(ov.kind, bubbleStyles);
  const x = Math.round(safeNum(ov.x, -400, 1200, 24) * scale);
  const y = Math.round(safeNum(ov.y, -400, 2000, 24) * scale);
  const rawFs = safeNum(ov.fontSize, 10, 120, 20);
  const fs = Math.max(10, Math.round(rawFs * scale));
  const rot = safeNum(ov.rotate, -90, 90, 0);
  const boxWidth = Number(ov.boxWidth) > 0 ? safeNum(ov.boxWidth, 68, 760, 220) : null;
  const boxHeight = Number(ov.boxHeight) > 0 ? safeNum(ov.boxHeight, 44, 680, 100) : null;
  const dragAttr = interactiveIdx != null ? `class="drag-ov" data-ov-idx="${interactiveIdx}"` : '';
  const resizeHandles =
    interactiveIdx != null
      ? `<span class="ov-resize-handle e" data-resize="e" title="가로폭 늘리기/줄이기"></span><span class="ov-resize-handle s" data-resize="s" title="세로높이 늘리기/줄이기"></span><span class="ov-resize-handle se" data-resize="se" title="모서리 비율 확대/축소"></span>`
      : '';
  const seed = seedHash(ov.id || ov.text);
  const defaultWrap = st.mode === 'narration' || st.mode === 'narration-ornate' ? 20 : 11;
  const wrapChars = boxWidth ? Math.max(4, Math.floor((boxWidth - 48) / Math.max(9, rawFs * 0.94))) : defaultWrap;
  const wrappedLines = wrapWebtoonLines(ov.text || '', wrapChars);
  const linesHtml = wrappedLines.map(escHtml).join('<br/>');
  const fontStack = `'KoPubDotum','KoPub돋움','NanumSquare','Malgun Gothic','맑은 고딕',sans-serif`;
  const serifStack = `'KoPubBatang','KoPub바탕','Noto Serif KR','Batang','바탕',serif`;
  const customBoxCss = `${boxWidth ? `width:${Math.round(boxWidth * scale)}px; ` : ''}${boxHeight ? `min-height:${Math.round(boxHeight * scale)}px; display:flex; align-items:center; justify-content:center; ` : ''}box-sizing:border-box;`;

  if (st.mode === 'narration') {
    const bg = safeColor(st.bg, 'rgba(13,14,20,0.90)');
    const tc = safeColor(st.textColor, '#f5f2ea');
    const bc = safeColor(st.borderColor, 'rgba(245,242,234,0.28)');
    const padV = Math.round(11 * scale), padH = Math.round(18 * scale);
    return `<div ${dragAttr} style="position:absolute; z-index:14; left:${x}px; top:${y}px; ${customBoxCss} font-family:${fontStack}; font-size:${fs}px; transform:rotate(${rot}deg); background:${bg}; color:${tc}; border:${Math.max(1, 1.4 * scale)}px solid ${bc}; border-radius:${Math.round(2 * scale)}px; padding:${padV}px ${padH}px; font-weight:${st.fontWeight || 700}; line-height:1.45; letter-spacing:-0.02em; text-align:center; white-space:pre-line;">${linesHtml}${resizeHandles}</div>`;
  }

  if (st.mode === 'narration-ornate') {
    const bg = safeColor(st.bg, '#fcfaf4');
    const tc = safeColor(st.textColor, '#14161e');
    const bc = safeColor(st.borderColor, '#1a1d26');
    const padV = Math.round(12 * scale), padH = Math.round(20 * scale);
    const ins = Math.max(2, Math.round(4 * scale));
    return `<div ${dragAttr} style="position:absolute; z-index:14; left:${x}px; top:${y}px; ${customBoxCss} font-family:${serifStack}; font-size:${fs}px; transform:rotate(${rot}deg); background:${bg}; color:${tc}; border:${Math.max(1, 1.5 * scale)}px solid ${bc}; padding:${padV}px ${padH}px; font-weight:${st.fontWeight || 700}; line-height:1.48; letter-spacing:-0.015em; text-align:center; white-space:pre-line; box-shadow:0 ${Math.round(2 * scale)}px ${Math.round(8 * scale)}px rgba(0,0,0,0.12);">
      <span style="position:absolute; inset:${ins}px; border:${Math.max(0.8, 0.9 * scale)}px solid ${bc}; opacity:0.45; pointer-events:none;"></span>
      ${linesHtml}${resizeHandles}
    </div>`;
  }

  if (st.mode === 'sfx') {
    const color = safeColor(ov.color || st.textColor, '#fff5d6');
    const outline = safeColor(st.borderColor, '#0d0e12');
    const shadowCol = safeColor(st.accentColor, '#d93b2b');
    const rawTxt = String(ov.text || '');
    const txt = escHtml(rawTxt);
    const baseW = Math.max(Math.round(140 * scale), Math.round(rawTxt.length * fs * 1.12 + 38 * scale));
    const baseH = Math.round(fs * 1.65 + 20 * scale);
    const w = boxWidth ? Math.round(boxWidth * scale) : baseW;
    const h = boxHeight ? Math.round(boxHeight * scale) : baseH;
    const sw1 = Math.max(3, Math.round(fs * 0.22));
    const sw2 = Math.max(2, Math.round(fs * 0.17));
    return `<div ${dragAttr} style="position:absolute; z-index:15; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg) skewX(-8deg);">
      <svg width="${w}" height="${h}" viewBox="0 0 ${baseW} ${baseH}" preserveAspectRatio="none" style="display:block;pointer-events:none;overflow:visible;">
        <text x="${Math.round(14 * scale)}" y="${Math.round(fs * 1.2 + 6 * scale)}" font-family=${JSON.stringify(fontStack)} font-weight="900" font-size="${fs}" letter-spacing="-1.5"
          fill="${shadowCol}" stroke="${outline}" stroke-width="${sw1}" paint-order="stroke" stroke-linejoin="round">${txt}</text>
        <text x="${Math.round(10 * scale)}" y="${Math.round(fs * 1.2 + 2 * scale)}" font-family=${JSON.stringify(fontStack)} font-weight="900" font-size="${fs}" letter-spacing="-1.5"
          fill="${color}" stroke="${outline}" stroke-width="${sw2}" paint-order="stroke" stroke-linejoin="round">${txt}</text>
      </svg>
      ${resizeHandles}
    </div>`;
  }

  if (st.mode === 'webtoon-mist') {
    const { w, h } = measureBubbleBox(wrappedLines, rawFs, scale, { minW: 155, extraPadX: 74, extraPadY: 56, boxWidth, boxHeight });
    const tc = safeColor(st.textColor, st.dark ? '#f5f2ea' : '#14161e');
    const midCol = st.dark ? 'rgba(9,10,16,0.92)' : 'rgba(255,255,255,0.95)';
    const edgeCol = st.dark ? 'rgba(9,10,16,0)' : 'rgba(255,255,255,0)';
    return `<div ${dragAttr} style="position:absolute; z-index:14; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg); display:flex; align-items:center; justify-content:center; background:radial-gradient(ellipse at center, ${midCol} 42%, ${edgeCol} 98%);">
      <div style="color:${tc}; font-family:${fontStack}; font-size:${fs}px; font-weight:${st.fontWeight || 600}; text-align:center; line-height:1.38; letter-spacing:-0.025em; padding:0 ${Math.round(24 * scale)}px; pointer-events:none;">${linesHtml}</div>
      ${resizeHandles}
    </div>`;
  }

  if (st.mode === 'webtoon-oval') {
    const { w, h } = measureBubbleBox(wrappedLines, rawFs, scale, { minW: 132, extraPadX: 54, extraPadY: 46, boxWidth, boxHeight });
    const bg = safeColor(st.bg, '#ffffff');
    const tc = safeColor(st.textColor, '#121318');
    const bc = safeColor(st.borderColor, '#161820');
    const sw = Math.max(1.2, (st.borderWidth || 2.2) * scale);
    const dashAttr = st.dashed ? `stroke-dasharray="${(4.5 * scale).toFixed(1)} ${(4 * scale).toFixed(1)}"` : '';
    const d = buildOrganicOvalPath(w, h, ov.tail, scale, seed, 1.4);
    return `<div ${dragAttr} style="position:absolute; z-index:14; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg); display:flex; align-items:center; justify-content:center;">
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0;overflow:visible;pointer-events:none;filter:drop-shadow(0 ${Math.round(2 * scale)}px ${Math.round(5 * scale)}px rgba(10,12,18,0.12));">
        <path d="${d}" fill="${bg}" stroke="${bc}" stroke-width="${sw.toFixed(2)}" stroke-linejoin="round" stroke-linecap="round" ${dashAttr} />
      </svg>
      <div style="position:relative; z-index:2; color:${tc}; font-family:${fontStack}; font-size:${fs}px; font-weight:${st.fontWeight || 700}; text-align:center; line-height:1.38; letter-spacing:-0.03em; padding:0 ${Math.round(18 * scale)}px; pointer-events:none;">${linesHtml}</div>
      ${resizeHandles}
    </div>`;
  }

  if (st.mode === 'webtoon-tremble') {
    const { w, h } = measureBubbleBox(wrappedLines, rawFs, scale, { minW: 140, extraPadX: 58, extraPadY: 48, boxWidth, boxHeight });
    const bg = safeColor(st.bg, '#faf8f2');
    const tc = safeColor(st.textColor, '#14161e');
    const bc = safeColor(st.borderColor, '#161820');
    const sw = Math.max(1.1, (st.borderWidth || 1.9) * scale);
    const d1 = buildOrganicOvalPath(w, h, ov.tail, scale, seed, 3.8);
    const d2 = buildOrganicOvalPath(w, h, ov.tail, scale, seed + 19, 3.2);
    return `<div ${dragAttr} style="position:absolute; z-index:14; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg); display:flex; align-items:center; justify-content:center;">
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0;overflow:visible;pointer-events:none;">
        <path d="${d1}" fill="${bg}" stroke="${bc}" stroke-width="${sw.toFixed(2)}" stroke-linejoin="round" />
        <path d="${d2}" fill="none" stroke="${bc}" stroke-width="${(sw * 0.68).toFixed(2)}" opacity="0.72" transform="translate(${(1.6 * scale).toFixed(1)},${(-1.2 * scale).toFixed(1)})" />
      </svg>
      <div style="position:relative; z-index:2; color:${tc}; font-family:${fontStack}; font-size:${fs}px; font-weight:${st.fontWeight || 700}; text-align:center; line-height:1.38; letter-spacing:-0.025em; padding:0 ${Math.round(20 * scale)}px; pointer-events:none;">${linesHtml}</div>
      ${resizeHandles}
    </div>`;
  }

  if (st.mode === 'webtoon-cloud') {
    const { w, h } = measureBubbleBox(wrappedLines, rawFs, scale, { minW: 158, extraPadX: 68, extraPadY: 58, boxWidth, boxHeight });
    const bg = safeColor(st.bg, '#ffffff');
    const tc = safeColor(st.textColor, '#1b1f2a');
    const bc = safeColor(st.borderColor, '#181b24');
    const sw = Math.max(1.2, (st.borderWidth || 2.2) * scale);
    const d = buildOrganicCloudPath(w, h, scale, seed);
    const tailHtml = renderThoughtDots(ov.tail, scale, bc, bg);
    return `<div ${dragAttr} style="position:absolute; z-index:14; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg); display:flex; align-items:center; justify-content:center;">
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0;overflow:visible;pointer-events:none;filter:drop-shadow(0 ${Math.round(2 * scale)}px ${Math.round(5 * scale)}px rgba(10,12,18,0.1));">
        <path d="${d}" fill="${bg}" stroke="${bc}" stroke-width="${sw.toFixed(2)}" stroke-linejoin="round" />
      </svg>
      <div style="position:relative; z-index:2; color:${tc}; font-family:${fontStack}; font-size:${fs}px; font-weight:${st.fontWeight || 600}; text-align:center; line-height:1.38; letter-spacing:-0.025em; padding:0 ${Math.round(24 * scale)}px; pointer-events:none;">${linesHtml}</div>
      ${tailHtml}
      ${resizeHandles}
    </div>`;
  }

  if (st.mode === 'webtoon-concave-burst') {
    const { w, h } = measureBubbleBox(wrappedLines, rawFs, scale, { minW: 185, extraPadX: 88, extraPadY: 74, boxWidth, boxHeight });
    const bg = safeColor(st.bg, '#fffef9');
    const tc = safeColor(st.textColor, '#101116');
    const bc = safeColor(st.borderColor, '#111218');
    const sw = Math.max(1.5, (st.borderWidth || 2.8) * scale);
    const d = buildConcaveBurstPath(w, h, 12, scale, seed);
    return `<div ${dragAttr} style="position:absolute; z-index:15; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg); display:flex; align-items:center; justify-content:center;">
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0;overflow:visible;pointer-events:none;filter:drop-shadow(0 ${Math.round(3 * scale)}px ${Math.round(6 * scale)}px rgba(8,8,12,0.18));">
        <path d="${d}" fill="${bg}" stroke="${bc}" stroke-width="${sw.toFixed(2)}" stroke-linejoin="miter" stroke-miterlimit="6" />
      </svg>
      <div style="position:relative; z-index:2; color:${tc}; font-family:${fontStack}; font-size:${fs}px; font-weight:${st.fontWeight || 900}; text-align:center; line-height:1.28; letter-spacing:-0.04em; transform:scaleX(0.94); padding:0 ${Math.round(28 * scale)}px; pointer-events:none;">${linesHtml}</div>
      ${resizeHandles}
    </div>`;
  }

  if (st.mode === 'webtoon-flash') {
    const { w, h } = measureBubbleBox(wrappedLines, rawFs, scale, { minW: 195, extraPadX: 94, extraPadY: 78, boxWidth, boxHeight });
    const bg = safeColor(st.bg, '#ffffff');
    const tc = safeColor(st.textColor, '#0e1015');
    const bc = safeColor(st.borderColor, '#111218');
    const pts = buildRadialFlashPaths(w, h, scale, seed);
    return `<div ${dragAttr} style="position:absolute; z-index:15; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg); display:flex; align-items:center; justify-content:center;">
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0;overflow:visible;pointer-events:none;">
        <polygon points="${pts}" fill="${bg}" stroke="${bc}" stroke-width="${Math.max(1, 1.4 * scale).toFixed(2)}" stroke-linejoin="miter" />
        <ellipse cx="${(w / 2).toFixed(1)}" cy="${(h / 2).toFixed(1)}" rx="${(w * 0.43).toFixed(1)}" ry="${(h * 0.42).toFixed(1)}" fill="${bg}" />
      </svg>
      <div style="position:relative; z-index:2; color:${tc}; font-family:${fontStack}; font-size:${fs}px; font-weight:${st.fontWeight || 900}; text-align:center; line-height:1.28; letter-spacing:-0.04em; transform:scaleX(0.94); padding:0 ${Math.round(30 * scale)}px; pointer-events:none;">${linesHtml}</div>
      ${resizeHandles}
    </div>`;
  }

  if (st.mode === 'webtoon-aura') {
    const { w, h } = measureBubbleBox(wrappedLines, rawFs, scale, { minW: 190, extraPadX: 92, extraPadY: 76, boxWidth, boxHeight });
    const bg = safeColor(st.bg, '#ffffff');
    const tc = safeColor(st.textColor, '#101116');
    const bc = safeColor(st.borderColor, '#101116');
    const d = buildAuraBurstPaths(w, h, scale, seed);
    return `<div ${dragAttr} style="position:absolute; z-index:15; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg); display:flex; align-items:center; justify-content:center;">
      <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="position:absolute;inset:0;overflow:visible;pointer-events:none;">
        <path d="${d}" fill="${bc}" />
        <ellipse cx="${(w / 2).toFixed(1)}" cy="${(h / 2).toFixed(1)}" rx="${(w * 0.42).toFixed(1)}" ry="${(h * 0.4).toFixed(1)}" fill="${bg}" />
      </svg>
      <div style="position:relative; z-index:2; color:${tc}; font-family:${fontStack}; font-size:${fs}px; font-weight:${st.fontWeight || 900}; text-align:center; line-height:1.28; letter-spacing:-0.04em; padding:0 ${Math.round(30 * scale)}px; pointer-events:none;">${linesHtml}</div>
      ${resizeHandles}
    </div>`;
  }

  if (st.mode === 'svg') {
    const { w, h } = measureBubbleBox(wrappedLines, rawFs, scale, { minW: 200, maxW: 400, extraPadX: 88, extraPadY: 66, boxWidth, boxHeight });
    const vb = escHtml(st.svgViewBox || '0 0 300 150');
    const tc = safeColor(st.textColor, '#101114');
    const tailHtml = st.tailMode === 'dots' ? renderThoughtDots(ov.tail, scale, st.borderColor, st.bg) : '';
    const padX = Math.round(32 * scale);
    return `<div ${dragAttr} style="position:absolute; z-index:15; left:${x}px; top:${y}px; width:${w}px; height:${h}px; transform:rotate(${rot}deg); display:flex; align-items:center; justify-content:center;">
      <svg viewBox="${vb}" preserveAspectRatio="none" style="position:absolute; inset:0; width:100%; height:100%; pointer-events:none; filter:drop-shadow(0 ${Math.round(2 * scale)}px ${Math.round(6 * scale)}px rgba(8,8,12,0.22));">
        ${renderSvgShapes(st.svgPaths)}
      </svg>
      <div style="position:relative; z-index:2; color:${tc}; font-family:${fontStack}; font-size:${fs}px; font-weight:${st.fontWeight || 800}; text-align:center; line-height:1.34; padding:0 ${padX}px; pointer-events:none;">${linesHtml}</div>
      ${tailHtml}
      ${resizeHandles}
    </div>`;
  }

  // Custom AI box bubble
  const bg = safeColor(st.bg, '#ffffff');
  const tc = safeColor(st.textColor, '#111216');
  const bc = safeColor(st.borderColor, '#111216');
  const bw = Math.max(1, Math.round(safeNum(st.borderWidth, 1, 8, 2.5) * scale));
  const bStyle = st.borderStyle === 'dashed' ? 'dashed' : 'solid';
  const br = Math.round(safeNum(st.borderRadius, 0, 60, 20) * scale);
  const padV = Math.round(12 * scale), padH = Math.round(20 * scale);
  const glow = st.glow ? `0 0 ${Math.round(14 * scale)}px ${safeColor(st.glow, 'rgba(0,0,0,0.2)')}, ` : '';
  const tailHtml =
    st.tailMode === 'dots'
      ? renderThoughtDots(ov.tail, scale, bc, bg)
      : st.tailMode === 'none'
        ? ''
        : renderBoxTail(ov.tail, scale, bc, bg);

  return `<div ${dragAttr} style="position:absolute; z-index:14; left:${x}px; top:${y}px; transform:rotate(${rot}deg);">
    <div style="position:relative; ${customBoxCss} background:${bg}; color:${tc}; font-family:${fontStack}; border:${bw}px ${bStyle} ${bc}; border-radius:${br}px; padding:${padV}px ${padH}px; font-size:${fs}px; font-weight:${st.fontWeight || 800}; line-height:1.4; letter-spacing:-0.02em; text-align:center; white-space:pre-line; box-shadow:${glow}0 ${Math.round(2 * scale)}px ${Math.round(8 * scale)}px rgba(15,16,22,0.16);">
      ${linesHtml}
      ${tailHtml}
    </div>
    ${resizeHandles}
  </div>`;
}
