import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POSE_PRESETS, renderPosePNG } from './pose_render.mjs';

const CAB_LIB = 'file:///C:/Users/User/.connect-ai/connect-ai-browser/0.7.0/lib/index.mjs';
const BRAIN_DIR = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function formatCastProgression(project) {
  const list = Array.isArray(project.cast) && project.cast.length
    ? project.cast
    : [
        {
          name: '주인공',
          role: '주연',
          casting: project.crew?.casting || '',
          progression: project.characterProgression || {},
        },
      ];
  return list
    .map((c) => {
      const p = c.progression || {};
      return `- [${c.role || '출연'}] ${c.name}: 외형=[${c.casting || ''}] | 현재단계=[${p.stageTitle || '초기'}] | 변화=[${p.appearanceDelta || '없음'}] | 누적=[${(p.episodeLog || []).slice(-2).join(' -> ') || '신규'}]`;
    })
    .join('\n');
}

function formatOpenLoops(project) {
  const loops = Array.isArray(project.openLoops) ? project.openLoops : [];
  if (!loops.length) return '(등록된 미해결 떡밥 없음)';
  return loops
    .map((l) => `- [${l.status || '미해결'} / ${l.kind || '떡밥'}] (${l.introducedIn || ''}) ${l.title}${l.resolutionNote ? ` -> 회수: ${l.resolutionNote}` : ''}`)
    .join('\n');
}

function formatSkillsBible(project) {
  const skills = Array.isArray(project.skills) ? project.skills : [];
  if (!skills.length) return '(등록된 고유 기술/마법 없음)';
  return skills
    .map((sk) => {
      const owner = (project.cast || []).find((c) => c.id === sk.ownerCastId)?.name || '공용';
      return `- id:${sk.id} | [${sk.name}] (${sk.category || '기술'}, 시전자:${owner}): 색감=[${sk.colorPalette || ''}] | 문양·이펙트=[${sk.motifDesc || ''}] | 강약규칙=[${sk.intensityRule || ''}]`;
    })
    .join('\n');
}

function formatStoryTree(project) {
  const arcs = Array.isArray(project.arcs) ? project.arcs : [];
  if (!arcs.length) return '(아직 단락 구조 없음)';
  return arcs
    .map(
      (a, ai) =>
        `[큰 단락 ${ai + 1}: ${a.title}] ${a.summary || ''}\n` +
        (a.subBeats || [])
          .map((sb, si) => `  - 소단락 ${ai + 1}.${si + 1} (${sb.status || '구상'}): ${sb.title} — ${sb.summary || ''} ${sb.novelText ? `(소설 원고 ${sb.novelText.length}자)` : ''}`)
          .join('\n'),
    )
    .join('\n');
}

function buildStoryPrompt({ project, userMessage, mode = 'chat', ideas = [], subBeat = null }) {
  const history = (project.storyChat?.messages || [])
    .slice(-10)
    .map((m) => `${m.role === 'user' ? '메인 작가(사용자)' : '스토리 작가'}: ${m.text}`)
    .join('\n\n');
  const castBlock = formatCastProgression(project);
  const ideaBlock = ideas.length
    ? ideas.slice(0, 12).map((x) => `- [${(x.tags || []).join(',') || '소재'}] ${x.title}: ${x.note}`).join('\n')
    : '(저장된 소재 없음)';

  if (mode === 'storyboard') {
    const novelSource = subBeat?.novelText
      ? `[웹툰 각색 원본 소설 (${subBeat.title})]\n${subBeat.novelText}`
      : `[시놉시스 요약]\n${project.storySynopsis || ''}`;
    return [
      '지금부터 너는 외부 도구를 호출하거나 파일을 수정하지 말고, 아래 원작 웹소설/스토리 합의 내용을 바탕으로 웹툰으로 보여줄 가장 강렬한 시각 장면들만 추려 순수 JSON 코드블록(```json ... ```)만 응답하라. 파일을 읽거나 수정할 필요는 전혀 없다.',
      `작품: ${project.title} (${project.episodeNumber || 1}화: ${project.episodeTitle}) | 장르: ${project.genre}`,
      `작품 큰 방향: ${project.storyDirection || ''}`,
      novelSource,
      `출연진 캐스팅보드(주연/조연 & 성장 상태):\n${castBlock}`,
      `기술 · 무술 · 마법 시그니처 이펙트 도감 (강하든 약하든 동일 문양·색감 통일 필수):\n${formatSkillsBible(project)}`,
      `최근 스토리 대화:\n${history}`,
      '',
      '필수 JSON 형식:',
      '```json',
      '{',
      '  "title": "작품명",',
      '  "episodeTitle": "회차 제목",',
      '  "storySynopsis": "이 화의 한 문단 줄거리 요약",',
      '  "crew": {',
      '    "casting": "주인공 외형/인상 특징",',
      '    "makeup": "얼굴 흉터/장신구/눈빛 특징",',
      '    "stylist": "고정 의상/소품 설명",',
      '    "artDirector": "고정 주요 배경 세트 설명"',
      '  },',
      '  "scenes": [',
      '    {',
      '      "title": "1컷 · 제목",',
      '      "shotType": "WS / 20mm 로우 앵글 / 14mm 광각 / 와이드 슬릿 / 풀블리드 중 택1",',
      '      "aspect": "3:4 또는 16:9 또는 9:16",',
      '      "poseId": "meditate | turn_beads | fisheye_punch | portal_overlook | slit_glare | weapon_draw 중 택1",',
      '      "skillIds": ["장면에서 시전 중인 기술 id (없으면 빈 배열)"],',
      '      "frameType": "framed | slit | diagonal | fullbleed | fade 중 택1",',
      '      "extrasMode": "none | silhouette | named",',
      '      "extrasDesc": "조연/엑스트라 묘사",',
      '      "promptAction": "Detailed English visual direction for artist.",',
      '      "dialogue": "대사 1~2줄 (없으면 빈 문자열)",',
      '      "narration": "나레이션 문구 (없으면 빈 문자열)",',
      '      "sfx": "한국어 강조 의성어 (없으면 빈 문자열)",',
      '      "gutterTheme": "white-breath | crescendo-dark | portal-rift | end-fade",',
      '      "gutterBridgeText": "다음 컷 연결 짧은 나레이션 (선택)"',
      '    }',
      '  ]',
      '}',
      '```',
    ].join('\n');
  }

  return [
    '너는 한국 상업 웹소설·웹툰(노블코믹스) 수석 스토리 작가다. 지금 도구를 실행하거나 파일을 읽고 쓰지 말고, 오직 한국어 텍스트 대화로만 응답하라.',
    '역할: 사용자와 티키타카로 대화를 나누며 전체 큰 방향 → 큰 단락 → 소단락 구조를 잡고, 미해결 문제와 떡밥이 방치되지 않고 자연스럽게 다음 화 사건으로 이어져 회수되게 설계한다.',
    '',
    `[작품 현황]`,
    `- 작품명: ${project.title} (${project.episodeNumber || 1}화: ${project.episodeTitle}) | 장르: ${project.genre}`,
    `- 큰 방향: ${project.storyDirection || '(함께 잡는 중)'}`,
    `- 현재 단락 구조:\n${formatStoryTree(project)}`,
    `[미해결 문제 · 떡밥 원장]\n${formatOpenLoops(project)}`,
    `[기술 · 무술 · 마법 시그니처 도감 (약하게/강하게 써도 동일 이펙트·마법진 유지)]\n${formatSkillsBible(project)}`,
    `[소재 창고 참고 목록]\n${ideaBlock}`,
    `[캐스팅 보드 & 인물별 성장 현황]\n${castBlock}`,
    '',
    history ? `[지금까지 나눈 대화]\n${history}\n` : '',
    `[사용자의 새 말]: ${userMessage}`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function agyRpc(method, body) {
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS;
  const tok = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!addr || !tok) throw new Error('NO_ANTIGRAVITY_ENV');
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 25_000);
  try {
    const res = await fetch(`http://${addr}/product.v1.ConversationService/${method}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Connect-Protocol-Version': '1',
        'x-antigravity-csrf-token': tok,
      },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`Antigravity RPC ${method} HTTP ${res.status}: ${txt.slice(0, 200)}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function readTranscriptReply(convId) {
  const fullPath = path.join(BRAIN_DIR, convId, '.system_generated', 'logs', 'transcript_full.jsonl');
  const compactPath = path.join(BRAIN_DIR, convId, '.system_generated', 'logs', 'transcript.jsonl');
  const p = fs.existsSync(fullPath) ? fullPath : compactPath;
  if (!fs.existsSync(p)) return '';
  const lines = fs.readFileSync(p, 'utf8').trim().split('\n');
  let best = '';
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.type === 'PLANNER_RESPONSE' && obj.status === 'DONE' && typeof obj.content === 'string' && obj.content.trim()) {
        best = obj.content.trim();
      }
    } catch {}
  }
  return best;
}

