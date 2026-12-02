import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { POSE_PRESETS, renderPosePNG } from './lib/pose_render.mjs';
import { STYLE_PRESETS, createBlankProject, ensureIdeaVault, seedDamoPilotProject } from './lib/seed_damo.mjs';
import {
  deleteCustomStyle,
  generateCustomBubbleWithAI,
  generateCustomFrameWithAI,
  getAllStyles,
} from './lib/style_library.mjs';
import { buildWebtoonHTML } from './lib/webtoon_html.mjs';
import {
  ANATOMY_FIX_PRESETS,
  buildCastSheetPrompt,
  buildCharacterPrompt,
  buildCutPrompt,
  buildCutRevisionPrompt,
  buildLocationPrompt,
  buildSkillFxSheetPrompt,
  exportWebtoonBundle,
  runChatGPTImageJob,
} from './lib/forge.mjs';
import {
  applyStoryReflectionPlan,
  runDirectorStageScene,
  runLoopsAndNextEpisodeSync,
  runNovelChapterWrite,
  runStoryChatTurn,
  runStoryReflectionPlan,
  runStoryStructureSync,
  runStoryboardFromStory,
  translateFixNoteToEnglish,
} from './lib/story_writer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PROJECTS_DIR = path.join(__dirname, 'projects');
const VAULT_PATH = path.join(__dirname, 'vault', 'ideas.json');
const PORT = Number(process.env.PORT || 4310);

fs.mkdirSync(PROJECTS_DIR, { recursive: true });
ensureIdeaVault(VAULT_PATH);
seedDamoPilotProject(PROJECTS_DIR);

function readIdeas() {
  return ensureIdeaVault(VAULT_PATH).ideas || [];
}
function writeIdeas(ideas) {
  fs.mkdirSync(path.dirname(VAULT_PATH), { recursive: true });
  fs.writeFileSync(VAULT_PATH, JSON.stringify({ ideas }, null, 2));
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

const jobs = new Map();
function makeJob(label) {
  const id = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const rec = { id, label, status: 'running', logs: [], result: null, error: null, startedAt: new Date().toISOString() };
  jobs.set(id, rec);
  return rec;
}

function safeId(raw) {
  const clean = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!clean) throw new Error('유효하지 않은 ID입니다.');
  return clean;
}

function projectDirOf(id) {
  return path.join(PROJECTS_DIR, safeId(id));
}

