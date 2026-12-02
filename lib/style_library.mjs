import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BUILTIN_BUBBLE_STYLES, BUILTIN_FRAME_STYLES } from '../public/style_render.js';
import { askStoryEngine, extractJsonBlock } from './story_writer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STYLES_PATH = path.resolve(__dirname, '../vault/styles.json');

function ensureStylesFile() {
  fs.mkdirSync(path.dirname(STYLES_PATH), { recursive: true });
  if (!fs.existsSync(STYLES_PATH)) {
    fs.writeFileSync(STYLES_PATH, JSON.stringify({ customBubbles: [], customFrames: [] }, null, 2), 'utf8');
  }
}

export function readCustomStyles() {
  ensureStylesFile();
  try {
    const raw = JSON.parse(fs.readFileSync(STYLES_PATH, 'utf8'));
    return {
      customBubbles: Array.isArray(raw.customBubbles) ? raw.customBubbles : [],
      customFrames: Array.isArray(raw.customFrames) ? raw.customFrames : [],
    };
  } catch {
    return { customBubbles: [], customFrames: [] };
  }
}

export function writeCustomStyles(data) {
  ensureStylesFile();
  fs.writeFileSync(
    STYLES_PATH,
    JSON.stringify(
      {
        customBubbles: Array.isArray(data.customBubbles) ? data.customBubbles : [],
        customFrames: Array.isArray(data.customFrames) ? data.customFrames : [],
      },
      null,
      2,
    ),
    'utf8',
  );
}

export function getAllStyles() {
  const { customBubbles, customFrames } = readCustomStyles();
  return {
    bubbleStyles: [...BUILTIN_BUBBLE_STYLES, ...customBubbles],
    frameStyles: [...BUILTIN_FRAME_STYLES, ...customFrames],
  };
}

export function deleteCustomStyle(kind, id) {
  const data = readCustomStyles();
  if (kind === 'bubble') {
    data.customBubbles = data.customBubbles.filter((b) => b.id !== id);
  } else if (kind === 'frame') {
    data.customFrames = data.customFrames.filter((f) => f.id !== id);
  }
  writeCustomStyles(data);
  return getAllStyles();
}

function clamp(n, min, max, fallback) {
  const num = Number(n);
  return Number.isFinite(num) ? Math.max(min, Math.min(max, num)) : fallback;
}

function sanitizeBubbleSpec(raw, fallbackTitle = 'AI 말풍선') {
  const mode = ['svg', 'box', 'narration'].includes(raw.mode) ? raw.mode : raw.svgPaths?.length ? 'svg' : 'box';
  const id = `ai_bub_${Date.now().toString(36).slice(-5)}`;
  const tailMode = ['standard', 'dots', 'none'].includes(raw.tailMode) ? raw.tailMode : mode === 'svg' ? 'none' : 'standard';
  const svgPaths = Array.isArray(raw.svgPaths)
    ? raw.svgPaths
        .filter((el) => el && ['path', 'polygon', 'rect', 'circle', 'ellipse'].includes(String(el.tag).toLowerCase()))
        .slice(0, 8)
    : [];

  return {
    id,
    name: String(raw.name || fallbackTitle).trim().slice(0, 28),
    description: String(raw.description || '').trim(),
    mode: mode === 'svg' && svgPaths.length === 0 ? 'box' : mode,
    svgViewBox: String(raw.svgViewBox || '0 0 300 150'),
    svgPaths,
    bg: String(raw.bg || '#ffffff'),
    textColor: String(raw.textColor || '#111216'),
    borderColor: String(raw.borderColor || '#111216'),
    accentColor: raw.accentColor ? String(raw.accentColor) : undefined,
    glow: raw.glow ? String(raw.glow) : undefined,
    borderWidth: clamp(raw.borderWidth, 1, 8, 3),
    borderStyle: raw.borderStyle === 'dashed' ? 'dashed' : 'solid',
    borderRadius: clamp(raw.borderRadius, 0, 50, 24),
    tailMode,
    fontWeight: clamp(raw.fontWeight, 400, 900, 800),
    isCustom: true,
  };
}

function sanitizeFrameSpec(raw, fallbackTitle = 'AI 프레임') {
  const id = `ai_frm_${Date.now().toString(36).slice(-5)}`;
  let clipPoints = null;
  if (Array.isArray(raw.clipPoints) && raw.clipPoints.length >= 3) {
    clipPoints = raw.clipPoints
      .slice(0, 12)
      .map((pt) => (Array.isArray(pt) ? [clamp(pt[0], 0, 100, 0), clamp(pt[1], 0, 100, 0)] : [0, 0]));
  }
  return {
    id,
    name: String(raw.name || fallbackTitle).trim().slice(0, 30),
    description: String(raw.description || '').trim(),
    fullWidth: raw.fullWidth !== false,
    borderWidth: clamp(raw.borderWidth, 0, 8, clipPoints ? 3 : 0),
    borderColor: String(raw.borderColor || '#121318'),
    slantMode: 'none',
    clipPoints,
    fadeTopPct: clamp(raw.fadeTopPct, 0, 55, 0),
    fadeBottomPct: clamp(raw.fadeBottomPct, 0, 75, 0),
    fadeLeftPct: clamp(raw.fadeLeftPct, 0, 40, 0),
    fadeRightPct: clamp(raw.fadeRightPct, 0, 40, 0),
    defaultHeight: clamp(raw.defaultHeight, 260, 1250, 900),
    defaultSlantDeg: 0,
    isCustom: true,
  };
}