async function askAntigravityGemini({ project, prompt, log = () => {} }) {
  log('Antigravity 제미나이 스토리 작가 연결 중...');
  const reqBody = {
    title: `웹툰 작가실 · ${project.title}`,
    model: 'flash',
    tags: ['webtoon-story-writer', project.id],
    prompt: [{ text: prompt }],
  };
  if (process.env.ANTIGRAVITY_PROJECT_ID) {
    reqBody.projectId = process.env.ANTIGRAVITY_PROJECT_ID;
  }

  const created = await agyRpc('CreateConversation', reqBody);
  const convId = created?.conversation?.id;
  if (!convId) throw new Error('Antigravity 대화 생성 실패');
  log(`제미나이 작가 응답 생성 중 (세션 ${convId.slice(0, 8)})...`);

  const start = Date.now();
  try {
    while (Date.now() - start < 90_000) {
      await sleep(750);
      const got = await agyRpc('GetConversation', { conversationId: convId });
      const rs = (got?.state || got?.conversation?.state)?.runState;
      if (rs === 'RUN_STATE_IDLE') {
        const reply = readTranscriptReply(convId);
        if (!reply) throw new Error('제미나이 작가 응답 텍스트를 읽지 못했습니다.');
        log('Antigravity 제미나이 작가 응답 완료!');
        return { reply, threadUrl: `antigravity://${convId}`, engine: 'antigravity-gemini' };
      }
    }
    throw new Error('Antigravity 제미나이 응답 대기 시간이 초과되었습니다.');
  } finally {
    await agyRpc('DeleteConversation', { conversationId: convId }).catch(() =>
      agyRpc('UpdateConversation', { conversationId: convId, annotations: { archived: true } }).catch(() => {}),
    );
  }
}

async function askEldoGeminiWeb({ projectId, prompt, log = () => {} }) {
  const { connect } = await import(CAB_LIB);
  const cab = await connect({ agent: 'writer' });
  const spaceName = `wt-gemini-${String(projectId).replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const task = await cab.taskSpace(spaceName);
  const page = task.page('p1');

  try {
    log('ELDO 제미나이 웹(gemini.google.com) 접속 중...');
    await page.goto('https://gemini.google.com/app');
    const startWait = Date.now();
    let ready = false;
    while (Date.now() - startWait < 18000) {
      ready = await page.evaluate(() => !!document.querySelector('rich-textarea div[contenteditable="true"], div.ql-editor[contenteditable="true"]')).catch(() => false);
      if (ready) break;
      await sleep(600);
    }
    if (!ready) {
      await task.handOff('Gemini 웹 로그인이 필요합니다. 로그인 후 다시 시도해 주세요.');
      throw new Error('AUTH_REQUIRED: Gemini 웹 로그인 필요');
    }

    const beforeCount = await page.evaluate(() => document.querySelectorAll('model-response, message-content').length);
    await page.click('rich-textarea div[contenteditable="true"], div.ql-editor[contenteditable="true"]', { label: '제미나이 입력' });
    await page.keyboard.paste(prompt);
    await sleep(400);
    await page.click('button[aria-label*="Send"], button[aria-label*="전송"], button.send-button', { label: '제미나이 전송' });
    log('ELDO 제미나이 응답 생성 대기 중...');

    let lastTxt = '';
    let ticks = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < 85_000) {
      await sleep(1000);
      const st = await page.evaluate(() => {
        const nodes = [...document.querySelectorAll('model-response message-content, message-content')];
        const last = nodes[nodes.length - 1];
        const stopBtn = !!document.querySelector('button[aria-label*="Stop"], button[aria-label*="중지"]');
        return { count: nodes.length, stopBtn, text: (last?.innerText || '').trim() };
      });
      if (st.count > beforeCount && st.text) {
        if (!st.stopBtn && st.text === lastTxt) {
          ticks++;
          if (ticks >= 2) {
            await task.done();
            return { reply: st.text, threadUrl: await page.url(), engine: 'eldo-gemini-web' };
          }
        } else {
          ticks = 0;
          lastTxt = st.text;
        }
      }
    }
    throw new Error('ELDO 제미나이 응답 시간이 초과되었습니다.');
  } finally {
    await cab.close().catch(() => {});
  }
}

export async function runStoryChatTurn({ project, userMessage, ideas = [], log = () => {} }) {
  const prompt = buildStoryPrompt({ project, userMessage, ideas, mode: 'chat' });
  if (process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN) {
    return await askAntigravityGemini({ project, prompt, log });
  }
  return await askEldoGeminiWeb({ projectId: project.id, prompt, log });
}

export async function runStoryStructureSync({ project, ideas = [], log = () => {} }) {
  const history = (project.storyChat?.messages || [])
    .slice(-14)
    .map((m) => `${m.role === 'user' ? '사용자' : '스토리작가'}: ${m.text}`)
    .join('\n');
  const ideaText = ideas.map((i) => `- ${i.title}: ${i.note}`).join('\n');

  const prompt = [
    '도구를 실행하거나 파일을 쓰지 말고, 아래 대화·소재·캐스팅 정보를 체계적인 계층 구조(큰 방향 → 큰 단락 → 소단락) JSON으로 정리해 ```json ... ``` 블록만 출력하라.',
    `작품명: ${project.title} | 장르: ${project.genre}`,
    `기존 큰 방향: ${project.storyDirection || ''}`,
    `기존 단락:\n${formatStoryTree(project)}`,
    `참고 소재 창고:\n${ideaText}`,
    `스토리 대화 기록:\n${history}`,
    '',
    'JSON 형식:',
    '```json',
    '{',
    '  "storyDirection": "작품 전체의 큰 방향과 최종 목표 1~2문장",',
    '  "arcs": [',
    '    {',
    '      "id": "arc_1",',
    '      "title": "1부 · 큰 단락 제목",',
    '      "summary": "이 큰 단락의 핵심 갈등과 전환점",',
    '      "subBeats": [',
    '        {',
    '          "id": "sub_1_1",',
    '          "title": "1장 · 소단락 제목",',
    '          "summary": "이 소단락에서 벌어지는 구체적 사건 요약",',
    '          "webtoonOmittedNotes": "웹툰 컷에는 다 못 넣지만 소설로 꼭 풀어낼 내면 심리·세계관 설정·복선"',
    '        }',
    '      ]',
    '    }',
    '  ]',
    '}',
    '```',
  ].join('\n');

  const res =
    process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN
      ? await askAntigravityGemini({ project, prompt, log })
      : await askEldoGeminiWeb({ projectId: project.id, prompt, log });

  const parsed = extractJsonBlock(res.reply);
  // Preserve existing novelText for matching subBeat ids/titles
  const prevNovelMap = new Map();
  for (const a of project.arcs || []) {
    for (const sb of a.subBeats || []) {
      if (sb.novelText) prevNovelMap.set(sb.id, sb.novelText);
    }
  }
  const arcs = (parsed.arcs || []).map((a, ai) => ({
    id: a.id || `arc_${ai + 1}`,
    title: a.title || `${ai + 1}부`,
    summary: a.summary || '',
    subBeats: (a.subBeats || []).map((sb, si) => {
      const sid = sb.id || `sub_${ai + 1}_${si + 1}`;
      const novelText = prevNovelMap.get(sid) || '';
      return {
        id: sid,
        title: sb.title || `${si + 1}장`,
        summary: sb.summary || '',
        webtoonOmittedNotes: sb.webtoonOmittedNotes || '',
        novelText,
        status: novelText ? '소설 집필됨' : '구상',
      };
    }),
  }));
  return { storyDirection: parsed.storyDirection || project.storyDirection, arcs };
}

