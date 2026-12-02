import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { STYLE_PRESETS } from './seed_damo.mjs';

const execFileAsync = promisify(execFile);
const CAB_LIB = 'file:///C:/Users/User/.connect-ai/connect-ai-browser/0.7.0/lib/index.mjs';
const FFMPEG = 'C:/ffmpeg-7.1.1-essentials_build/bin/ffmpeg.exe';
const FFPROBE = 'C:/ffmpeg-7.1.1-essentials_build/bin/ffprobe.exe';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function buildCastSheetPrompt(project, member) {
  const style = STYLE_PRESETS[project.stylePreset] || STYLE_PRESETS.S1;
  const prog = member?.progression || {};
  const deltaBlock = prog.appearanceDelta
    ? `Episode Evolution / New Marks (${prog.stageTitle || ''}): ${prog.appearanceDelta}.`
    : '';
  return [
    style.promptRule,
    'STRICT PROHIBITION: ZERO text, ZERO Korean/English/Chinese letters, ZERO labels, ZERO comic frames.',
    'Create a crisp Character Model & Expression Reference Sheet on flat warm off-white parchment paper.',
    `Character Name/Role: ${member?.name || 'Protagonist'} (${member?.role || '주연'}).`,
    `Casting: ${member?.casting || project.crew?.casting || ''}.`,
    `Makeup & signature marks: ${member?.makeup || project.crew?.makeup || ''}.`,
    `Stylist wardrobe lock: ${member?.stylist || project.crew?.stylist || ''}.`,
    deltaBlock,
    'Upper row: three full-body turnaround poses (front, 3/4 stance, clean side profile).',
    'Lower row: three expressive portrait heads showing graphic line-and-plane emotions (stoic calm gaze, fierce shadow-split glare, intense battle cry/laugh). Pure illustration sheet, zero words.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildCharacterPrompt(project) {
  const primary = Array.isArray(project.cast) && project.cast.length ? project.cast[0] : null;
  return buildCastSheetPrompt(project, primary);
}

export function buildLocationPrompt(project, loc = null) {
  const style = STYLE_PRESETS[project.stylePreset] || STYLE_PRESETS.S1;
  const targetLoc = loc || project.locations?.[0] || {
    name: '주요 배경',
    description: project.crew?.artDirector || '',
    mood: '',
  };
  return [
    style.promptRule,
    'STRICT PROHIBITION: EMPTY SET WITH ZERO CHARACTERS AND ZERO TEXT.',
    'Vertical 4:5 portrait Webtoon master background set illustration.',
    `Location Name: ${targetLoc.name || ''}`,
    `Art Director Location Lock: ${targetLoc.description || project.crew?.artDirector || ''}.`,
    targetLoc.mood ? `Atmosphere & Lighting: ${targetLoc.mood}.` : '',
    'Bold comic ink linework and hard graphic shadow planes — NO soft blurry 3D airbrushing.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildSkillFxSheetPrompt(project, skill) {
  const style = STYLE_PRESETS[project.stylePreset] || STYLE_PRESETS.S1;
  const owner = (project.cast || []).find((c) => c.id === skill?.ownerCastId);
  return [
    style.promptRule,
    'ISOLATED VFX & MAGIC CIRCLE ASSET SHEET ONLY. STRICT PROHIBITION: ZERO HUMANS, ZERO CHARACTERS, ZERO MONKS, ZERO FACES, ZERO FISTS, ZERO CAVES, ZERO TEXT, ZERO LETTERS.',
    'Ignore any previous character artwork. Draw ONLY the standalone spell / magic circle / aura visual effect floating cleanly on a flat pure matte black background (#0c0d12).',
    `Technique / Spell Name: ${skill?.name || 'Signature Ability'} (${skill?.category || '무술/마법'}) | Caster Theme: ${owner?.name || 'Caster'}.`,
    `Exact Color Palette Lock: ${skill?.colorPalette || 'white-gold & cyan'}.`,
    `Geometric Motif & Magic Circle / Brush Aura Shape Lock: ${skill?.motifDesc || ''}.`,
    `Power Scaling Visual Rule (Weak vs Full-Power MUST preserve identical geometric pattern & color): ${skill?.intensityRule || ''}.`,
    'Top half: Low-intensity / quick cast version (subtle single rune ring or thin localized crack/beam). Bottom half: Full-power maximum output version (expanded multi-ring concentric octagonal magic circle / radiant pillar using the EXACT SAME geometry and color motif). Zero people, zero words.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildCutPrompt(project, scene) {
  const style = STYLE_PRESETS[project.stylePreset] || STYLE_PRESETS.S1;
  const aspectHint =
    scene.aspect === '16:9'
      ? 'Widescreen 16:9 horizontal cinematic webtoon panel, edge-to-edge full bleed.'
      : scene.aspect === '9:16'
        ? 'Tall 9:16 vertical panoramic webtoon cut, edge-to-edge full bleed.'
        : 'Vertical 4:5 edge-to-edge full bleed webtoon cut.';
  const castList = Array.isArray(project.cast) && project.cast.length ? project.cast : [];
  const activeCast = scene.castIds?.length
    ? castList.filter((c) => scene.castIds.includes(c.id))
    : castList.slice(0, 1);
  const castBlock = activeCast.length
    ? activeCast
        .map((c) => {
          const d = c.progression?.appearanceDelta ? ` | Episode Growth(${c.progression.stageTitle || ''}): ${c.progression.appearanceDelta}` : '';
          return `- ${c.name} (${c.role}): ${c.casting} | ${c.makeup} | ${c.stylist}${d}`;
        })
        .join('\n')
    : `Identity Lock: ${project.crew?.casting || ''} | ${project.crew?.makeup || ''} | ${project.crew?.stylist || ''}.`;
  const activeSkills = (project.skills || []).filter((sk) => (scene.skillIds || []).includes(sk.id));
  const skillBlock = activeSkills.length
    ? 'Signature Skills & Magic Circle / FX Consistency Lock (MUST keep identical color palette, brush texture, and magic circle/motif geometry whether weak or strong):\n' +
      activeSkills
        .map((sk) => `- [${sk.name} (${sk.category})]: Color=[${sk.colorPalette}] | Motif=[${sk.motifDesc}] | Scale Rule=[${sk.intensityRule}]`)
        .join('\n')
    : '';
  const extrasRule =
    scene.extrasMode === 'silhouette'
      ? 'Background Extras Rule: Render minor soldiers/crowd strictly as stark dark ink shadow silhouettes or obscured helmeted figures in the background so focus stays 100% on the named cast.'
      : scene.extrasMode === 'named'
        ? `One-off Supporting Character in Scene: ${scene.extrasDesc || 'distinct secondary fantasy character with clear contrast'}.`
        : '';
  const locEntry =
    scene.locationId === 'none'
      ? null
      : (project.locations || []).find((l) => l.id === scene.locationId) || project.locations?.[0];
  const locLine = locEntry
    ? `Location Set (${locEntry.name}): ${locEntry.description}${locEntry.mood ? ` (${locEntry.mood})` : ''}.`
    : 'Background: Follow scene prompt action without locking to previous location.';
  return [
    style.promptRule,
    aspectHint,
    'Use attached reference images cleanly: attached character model sheets define exact faces and outfits; attached FX/magic-circle sheets (if provided) lock exact spell geometry, magic circle rings, and aura colors; attached location set defines architecture/palette; final pose mannequin defines framing and limb proportions.',
    locLine,
    `Characters in Cut:\n${castBlock}`,
    skillBlock,
    extrasRule,
    `Shot Spec (${scene.shotType || 'Cut'}): ${scene.promptAction || ''}`,
    'ZERO text, ZERO bubbles, ZERO sound effect letters inside the artwork.',
  ]
    .filter(Boolean)
    .join('\n');
}

export const ANATOMY_FIX_PRESETS = {
  neck: {
    label: '목·고개 각도 교정',
    instruction:
      'ANATOMY FIX (NECK & HEAD): Fix head-to-neck-to-shoulder alignment. Connect chin, sternocleidomastoid neck muscles, and collarbone naturally within realistic human neck rotation limits. Eliminate twisted/backwards neck or floating head.',
  },
  legs: {
    label: '다리·무릎 자세 교정',
    instruction:
      'ANATOMY FIX (LEGS & STANCE): Reconstruct pelvis, thighs, knees, shins, and feet with correct human proportions, natural knee joint bending direction, and solid weight distribution on the ground. Eliminate backwards knees or warped calves.',
  },
  hands: {
    label: '손·주먹·무기 교정',
    instruction:
      'ANATOMY FIX (HANDS & WRIST): Fix wrist angle, forearm foreshortening, and clean anatomical five-finger placement gripping fists, beads, or weapons naturally.',
  },
  pose: {
    label: '포즈 마네킹대로 재정렬',
    instruction:
      'POSE REALIGNMENT: Realign torso twist, shoulders, head direction, and limbs strictly to match the attached blue/red Pose Mannequin PNG while preserving character identity and style.',
  },
};

export function buildCutRevisionPrompt(project, scene, { fixNote = '', presetKey = '', keepBaseArt = true } = {}) {
  const basePrompt = buildCutPrompt(project, scene);
  const presetRule = ANATOMY_FIX_PRESETS[presetKey]?.instruction || '';
  const header = keepBaseArt
    ? [
        'SURGICAL ILLUSTRATION REVISION (IMAGE-TO-IMAGE FIX):',
        '1. The FIRST attached reference image is the current generated cut illustration. KEEP its art style, background composition, lighting, face identity, and intact clothing.',
        '2. The LAST attached reference image is the Pose Mannequin skeleton guide defining exact joint positions and gaze direction.',
        '3. SURGICALLY FIX ONLY the pose / anatomical defect described below, ensuring 100% natural human skeletal anatomy:',
      ]
    : [
        'CLEAN ANATOMICAL REDRAW (FIXING PREVIOUS BROKEN POSE):',
        'Redraw this cut cleanly from the attached character sheets, location set, FX sheet, and Pose Mannequin guide, strictly preventing any anatomical distortion:',
      ];

  return [
    ...header,
    presetRule,
    fixNote ? `Creator Correction Note: ${fixNote}` : '',
    '--- Scene & Style Consistency Spec ---',
    basePrompt,
  ]
    .filter(Boolean)
    .join('\n');
}

async function getGeneratedImages(page, minTurnIdx = 0) {
  return await page.evaluate((minIdx) => {
    const turns = [...document.querySelectorAll('main article, main [data-testid^="conversation-turn-"]')];
    const imgs =
      turns.length > 0 && minIdx > 0
        ? turns.slice(minIdx).flatMap((t) => [...t.querySelectorAll('img')])
        : [...document.querySelectorAll('main img')];
    return imgs
      .filter((img) => {
        const alt = String(img.alt || '').toLowerCase();
        if (alt.includes('avatar') || alt.includes('profile') || alt.includes('첨부') || alt.includes('uploaded')) return false;
        const isGenerated = alt.includes('생성된 이미지') || alt.includes('generated image');
        if (!isGenerated) return false;
        return img.complete && img.naturalWidth >= 450;
      })
      .map((img) => ({ src: img.src, w: img.naturalWidth, h: img.naturalHeight }));
  }, minTurnIdx);
}

async function waitComposer(page, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ok = await page.evaluate(() => !!document.querySelector('div.ProseMirror[contenteditable="true"]')).catch(() => false);
    if (ok) return true;
    const needsAuth = await page
      .evaluate(() => /log in|sign up|로그인|회원가입/i.test((document.body?.innerText || '').slice(0, 600)) && !document.querySelector('div.ProseMirror[contenteditable="true"]'))
      .catch(() => false);
    if (needsAuth) return false;
    await sleep(600);
  }
  return false;
}

async function saveBrowserImage(page, src, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  if (src.startsWith('blob:') || src.startsWith('data:')) {
    const b64 = await page.evaluate(async (url) => {
      const res = await fetch(url);
      const blob = await res.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }, src);
    fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
    return;
  }
  try {
    await page.fetch(src, { saveAs: outPath });
  } catch {
    const b64 = await page.evaluate(async (url) => {
      const res = await fetch(url, { credentials: 'include' });
      const blob = await res.blob();
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }, src);
    fs.writeFileSync(outPath, Buffer.from(b64, 'base64'));
  }
}

let forgeQueueTail = Promise.resolve();
let activeOrQueuedForge = 0;

export function runChatGPTImageJob(opts) {
  const ahead = activeOrQueuedForge;
  activeOrQueuedForge += 1;
  if (ahead > 0 && typeof opts?.log === 'function') {
    opts.log(`⏳ 앞선 ELDO 이미지 작업 ${ahead}건이 진행 중이라 충돌 방지를 위해 순서대로 대기 중입니다...`);
  }
  const exec = async () => {
    try {
      return await runChatGPTImageJobImpl(opts);
    } finally {
      activeOrQueuedForge = Math.max(0, activeOrQueuedForge - 1);
      await sleep(800);
    }
  };
  const next = forgeQueueTail.then(exec, exec);
  forgeQueueTail = next.catch(() => {});
  return next;
}

async function runChatGPTImageJobImpl({ projectId = 'default', threadUrl, prompt, refs = [], outPath, log = () => {} }) {
  const { connect } = await import(CAB_LIB);
  const cab = await connect({ agent: 'image' });
  const spaceName = `wt-forge-${String(projectId).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const task = await cab.taskSpace(spaceName);
  const page = task.page('p1');

  try {
    const url = threadUrl && threadUrl.includes('/c/') ? threadUrl : 'https://chatgpt.com/';
    log(`ChatGPT 접속 중: ${url}`);
    await page.goto(url);
    const ready = await waitComposer(page, 22000);
    if (!ready) {
      await task.handOff('ChatGPT 로그인이 필요합니다. 로그인을 완료한 뒤 다시 시도해 주세요.');
      throw new Error('AUTH_REQUIRED: ChatGPT 로그인 필요');
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
    await sleep(3500);
    const beforeTurnCount = await page
      .evaluate(() => document.querySelectorAll('main article, main [data-testid^="conversation-turn-"]').length)
      .catch(() => 0);
    const beforeSet = new Set((await getGeneratedImages(page, 0)).map((x) => x.src));

    if (refs.length > 0) {
      const tagged = await page.evaluate(() => {
        const all = [...document.querySelectorAll('input[type="file"]')];
        all.forEach((i) => i.removeAttribute('data-wt-file'));
        const pick =
          all.find((i) => i.closest('form') && String(i.accept || '').includes('image') && i.multiple) ||
          all.find((i) => i.closest('form') && i.multiple) ||
          all[all.length - 1];
        if (!pick) return false;
        pick.setAttribute('data-wt-file', '1');
        return true;
      });
      if (!tagged) throw new Error('ChatGPT 파일 첨부 입력란을 찾지 못했습니다.');
      await page.setInputFiles('input[data-wt-file="1"]', refs);
      log(`레퍼런스 이미지 ${refs.length}장 첨부 완료...`);
      await sleep(4200);
    }

    const editorSel = 'div.ProseMirror[contenteditable="true"]';
    await page.click(editorSel, { label: '스튜디오 프롬프트 입력' });
    await page.keyboard.paste(prompt);
    await sleep(500);
    const len = await page.evaluate((s) => (document.querySelector(s)?.innerText || '').trim().length, editorSel);
    if (len < 20) {
      await page.evaluate(
        ([s, txt]) => {
          const el = document.querySelector(s);
          if (!el) return;
          el.focus();
          document.execCommand('insertText', false, txt);
        },
        [editorSel, prompt],
      );
      await sleep(400);
    }

    const sendSel = 'button[data-testid="send-button"], button[aria-label*="보내기"], button[aria-label*="Send"]';
    let sendReady = false;
    for (let w = 0; w < 25; w++) {
      const canSend = await page.evaluate((s) => {
        const b = document.querySelector(s);
        return !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true';
      }, sendSel).catch(() => false);
      if (canSend) {
        sendReady = true;
        break;
      }
      await sleep(1000);
    }
    if (!sendReady) {
      throw new Error('ChatGPT 전송 버튼이 활성화되지 않았습니다. 첨부 업로드 또는 로그인 상태를 확인 후 다시 시도해 주세요.');
    }
    await page.click(sendSel, { label: '프롬프트 전송' });
    log('이미지 생성 대기 중 (보통 30~90초)...');

    const start = Date.now();
    let pick = null;
    let sawStop = false;
    while (Date.now() - start < 220_000) {
      await sleep(3000);
      const stopOn = await page.evaluate(() => !!document.querySelector('button[data-testid="stop-button"]')).catch(() => false);
      if (stopOn) sawStop = true;
      const fresh = (await getGeneratedImages(page, beforeTurnCount)).filter((x) => !beforeSet.has(x.src));
      const elapsed = Date.now() - start;
      if (fresh.length > 0 && !stopOn && (sawStop || elapsed >= 10000)) {
        await sleep(2500);
        const settled = (await getGeneratedImages(page, beforeTurnCount)).filter((x) => !beforeSet.has(x.src));
        pick = settled[settled.length - 1] || fresh[fresh.length - 1];
        break;
      }
      const sec = Math.round(elapsed / 1000);
      if (sec % 15 === 0) log(`생성 진행 중 (${sec}초)...`);
    }
    if (!pick) throw new Error('이미지 생성 시간이 초과되었습니다.');

    await saveBrowserImage(page, pick.src, outPath);
    const newThreadUrl = await page.url();
    log(`저장 완료 (${pick.w}x${pick.h}): ${path.basename(outPath)}`);
    await task.done();
    return { outPath, threadUrl: newThreadUrl, width: pick.w, height: pick.h };
  } finally {
    await cab.close().catch(() => {});
  }
}

export async function exportWebtoonBundle({ projectDir, previewUrl, maxSliceHeight = 1200, heroImageAbs }) {
  const outDir = path.join(projectDir, 'out');
  const slicesDir = path.join(outDir, 'slices');
  fs.mkdirSync(slicesDir, { recursive: true });
  for (const old of fs.readdirSync(slicesDir)) {
    fs.unlinkSync(path.join(slicesDir, old));
  }

  const fullPng = path.join(outDir, 'webtoon_full.png');
  const { connect } = await import(CAB_LIB);
  const cab = await connect({ agent: 'image' });
  const task = await cab.taskSpace('webtoon-studio-export');
  const page = task.page('p1');

  try {
    await page.goto(previewUrl);
    await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 20000 });
    const box = await page.evaluate(() => {
      const r = document.getElementById('webtoon-root').getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    });
    await page.screenshot({ path: fullPng, fullPage: true, clip: box });

    const { stdout } = await execFileAsync(FFPROBE, [
      '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', fullPng,
    ]);
    const info = JSON.parse(stdout);
    const totalW = info.streams?.[0]?.width || box.width;
    const totalH = info.streams?.[0]?.height || box.height;

    const slices = [];
    let y = 0;
    let idx = 1;
    while (y < totalH) {
      const sh = Math.min(maxSliceHeight, totalH - y);
      const name = `slice_${String(idx).padStart(2, '0')}.jpg`;
      const abs = path.join(slicesDir, name);
      await execFileAsync(FFMPEG, [
        '-y', '-i', fullPng, '-vf', `crop=${totalW}:${sh}:0:${y}`, '-q:v', '2', abs,
      ]);
      slices.push({ file: `out/slices/${name}`, width: totalW, height: sh, y });
      y += sh;
      idx++;
    }

    let teaserFile = '';
    if (heroImageAbs && fs.existsSync(heroImageAbs)) {
      const teaserAbs = path.join(outDir, 'sns_teaser_4x5.jpg');
      await execFileAsync(FFMPEG, [
        '-y', '-i', heroImageAbs,
        '-vf', 'scale=1080:1350:force_original_aspect_ratio=increase,crop=1080:1350',
        '-q:v', '2', teaserAbs,
      ]);
      teaserFile = 'out/sns_teaser_4x5.jpg';
    }

    return {
      fullPng: 'out/webtoon_full.png',
      width: totalW,
      height: totalH,
      slices,
      teaserFile,
    };
  } finally {
    await task.finish({ keep: [] }).catch(() => {});
    await cab.close().catch(() => {});
  }
}