function readProject(id) {
  const dir = projectDirOf(id);
  const p = path.join(dir, 'project.json');
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeProject(id, data) {
  const dir = projectDirOf(id);
  fs.mkdirSync(dir, { recursive: true });
  const targetJson = path.join(dir, 'project.json');
  const tmpJson = `${targetJson}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpJson, JSON.stringify(data, null, 2));
  fs.renameSync(tmpJson, targetJson);
  const prog = data.characterProgression || {};
  const castLines = (data.cast || [])
    .map((c) => {
      const cp = c.progression || {};
      return `### ${c.name} (${c.role || '출연'})\n- 외형: ${c.casting}\n- 특징/복장: ${c.makeup} / ${c.stylist}\n- 현재 단계: ${cp.stageTitle || '초기'}\n- 변화: ${cp.appearanceDelta || '없음'}\n- 누적 기록: ${(cp.episodeLog || []).join(' -> ') || '없음'}`;
    })
    .join('\n\n');
  const chatLines = (data.storyChat?.messages || [])
    .map((m) => `**${m.role === 'user' ? '나(작가)' : '스토리 작가'}**:\n${m.text}`)
    .join('\n\n---\n\n');
  const loopLines = (data.openLoops || [])
    .map((l) => `- [${l.status || '미해결'}] (${l.introducedIn || ''}) ${l.title}${l.resolutionNote ? ` → 회수: ${l.resolutionNote}` : ''}`)
    .join('\n');
  const md = [
    `# ${data.title} — ${data.episodeTitle}`,
    `- 폴더 ID: \`${id}\` | 시리즈: \`${data.seriesId || id}\` (${data.episodeNumber || 1}화)`,
    `- 장르: ${data.genre}`,
    '',
    `## 캐스팅 보드 & 배역별 인물 성장`,
    castLines || `- 단계: ${prog.stageTitle || '초기'} / 변화: ${prog.appearanceDelta || '없음'}`,
    '',
    `## 미해결 문제 · 떡밥 추적 원장`,
    loopLines || '(없음)',
    '',
    `## 확정 줄거리(시놉시스)`,
    data.storySynopsis || '(미작성)',
    '',
    `## 스토리 바이블 메모`,
    data.storyBible || '',
    '',
    `## 스토리 작가 대화 기록`,
    chatLines || '(대화 없음)',
  ].join('\n');
  fs.writeFileSync(path.join(dir, 'story_notes.md'), md, 'utf8');

  // Sync written novel chapters per sub-beat into projects/<id>/novel/
  const novelDir = path.join(dir, 'novel');
  fs.mkdirSync(novelDir, { recursive: true });
  const compiled = [`# ${data.title} — ${data.episodeTitle}\n`];
  for (const arc of data.arcs || []) {
    compiled.push(`## ${arc.title}\n`);
    for (const sb of arc.subBeats || []) {
      if (sb.novelText && sb.novelText.trim()) {
        const chMd = `# ${sb.title}\n\n${sb.novelText.trim()}\n`;
        fs.writeFileSync(path.join(novelDir, `${safeId(sb.id)}.md`), chMd, 'utf8');
        compiled.push(`### ${sb.title}\n\n${sb.novelText.trim()}\n`);
      }
    }
  }
  if (compiled.length > 1) {
    fs.writeFileSync(path.join(novelDir, 'novel_full.md'), compiled.join('\n'), 'utf8');
  }
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const ch of req) {
    total += ch.length;
    if (total > 8 * 1024 * 1024) throw new Error('Payload too large');
    chunks.push(ch);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function sendFile(res, absPath) {
  if (!fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(absPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(absPath).pipe(res);
}

function backupCutVersion(projDir, scene, note = '재생성 전 백업') {
  const rel = scene?.imageFile || `raw/${scene?.id}.png`;
  const abs = path.join(projDir, rel);
  if (!fs.existsSync(abs)) return null;
  const histRel = `raw/_history/${safeId(scene.id)}_${Date.now().toString(36)}.png`;
  const histAbs = path.join(projDir, histRel);
  fs.mkdirSync(path.dirname(histAbs), { recursive: true });
  fs.copyFileSync(abs, histAbs);
  scene.history ||= [];
  scene.history.unshift({ file: histRel, note, createdAt: new Date().toISOString() });
  if (scene.history.length > 8) {
    const dropped = scene.history.splice(8);
    for (const d of dropped) {
      const dAbs = path.join(projDir, d.file);
      if (fs.existsSync(dAbs)) fs.unlinkSync(dAbs);
    }
  }
  return histRel;
}

function collectCutRefs(proj, dir, scene, { includeExisting = false } = {}) {
  const refs = [];
  if (includeExisting) {
    const existingAbs = path.join(dir, scene.imageFile || `raw/${scene.id}.png`);
    if (fs.existsSync(existingAbs)) refs.push(existingAbs);
  }
  const activeCastIds = scene.castIds?.length ? scene.castIds : [proj.cast?.[0]?.id].filter(Boolean);
  for (const cid of activeCastIds) {
    const mem = proj.cast?.find((c) => c.id === cid);
    const mAbs = mem?.sheetFile ? path.join(dir, mem.sheetFile) : null;
    if (mAbs && fs.existsSync(mAbs)) refs.push(mAbs);
  }
  if (!refs.some((r) => !includeExisting || r !== refs[0])) {
    const charAbs = path.join(dir, proj.assets.characterSheet);
    if (fs.existsSync(charAbs)) refs.push(charAbs);
  }
  if (scene.locationId !== 'none') {
    const locObj = (proj.locations || []).find((l) => l.id === scene.locationId) || proj.locations?.[0];
    const locRel = locObj?.file || proj.assets.locationSet;
    const locAbs = locRel ? path.join(dir, locRel) : null;
    if (locAbs && fs.existsSync(locAbs)) refs.push(locAbs);
  }
  for (const sid of scene.skillIds || []) {
    const sk = (proj.skills || []).find((x) => x.id === sid);
    const fxAbs = sk?.fxSheetFile ? path.join(dir, sk.fxSheetFile) : null;
    if (fxAbs && fs.existsSync(fxAbs)) refs.push(fxAbs);
  }
  const poseAbs = path.join(dir, scene.poseFile);
  if (fs.existsSync(poseAbs)) refs.push(poseAbs);
  return refs;
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const pathname = decodeURIComponent(u.pathname);

    if (req.method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        ok: true,
        ffmpeg: fs.existsSync('C:/ffmpeg-7.1.1-essentials_build/bin/ffmpeg.exe'),
        eldoLib: fs.existsSync('C:/Users/User/.connect-ai/connect-ai-browser/0.7.0/lib/index.mjs'),
        storyEngine: process.env.ANTIGRAVITY_LS_ADDRESS ? 'Antigravity Gemini (직통)' : 'ELDO Gemini Web',
        projectsCount: fs.readdirSync(PROJECTS_DIR).filter((d) => fs.existsSync(path.join(PROJECTS_DIR, d, 'project.json'))).length,
      });
    }

    if (req.method === 'GET' && pathname === '/api/presets') {
      const { bubbleStyles, frameStyles } = getAllStyles();
      return sendJson(res, 200, {
        styles: STYLE_PRESETS,
        poses: POSE_PRESETS,
        anatomyPresets: ANATOMY_FIX_PRESETS,
        bubbleStyles,
        frameStyles,
      });
    }

    if (req.method === 'GET' && pathname === '/api/styles') {
      return sendJson(res, 200, getAllStyles());
    }
    if (req.method === 'POST' && pathname === '/api/styles/ai-bubble') {
      const body = await readJsonBody(req);
      const proj = (body.projectId && readProject(safeId(body.projectId))) || { id: 'studio', title: '웹툰 스튜디오' };
      const logs = [];
      const result = await generateCustomBubbleWithAI({
        project: proj,
        prompt: body.prompt,
        log: (m) => logs.push(m),
      });
      return sendJson(res, 201, { ok: true, logs, ...result });
    }
    if (req.method === 'POST' && pathname === '/api/styles/ai-frame') {
      const body = await readJsonBody(req);
      const proj = (body.projectId && readProject(safeId(body.projectId))) || { id: 'studio', title: '웹툰 스튜디오' };
      const logs = [];
      const result = await generateCustomFrameWithAI({
        project: proj,
        prompt: body.prompt,
        log: (m) => logs.push(m),
      });
      return sendJson(res, 201, { ok: true, logs, ...result });
    }
    const delStyleMatch = pathname.match(/^\/api\/styles\/(bubble|frame)\/([^/]+)$/);
    if (delStyleMatch && req.method === 'DELETE') {
      return sendJson(res, 200, { ok: true, ...deleteCustomStyle(delStyleMatch[1], delStyleMatch[2]) });
    }

    if (req.method === 'GET' && pathname === '/api/ideas') {
      return sendJson(res, 200, { ideas: readIdeas() });
    }
    if (req.method === 'POST' && pathname === '/api/ideas') {
      const body = await readJsonBody(req);
      const ideas = readIdeas();
      const item = {
        id: `idea_${Date.now().toString(36)}`,
        title: String(body.title || '').trim() || '새 소재',
        source: String(body.source || '').trim(),
        tags: Array.isArray(body.tags)
          ? body.tags
          : String(body.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
        note: String(body.note || '').trim(),
      };
      ideas.unshift(item);
      writeIdeas(ideas);
      return sendJson(res, 201, { idea: item, ideas });
    }
    const ideaMatch = pathname.match(/^\/api\/ideas\/([^/]+)$/);
    if (ideaMatch && req.method === 'DELETE') {
      const iid = ideaMatch[1];
      const ideas = readIdeas().filter((x) => x.id !== iid);
      writeIdeas(ideas);
      return sendJson(res, 200, { ok: true, ideas });
    }

    if (req.method === 'GET' && pathname === '/api/projects') {
      const list = fs
        .readdirSync(PROJECTS_DIR)
        .map((id) => readProject(id))
        .filter(Boolean)
        .map((p) => ({
          id: p.id,
          title: p.title,
          episodeTitle: p.episodeTitle,
          genre: p.genre,
          scenesCount: p.scenes?.length || 0,
        }));
      return sendJson(res, 200, { projects: list });
    }

    if (req.method === 'POST' && pathname === '/api/projects') {
      const body = await readJsonBody(req);
      const slug = safeId(body.id || `wt-${Date.now().toString(36)}`);
      if (fs.existsSync(path.join(projectDirOf(slug), 'project.json'))) {
        return sendJson(res, 409, { error: '이미 같은 ID의 프로젝트가 있습니다.' });
      }
      const proj = createBlankProject({ ...body, id: slug });
      const dir = projectDirOf(slug);
      fs.mkdirSync(path.join(dir, 'assets/poses'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'raw'), { recursive: true });
      fs.mkdirSync(path.join(dir, 'out/slices'), { recursive: true });
      renderPosePNG(POSE_PRESETS[proj.scenes[0].poseId], path.join(dir, proj.scenes[0].poseFile));
      writeProject(slug, proj);
      return sendJson(res, 201, { project: proj });
    }

    const projMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
    if (projMatch) {
      const id = safeId(projMatch[1]);
      if (req.method === 'GET') {
        const proj = readProject(id);
        return proj ? sendJson(res, 200, { project: proj }) : sendJson(res, 404, { error: '프로젝트 없음' });
      }
      if (req.method === 'PUT') {
        const prev = readProject(id);
        if (!prev) return sendJson(res, 404, { error: '프로젝트 없음' });
        const body = await readJsonBody(req);
        const updated = { ...prev, ...body, id };
        // 브라우저 구버전 상태가 서버의 최신 대화·단락을 실수로 덮어쓰지 않도록 보호
        const prevChatLen = prev.storyChat?.messages?.length || 0;
        const bodyChatLen = body.storyChat?.messages?.length || 0;
        if (prevChatLen > bodyChatLen && !body._forceStoryChat) {
          updated.storyChat = prev.storyChat;
        }
        writeProject(id, updated);
        return sendJson(res, 200, { project: updated });
      }
    }

    const mtimeMatch = pathname.match(/^\/api\/projects\/([^/]+)\/mtime$/);
    if (req.method === 'GET' && mtimeMatch) {
      const id = safeId(mtimeMatch[1]);
      const pj = path.join(projectDirOf(id), 'project.json');
      if (!fs.existsSync(pj)) return sendJson(res, 404, { error: '없음' });
      return sendJson(res, 200, { mtimeMs: Math.round(fs.statSync(pj).mtimeMs) });
    }

    const poseMatch = pathname.match(/^\/api\/projects\/([^/]+)\/pose$/);
    if (req.method === 'POST' && poseMatch) {
      const id = safeId(poseMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const sceneId = safeId(body.sceneId || 'cut_01');
      const poseSpec = body.poseSpec || POSE_PRESETS[body.presetId] || POSE_PRESETS.meditate;
      const relPose = `assets/poses/${sceneId}.png`;
      renderPosePNG(poseSpec, path.join(projectDirOf(id), relPose));
      proj.poseCustom = { ...(proj.poseCustom || {}), [sceneId]: poseSpec };
      const sc = proj.scenes?.find((s) => s.id === sceneId);
      if (sc) {
        sc.poseFile = relPose;
        if (poseSpec.id) sc.poseId = poseSpec.id;
      }
      writeProject(id, proj);
      return sendJson(res, 200, { ok: true, poseFile: relPose, project: proj });
    }

    const imgReqMatch = pathname.match(/^\/api\/projects\/([^/]+)\/image-requests$/);
    if (imgReqMatch) {
      const id = safeId(imgReqMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const reqFile = path.join(projectDirOf(id), 'image_requests.json');
      const readReqList = () => {
        try { return fs.existsSync(reqFile) ? JSON.parse(fs.readFileSync(reqFile, 'utf8')) : []; }
        catch { return []; }
      };
      if (req.method === 'GET') {
        return sendJson(res, 200, { requests: readReqList() });
      }
      if (req.method === 'POST') {
        const body = await readJsonBody(req);
        const list = readReqList();
        const item = {
          id: `imgreq_${Date.now()}`,
          createdAt: new Date().toISOString(),
          status: 'pending',
          kind: body.kind || 'cut',
          targetId: body.targetId || '',
          title: body.title || '',
          targetPath: body.targetPath || '',
          refs: Array.isArray(body.refs) ? body.refs : [],
          prompt: body.prompt || '',
          directorNote: body.directorNote || '',
          briefText: body.briefText || '',
        };
        list.unshift(item);
        fs.writeFileSync(reqFile, JSON.stringify(list.slice(0, 50), null, 2), 'utf8');
        return sendJson(res, 200, { ok: true, request: item, requests: list.slice(0, 50) });
      }
      if (req.method === 'DELETE') {
        fs.writeFileSync(reqFile, '[]', 'utf8');
        return sendJson(res, 200, { ok: true, requests: [] });
      }
    }

    // OpenManga식 회차·캐릭터·컷 모순(연속성) 자동 검사 + 원클릭 보정
    const continuityMatch = pathname.match(/^\/api\/projects\/([^/]+)\/continuity-check$/);
    if (req.method === 'POST' && continuityMatch) {
      const id = safeId(continuityMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const autoFix = !!body.autoFix;
      const dir = projectDirOf(id);
      const findings = [];
      let fixedCount = 0;

      const lead = proj.cast?.[0];
      const epNum = Number(proj.episodeNumber || 1);
      const storyText = `${proj.storySynopsis || ''} ${proj.storyDirection || ''} ${lead?.casting || ''} ${lead?.look || ''}`;
      const isTeenRejuvenated = epNum >= 2 && /10대|미소년|다르마|회춘/.test(storyText);

      // 1) 배역 시트 파일 존재 여부 및 1화/2화 시트 혼용 검사
      for (const c of proj.cast || []) {
        const rel = c.sheetFile || '';
        const abs = rel ? path.join(dir, rel) : '';
        if (!rel || !fs.existsSync(abs)) {
          findings.push({
            severity: 'high',
            where: `캐스팅 · ${c.name}`,
            message: `시트 이미지 파일(${rel || '미지정'})이 없습니다. 이미지 담당에게 시트 생성을 먼저 요청하세요.`,
          });
        }
        if (c.id === 'damo' && isTeenRejuvenated && rel === 'assets/character_sheet.png') {
          findings.push({
            severity: 'high',
            where: `캐스팅 · ${c.name}`,
            message: '2화 이상 회춘(10대 다르마) 설정인데 1화 40대 거구 시트(character_sheet.png)를 참조 중입니다.',
          });
        }
      }

      // 2) 컷별 castIds 누락 및 구버전/감독노트 충돌 검사
      for (const sc of proj.scenes || []) {
        if (!Array.isArray(sc.castIds) || !sc.castIds.length) {
          findings.push({
            severity: 'medium',
            where: sc.title || sc.id,
            message: '등장 배역(castIds)이 비어 있어 주연 시트 연결이 불명확합니다.',
          });
          if (autoFix && lead) {
            sc.castIds = [lead.id];
            fixedCount++;
          }
        }
        const pa = sc.promptAction || '';
        if (isTeenRejuvenated && /\b(40s|late-40s|bearded|salt-and-pepper|hulking older)\b/i.test(pa)) {
          findings.push({
            severity: 'high',
            where: sc.title || sc.id,
            message: '다르마(10대 미소년) 회차인데 영문 프롬프트에 40대/수염(40s/bearded) 키워드가 남아 있습니다.',
          });
          if (autoFix) {
            sc.promptAction = pa
              .replace(/\b(late-40s|40s)\b/gi, 'late-teen')
              .replace(/\b(salt-and-pepper coarse beard|bearded jaw|bearded)\b/gi, 'clean-shaven youthful wolfish')
              .replace(/\bhulking older\b/gi, 'agile late-teen');
            fixedCount++;
          }
        }
        if (sc.directorNote && /염주.*(없|제거|비워|목에만)/.test(sc.directorNote) && /\b(wrist beads|beads around.*arm|beads on.*fist)\b/i.test(pa)) {
          findings.push({
            severity: 'medium',
            where: sc.title || sc.id,
            message: '감독 노트는 손목/팔 염주 제거인데 영문 프롬프트에 팔/손목 염주 표현이 남아 있습니다.',
          });
        }
      }

      if (autoFix && fixedCount > 0) {
        writeProject(id, proj);
      }
      return sendJson(res, 200, { ok: true, findings, fixedCount, project: proj });
    }

    // OpenManga식 부분 수정 마스크 PNG 저장
    const maskMatch = pathname.match(/^\/api\/projects\/([^/]+)\/mask$/);
    if (req.method === 'POST' && maskMatch) {
      const id = safeId(maskMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const sceneId = safeId(body.sceneId || 'cut_01');
      const dataUrl = String(body.dataUrl || '');
      const m = dataUrl.match(/^data:image\/png;base64,(.+)$/);
      if (!m) return sendJson(res, 400, { error: '유효한 PNG 마스크 데이터가 아닙니다.' });
      const relMask = `assets/masks/${sceneId}_mask.png`;
      const absMask = path.join(projectDirOf(id), relMask);
      fs.mkdirSync(path.dirname(absMask), { recursive: true });
      fs.writeFileSync(absMask, Buffer.from(m[1], 'base64'));
      const sc = (proj.scenes || []).find((s) => s.id === sceneId);
      if (sc) {
        sc.maskFile = relMask;
        writeProject(id, proj);
      }
      return sendJson(res, 200, { ok: true, maskFile: relMask, project: proj });
    }

    // 지피티(ELDO) 이미지 생성 경로 전면 차단 (이미지 담당 전담)
    if (req.method === 'POST' && /^\/api\/projects\/[^/]+\/forge\/(bible|cast|location|skill|cut|cut\/revise)$/.test(pathname)) {
      return sendJson(res, 410, {
        error: '외부 지피티(ELDO) 이미지 생성은 비활성화되었습니다. 05 생성실의 [이미지 담당 요청]을 사용해 주세요.',
      });
    }

    const bibleMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/bible$/);
    if (req.method === 'POST' && bibleMatch) {
      const id = safeId(bibleMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const kind = body.kind === 'location' ? 'location' : 'character';
      const relOut = kind === 'location' ? proj.assets.locationSet : proj.assets.characterSheet;
      const absOut = path.join(projectDirOf(id), relOut);
      const prompt =
        body.prompt || (kind === 'location' ? buildLocationPrompt(proj) : buildCharacterPrompt(proj));

      const job = makeJob(`${id}:${kind}`);
      (async () => {
        try {
          const r = await runChatGPTImageJob({
            projectId: `${id}-bible-${kind}`,
            threadUrl: null,
            prompt,
            refs: [],
            outPath: absOut,
            log: (msg) => job.logs.push(msg),
          });
          const latest = readProject(id);
          if (kind === 'character' && latest.cast?.[0]) latest.cast[0].threadUrl = r.threadUrl;
          if (kind === 'location' && latest.locations?.[0]) latest.locations[0].threadUrl = r.threadUrl;
          writeProject(id, latest);
          job.status = 'done';
          job.result = { outFile: relOut, width: r.width, height: r.height, threadUrl: r.threadUrl };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const castForgeMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/cast$/);
    if (req.method === 'POST' && castForgeMatch) {
      const id = safeId(castForgeMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const member = proj.cast?.find((c) => c.id === body.castId);
      if (!member) return sendJson(res, 404, { error: '캐스팅 보드 배역 없음' });
      const relOut = `assets/cast/${safeId(member.id)}_${Date.now().toString(36)}.png`;
      const absOut = path.join(projectDirOf(id), relOut);
      const prompt = body.prompt || buildCastSheetPrompt(proj, member);
      const targetThread = body.freshThread ? null : (member.threadUrl || null);

      const job = makeJob(`${id}:cast:${member.id}`);
      (async () => {
        try {
          const r = await runChatGPTImageJob({
            projectId: `${id}-cast-${safeId(member.id)}`,
            threadUrl: targetThread,
            prompt,
            refs: [],
            outPath: absOut,
            log: (m) => job.logs.push(m),
          });
          const latest = readProject(id);
          const lmIdx = latest.cast?.findIndex((c) => c.id === member.id) ?? -1;
          if (lmIdx >= 0) {
            latest.cast[lmIdx].sheetFile = relOut;
            latest.cast[lmIdx].threadUrl = r.threadUrl;
            if (lmIdx === 0 && latest.assets) latest.assets.characterSheet = relOut;
          }
          writeProject(id, latest);
          job.status = 'done';
          job.result = { castId: member.id, sheetFile: relOut, width: r.width, height: r.height };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const locForgeMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/location$/);
    if (req.method === 'POST' && locForgeMatch) {
      const id = safeId(locForgeMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const loc = proj.locations?.find((l) => l.id === body.locationId) || proj.locations?.[0];
      if (!loc) return sendJson(res, 404, { error: '배경 세트 없음' });
      const relOut = `assets/locations/${safeId(loc.id)}_${Date.now().toString(36)}.png`;
      const absOut = path.join(projectDirOf(id), relOut);
      const prompt = body.prompt || buildLocationPrompt(proj, loc);
      const targetThread = body.freshThread ? null : (loc.threadUrl || null);

      const job = makeJob(`${id}:loc:${loc.id}`);
      (async () => {
        try {
          const r = await runChatGPTImageJob({
            projectId: `${id}-loc-${safeId(loc.id)}`,
            threadUrl: targetThread,
            prompt,
            refs: [],
            outPath: absOut,
            log: (m) => job.logs.push(m),
          });
          const latest = readProject(id);
          const llIdx = latest.locations?.findIndex((l) => l.id === loc.id) ?? -1;
          if (llIdx >= 0) {
            latest.locations[llIdx].file = relOut;
            latest.locations[llIdx].threadUrl = r.threadUrl;
            if (llIdx === 0 && latest.assets) latest.assets.locationSet = relOut;
          }
          writeProject(id, latest);
          job.status = 'done';
          job.result = { locationId: loc.id, file: relOut, width: r.width, height: r.height };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const skillForgeMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/skill$/);
    if (req.method === 'POST' && skillForgeMatch) {
      const id = safeId(skillForgeMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const skill = proj.skills?.find((s) => s.id === body.skillId) || proj.skills?.[0];
      if (!skill) return sendJson(res, 404, { error: '등록된 기술·마법 이펙트 없음' });
      const relOut = `assets/skills/${safeId(skill.id)}_${Date.now().toString(36)}.png`;
      const absOut = path.join(projectDirOf(id), relOut);
      const prompt = body.prompt || buildSkillFxSheetPrompt(proj, skill);
      const targetThread = body.freshThread !== false ? null : (skill.threadUrl || null);

      const job = makeJob(`${id}:skill:${skill.id}`);
      (async () => {
        try {
          const r = await runChatGPTImageJob({
            projectId: `${id}-skill-${safeId(skill.id)}`,
            threadUrl: targetThread,
            prompt,
            refs: [],
            outPath: absOut,
            log: (m) => job.logs.push(m),
          });
          const latest = readProject(id);
          const ls = latest.skills?.find((s) => s.id === skill.id);
          if (ls) {
            ls.fxSheetFile = relOut;
            ls.threadUrl = r.threadUrl;
          }
          writeProject(id, latest);
          job.status = 'done';
          job.result = { skillId: skill.id, fxSheetFile: relOut, width: r.width, height: r.height };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const directorStageMatch = pathname.match(/^\/api\/projects\/([^/]+)\/director\/stage$/);
    if (req.method === 'POST' && directorStageMatch) {
      const id = safeId(directorStageMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const targetAll = body.sceneId === 'ALL';
      const targets = targetAll
        ? (proj.scenes || []).filter(
            (s) =>
              (s.directorNote && s.directorNote.trim() && s.directorNote.trim() !== (s._stagedFromNote || '').trim()) ||
              /[가-힣]/.test(s.promptAction || '') ||
              !(s.promptAction || '').trim(),
          )
        : [(proj.scenes || []).find((s) => s.id === body.sceneId)].filter(Boolean);

      if (!targets.length) {
        return sendJson(res, 200, { ok: true, stagedCount: 0, message: '새로 변환할 한글 지시가 없습니다.', project: proj });
      }

      let stagedDone = 0;
      for (const sc of targets) {
        const note = (!targetAll && body.koreanNote != null) ? String(body.koreanNote).trim() : (sc.directorNote || sc.promptAction || '').trim();
        if (!note) continue;
        sc.directorNote = note;
        const staged = await runDirectorStageScene({ project: proj, scene: sc, koreanNote: note });
        sc.shotType = staged.shotType || sc.shotType;
        sc.promptAction = staged.promptAction;
        sc.directorNoteSummary = staged.directorNoteSummary;
        sc._stagedFromNote = note;
        stagedDone++;
        writeProject(id, proj);
      }
      return sendJson(res, 200, {
        ok: true,
        stagedCount: stagedDone,
        scene: targetAll ? null : targets[0],
        project: proj,
      });
    }

    const cutMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/cut$/);
    if (req.method === 'POST' && cutMatch) {
      const id = safeId(cutMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const scene = proj.scenes?.find((s) => s.id === body.sceneId);
      if (!scene) return sendJson(res, 404, { error: '장면 없음' });

      const dir = projectDirOf(id);
      const relOut = scene.imageFile || `raw/${scene.id}.png`;
      const absOut = path.join(dir, relOut);

      const job = makeJob(`${id}:${scene.id}`);
      (async () => {
        try {
          const needsStage =
            !body.prompt &&
            Boolean(
              (scene.directorNote && scene.directorNote.trim() && scene.directorNote.trim() !== (scene._stagedFromNote || '').trim()) ||
              /[가-힣]/.test(scene.promptAction || ''),
            );
          if (needsStage) {
            const krInput = (scene.directorNote || scene.promptAction || '').trim();
            scene.directorNote = krInput;
            const staged = await runDirectorStageScene({
              project: proj,
              scene,
              koreanNote: krInput,
              log: (m) => job.logs.push(m),
            });
            scene.shotType = staged.shotType || scene.shotType;
            scene.promptAction = staged.promptAction;
            scene.directorNoteSummary = staged.directorNoteSummary;
            scene._stagedFromNote = krInput;
            const synced = readProject(id);
            const ssc = synced?.scenes?.find((s) => s.id === scene.id);
            if (ssc) {
              ssc.directorNote = scene.directorNote;
              ssc.shotType = scene.shotType;
              ssc.promptAction = scene.promptAction;
              ssc.directorNoteSummary = scene.directorNoteSummary;
              ssc._stagedFromNote = scene._stagedFromNote;
              writeProject(id, synced);
            }
            job.logs.push(`🎬 AI 감독 자동 연출 완료: ${scene.directorNoteSummary}`);
          }
          const refs = collectCutRefs(proj, dir, scene, { includeExisting: false });
          const prompt = body.prompt || buildCutPrompt(proj, scene);
          const histSnapshot = backupCutVersion(dir, scene, '새로 생성 전 백업');
          const r = await runChatGPTImageJob({
            projectId: id,
            threadUrl: proj.threadUrl,
            prompt,
            refs,
            outPath: absOut,
            log: (msg) => job.logs.push(msg),
          });
          const latest = readProject(id);
          latest.threadUrl = r.threadUrl;
          const lsc = latest.scenes?.find((s) => s.id === scene.id);
          if (lsc) {
            lsc.imageFile = relOut;
            if (histSnapshot) lsc.history = scene.history;
          }
          writeProject(id, latest);
          job.status = 'done';
          job.result = { sceneId: scene.id, imageFile: relOut, width: r.width, height: r.height };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const reviseMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/cut\/revise$/);
    if (req.method === 'POST' && reviseMatch) {
      const id = safeId(reviseMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const scene = proj.scenes?.find((s) => s.id === body.sceneId);
      if (!scene) return sendJson(res, 404, { error: '장면 없음' });

      const keepBaseArt = body.keepBaseArt !== false;
      const fixNote = String(body.fixNote || '').trim();
      const presetKey = String(body.presetKey || '').trim();
      if (!fixNote && !presetKey) return sendJson(res, 400, { error: '수정할 내용이나 포즈·해부학 교정 프리셋을 선택해 주세요.' });

      const dir = projectDirOf(id);
      const relOut = scene.imageFile || `raw/${scene.id}.png`;
      const absOut = path.join(dir, relOut);

      const job = makeJob(`${id}:revise:${scene.id}`);
      (async () => {
        try {
          const needsStage = Boolean(
            (scene.directorNote && scene.directorNote.trim() && scene.directorNote.trim() !== (scene._stagedFromNote || '').trim()) ||
            /[가-힣]/.test(scene.promptAction || ''),
          );
          if (needsStage) {
            const krInput = (scene.directorNote || scene.promptAction || '').trim();
            scene.directorNote = krInput;
            const staged = await runDirectorStageScene({ project: proj, scene, koreanNote: krInput, log: (m) => job.logs.push(m) });
            scene.shotType = staged.shotType || scene.shotType;
            scene.promptAction = staged.promptAction;
            scene.directorNoteSummary = staged.directorNoteSummary;
            scene._stagedFromNote = krInput;
          }
          const translatedFix = fixNote
            ? await translateFixNoteToEnglish({ project: proj, scene, fixNote, log: (m) => job.logs.push(m) })
            : '';
          const refs = collectCutRefs(proj, dir, scene, { includeExisting: keepBaseArt });
          const prompt = buildCutRevisionPrompt(proj, scene, { fixNote: translatedFix, presetKey, keepBaseArt });
          const label = [ANATOMY_FIX_PRESETS[presetKey]?.label, fixNote].filter(Boolean).join(' · ');
          const histSnapshot = backupCutVersion(dir, scene, `수정 전 (${label.slice(0, 36)})`);
          job.logs.push(`수정 지시: ${label} | 기존 그림 참조=${keepBaseArt ? '예' : '아니오'}`);
          const r = await runChatGPTImageJob({
            projectId: id,
            threadUrl: proj.threadUrl,
            prompt,
            refs,
            outPath: absOut,
            log: (msg) => job.logs.push(msg),
          });
          const latest = readProject(id);
          latest.threadUrl = r.threadUrl;
          const lsc = latest.scenes?.find((s) => s.id === scene.id);
          if (lsc) {
            lsc.imageFile = relOut;
            lsc.lastFixNote = label;
            if (needsStage) {
              lsc.shotType = scene.shotType;
              lsc.promptAction = scene.promptAction;
              lsc.directorNoteSummary = scene.directorNoteSummary;
              lsc._stagedFromNote = scene._stagedFromNote;
            }
            if (histSnapshot) lsc.history = scene.history;
          }
          writeProject(id, latest);
          job.status = 'done';
          job.result = { sceneId: scene.id, imageFile: relOut, width: r.width, height: r.height, fix: label };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const revertMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/cut\/revert$/);
    if (req.method === 'POST' && revertMatch) {
      const id = safeId(revertMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const scene = proj.scenes?.find((s) => s.id === body.sceneId);
      if (!scene) return sendJson(res, 404, { error: '장면 없음' });
      const dir = projectDirOf(id);
      const histRel = String(body.historyFile || scene.history?.[0]?.file || '');
      const histAbs = path.resolve(dir, histRel);
      const histRoot = path.resolve(dir, 'raw/_history') + path.sep;
      if (!histRel || !histAbs.startsWith(histRoot) || !fs.existsSync(histAbs)) {
        return sendJson(res, 404, { error: '복원할 백업 이미지가 없습니다.' });
      }
      const tmpBuf = fs.readFileSync(histAbs);
      backupCutVersion(dir, scene, '복원 직전 버전 백업');
      const targetRel = scene.imageFile || `raw/${scene.id}.png`;
      const targetAbs = path.join(dir, targetRel);
      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
      fs.writeFileSync(targetAbs, tmpBuf);
      writeProject(id, proj);
      return sendJson(res, 200, { ok: true, imageFile: targetRel, project: proj });
    }

    const uploadMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/cut\/upload$/);
    if (req.method === 'POST' && uploadMatch) {
      const id = safeId(uploadMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const scene = proj.scenes?.find((s) => s.id === body.sceneId);
      if (!scene) return sendJson(res, 404, { error: '장면 없음' });
      const m = String(body.dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (!m) return sendJson(res, 400, { error: '유효한 PNG/JPG/WEBP 이미지 파일이 아닙니다.' });
      const dir = projectDirOf(id);
      backupCutVersion(dir, scene, String(body.note || '직접 수정본 업로드 전 백업'));
      const targetRel = scene.imageFile || `raw/${scene.id}.png`;
      const targetAbs = path.join(dir, targetRel);
      fs.mkdirSync(path.dirname(targetAbs), { recursive: true });
      fs.writeFileSync(targetAbs, Buffer.from(m[2], 'base64'));
      scene.imageFile = targetRel;
      writeProject(id, proj);
      return sendJson(res, 200, { ok: true, imageFile: targetRel, project: proj });
    }

    const assetUploadMatch = pathname.match(/^\/api\/projects\/([^/]+)\/forge\/asset\/upload$/);
    if (req.method === 'POST' && assetUploadMatch) {
      const id = safeId(assetUploadMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const kind = String(body.kind || '');
      const assetId = String(body.assetId || '');
      const m = String(body.dataUrl || '').match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i);
      if (!m) return sendJson(res, 400, { error: '유효한 PNG/JPG/WEBP 이미지 파일이 아닙니다.' });
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
      const dir = projectDirOf(id);
      const stamp = Date.now().toString(36);
      let relOut = '';

      if (kind === 'skill') {
        const sk = proj.skills?.find((s) => s.id === assetId);
        if (!sk) return sendJson(res, 404, { error: '기술/마법진 항목 없음' });
        relOut = `assets/skills/${safeId(sk.id)}_${stamp}.${ext}`;
        sk.fxSheetFile = relOut;
      } else if (kind === 'location') {
        const loc = proj.locations?.find((l) => l.id === assetId);
        if (!loc) return sendJson(res, 404, { error: '배경 세트 항목 없음' });
        relOut = `assets/locations/${safeId(loc.id)}_${stamp}.${ext}`;
        loc.file = relOut;
        if (proj.locations[0]?.id === loc.id && proj.assets) proj.assets.locationSet = relOut;
      } else if (kind === 'cast') {
        const mem = proj.cast?.find((c) => c.id === assetId);
        if (!mem) return sendJson(res, 404, { error: '캐스팅 배역 항목 없음' });
        relOut = `assets/cast/${safeId(mem.id)}_${stamp}.${ext}`;
        mem.sheetFile = relOut;
        if (proj.cast[0]?.id === mem.id && proj.assets) proj.assets.characterSheet = relOut;
      } else {
        return sendJson(res, 400, { error: '지원하지 않는 자산 종류입니다.' });
      }

      const absOut = path.join(dir, relOut);
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, Buffer.from(m[2], 'base64'));
      writeProject(id, proj);
      return sendJson(res, 200, { ok: true, kind, assetId, file: relOut, project: proj });
    }

    const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+)$/);
    if (req.method === 'GET' && jobMatch) {
      const rec = jobs.get(jobMatch[1]);
      return rec ? sendJson(res, 200, rec) : sendJson(res, 404, { error: '작업 없음' });
    }

    const storyChatMatch = pathname.match(/^\/api\/projects\/([^/]+)\/story\/chat$/);
    if (req.method === 'POST' && storyChatMatch) {
      const id = safeId(storyChatMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const userMessage = String(body.message || '').trim();
      if (!userMessage) return sendJson(res, 400, { error: '메시지를 입력해 주세요.' });

      proj.storyChat ||= { threadUrl: '', messages: [] };
      proj.storyChat.messages.push({ role: 'user', text: userMessage });
      writeProject(id, proj);

      const job = makeJob(`${id}:story-chat`);
      (async () => {
        try {
          const r = await runStoryChatTurn({
            project: proj,
            userMessage,
            ideas: readIdeas(),
            log: (m) => job.logs.push(m),
          });
          const latest = readProject(id);
          latest.storyChat ||= { threadUrl: '', messages: [] };
          latest.storyChat.threadUrl = r.threadUrl;
          latest.storyChat.messages.push({ role: 'assistant', text: r.reply });
          writeProject(id, latest);
          job.status = 'done';
          job.result = { reply: r.reply, threadUrl: r.threadUrl };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const organizeMatch = pathname.match(/^\/api\/projects\/([^/]+)\/story\/organize$/);
    if (req.method === 'POST' && organizeMatch) {
      const id = safeId(organizeMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const job = makeJob(`${id}:organize`);
      (async () => {
        try {
          const out = await runStoryStructureSync({
            project: proj,
            ideas: readIdeas(),
            log: (m) => job.logs.push(m),
          });
          const latest = readProject(id);
          latest.storyDirection = out.storyDirection;
          latest.arcs = out.arcs;
          if (!latest.activeSubBeatId && out.arcs[0]?.subBeats?.[0]) {
            latest.activeSubBeatId = out.arcs[0].subBeats[0].id;
          }
          writeProject(id, latest);
          job.status = 'done';
          job.result = { arcsCount: out.arcs.length };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const writeNovelMatch = pathname.match(/^\/api\/projects\/([^/]+)\/story\/write-novel$/);
    if (req.method === 'POST' && writeNovelMatch) {
      const id = safeId(writeNovelMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const subId = body.subBeatId || proj.activeSubBeatId;
      let targetArc = null;
      let targetSub = null;
      for (const a of proj.arcs || []) {
        const f = (a.subBeats || []).find((sb) => sb.id === subId);
        if (f) { targetArc = a; targetSub = f; break; }
      }
      if (!targetSub) {
        targetArc = proj.arcs?.[0];
        targetSub = targetArc?.subBeats?.[0];
      }
      if (!targetSub) return sendJson(res, 400, { error: '소단락을 먼저 추가해 주세요.' });

      const job = makeJob(`${id}:novel:${targetSub.id}`);
      (async () => {
        try {
          const r = await runNovelChapterWrite({
            project: proj,
            arc: targetArc,
            subBeat: targetSub,
            ideas: readIdeas(),
            log: (m) => job.logs.push(m),
          });
          const latest = readProject(id);
          for (const a of latest.arcs || []) {
            const f = (a.subBeats || []).find((sb) => sb.id === targetSub.id);
            if (f) {
              f.novelText = r.novelText;
              f.status = '소설 집필됨';
              latest.activeSubBeatId = f.id;
            }
          }
          writeProject(id, latest);
          job.status = 'done';
          job.result = { subBeatId: targetSub.id, chars: r.novelText.length, engine: r.engine };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const syncLoopsMatch = pathname.match(/^\/api\/projects\/([^/]+)\/story\/sync-loops$/);
    if (req.method === 'POST' && syncLoopsMatch) {
      const id = safeId(syncLoopsMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const job = makeJob(`${id}:sync-loops`);
      (async () => {
        try {
          const out = await runLoopsAndNextEpisodeSync({
            project: proj,
            ideas: readIdeas(),
            log: (m) => job.logs.push(m),
          });
          const latest = readProject(id);
          latest.openLoops = out.openLoops;
          latest.nextEpisodeHooks = out.nextEpisodeHooks;
          writeProject(id, latest);
          job.status = 'done';
          job.result = { loopsCount: out.openLoops.length, hooksCount: out.nextEpisodeHooks.length };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const storyboardMatch = pathname.match(/^\/api\/projects\/([^/]+)\/story\/to-storyboard$/);
    if (req.method === 'POST' && storyboardMatch) {
      const id = safeId(storyboardMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const autoRunArt = !!body.autoRunArt;
      const subId = body.subBeatId || proj.activeSubBeatId;
      let chosenSub = null;
      for (const a of proj.arcs || []) {
        const f = (a.subBeats || []).find((sb) => sb.id === subId);
        if (f) { chosenSub = f; break; }
      }

      const job = makeJob(`${id}:to-storyboard`);
      (async () => {
        try {
          const dir = projectDirOf(id);
          const { parsed, scenes, threadUrl } = await runStoryboardFromStory({
            project: proj,
            projectDir: dir,
            subBeat: chosenSub,
            ideas: readIdeas(),
            log: (m) => job.logs.push(m),
          });
          let latest = readProject(id);
          latest.storyChat ||= { threadUrl: '', messages: [] };
          if (threadUrl && !threadUrl.startsWith('antigravity://')) latest.storyChat.threadUrl = threadUrl;
          if (parsed.title) latest.title = parsed.title;
          if (parsed.episodeTitle) latest.episodeTitle = parsed.episodeTitle;
          if (parsed.storySynopsis) latest.storySynopsis = parsed.storySynopsis;
          if (parsed.crew) latest.crew = { ...latest.crew, ...parsed.crew };
          latest.scenes = scenes;
          if (chosenSub) {
            for (const a of latest.arcs || []) {
              const f = (a.subBeats || []).find((sb) => sb.id === chosenSub.id);
              if (f) f.status = '웹툰 각색 완료';
            }
          }
          writeProject(id, latest);
          job.logs.push(`감독 콘티 ${scenes.length}컷 및 포즈 마네킹 ${scenes.length}종 생성 완료!`);

          if (autoRunArt) {
            // 지피티(ELDO) 자동 실행 완전 차단: 대신 이미지 담당(image-generator) 대기열에 전 컷을 일괄 등록
            const reqFile = path.join(dir, 'image_requests.json');
            let reqList = [];
            try { reqList = fs.existsSync(reqFile) ? JSON.parse(fs.readFileSync(reqFile, 'utf8')) : []; } catch { reqList = []; }
            for (const sc of latest.scenes) {
              const refs = [];
              if (latest.assets?.characterSheet) refs.push(`projects/${id}/${latest.assets.characterSheet}`);
              const loc = (latest.locations || []).find((l) => l.id === sc.locationId);
              if (loc?.file) refs.push(`projects/${id}/${loc.file}`);
              (sc.skillIds || []).forEach((sid) => {
                const sk = (latest.skills || []).find((k) => k.id === sid);
                if (sk?.fxSheetFile) refs.push(`projects/${id}/${sk.fxSheetFile}`);
              });
              if (sc.poseFile) refs.push(`projects/${id}/${sc.poseFile}`);
              const targetPath = `projects/${id}/${sc.imageFile || `raw/${sc.id}.png`}`;
              const prompt = sc.promptAction || sc.title;
              const directorNote = sc.directorNote || '';
              const briefText = [
                `[이미지 담당 작업 지시] ${latest.title} (${id}) - 컷 원화 · ${sc.title}`,
                `• 저장 대상 경로: ${targetPath}`,
                refs.length ? `• 참조 시트:\n  - ${refs.join('\n  - ')}` : '',
                `• 연출 프롬프트: ${prompt}`,
                directorNote ? `• 감독 노트: ${directorNote}` : '',
                `• 공통 규칙: 대사·말풍선·텍스트 금지, S1 거친 무협 먹선+명암 분할 유지.`,
              ].filter(Boolean).join('\n');
              reqList.unshift({
                id: `imgreq_${Date.now()}_${sc.id}`,
                createdAt: new Date().toISOString(),
                status: 'pending',
                kind: 'cut',
                targetId: sc.id,
                title: `컷 원화 · ${sc.title}`,
                targetPath,
                refs,
                prompt,
                directorNote,
                briefText,
              });
            }
            fs.writeFileSync(reqFile, JSON.stringify(reqList.slice(0, 50), null, 2), 'utf8');
            job.logs.push(`[이미지 담당 전환] 지피티(ELDO)는 비활성화되었습니다. ${latest.scenes.length}컷 전체를 이미지 담당 대기열에 자동 등록했습니다!`);
          }

          job.status = 'done';
          job.result = { scenesCount: scenes.length, autoRunArt };
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const reflectPreviewMatch = pathname.match(/^\/api\/projects\/([^/]+)\/story\/reflect\/preview$/);
    if (req.method === 'POST' && reflectPreviewMatch) {
      const id = safeId(reflectPreviewMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const job = makeJob(`${id}:reflect-preview`);
      (async () => {
        try {
          const out = await runStoryReflectionPlan({
            project: proj,
            ideas: readIdeas(),
            log: (m) => job.logs.push(m),
          });
          job.status = 'done';
          job.result = out;
        } catch (err) {
          job.status = 'error';
          job.error = err.message;
        }
      })();
      return sendJson(res, 202, { jobId: job.id });
    }

    const reflectApplyMatch = pathname.match(/^\/api\/projects\/([^/]+)\/story\/reflect\/apply$/);
    if (req.method === 'POST' && reflectApplyMatch) {
      const id = safeId(reflectApplyMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const { project: updated, summaryCounts } = applyStoryReflectionPlan(proj, body.selections || {});
      writeProject(id, updated);

      if (body.rewriteNovelSubBeatId) {
        let targetArc = null;
        let targetSub = null;
        for (const a of updated.arcs || []) {
          const f = (a.subBeats || []).find((sb) => sb.id === body.rewriteNovelSubBeatId);
          if (f) { targetArc = a; targetSub = f; break; }
        }
        if (targetSub) {
          const job = makeJob(`${id}:reflect-novel:${targetSub.id}`);
          (async () => {
            try {
              job.logs.push(`반영된 설정 기준으로 [${targetSub.title}] 웹소설 재집필 중...`);
              const r = await runNovelChapterWrite({
                project: updated,
                arc: targetArc,
                subBeat: targetSub,
                ideas: readIdeas(),
                log: (m) => job.logs.push(m),
              });
              const latest = readProject(id);
              for (const a of latest.arcs || []) {
                const f = (a.subBeats || []).find((sb) => sb.id === targetSub.id);
                if (f) {
                  f.novelText = r.novelText;
                  f.status = '소설 집필됨';
                  latest.activeSubBeatId = f.id;
                }
              }
              writeProject(id, latest);
              job.status = 'done';
              job.result = { summaryCounts, subBeatId: targetSub.id, chars: r.novelText.length };
            } catch (err) {
              job.status = 'error';
              job.error = err.message;
            }
          })();
          return sendJson(res, 200, { ok: true, project: updated, summaryCounts, jobId: job.id });
        }
      }

      return sendJson(res, 200, { ok: true, project: updated, summaryCounts });
    }

    const nextEpMatch = pathname.match(/^\/api\/projects\/([^/]+)\/next-episode$/);
    if (req.method === 'POST' && nextEpMatch) {
      const id = safeId(nextEpMatch[1]);
      const prev = readProject(id);
      if (!prev) return sendJson(res, 404, { error: '원본 프로젝트 없음' });
      const body = await readJsonBody(req);
      const series = safeId(prev.seriesId || id.replace(/-ep\d+$/, ''));
      const nextNum = Number(prev.episodeNumber || 1) + 1;
      let nextId = `${series}-ep${String(nextNum).padStart(2, '0')}`;
      while (fs.existsSync(path.join(projectDirOf(nextId), 'project.json'))) {
        nextId += `_${Date.now().toString(36).slice(-2)}`;
      }
      const nextDir = projectDirOf(nextId);
      fs.mkdirSync(path.join(nextDir, 'assets/poses'), { recursive: true });
      fs.mkdirSync(path.join(nextDir, 'raw'), { recursive: true });
      fs.mkdirSync(path.join(nextDir, 'out/slices'), { recursive: true });

      const prevDir = projectDirOf(id);
      const copyAsset = (rel) => {
        if (!rel) return;
        const s = path.join(prevDir, rel);
        const d = path.join(nextDir, rel);
        if (fs.existsSync(s)) {
          fs.mkdirSync(path.dirname(d), { recursive: true });
          fs.copyFileSync(s, d);
        }
      };
      copyAsset(prev.assets?.characterSheet);
      copyAsset(prev.assets?.locationSet);
      for (const mem of prev.cast || []) {
        copyAsset(mem.sheetFile);
      }
      for (const loc of prev.locations || []) {
        copyAsset(loc.file);
      }
      for (const sk of prev.skills || []) {
        copyAsset(sk.fxSheetFile);
      }

      const prevProg = prev.characterProgression || {};
      const milestone = body.prevMilestone || `[${prev.episodeNumber || 1}화] ${prev.storySynopsis || prev.episodeTitle}`;
      const nextEpLog = [...(prevProg.episodeLog || []), milestone];

      const nextCast = (prev.cast || []).map((mem, i) => {
        const mp = mem.progression || {};
        const memDelta = i === 0 && body.appearanceDelta != null ? body.appearanceDelta : mp.appearanceDelta || '';
        const memStage = i === 0 && body.stageTitle ? body.stageTitle : `${nextNum}화 · 이어짐`;
        return {
          ...mem,
          progression: {
            stageTitle: memStage,
            appearanceDelta: memDelta,
            episodeLog: [...(mp.episodeLog || []), `[${prev.episodeNumber || 1}화] ${memStage}: ${memDelta || '등장'}`],
          },
        };
      });

      const openLoopsCarry = (prev.openLoops || []).filter((l) => l.status !== '회수완료');
      const nextHooksCarry = prev.nextEpisodeHooks || [];
      const firstHook = nextHooksCarry[0];
      let chosenBeat = null;
      if (body.subBeatId) {
        for (const a of prev.arcs || []) {
          const f = (a.subBeats || []).find((sb) => sb.id === body.subBeatId);
          if (f) { chosenBeat = f; break; }
        }
      }

      const nextProj = {
        ...createBlankProject({
          id: nextId,
          seriesId: series,
          episodeNumber: nextNum,
          title: prev.title,
          episodeTitle:
            body.episodeTitle ||
            chosenBeat?.title ||
            (firstHook ? `${nextNum}화. ${firstHook.title.replace(/^\d+화[^:]*:\s*/, '')}` : `${nextNum}화. 새로운 장`),
          genre: prev.genre,
          stylePreset: prev.stylePreset,
        }),
        crew: { ...prev.crew },
        assets: { ...prev.assets },
        cast: nextCast.length ? nextCast : undefined,
        locations: prev.locations?.length ? prev.locations : undefined,
        skills: prev.skills?.length ? prev.skills : undefined,
        storyDirection: prev.storyDirection || '',
        arcs: prev.arcs || [],
        activeSubBeatId: chosenBeat?.id || prev.activeSubBeatId,
        storySynopsis: body.storySynopsis || chosenBeat?.summary || '',
        openLoops: openLoopsCarry,
        nextEpisodeHooks: [],
        characterProgression: {
          stageTitle: body.stageTitle || `${nextNum}화 · 성장 단계`,
          appearanceDelta: body.appearanceDelta ?? prevProg.appearanceDelta ?? '',
          gearAndMarks: body.gearAndMarks ?? prevProg.gearAndMarks ?? '',
          episodeLog: nextEpLog,
        },
        storyBible: prev.storyBible || '',
        storyChat: {
          threadUrl: '',
          messages: [
            {
              role: 'assistant',
              text:
                `${prev.episodeNumber || 1}화 내용을 이어받아 ${nextNum}화 작업을 시작합니다!\n\n` +
                `[계승된 캐스팅 보드 (${nextCast.length}명)]\n${nextCast.map((m) => `• ${m.name}(${m.role}): ${m.progression.appearanceDelta || '유지'}`).join('\n')}\n\n` +
                `[미해결 떡밥 · 문제 원장 (${openLoopsCarry.length}건 이관됨)]\n${openLoopsCarry.map((l) => `• [${l.status}] ${l.title}`).join('\n') || '• 모두 회수됨'}\n\n` +
                `${firstHook ? `[이전 화에서 도출된 다음화 유력 사건]\n• ${firstHook.title}: ${firstHook.summary}\n\n이 사건부터 바로 이어서 전개해 볼까요?` : `이번 ${nextNum}화에서는 어떤 사건으로 이어갈까요?`}`,
            },
          ],
        },
      };
      renderPosePNG(POSE_PRESETS[nextProj.scenes[0].poseId], path.join(nextDir, nextProj.scenes[0].poseFile));
      writeProject(nextId, nextProj);
      return sendJson(res, 201, { project: nextProj });
    }

    const prevMatch = pathname.match(/^\/api\/projects\/([^/]+)\/preview\.html$/);
    if (req.method === 'GET' && prevMatch) {
      const id = safeId(prevMatch[1]);
      const proj = readProject(id);
      if (!proj) {
        res.writeHead(404);
        return res.end('Not found');
      }
      const html = buildWebtoonHTML(proj, { assetBase: `/projects/${id}`, projectDir: projectDirOf(id) });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(html);
    }

    const exportMatch = pathname.match(/^\/api\/projects\/([^/]+)\/export$/);
    if (req.method === 'POST' && exportMatch) {
      const id = safeId(exportMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      const body = await readJsonBody(req);
      const maxSliceHeight = Math.max(800, Math.min(2000, Number(body.maxSliceHeight || 1200)));
      const dir = projectDirOf(id);
      fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'out/index.html'), buildWebtoonHTML(proj, { assetBase: '..', projectDir: dir }), 'utf8');
      const heroScene = proj.scenes[proj.scenes.length - 1];
      const heroAbs = heroScene?.imageFile ? path.join(dir, heroScene.imageFile) : null;
      const previewUrl = `http://127.0.0.1:${PORT}/api/projects/${id}/preview.html`;
      const result = await exportWebtoonBundle({ projectDir: dir, previewUrl, maxSliceHeight, heroImageAbs: heroAbs });
      // Compile full webnovel export (.md + plain .txt) for novel serialization
      const txtParts = [`${proj.title} — ${proj.episodeTitle}\n==============================\n`];
      for (const arc of proj.arcs || []) {
        txtParts.push(`\n[ ${arc.title} ]\n`);
        for (const sb of arc.subBeats || []) {
          if (sb.novelText && sb.novelText.trim()) {
            txtParts.push(`\n◆ ${sb.title}\n\n${sb.novelText.trim()}\n`);
          }
        }
      }
      if (txtParts.length > 1) {
        fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
        fs.writeFileSync(path.join(dir, 'out/novel_full.txt'), txtParts.join('\n'), 'utf8');
        result.novelTxt = 'out/novel_full.txt';
      }
      return sendJson(res, 200, { ok: true, export: result });
    }

    // Prompt preview helper for Director UI
    const promptPreviewMatch = pathname.match(/^\/api\/projects\/([^/]+)\/prompts$/);
    if (req.method === 'GET' && promptPreviewMatch) {
      const id = safeId(promptPreviewMatch[1]);
      const proj = readProject(id);
      if (!proj) return sendJson(res, 404, { error: '프로젝트 없음' });
      return sendJson(res, 200, {
        character: buildCharacterPrompt(proj),
        location: buildLocationPrompt(proj),
        skills: (proj.skills || []).map((sk) => ({ skillId: sk.id, name: sk.name, prompt: buildSkillFxSheetPrompt(proj, sk) })),
        cuts: (proj.scenes || []).map((sc) => ({ sceneId: sc.id, prompt: buildCutPrompt(proj, sc) })),
      });
    }

    // Serve project assets safely
    if (req.method === 'GET' && pathname.startsWith('/projects/')) {
      const rel = pathname.slice('/projects/'.length);
      const abs = path.resolve(PROJECTS_DIR, rel);
      if (!abs.startsWith(path.resolve(PROJECTS_DIR) + path.sep)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      return sendFile(res, abs);
    }

    // Static studio UI files
    const uiRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const uiAbs = path.resolve(PUBLIC_DIR, uiRel);
    if (!uiAbs.startsWith(path.resolve(PUBLIC_DIR))) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    return sendFile(res, uiAbs);
  } catch (err) {
    console.error('SERVER_ERROR:', err);
    return sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`Webtoon Studio listening on http://127.0.0.1:${PORT}`);
});