export async function runNovelChapterWrite({ project, arc, subBeat, ideas = [], log = () => {} }) {
  const history = (project.storyChat?.messages || [])
    .slice(-10)
    .map((m) => `${m.role === 'user' ? '사용자' : '스토리작가'}: ${m.text}`)
    .join('\n');
  const castBlock = formatCastProgression(project);
  const ideaText = ideas.slice(0, 8).map((i) => `- ${i.title}: ${i.note}`).join('\n');

  const prompt = [
    '도구를 실행하거나 파일을 쓰지 말고, 오직 **완성도 높은 한국 상업 웹소설 본문(약 2,500~4,000자)**만 출력하라. 해설이나 인사말 금지.',
    '중요: 웹툰으로는 지면과 컷 수 때문에 생략될 수밖에 없는 **인물의 미세한 심리 변화, 주위 조연들의 시선, 세계관의 감각적 묘사, 무공과 마법이 충돌하는 내면의 감각**까지 소설로서 완벽히 펼쳐 써라. 아래 [미해결 떡밥 원장] 중 이 단락에 걸린 복선을 은근히 암시하거나 회수하라.',
    '',
    `작품: ${project.title} | 장르: ${project.genre}`,
    `작품 큰 방향: ${project.storyDirection || ''}`,
    `현재 큰 단락: ${arc?.title || ''} — ${arc?.summary || ''}`,
    `집필할 소단락: ${subBeat?.title || ''}`,
    `소단락 요약: ${subBeat?.summary || project.storySynopsis || ''}`,
    `웹툰 미수록·소설 필수 보강 포인트: ${subBeat?.webtoonOmittedNotes || '인물 내면과 세계관 분위기 풍성하게 묘사'}`,
    `미해결 문제·떡밥 원장:\n${formatOpenLoops(project)}`,
    `등장인물 캐스팅보드:\n${castBlock}`,
    `기술·무술·마법 시그니처 이펙트 도감(강약과 무관하게 동일한 색상·마법진·모티브로 묘사할 것):\n${formatSkillsBible(project)}`,
    ideaText ? `활용 가능 소재 창고:\n${ideaText}` : '',
    history ? `최근 스토리 대화 맥락:\n${history}` : '',
    '',
    '지금 바로 흡입력 있는 1문단부터 시작해 챕터 엔딩 여운까지 본문 전체를 집필하라.',
  ]
    .filter(Boolean)
    .join('\n');

  const res =
    process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN
      ? await askAntigravityGemini({ project, prompt, log })
      : await askEldoGeminiWeb({ projectId: project.id, prompt, log });

  return { novelText: res.reply.trim(), engine: res.engine };
}

export async function runLoopsAndNextEpisodeSync({ project, ideas = [], log = () => {} }) {
  const novelTexts = (project.arcs || [])
    .flatMap((a) => (a.subBeats || []).map((sb) => (sb.novelText ? `[${sb.title}]\n${sb.novelText.slice(0, 1400)}` : `[${sb.title}] ${sb.summary || ''}`)))
    .join('\n\n');
  const history = (project.storyChat?.messages || [])
    .slice(-10)
    .map((m) => `${m.role === 'user' ? '사용자' : '스토리작가'}: ${m.text}`)
    .join('\n');

  const prompt = [
    '도구를 실행하거나 파일을 쓰지 말고, 현재 스토리·소설 원고·기존 떡밥 목록을 감사(Audit)해 (1) 미해결 문제·떡밥 원장 업데이트 및 해결 여부 판정, (2) 여기서 자연스럽게 파생되는 다음 화 사건/소재 3가지를 JSON 코드블록(```json ... ```)으로만 출력하라.',
    `작품: ${project.title} (${project.episodeNumber || 1}화) | 큰 방향: ${project.storyDirection || ''}`,
    `기존 떡밥 원장:\n${formatOpenLoops(project)}`,
    `단락 및 소설 내용:\n${novelTexts}`,
    `최근 대화:\n${history}`,
    `참고 소재:\n${ideas.slice(0, 6).map((i) => `- ${i.title}: ${i.note}`).join('\n')}`,
    '',
    'JSON 형식:',
    '```json',
    '{',
    '  "openLoops": [',
    '    {',
    '      "id": "loop_1",',
    '      "title": "미해결 문제나 떡밥 설명",',
    '      "kind": "핵심 떡밥 | 미해결 문제 | 인물 갈등 중 택1",',
    '      "introducedIn": "1화 1장",',
    '      "status": "미해결 | 진행중 | 회수완료 중 택1",',
    '      "resolutionNote": "회수완료 시 어떻게 해결됐는지 한 줄 요약 (미해결이면 빈 문자열)"',
    '    }',
    '  ],',
    '  "nextEpisodeHooks": [',
    '    {',
    '      "id": "hook_1",',
    '      "title": "다음 화 자연스러운 사건/소재 제목",',
    '      "summary": "미해결 떡밥과 연결되어 다음 화에서 터질 사건 설명",',
    '      "resolvesLoopIds": ["loop_1"]',
    '    }',
    '  ]',
    '}',
    '```',
  ].join('\n');

  const res =
    process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN
      ? await askAntigravityGemini({ project, prompt, log })
      : await askEldoGeminiWeb({ projectId: project.id, prompt, log });

  const parsed = extractJsonBlock(res.reply);
  const openLoops = (parsed.openLoops || []).map((l, idx) => ({
    id: l.id || `loop_${idx + 1}`,
    title: l.title || '미해결 떡밥',
    kind: l.kind || '떡밥',
    introducedIn: l.introducedIn || `${project.episodeNumber || 1}화`,
    status: ['미해결', '진행중', '회수완료'].includes(l.status) ? l.status : '미해결',
    resolutionNote: l.resolutionNote || '',
  }));
  const nextEpisodeHooks = (parsed.nextEpisodeHooks || []).map((h, idx) => ({
    id: h.id || `hook_${idx + 1}`,
    title: h.title || `다음 화 사건 ${idx + 1}`,
    summary: h.summary || '',
    resolvesLoopIds: Array.isArray(h.resolvesLoopIds) ? h.resolvesLoopIds : [],
  }));
  return { openLoops, nextEpisodeHooks };
}