export async function generateCustomBubbleWithAI({ project, prompt, log = () => {} }) {
  const userDesc = String(prompt || '').trim();
  if (!userDesc) throw new Error('원하는 말풍선 설명을 입력해 주세요.');

  const aiPrompt = [
    '너는 웹툰 벡터/CSS UI 디자이너다. 외부 도구나 파일 수정 없이, 사용자가 요청한 말풍선 스타일을 즉시 렌더링 가능한 순수 JSON 코드블록(```json ... ```) 하나로만 응답하라.',
    `사용자 요청: "${userDesc}"`,
    '',
    'JSON 스키마:',
    '{',
    '  "name": "짧은 한국어 스타일명 (예: 얼음 결정 날카로운 말풍선)",',
    '  "description": "특징 1줄",',
    '  "mode": "svg" 또는 "box",',
    '  "svgViewBox": "0 0 300 150", // mode가 svg일 때',
    '  "svgPaths": [ // mode가 svg일 때: path, polygon, rect, circle, ellipse 배열 (중앙 50~250, 35~115 영역에 글자가 잘 들어가도록 크게 그릴 것)',
    '    { "tag": "polygon", "points": "...", "fill": "#ffffff", "stroke": "#111216", "strokeWidth": 4 }',
    '  ],',
    '  "bg": "#ffffff",',
    '  "textColor": "#111216",',
    '  "borderColor": "#111216",',
    '  "borderWidth": 3,',
    '  "borderStyle": "solid" 또는 "dashed",',
    '  "borderRadius": 24,',
    '  "glow": "선택사항 rgba(0,210,255,0.45)",',
    '  "tailMode": "standard" | "dots" | "none",',
    '  "fontWeight": 800',
    '}',
  ].join('\n');

  const res = await askStoryEngine({ project, prompt: aiPrompt, log });
  const parsed = extractJsonBlock(res.reply);
  const spec = sanitizeBubbleSpec(parsed, userDesc.slice(0, 20));
  const data = readCustomStyles();
  data.customBubbles.push(spec);
  writeCustomStyles(data);
  return { style: spec, ...getAllStyles() };
}

export async function generateCustomFrameWithAI({ project, prompt, log = () => {} }) {
  const userDesc = String(prompt || '').trim();
  if (!userDesc) throw new Error('원하는 프레임 형태 설명을 입력해 주세요.');

  const aiPrompt = [
    '너는 웹툰 컷 레이아웃 디자이너다. 외부 도구나 파일 수정 없이, 사용자가 요청한 비정형 웹툰 프레임 형태를 순수 JSON 코드블록(```json ... ```) 하나로만 응답하라.',
    `사용자 요청: "${userDesc}"`,
    '',
    '참고 규칙:',
    '- clipPoints는 0~100(%) 좌표 배열이다. [0,0]=좌상단, [100,0]=우상단, [100,100]=우하단, [0,100]=좌하단.',
    '- 예: 아래 오른쪽이 길게 내려가는 프레임은 [[0,0],[100,0],[100,100],[0,76]].',
    '- 아래 왼쪽이 길게 내려가는 프레임은 [[0,0],[100,0],[100,76],[0,100]].',
    '- 단순 사각형 투명 그라데이션 프레임이면 clipPoints를 null로 두고 fadeBottomPct(예: 40)나 fadeTopPct를 설정하라.',
    '- clipPoints와 fadeBottomPct를 동시에 조합할 수도 있다.',
    '',
    'JSON 스키마:',
    '{',
    '  "name": "짧은 한국어 프레임명 (예: 우측 하단 급강하+페이드 컷)",',
    '  "description": "연출 용도 1줄",',
    '  "fullWidth": true,',
    '  "borderWidth": 0~5 (페이드 컷이면 0, 선명한 컷이면 3),',
    '  "borderColor": "#121318",',
    '  "clipPoints": [[xPct, yPct], ...] 또는 null,',
    '  "fadeTopPct": 0~50,',
    '  "fadeBottomPct": 0~70,',
    '  "fadeLeftPct": 0~35,',
    '  "fadeRightPct": 0~35,',
    '  "defaultHeight": 320~1150',
    '}',
  ].join('\n');

  const res = await askStoryEngine({ project, prompt: aiPrompt, log });
  const parsed = extractJsonBlock(res.reply);
  const spec = sanitizeFrameSpec(parsed, userDesc.slice(0, 20));
  const data = readCustomStyles();
  data.customFrames.push(spec);
  writeCustomStyles(data);
  return { style: spec, ...getAllStyles() };
}