function sanitizeJsonLike(raw) {
  let out = '';
  let inStr = false;
  let esc = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inStr) {
      if (esc) {
        out += ch;
        esc = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        esc = true;
        continue;
      }
      if (ch === '"') {
        inStr = false;
        out += ch;
        continue;
      }
      if (ch.charCodeAt(0) < 0x20) {
        if (ch === '\n') out += '\\n';
        else if (ch === '\r') out += '\\r';
        else if (ch === '\t') out += '\\t';
        continue;
      }
      out += ch;
    } else {
      if (ch === '/' && next === '/') {
        while (i < raw.length && raw[i] !== '\n') i++;
        out += '\n';
        continue;
      }
      if (ch === '/' && next === '*') {
        i += 2;
        while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
        i++;
        continue;
      }
      if (ch === '"') inStr = true;
      out += ch;
    }
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function extractBalancedObject(text) {
  const start = text.indexOf('{');
  if (start < 0) return '';
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') inStr = false;
    } else {
      if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) return text.slice(start, i + 1);
      }
    }
  }
  const last = text.lastIndexOf('}');
  return last > start ? text.slice(start, last + 1) : '';
}

export function extractJsonBlock(text) {
  const fenced = text.match(/```json\s*([\s\S]*?)```/i) || text.match(/```\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : text;
  const slice = extractBalancedObject(candidate) || extractBalancedObject(text);
  if (!slice) {
    throw new Error('스토리 작가 응답에서 JSON을 파싱할 수 없습니다.');
  }
  try {
    return JSON.parse(slice);
  } catch {
    return JSON.parse(sanitizeJsonLike(slice));
  }
}

export async function askStoryEngine({ project = { id: 'studio', title: '웹툰 스튜디오' }, prompt, log = () => {} }) {
  return process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN
    ? askAntigravityGemini({ project, prompt, log })
    : askEldoGeminiWeb({ projectId: project.id, prompt, log });
}

export async function runStoryboardFromStory({ project, projectDir, subBeat = null, ideas = [], log = () => {} }) {
  const prompt = buildStoryPrompt({ project, userMessage: '', ideas, subBeat, mode: 'storyboard' });
  const res =
    process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN
      ? await askAntigravityGemini({ project, prompt, log })
      : await askEldoGeminiWeb({ projectId: project.id, prompt, log });

  const parsed = extractJsonBlock(res.reply);
  const validPoses = new Set(Object.keys(POSE_PRESETS));
  const validSkills = new Set((project.skills || []).map((sk) => sk.id));
  const validFrames = new Set(['framed', 'slit', 'diagonal', 'bottom-drop-right', 'bottom-drop-left', 'fade-bottom', 'fade', 'fullbleed']);
  const validGutters = new Set(['white-breath', 'crescendo-dark', 'portal-rift', 'end-fade']);

  const scenes = (parsed.scenes || []).slice(0, 8).map((s, idx) => {
    const id = `cut_${String(idx + 1).padStart(2, '0')}`;
    const poseId = validPoses.has(s.poseId) ? s.poseId : 'turn_beads';
    const skillIds = Array.isArray(s.skillIds) ? s.skillIds.filter((x) => validSkills.has(x)) : [];
    const fType = validFrames.has(s.frameType) ? s.frameType : idx === parsed.scenes.length - 1 ? 'fullbleed' : 'framed';
    const gTheme = validGutters.has(s.gutterTheme) ? s.gutterTheme : idx === parsed.scenes.length - 1 ? 'end-fade' : 'white-breath';
    const overlays = [];
    if (s.narration) {
      overlays.push({ id: `ov_${id}_nar`, kind: 'narration', text: s.narration, x: 28, y: 28, tail: 'none', fontSize: 20, rotate: 0 });
    }
    if (s.dialogue) {
      const kind = fType === 'diagonal' || fType === 'fullbleed' ? 'shout' : 'bubble';
      overlays.push({ id: `ov_${id}_dlg`, kind, text: s.dialogue, x: 24, y: 120, tail: 'right', fontSize: 21, rotate: 0 });
    }
    if (s.sfx) {
      overlays.push({ id: `ov_${id}_sfx`, kind: 'sfx', text: s.sfx, x: 24, y: 660, tail: 'none', fontSize: 42, rotate: -10, color: '#fff5d6' });
    }
    const poseFile = `assets/poses/${id}.png`;
    renderPosePNG(POSE_PRESETS[poseId], path.join(projectDir, poseFile));
    return {
      id,
      title: s.title || `${idx + 1}컷`,
      aspect: ['3:4', '16:9', '9:16'].includes(s.aspect) ? s.aspect : '3:4',
      shotType: s.shotType || 'MS · 중간 샷',
      poseId,
      skillIds,
      poseFile,
      imageFile: `raw/${id}.png`,
      extrasMode: ['none', 'silhouette', 'named'].includes(s.extrasMode) ? s.extrasMode : 'none',
      extrasDesc: s.extrasDesc || '',
      promptAction: s.promptAction || '',
      frame: {
        type: fType,
        height: fType === 'slit' ? 380 : fType === 'fullbleed' ? 1000 : 900,
        slantDeg: fType === 'diagonal' ? -3.5 : 0,
        cropY: 50,
        zoom: 100,
      },
      overlays,
      gutter: {
        height: gTheme === 'end-fade' ? 160 : 320,
        theme: gTheme,
        stepTexts: s.gutterBridgeText ? [{ text: s.gutterBridgeText, align: 'center', dark: gTheme !== 'white-breath' }] : [],
        sfx: '',
      },
    };
  });

  if (!scenes.length) {
    throw new Error('생성된 컷 목록이 비어 있습니다.');
  }

  return { parsed, scenes, threadUrl: res.threadUrl };
}

export async function runStoryReflectionPlan({ project, ideas = [], log = () => {} }) {
  const history = (project.storyChat?.messages || [])
    .slice(-24)
    .map((m, idx) => `[${idx + 1}] ${m.role === 'user' ? '메인 작가(사용자)' : '스토리 작가'}: ${m.text}`)
    .join('\n\n');
  if (!history.trim()) {
    throw new Error('정리할 대화 내역이 아직 없습니다. 작가와 대화를 먼저 나눠 주세요.');
  }

  const castSummary = (project.cast || [])
    .map((c) => `- id:${c.id} | ${c.name} (${c.role}): 외형=[${c.look || c.casting || ''}] | 변화=[${c.progression?.appearanceDelta || ''}]`)
    .join('\n');
  const locSummary = (project.locations || [])
    .map((l) => `- id:${l.id} | ${l.name}: ${l.description || ''}`)
    .join('\n');
  const loopSummary = (project.openLoops || [])
    .map((l) => `- id:${l.id} | [${l.status}] ${l.title} (${l.introducedIn || ''})`)
    .join('\n');
  const ideaText = ideas.slice(0, 8).map((i) => `- ${i.title}: ${i.note}`).join('\n');

  const prompt = [
    '지금부터 너는 외부 도구를 호출하거나 파일을 수정하지 말고, 아래 [지금까지 나눈 작가 대화]와 [현재 저장된 작품 설정/단락/소설]을 비교해,',
    '대화에서 새로 정해지거나 바뀐 모든 내용을 정리한 **"스토리 반영 제안서"와 "각 화별 스토리 분할안"**을 순수 JSON 코드블록(```json ... ```) 하나로만 출력하라.',
    '',
    '절대 준수 규칙:',
    '1. JSON 안에 주석(//)이나 설명 텍스트를 절대 넣지 말고 유효한 JSON만 반환하라.',
    '2. 대화 중 설정이 바뀐 부분(나이·체격·사건 전개·새 인물·새 떡밥 등)은 [현재 저장 상태]의 기존 id를 그대로 적어 action="update"로 제안하고, 새로 추가된 전개·인물·장소·떡밥은 action="add"로 제안하라.',
    '3. 전체 스토리를 연재 호흡에 맞게 **"1화", "2화", "3화" ... 화 단위로 분할**할 때, 큰 단락(arc)은 1~2개 묶음으로 두고 그 안의 **`"subBeats"` 배열 안에 1화, 2화, 3화 각각의 객체를 빠짐없이 채워 넣어라.** (subBeats가 빈 배열이면 절대 안 됨!)',
    '4. 대화에서 주인공/조연의 외형·나이·체격·장비·역할이 변경되었거나 새 인물(예: 카엘 등)이 나오면 반드시 `castChanges` 배열에 넣어라.',
    '5. 대화에서 새로운 무대·장소(예: 용의 둥지 협곡, 부유 성채 등)가 나오면 반드시 `locationChanges` 배열에 넣어라.',
    '6. 이미 작성된 기존 소설 원고가 새 설정과 어긋나면 해당 subBeat의 `staleNovelNotice`에 경고를 적어라.',
    '',
    `[현재 저장 상태]`,
    `- 작품명: ${project.title} (${project.episodeNumber || 1}화: ${project.episodeTitle}) | 장르: ${project.genre}`,
    `- 현재 큰 방향: ${project.storyDirection || '(없음)'}`,
    `- 현재 시놉시스: ${project.storySynopsis || '(없음)'}`,
    `- 현재 큰·소 단락:\n${formatStoryTree(project)}`,
    `- 현재 캐스팅 보드:\n${castSummary || '(없음)'}`,
    `- 현재 장소 세트:\n${locSummary || '(없음)'}`,
    `- 현재 기술·무술·마법 시그니처 도감 (강약과 무관한 동일 이펙트·마법진 규격):\n${formatSkillsBible(project)}`,
    `- 현재 떡밥 원장:\n${loopSummary || '(없음)'}`,
    ideaText ? `- 소재 창고:\n${ideaText}` : '',
    '',
    `[지금까지 나눈 작가 대화]\n${history}`,
    '',
    '필수 JSON 스키마 (반드시 subBeats 배열에 1화, 2화, 3화 등 분할된 화들을 넣고, 인물/장소 변경 시 castChanges/locationChanges도 채울 것):',
    '```json',
    '{',
    '  "digestSummary": "대화에서 결정된 핵심 변경점 및 각 화 분배 전략 2~4줄 요약",',
    '  "storyDirection": {',
    '    "changed": true,',
    '    "proposed": "반영 후 작품 큰 방향 전체 문장",',
    '    "reason": "변경 이유"',
    '  },',
    '  "storySynopsis": {',
    '    "changed": true,',
    '    "proposed": "현재 회차(1화 등) 한 문단 시놉시스"',
    '  },',
    '  "arcsAndEpisodes": [',
    '    {',
    '      "action": "update",',
    '      "arcId": "arc_1",',
    '      "arcTitle": "1부 · 큰 단락 제목",',
    '      "arcSummary": "큰 단락 요약",',
    '      "subBeats": [',
    '        {',
    '          "action": "update",',
    '          "id": "sub_1_1",',
    '          "episodeLabel": "1화",',
    '          "title": "1화 · 제목",',
    '          "summary": "1화에서 벌어질 구체적 사건 요약",',
    '          "webtoonOmittedNotes": "웹툰 컷에 못 담고 소설로 풀어낼 내면·설정",',
    '          "staleNovelNotice": "기존 원고 재집필 권장 시 사유 (없으면 빈 문자열)"',
    '        },',
    '        {',
    '          "action": "add",',
    '          "id": "sub_1_2",',
    '          "episodeLabel": "2화",',
    '          "title": "2화 · 다음 화 사건 제목",',
    '          "summary": "2화에서 이어질 구체적 사건 요약",',
    '          "webtoonOmittedNotes": "소설로 풀어낼 내면·설정",',
    '          "staleNovelNotice": ""',
    '        }',
    '      ]',
    '    }',
    '  ],',
    '  "castChanges": [',
    '    {',
    '      "action": "update",',
    '      "id": "기존 cast id (새 인물이면 cast_new1)",',
    '      "name": "인물 이름",',
    '      "role": "주연",',
    '      "look": "확정된 외형·체격·복장 묘사",',
    '      "stageTitle": "1화 · 단계명",',
    '      "appearanceDelta": "외형 변화/특수 능력",',
    '      "reason": "반영 사유"',
    '    }',
    '  ],',
    '  "locationChanges": [',
    '    {',
    '      "action": "add",',
    '      "id": "loc_new1",',
    '      "name": "새 장소 이름",',
    '      "description": "빈 배경 묘사",',
    '      "mood": "분위기/조명"',
    '    }',
    '  ],',
    '  "skillChanges": [',
    '    {',
    '      "action": "update 또는 add",',
    '      "id": "기존 skill id 또는 skill_new1",',
    '      "name": "무술·마법·고유기 이름",',
    '      "ownerCastId": "시전자 cast id",',
    '      "category": "무술/기공 | 마법/신성기 | 고유이능 중 택1",',
    '      "colorPalette": "고정 이펙트 색감",',
    '      "motifDesc": "고정 마법진 기하학·오러·붓선 문양 묘사",',
    '      "intensityRule": "약하게 쓸 때 vs 강하게 쓸 때 동일 문양 유지 규칙"',
    '    }',
    '  ],',
    '  "loopChanges": [',
    '    {',
    '      "action": "update | add | resolve",',
    '      "id": "기존 loop id 또는 loop_...",',
    '      "title": "떡밥 또는 미해결 문제",',
    '      "kind": "핵심 떡밥 | 미해결 문제 | 인물 갈등",',
    '      "introducedIn": "1화",',
    '      "status": "미해결 | 진행중 | 회수완료",',
    '      "resolutionNote": ""',
    '    }',
    '  ],',
    '  "nextEpisodeHooks": [',
    '    {',
    '      "id": "hook_1",',
    '      "title": "다음 화 자연스러운 사건",',
    '      "summary": "연결 사건 요약",',
    '      "resolvesLoopIds": ["loop_1"]',
    '    }',
    '  ]',
    '}',
    '```',
  ]
    .filter(Boolean)
    .join('\n');

  log('Antigravity 제미나이가 대화 전체를 정리해 스토리 반영안·각 화 분할안을 설계 중...');
  const res = await askStoryEngine({ project, prompt, log });
  const parsed = extractJsonBlock(res.reply);

  const plan = {
    createdAt: new Date().toISOString(),
    digestSummary: parsed.digestSummary || '대화 내용을 바탕으로 스토리 반영안이 정리되었습니다.',
    storyDirection: {
      changed: Boolean(parsed.storyDirection?.changed && parsed.storyDirection?.proposed),
      current: project.storyDirection || '',
      proposed: parsed.storyDirection?.proposed || project.storyDirection || '',
      reason: parsed.storyDirection?.reason || '',
    },
    storySynopsis: {
      changed: Boolean(parsed.storySynopsis?.changed && parsed.storySynopsis?.proposed),
      current: project.storySynopsis || '',
      proposed: parsed.storySynopsis?.proposed || project.storySynopsis || '',
    },
    arcsAndEpisodes: (parsed.arcsAndEpisodes || parsed.arcs || []).map((a, ai) => {
      const rawSubs = a.subBeats || a.beats || a.episodes || a.chapters || [];
      const epMatch = String(a.arcTitle || '').match(/(\d+\s*화)/);
      const fallbackSub =
        rawSubs.length > 0
          ? rawSubs
          : [
              {
                action: a.action === 'add' ? 'add' : 'update',
                id: `sub_${ai + 1}_1_${Date.now().toString(36).slice(-3)}`,
                episodeLabel: epMatch ? epMatch[1].replace(/\s+/g, '') : `${ai + 1}화`,
                title: a.arcTitle || `${ai + 1}화`,
                summary: a.arcSummary || '',
                webtoonOmittedNotes: '',
                staleNovelNotice: '',
              },
            ];
      return {
        action: a.action === 'add' ? 'add' : 'update',
        arcId: a.arcId || `arc_${ai + 1}`,
        arcTitle: a.arcTitle || `${ai + 1}부`,
        arcSummary: a.arcSummary || '',
        subBeats: fallbackSub.map((sb, si) => ({
          action: sb.action === 'add' ? 'add' : 'update',
          id: sb.id || `sub_${ai + 1}_${si + 1}_${Date.now().toString(36).slice(-3)}`,
          episodeLabel: sb.episodeLabel || `${si + 1}화`,
          title: sb.title || `${si + 1}화 · 새 단락`,
          summary: sb.summary || '',
          webtoonOmittedNotes: sb.webtoonOmittedNotes || '',
          staleNovelNotice: sb.staleNovelNotice || '',
        })),
      };
    }),
    castChanges: (parsed.castChanges || []).map((c, ci) => ({
      action: c.action === 'add' ? 'add' : 'update',
      id: c.id || `cast_${Date.now().toString(36).slice(-4)}_${ci}`,
      name: c.name || '새 인물',
      role: c.role || '조연',
      look: c.look || '',
      stageTitle: c.stageTitle || `${project.episodeNumber || 1}화`,
      appearanceDelta: c.appearanceDelta || '',
      reason: c.reason || '',
    })),
    locationChanges: (parsed.locationChanges || []).map((l, li) => ({
      action: l.action === 'add' ? 'add' : 'update',
      id: l.id || `loc_${Date.now().toString(36).slice(-4)}_${li}`,
      name: l.name || '새 장소',
      description: l.description || '',
      mood: l.mood || '',
    })),
    skillChanges: (parsed.skillChanges || []).map((sk, si) => ({
      action: sk.action === 'add' ? 'add' : 'update',
      id: sk.id || `skill_${Date.now().toString(36).slice(-4)}_${si}`,
      name: sk.name || '새 고유 기술',
      ownerCastId: sk.ownerCastId || project.cast?.[0]?.id || 'hero',
      category: sk.category || '무술/기공',
      colorPalette: sk.colorPalette || '',
      motifDesc: sk.motifDesc || '',
      intensityRule: sk.intensityRule || '',
    })),
    loopChanges: (parsed.loopChanges || []).map((lp, li) => ({
      action: ['add', 'update', 'resolve'].includes(lp.action) ? lp.action : 'add',
      id: lp.id || `loop_${Date.now().toString(36).slice(-4)}_${li}`,
      title: lp.title || '새 떡밥',
      kind: lp.kind || '핵심 떡밥',
      introducedIn: lp.introducedIn || `${project.episodeNumber || 1}화`,
      status: ['미해결', '진행중', '회수완료'].includes(lp.status) ? lp.status : lp.action === 'resolve' ? '회수완료' : '미해결',
      resolutionNote: lp.resolutionNote || '',
    })),
    nextEpisodeHooks: (parsed.nextEpisodeHooks || []).map((h, hi) => ({
      id: h.id || `hook_${hi + 1}`,
      title: h.title || `다음 화 사건 ${hi + 1}`,
      summary: h.summary || '',
      resolvesLoopIds: Array.isArray(h.resolvesLoopIds) ? h.resolvesLoopIds : [],
    })),
  };

  return { plan, engine: res.engine };
}

export function applyStoryReflectionPlan(project, selections = {}) {
  const next = JSON.parse(JSON.stringify(project));
  const summaryCounts = { arcsUpdated: 0, beatsUpdated: 0, beatsAdded: 0, castChanged: 0, locChanged: 0, skillChanged: 0, loopChanged: 0 };

  if (selections.applyDirection && selections.storyDirectionText?.trim()) {
    next.storyDirection = selections.storyDirectionText.trim();
  }
  if (selections.applySynopsis && selections.storySynopsisText?.trim()) {
    next.storySynopsis = selections.storySynopsisText.trim();
  }

  // Merge selected arcs & episode-divided subBeats
  const selectedArcs = Array.isArray(selections.arcsAndEpisodes) ? selections.arcsAndEpisodes : [];
  if (selectedArcs.length) {
    next.arcs ||= [];
    for (const aPlan of selectedArcs) {
      if (!aPlan.selected) continue;
      let targetArc = next.arcs.find((a) => a.id === aPlan.arcId || a.title === aPlan.arcTitle);
      if (!targetArc) {
        targetArc = {
          id: aPlan.arcId || `arc_${Date.now().toString(36).slice(-4)}`,
          title: aPlan.arcTitle,
          summary: aPlan.arcSummary || '',
          subBeats: [],
        };
        next.arcs.push(targetArc);
      } else {
        targetArc.title = aPlan.arcTitle || targetArc.title;
        if (aPlan.arcSummary) targetArc.summary = aPlan.arcSummary;
      }
      summaryCounts.arcsUpdated++;
      targetArc.subBeats ||= [];

      for (const sbPlan of aPlan.subBeats || []) {
        if (!sbPlan.selected) continue;
        let existing = targetArc.subBeats.find((s) => s.id === sbPlan.id);
        if (!existing && sbPlan.episodeLabel) {
          existing = targetArc.subBeats.find((s) => s.episodeLabel === sbPlan.episodeLabel && sbPlan.action === 'update');
        }
        if (existing) {
          existing.episodeLabel = sbPlan.episodeLabel || existing.episodeLabel || '';
          existing.title = sbPlan.title || existing.title;
          existing.summary = sbPlan.summary || existing.summary;
          if (sbPlan.webtoonOmittedNotes) existing.webtoonOmittedNotes = sbPlan.webtoonOmittedNotes;
          if (existing.novelText && sbPlan.staleNovelNotice) {
            existing.status = '설정변경·재집필권장';
          }
          summaryCounts.beatsUpdated++;
        } else {
          const newId = sbPlan.id || `sub_${Date.now().toString(36).slice(-4)}`;
          targetArc.subBeats.push({
            id: newId,
            episodeLabel: sbPlan.episodeLabel || '',
            title: sbPlan.title || '새 소단락',
            summary: sbPlan.summary || '',
            webtoonOmittedNotes: sbPlan.webtoonOmittedNotes || '',
            novelText: '',
            status: '구상',
          });
          if (!next.activeSubBeatId) next.activeSubBeatId = newId;
          summaryCounts.beatsAdded++;
        }
      }
    }
  }

  // Merge cast changes
  if (Array.isArray(selections.castChanges)) {
    next.cast ||= [];
    for (const cPlan of selections.castChanges) {
      if (!cPlan.selected) continue;
      let existing = next.cast.find((c) => c.id === cPlan.id || c.name === cPlan.name);
      if (existing) {
        existing.versions ||= [];
        const nameChanged = Boolean(cPlan.name && cPlan.name !== '새 인물' && cPlan.name !== existing.name);
        const lookChanged = Boolean(cPlan.look && cPlan.look !== existing.look);
        if (nameChanged || lookChanged) {
          existing.versions.push({
            versionNumber: existing.versions.length + 1,
            name: existing.name,
            look: existing.look || existing.casting || '',
            sheetFile: existing.sheetFile || '',
            archivedAt: new Date().toISOString(),
          });
        }
        if (nameChanged) {
          existing.name = cPlan.name;
        }
        if (cPlan.role) existing.role = cPlan.role;
        if (cPlan.look) {
          existing.look = cPlan.look;
          existing.casting = cPlan.look;
        }
        // 외형·호칭이 크게 변했고(회춘/변신 등) 1화 기본 시트를 그대로 가리키면 새 버전 시트 경로로 분리
        if ((nameChanged || /회춘|변신|10대|소년|다르마/.test(`${cPlan.name || ''} ${cPlan.look || ''} ${cPlan.appearanceDelta || ''}`)) && existing.sheetFile === 'assets/character_sheet.png') {
          const vNum = existing.versions.length + 1;
          existing.sheetFile = `assets/cast/${existing.id}_v${vNum}.png`;
        }
        existing.progression ||= {};
        if (cPlan.stageTitle) existing.progression.stageTitle = cPlan.stageTitle;
        if (cPlan.appearanceDelta) existing.progression.appearanceDelta = cPlan.appearanceDelta;
      } else {
        const cid = cPlan.id || `cast_${Date.now().toString(36).slice(-4)}`;
        next.cast.push({
          id: cid,
          name: cPlan.name,
          role: cPlan.role || '조연',
          look: cPlan.look || '',
          casting: cPlan.look || '',
          sheetFile: `assets/cast/${cid}.png`,
          progression: {
            stageTitle: cPlan.stageTitle || `${next.episodeNumber || 1}화`,
            appearanceDelta: cPlan.appearanceDelta || '',
            episodeLog: [],
          },
        });
      }
      summaryCounts.castChanged++;
    }
    if (next.cast[0]) {
      next.crew ||= {};
      if (next.cast[0].look) next.crew.casting = next.cast[0].look;
      if (next.cast[0].progression) next.characterProgression = { ...next.characterProgression, ...next.cast[0].progression };
    }
  }

  // Merge location changes
  if (Array.isArray(selections.locationChanges)) {
    next.locations ||= [];
    for (const lPlan of selections.locationChanges) {
      if (!lPlan.selected) continue;
      const existing = next.locations.find((l) => l.id === lPlan.id || l.name === lPlan.name);
      if (existing) {
        existing.name = lPlan.name || existing.name;
        if (lPlan.description) existing.description = lPlan.description;
        if (lPlan.mood) existing.mood = lPlan.mood;
      } else {
        const lid = lPlan.id || `loc_${Date.now().toString(36).slice(-4)}`;
        next.locations.push({
          id: lid,
          name: lPlan.name,
          description: lPlan.description || '',
          mood: lPlan.mood || '',
          file: `assets/locations/${lid}.png`,
        });
      }
      summaryCounts.locChanged++;
    }
  }

  // Merge skill & magic-circle FX changes
  if (Array.isArray(selections.skillChanges)) {
    next.skills ||= [];
    for (const sPlan of selections.skillChanges) {
      if (!sPlan.selected) continue;
      const existing = next.skills.find((s) => s.id === sPlan.id || s.name === sPlan.name);
      if (existing) {
        existing.name = sPlan.name || existing.name;
        if (sPlan.ownerCastId) existing.ownerCastId = sPlan.ownerCastId;
        if (sPlan.category) existing.category = sPlan.category;
        if (sPlan.colorPalette) existing.colorPalette = sPlan.colorPalette;
        if (sPlan.motifDesc) existing.motifDesc = sPlan.motifDesc;
        if (sPlan.intensityRule) existing.intensityRule = sPlan.intensityRule;
      } else {
        const sid = sPlan.id || `skill_${Date.now().toString(36).slice(-4)}`;
        next.skills.push({
          id: sid,
          name: sPlan.name,
          ownerCastId: sPlan.ownerCastId || next.cast?.[0]?.id || 'hero',
          category: sPlan.category || '무술/기공',
          colorPalette: sPlan.colorPalette || '',
          motifDesc: sPlan.motifDesc || '',
          intensityRule: sPlan.intensityRule || '',
          fxSheetFile: `assets/skills/${sid}.png`,
        });
      }
      summaryCounts.skillChanged++;
    }
  }

  // Merge open loops & next episode hooks
  if (Array.isArray(selections.loopChanges)) {
    next.openLoops ||= [];
    for (const lpPlan of selections.loopChanges) {
      if (!lpPlan.selected) continue;
      const existing = next.openLoops.find((l) => l.id === lpPlan.id || l.title === lpPlan.title);
      if (existing) {
        existing.title = lpPlan.title || existing.title;
        existing.kind = lpPlan.kind || existing.kind;
        existing.status = lpPlan.status || existing.status;
        if (lpPlan.resolutionNote) existing.resolutionNote = lpPlan.resolutionNote;
      } else {
        next.openLoops.unshift({
          id: lpPlan.id || `loop_${Date.now().toString(36).slice(-4)}`,
          title: lpPlan.title,
          kind: lpPlan.kind || '핵심 떡밥',
          introducedIn: lpPlan.introducedIn || `${next.episodeNumber || 1}화`,
          status: lpPlan.status || '미해결',
          resolutionNote: lpPlan.resolutionNote || '',
        });
      }
      summaryCounts.loopChanged++;
    }
  }
  if (selections.applyHooks && Array.isArray(selections.nextEpisodeHooks) && selections.nextEpisodeHooks.length) {
    next.nextEpisodeHooks = selections.nextEpisodeHooks;
  }

  return { project: next, summaryCounts };
}

export async function runDirectorStageScene({ project, scene, koreanNote = '', log = () => {} }) {
  const note = String(koreanNote || scene?.directorNote || scene?.promptAction || '').trim();
  if (!note) throw new Error('감독에게 전달할 한글 연출 지시나 장면 내용을 입력해 주세요.');

  const activeCast = (scene?.castIds?.length ? scene.castIds : [project.cast?.[0]?.id])
    .map((cid) => (project.cast || []).find((c) => c.id === cid))
    .filter(Boolean)
    .map((c) => `- ${c.name} (${c.role || '출연'}): ${c.casting || ''} | 복장:${c.stylist || ''} | 특징:${c.makeup || ''}`)
    .join('\n');

  const locObj = scene?.locationId === 'none'
    ? null
    : (project.locations || []).find((l) => l.id === scene?.locationId) || project.locations?.[0];
  const locText = locObj
    ? `${locObj.name}: ${locObj.description || ''} (${locObj.mood || ''})`
    : '배경 참조 없음 (강렬한 단색·이펙트/공간 연출)';

  const activeSkills = (project.skills || [])
    .filter((sk) => (scene?.skillIds || []).includes(sk.id))
    .map((sk) => `- [${sk.name}]: 색감=${sk.colorPalette || ''} | 문양=${sk.motifDesc || ''} | 규칙=${sk.intensityRule || ''}`)
    .join('\n');

  const bubbleLines = (scene?.overlays || [])
    .map((ov) => `[${ov.kind}] ${ov.text || ''}`)
    .filter(Boolean)
    .join(' / ');

  const poseCustom = project.poseCustom?.[scene?.id];
  const poseHint = poseCustom
    ? `포즈 각도: headYaw=${poseCustom.headYaw ?? 0}°, headPitch=${poseCustom.headPitch ?? 0}°, torsoYaw=${poseCustom.torsoYaw ?? 0}°`
    : `기본 포즈 프리셋: ${scene?.poseId || 'turn_beads'}`;

  const existingEn =
    scene?.promptAction && !/[가-힣]/.test(scene.promptAction)
      ? scene.promptAction.trim()
      : '';

  const prompt = [
    '지금부터 너는 대한민국 최정상급 액션·판타지 웹툰 수석 감독(Director)이다.',
    '도구를 호출하거나 파일을 읽고 쓰지 말고, 반드시 순수 JSON 코드블록(```json ... ```)만 응답하라.',
    '',
    '임무:',
    '1. 작가가 한글로 적어준 컷 지시사항을 바탕으로, 감독으로서 카메라 렌즈·앵글(로우/하이/더치)·조명 대비·인물 시선과 동작·배경 깊이감·마법/무술 이펙트 연출을 한 단계 끌어올려 구체화하라.',
    '2. 이미지 생성 AI(ChatGPT/ELDO)가 그대로 정확히 그릴 수 있는 생생하고 전문적인 **영문 일러스트 프롬프트(`promptAction`)** 45~90단어를 작성하라.',
    '3. 영문 프롬프트에는 대사/말풍선/텍스트 금지 규칙과 한국어 원문의 고유 의도(인물 감정, 배경 소품, 기술 이펙트 위치)를 빠짐없이 녹여라.',
    '',
    `[작품 정보] ${project.title || ''} (${project.episodeTitle || ''}) | 장르: ${project.genre || ''}`,
    `[컷 제목] ${scene?.title || '새 컷'} | 현재 비율: ${scene?.aspect || '3:4'} | 현재 샷: ${scene?.shotType || ''}`,
    `[등장 배역]\n${activeCast || '- 주인공'}`,
    `[장소/배경] ${locText}`,
    activeSkills ? `[시전 기술·마법진 (문양/색감 고정 필수)]\n${activeSkills}` : '',
    `[포즈] ${poseHint}`,
    bubbleLines ? `[이 컷의 대사·나레이션(감정/표정 참고)] ${bubbleLines}` : '',
    existingEn ? `[기존 영문 연출(수정/보완 참고)]: ${existingEn}` : '',
    `[작가의 한글 지시 · 요청사항]: ${note}`,
    '',
    '출력 JSON 형식:',
    '```json',
    '{',
    '  "shotType": "예: 20mm 로우 앵글 / 대각 역동 구도 (한국어 샷/렌즈명)",',
    '  "promptAction": "Detailed cinematic English illustration prompt describing camera lens/angle, exact subject action & facial expression, lighting mood, background staging, and fixed skill VFX geometry, with zero text or speech bubbles.",',
    '  "directorNoteSummary": "감독 연출 포인트 1줄 한국어 요약 (예: 20mm 로우앵글로 위압감을 키우고 청록 마법진을 전경 좌측에 역광으로 배치)"',
    '}',
    '```',
  ]
    .filter(Boolean)
    .join('\n');

  log(`[AI 감독] "${scene?.title || scene?.id}" 한글 지시 → 영문 연출 각색 중...`);
  const res = await askStoryEngine({ project, prompt, log });
  const parsed = extractJsonBlock(res.reply);
  const pa = String(parsed?.promptAction || '').trim();
  const enCount = (pa.match(/[A-Za-z]/g) || []).length;
  const krCount = (pa.match(/[가-힣]/g) || []).length;
  if (!pa || enCount < 15 || krCount > enCount * 0.4) {
    throw new Error('감독 영문 프롬프트 생성 결과가 올바르지 않습니다. 다시 시도해 주세요.');
  }
  return {
    shotType: String(parsed.shotType || scene?.shotType || 'MS · 역동 연출').trim(),
    promptAction: pa,
    directorNoteSummary: String(parsed.directorNoteSummary || '감독 연출 적용됨').trim(),
  };
}

export async function translateFixNoteToEnglish({ project, scene, fixNote, log = () => {} }) {
  const raw = String(fixNote || '').trim();
  if (!raw || !/[가-힣]/.test(raw)) return raw;
  const prompt = [
    '도구를 호출하거나 파일을 읽고 쓰지 말고, 아래 웹툰 원화 부분 수정 지시를 이미지 생성 AI가 정확히 이해할 수 있는 간결하고 명확한 영문 수정 지시 1~2문장으로 번역·구체화하여 순수 JSON 코드블록(```json ... ```)만 응답하라.',
    `장면: ${scene?.title || ''}`,
    `수정 지시(한국어): ${raw}`,
    '```json',
    '{ "englishFix": "Concise English surgical image correction instruction." }',
    '```',
  ].join('\n');
  try {
    log('[AI 감독] 한글 수정 지시 → 영문 교정 명령으로 번역 중...');
    const res = await askStoryEngine({ project, prompt, log });
    const parsed = extractJsonBlock(res.reply);
    if (parsed?.englishFix && /[A-Za-z]{8,}/.test(parsed.englishFix)) {
      return `${String(parsed.englishFix).trim()} (Original Korean note: ${raw})`;
    }
  } catch {}
  return raw;
}
