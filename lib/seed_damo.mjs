import fs from 'node:fs';
import path from 'node:path';
import { POSE_PRESETS, renderPosePNG } from './pose_render.mjs';

const PILOT_SRC = 'e:/connect ai/개발 설치/damo-webtoon-pilot';

export const STYLE_PRESETS = {
  S1: {
    id: 'S1',
    name: 'S1 · 한국 무협 먹선·면 분할 웹툰',
    promptRule:
      '2D hand-drawn Korean action murim webtoon illustration defined strictly by BOLD INK LINES AND HARD GRAPHIC SHADOW PLANES (면과 선). Use expressive variable-width black brush-pen ink contours, sharp dry-brush line texture, angular ink cross-hatching, and crisp hard-edged flat two-tone/three-tone cel shading with deep solid black shadow blocks. STRICTLY AVOID soft airbrushed AI shading or glossy 3D CGI.',
  },
  S2: {
    id: 'S2',
    name: 'S2 · 선화·수묵 퓨전 판타지',
    promptRule:
      'Traditional Korean sumi-ink brushwork fused with high-contrast dark fantasy graphic novel color accents, visible rice-paper dry-brush ink strokes, crisp dark shadow planes, minimal soft gradients.',
  },
  S3: {
    id: 'S3',
    name: 'S3 · 네온 사이버 액션 웹툰',
    promptRule:
      'Sharp modern Korean action webtoon linework, crisp angular cel-shaded planes, bold black ink outlines with electric cyan & crimson rim lighting, zero plastic CGI airbrush.',
  },
};

export const DEFAULT_IDEAS = [
  {
    id: 'idea_1',
    title: '무공을 마법 오해로 받아들이는 이세계 기사단',
    source: '무협×판타지 클리셰 변주',
    tags: ['무협', '착각물', '전투'],
    note: '내공(기)으로 바위를 깨거나 장풍을 쏘면, 판타지 주민들은 "고대 무영창 마법"이나 "금기 흑마법"으로 오해하고 공포에 떠는 구조.',
  },
  {
    id: 'idea_2',
    title: '금욕적 승려가 싸울수록 오히려 호탕하게 웃는 반전',
    source: '캐릭터 매력 포인트',
    tags: ['달마', '매력', '액션'],
    note: '평소엔 돌부처처럼 말수가 없지만, 진짜 벽(한계/권위)을 부수는 순간 피가 끓어오르며 포효하듯 웃는 대비가 쾌감을 준다.',
  },
  {
    id: 'idea_3',
    title: '웹툰에 다 못 담는 조연 시점 내면 독백',
    source: '노블코믹스 연출법',
    tags: ['웹소설전용', '조연서사'],
    note: '웹툰에서는 카엘이 창을 겨누는 2컷으로 압축하지만, 소설에서는 카엘이 성채 붕괴 징조 때문에 며칠 밤을 새우며 압박받던 심리를 풀어야 입체감이 산다.',
  },
];

export function ensureIdeaVault(vaultPath) {
  if (fs.existsSync(vaultPath)) return JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
  fs.mkdirSync(path.dirname(vaultPath), { recursive: true });
  fs.writeFileSync(vaultPath, JSON.stringify({ ideas: DEFAULT_IDEAS }, null, 2));
  return { ideas: DEFAULT_IDEAS };
}

export function createBlankProject({ id, seriesId, episodeNumber = 1, title, episodeTitle, genre, stylePreset = 'S1', characterDesc = '', locationDesc = '' }) {
  const mainCast = {
    id: 'hero',
    name: '주인공',
    role: '주연',
    casting: characterDesc || '40대 후반 강인한 턱선과 날카로운 눈매를 지닌 무인 주인공',
    makeup: '왼쪽 눈썹 끝 짧은 수직 흉터, 짙은 눈썹 아래 날선 안광, 거친 피부 질감',
    stylist: '헤진 진붉은 가사와 짙은 흑회색 무복, 굵은 청동 염주',
    sheetFile: 'assets/character_sheet.png',
    progression: {
      stageTitle: `${episodeNumber}화 · 초기 상태`,
      appearanceDelta: '',
      episodeLog: [],
    },
  };
  return {
    id,
    seriesId: seriesId || id.replace(/-ep\d+$/, ''),
    episodeNumber,
    title: title || '새 웹툰 프로젝트',
    episodeTitle: episodeTitle || `${episodeNumber}화. 프롤로그`,
    genre: genre || '퓨전 판타지',
    stylePreset,
    canvasMode: 'daylight-to-dark',
    cast: [mainCast],
    characterProgression: mainCast.progression,
    storyDirection: '주인공이 기존 세계의 한계를 깨고 미지의 세계에서 자신만의 질서를 세우는 성장 대서사',
    arcs: [
      {
        id: 'arc_1',
        title: '1부 · 발단과 경계 돌파',
        summary: '주인공이 익숙한 세계를 벗어나 새로운 사건에 휘말리는 도입부',
        subBeats: [
          {
            id: 'sub_1_1',
            title: `${episodeNumber}장 · 첫 번째 균열`,
            summary: '주인공이 결단을 내리고 첫 관문을 돌파한다.',
            webtoonOmittedNotes: '주인공의 과거 사연과 주변 조연들의 심리적 갈등은 소설로 상세히 서술',
            novelText: '',
            status: '구상',
          },
        ],
      },
    ],
    activeSubBeatId: 'sub_1_1',
    openLoops: [],
    nextEpisodeHooks: [],
    storySynopsis: '',
    storyBible: '1) 주인공의 핵심 목표와 결핍\n2) 이번 화의 주요 반전/엔딩 훅\n3) 대사 톤앤매너',
    storyChat: {
      threadUrl: '',
      messages: [
        {
          role: 'assistant',
          text: `안녕하세요! 『${title || '새 웹툰'}』 전담 스토리 작가입니다. 어떤 주인공, 세계관, 혹은 첫 장면의 느낌을 떠올리고 계신가요? 편하게 한 줄 던져주시면 같이 살을 붙여볼게요!`,
        },
      ],
    },
    crew: {
      casting: characterDesc || '40대 후반 강인한 턱선과 날카로운 눈매를 지닌 무인 주인공',
      makeup: '왼쪽 눈썹 끝 짧은 수직 흉터, 짙은 눈썹 아래 날선 안광, 거친 피부 질감',
      stylist: '헤진 진붉은 가사와 짙은 흑회색 무복, 굵은 청동 염주',
      artDirector: locationDesc || '절벽 석굴 내부와 눈보라 치는 황혼 설산',
    },
    assets: {
      characterSheet: 'assets/character_sheet.png',
      locationSet: 'assets/location_set.png',
    },
    locations: [
      {
        id: 'loc_1',
        name: '기본 장소 1 (출발지)',
        file: 'assets/location_set.png',
        description: locationDesc || '절벽 석굴 내부와 눈보라 치는 황혼 설산',
        mood: '붉은 황혼과 짙은 암흑 그림자 대비',
      },
    ],
    skills: [
      {
        id: 'skill_1',
        name: '기본 고유 무술 · 이펙트',
        ownerCastId: 'hero',
        category: '무술/기공',
        colorPalette: '황금빛 균열광 + 짙은 먹선 충격파',
        motifDesc: '손끝·주먹을 중심으로 방사형으로 퍼지는 육각형 기공 파동과 날카로운 먹선 잔광',
        intensityRule: '약하게 쓰면 손등·무기 위 가는 금빛 실선으로, 강하게 쓰면 화면을 가르는 거대 육각 파계진으로 동일 문양 확장',
        fxSheetFile: 'assets/skills/skill_1.png',
      },
    ],
    threadUrl: '',
    scenes: [
      {
        id: 'cut_01',
        title: '1컷 · 오프닝 정적',
        aspect: '3:4',
        shotType: 'WS · 와이드 정적',
        castIds: ['hero'],
        skillIds: [],
        locationId: 'loc_1',
        poseId: 'meditate',
        poseFile: 'assets/poses/cut_01.png',
        imageFile: 'raw/cut_01.png',
        promptAction: 'Wide establishing shot in the stone cliff cave at dusk, protagonist meditating calmly facing the dark stone wall.',
        frame: { type: 'framed', height: 860, slantDeg: 0, cropY: 50, zoom: 100 },
        overlays: [
          { id: 'ov_1', kind: 'narration', text: '아홉 해의 겨울이 지났다.', x: 28, y: 28, tail: 'none', fontSize: 20, rotate: 0 },
        ],
        gutter: {
          height: 300,
          theme: 'white-breath',
          bridgeCaption: '그 밤, 고요하던 석굴에 작은 균열이 일었다.',
          sfx: '',
        },
      },
    ],
  };
}

export function seedDamoPilotProject(projectsRoot) {
  const dest = path.join(projectsRoot, 'damo-ep01');
  const pjPath = path.join(dest, 'project.json');
  const defaultStoryMeta = {
    seriesId: 'damo',
    episodeNumber: 1,
    characterProgression: {
      stageTitle: '1화 · 파계(破界) 각성',
      appearanceDelta: '오른손 주먹에 옅은 금빛 차원 균열 잔광, 미간 백호(白毫) 점이 황금빛으로 은은히 발광',
      gearAndMarks: '왼쪽 눈썹 끝 수직 흉터, 왼쪽 귀 황동 링 귀걸이, 헤진 붉은 가사, 청동 염주',
      episodeLog: ['[1화] 9년 면벽 끝에 돌벽을 부수고 쌍둥이 달·부유 성채의 이세계에 첫발을 내디딤'],
    },
    storySynopsis:
      '숭산 절벽 석굴에서 아홉 해를 면벽하던 고행 승려 달마. 세상이 강요한 율법과 돌벽을 향해 스스로 파계(破界)의 일격을 날리고, 무너진 벽 너머에서 쌍둥이 달과 부유 성채가 떠 있는 퓨전 판타지 이세계와 마주하며 호쾌하게 웃는다.',
    storyBible:
      '• 세계관: 정통 무협 고행승(달마) × 검과 마법·부유 성채의 이세계 판타지\n• 1화 훅: 돌벽을 깬 줄 알았으나 부순 것은 차원의 경계(界)였다.\n• 주인공 톤: 묵직하고 과묵하다가 결정적 순간 호탕하게 폭발하는 파계승.',
    storyChat: {
      threadUrl: '',
      messages: [
        { role: 'user', text: '주인공은 선이 굵은 달마대사로 하고, 퓨전 판타지를 섞어보자. 9년 면벽하다가 파계하고 나왔는데 판타지 세계로 들어온 거야.' },
        {
          role: 'assistant',
          text: '크— 좋습니다! 1화는 이렇게 잡으면 첫 화부터 폭발합니다.\n1) 아홉 해 겨울 동안 돌부처처럼 앉아 있던 달마.\n2) "네놈들이 세운 율법은 오늘 여기서 깨진다"며 14mm 광각으로 주먹을 날려 암벽을 박살냄.\n3) 먼지가 걷히고 부순 벽 너머로 나온 곳이 눈보라 치는 숭산이 아니라, 쌍둥이 달과 마법진, 부유 성채가 떠 있는 판타지 이세계! "…허어. 극락이냐, 마계냐." 웃으며 1화 엔딩!\n\n이 흐름에서 더 넣고 싶은 인물이나 2화 떡밥이 있을까요? 확정이면 위 [합의된 스토리로 감독 콘티 짜기]를 눌러 콘티로 넘겨드릴게요.',
        },
      ],
    },
  };
  const defaultCast = [
    {
      id: 'damo',
      name: '달마(達磨)',
      role: '주연',
      casting: '40대 후반의 고행 무인 고승 달마 — 움푹 팬 뺨, 굵고 각진 턱선, 반백의 수염과 거친 인상의 호승',
      makeup: '왼쪽 눈썹 끝 작은 수직 흉터, 왼쪽 귀 낡은 황동 링 귀걸이, 미간의 은은한 금빛 백호(白毫) 점, 날선 호박색 안광',
      stylist: '헤진 진붉은 가사를 짙은 먹회색 무복 위에 걸치고 굵은 청동·무쇠 염주를 목과 가슴에 두름',
      sheetFile: 'assets/character_sheet.png',
      progression: defaultStoryMeta.characterProgression,
    },
    {
      id: 'kael',
      name: '카엘 (부유 성채 기사단장)',
      role: '조연 · 라이벌',
      casting: '30대 초반 금발·날카로운 푸른 눈의 제국 성기사단장, 차갑고 오만한 귀족 인상',
      makeup: '오른쪽 뺨에 옅은 검상 흉터, 이마까지 내려온 앞머리, 서늘한 푸른 마력 안광',
      stylist: '은빛 판금 갑옷 위에 푸른 금실 망토, 성광 룬이 새겨진 장창',
      sheetFile: 'assets/cast/kael.png',
      progression: {
        stageTitle: '1화 말 · 성채 경계 태세 (2화 합류 예정)',
        appearanceDelta: '아직 온전한 순백 은갑옷과 성광 창 보유',
        episodeLog: ['[1화] 숭산 차원 균열에서 뿜어져 나온 기운을 감지하고 기사단 출격 준비'],
      },
    },
  ];
  const defaultStoryStructure = {
    storyDirection:
      '숭산 석굴에서 아홉 해를 면벽하던 고행 승려 달마가 낡은 계율과 차원의 벽을 스스로 부수고, 신성 마법과 부유 성채가 지배하는 이세계에 무(武)와 깨달음의 새 질서를 세우는 퓨전 무협×판타지 대서사.',
    arcs: [
      {
        id: 'arc_1',
        title: '1부 · 파계와 이세계 상륙',
        summary: '아홉 해 면벽을 끝낸 달마가 돌벽을 부수고 이세계의 하늘 아래 첫발을 내딛는다.',
        subBeats: [
          {
            id: 'sub_1_1',
            title: '1장 · 아홉 해의 벽을 부수다',
            summary: '숭산 석굴에서 율법과 한계를 깨고 이세계 부유 성채 앞 절벽으로 뚫고 나오는 1화 핵심 장면.',
            webtoonOmittedNotes:
              '달마가 9년 동안 벽 속에서 들었던 미세한 금빛 울림의 정체와, 벽 너머 공기를 마신 직후 단전에서 흩어졌다 다시 모이는 내공의 감각은 소설에서 세밀하게 묘사.',
            novelText:
              '숭산의 아홉 번째 겨울은 뼈를 깎듯 고요했다.\n\n돌부처라 불리던 사내의 어깨 위로는 이미 두 치 두께의 서리가 내려앉아 있었으나, 그 어떤 바람도 동굴 속 숨결을 흔들지 못했다. 겉으로 보기에 달마는 아홉 해 전이나 지금이나 똑같은 화강암 조각 같았다.\n\n그러나 돌벽 안쪽에서 미세한 진동이 울려온 순간, 사내의 굳은 손끝이 처음으로 움직였다.\n\n가슴께에 감긴 굵은 청동 염주가 손아귀 속에서 우드득 비명을 질렀다. 천 년 묵은 계율과 남들이 그어놓은 경계선이 이 좁은 석굴 벽 하나에 갇혀 있다는 사실이, 문득 견딜 수 없이 우스워졌기 때문이다.\n\n“…왔느냐.”\n\n허공을 향해 뱉은 한마디는 누구에게 건네는 인사인지 알 수 없었다. 다만 어둠 속에서 번뜩인 호박색 눈빛만이, 오늘 무너질 것이 바위뿐만은 아님을 예고하고 있었다.\n\n“네놈들이 세운 율법은, 오늘 여기서 깨진다.”\n\n가라앉았던 내공이 단전에서 터져 나오자 붉은 가사가 폭풍처럼 나부꼈다. 그리고 달마가 껄껄 웃으며 내뻗은 주먹이 화강암 벽을 때린 찰나— 부서진 것은 돌이 아니라, 두 세계를 가로막던 차원의 껍질이었다.\n\n자욱한 돌가루가 걷힌 절벽 끝. 눈보라 대신 불어온 따뜻하고도 낯선 마력의 바람 너머로, 쌍둥이 달과 하늘에 뜬 순백의 거대한 성채가 모습을 드러냈다.\n\n“…허어. 극락이냐, 마계(魔界)냐.”\n\n달마의 입꼬리가 호쾌하게 말려 올라갔다.',
            status: '웹툰 각색 완료',
          },
          {
            id: 'sub_1_2',
            title: '2장 · 성채의 문지기 카엘 (소설 확장 / 2화 예고)',
            summary: '이세계 성기사단장 카엘의 시점에서 본 차원 균열의 공포와 첫 조우 직전의 긴장감.',
            webtoonOmittedNotes: '웹툰 1화 4컷에 담지 못한 카엘의 성채 내부 회의 및 병사들의 동요를 소설 단락으로 먼저 풀어 2화 발판 마련.',
            novelText: '',
            status: '구상',
          },
        ],
      },
    ],
    activeSubBeatId: 'sub_1_1',
    openLoops: [
      {
        id: 'loop_1',
        title: '숭산 돌벽 안쪽에서 울려오던 미세한 금빛 진동의 정체',
        kind: '핵심 떡밥',
        introducedIn: '1화 1장',
        status: '미해결',
        resolutionNote: '',
      },
      {
        id: 'loop_2',
        title: '달마의 손끝·미간 백호에 남은 차원 균열의 금빛 잔광 (이세계 마력과 공명?)',
        kind: '미해결 문제',
        introducedIn: '1화 1장',
        status: '진행중',
        resolutionNote: '',
      },
      {
        id: 'loop_3',
        title: '부유 성채 성기사단장 카엘이 균열 기운에 경계 태세를 갖춘 이유',
        kind: '인물 갈등',
        introducedIn: '1화 2장 구상',
        status: '미해결',
        resolutionNote: '',
      },
    ],
    nextEpisodeHooks: [
      {
        id: 'hook_1',
        title: '2화 사건 ①: 카엘 성기사단의 공중 강하 및 달마 첫 조우 (무공 vs 성광 마법 착각 충돌)',
        summary: '균열을 뚫고 나온 달마를 고대 마족 소환술사로 오해한 카엘이 부대와 강하한다.',
        resolvesLoopIds: ['loop_3'],
      },
      {
        id: 'hook_2',
        title: '2화 사건 ②: 달마가 성채 마력 폭포 앞에서 내공과 마나의 충돌을 자각',
        summary: '이세계의 공기를 마신 뒤 손끝의 금빛 잔광이 붉은 마법진에 반응하기 시작한다.',
        resolvesLoopIds: ['loop_2'],
      },
    ],
  };

  const defaultLocations = [
    {
      id: 'loc_1',
      name: '숭산 절벽 석굴 (1~3컷)',
      file: 'assets/location_set.png',
      description: '우측에 거친 화강암 내벽이 솟아 있고 좌측 열린 절벽 너머로 설산과 붉은 황혼 하늘이 펼쳐진 고행 석굴',
      mood: '고독한 눈보라와 붉고 금빛인 석양 대비',
    },
    {
      id: 'loc_2',
      name: '이세계 부유 성채 하늘 절벽 (파계·워프 후)',
      file: 'assets/locations/loc_sky_citadel.png',
      description: '부서진 차원 암석 너머로 쌍둥이 달(청색 달·붉은 초승달), 공중 금빛 마법진, 마력 폭포가 쏟아지는 순백의 부유 성채와 비룡이 떠 있는 이세계 협곡',
      mood: '웅장한 이세계 판타지 하늘과 청록 마나 광채',
    },
  ];

  const defaultSkills = [
    {
      id: 'skill_damo_breaker',
      name: '금강파계권 · 차원 염주 파동',
      ownerCastId: 'damo',
      category: '무술/기공',
      colorPalette: '황금빛 균열광 + 짙은 먹선 파편 + 붉은 잔열',
      motifDesc: '오른팔 황동 염주와 미간 백호 점에서 발산되는 금빛 육각형 균열 충격파와 거친 붓터치 회전 호선',
      intensityRule: '약하게 시전하면 손목·주먹 주위 가는 금빛 실선 균열로, 강하게 시전하면 화면 전체를 깨는 거대 육각 금빛 파계진으로 동일 기하학 문양을 유지한 채 확장',
      fxSheetFile: 'assets/skills/skill_damo_breaker.png',
    },
    {
      id: 'skill_kael_holylance',
      name: '제국 성광 창술 · 순백 천공 마법진',
      ownerCastId: 'kael',
      category: '마법/신성기',
      colorPalette: '순백금빛 + 청록 마나 광채',
      motifDesc: '겹겹이 회전하는 동심원 8각 천공 마법진과 은빛 창끝에서 직선으로 뻗는 성광 섬광',
      intensityRule: '견제용 약사는 단일 고리 소형 8각 마법진으로, 필살 창격은 다중 중첩 8각 천공진과 거대한 빛기둥으로 동일 문양·색상 유지',
      fxSheetFile: 'assets/skills/skill_kael_holylance.png',
    },
  ];

  if (fs.existsSync(pjPath)) {
    const existing = JSON.parse(fs.readFileSync(pjPath, 'utf8'));
    let changed = false;
    if (!existing.storyChat) { Object.assign(existing, { storyChat: defaultStoryMeta.storyChat, storySynopsis: defaultStoryMeta.storySynopsis, storyBible: defaultStoryMeta.storyBible }); changed = true; }
    if (!existing.characterProgression) { existing.characterProgression = defaultStoryMeta.characterProgression; existing.seriesId ||= 'damo'; existing.episodeNumber ||= 1; changed = true; }
    if (!existing.cast || !existing.cast.length) {
      existing.cast = defaultCast;
      (existing.scenes || []).forEach((s) => { if (!s.castIds) s.castIds = ['damo']; });
      changed = true;
    }
    if (!existing.arcs || !existing.storyDirection) {
      existing.storyDirection = defaultStoryStructure.storyDirection;
      existing.arcs = defaultStoryStructure.arcs;
      existing.activeSubBeatId = defaultStoryStructure.activeSubBeatId;
      changed = true;
    }
    if (!existing.openLoops) {
      existing.openLoops = defaultStoryStructure.openLoops;
      existing.nextEpisodeHooks = defaultStoryStructure.nextEpisodeHooks;
      changed = true;
    }
    if (!existing.locations || !existing.locations.length) {
      existing.locations = defaultLocations;
      (existing.scenes || []).forEach((s, i) => {
        if (!s.locationId) s.locationId = i >= 3 ? 'loc_2' : 'loc_1';
      });
      changed = true;
    }
    if (!existing.skills || !existing.skills.length) {
      existing.skills = defaultSkills;
      (existing.scenes || []).forEach((s, i) => {
        if (!s.skillIds) s.skillIds = i >= 2 ? ['skill_damo_breaker'] : [];
      });
      changed = true;
    }
    if (changed) fs.writeFileSync(pjPath, JSON.stringify(existing, null, 2));
    return dest;
  }

  fs.mkdirSync(path.join(dest, 'assets/poses'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'raw'), { recursive: true });
  fs.mkdirSync(path.join(dest, 'out/slices'), { recursive: true });

  const copyIfExists = (srcRel, dstRel) => {
    const src = path.join(PILOT_SRC, srcRel);
    const dst = path.join(dest, dstRel);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dst);
      return true;
    }
    return false;
  };

  copyIfExists('assets/damo_sheet.png', 'assets/character_sheet.png');
  copyIfExists('assets/location_cave.png', 'assets/location_set.png');
  copyIfExists('assets/poses/pose_01_meditate.png', 'assets/poses/cut_01.png');
  copyIfExists('assets/poses/pose_02_turn_beads.png', 'assets/poses/cut_02.png');
  copyIfExists('assets/poses/pose_03_laugh_punch.png', 'assets/poses/cut_03.png');
  copyIfExists('assets/poses/pose_04_portal_overlook.png', 'assets/poses/cut_04.png');
  copyIfExists('raw/cut_01.png', 'raw/cut_01.png');
  copyIfExists('raw/cut_02.png', 'raw/cut_02.png');
  copyIfExists('raw/cut_03.png', 'raw/cut_03.png');
  copyIfExists('raw/cut_04.png', 'raw/cut_04.png');

  let chatUrl = '';
  const tsPath = path.join(PILOT_SRC, 'assets/thread_state.json');
  if (fs.existsSync(tsPath)) {
    try {
      chatUrl = JSON.parse(fs.readFileSync(tsPath, 'utf8')).chatUrl || '';
    } catch {}
  }

  const project = {
    id: 'damo-ep01',
    title: '달마(達磨) : 파계',
    episodeTitle: '1화. 아홉 해의 벽',
    genre: '퓨전 무협 · 이세계 판타지',
    stylePreset: 'S1',
    cast: defaultCast,
    locations: defaultLocations,
    ...defaultStoryStructure,
    ...defaultStoryMeta,
    crew: {
      casting: '40대 후반의 고행 무인 고승 달마 — 움푹 팬 뺨, 굵고 각진 턱선, 반백의 수염과 거친 인상의 호승',
      makeup: '왼쪽 눈썹 끝 작은 수직 흉터, 왼쪽 귀 낡은 황동 링 귀걸이, 미간의 은은한 금빛 백호(白毫) 점, 날선 호박색 안광',
      stylist: '헤진 진붉은 가사를 짙은 먹회색 무복 위에 걸치고 굵은 청동·무쇠 염주를 목과 가슴에 두름',
      artDirector: '숭산 절벽 석굴(우측 거친 화강암 내벽 + 좌측 설산 황혼)에서 파계 후 부유 성채·쌍둥이 달이 뜬 판타지 이세계로 전환',
    },
    assets: {
      characterSheet: 'assets/character_sheet.png',
      locationSet: 'assets/location_set.png',
    },
    threadUrl: chatUrl,
    poseCustom: {
      cut_01: POSE_PRESETS.meditate,
      cut_02: POSE_PRESETS.turn_beads,
      cut_03: POSE_PRESETS.fisheye_punch,
      cut_04: POSE_PRESETS.portal_overlook,
    },
    scenes: [
      {
        id: 'cut_01',
        title: '1컷 · 아홉 해의 면벽',
        aspect: '3:4',
        shotType: 'WS · 와이드 정적',
        poseId: 'meditate',
        poseFile: 'assets/poses/cut_01.png',
        imageFile: 'raw/cut_01.png',
        promptAction: 'Wide shot inside the snowy twilight cliff cave. Damo sits alone in lotus meditation facing the towering dark stone wall on the right. Wind whips his tattered crimson robe edge while snow streaks cross the cliff mouth.',
        frame: { type: 'framed', height: 910, slantDeg: 0, cropY: 50, zoom: 100 },
        overlays: [
          { id: 'ov_1a', kind: 'narration', text: '숭산(嵩山) 절벽 석굴 — 아홉 해의 겨울.', x: 26, y: 28, tail: 'none', fontSize: 20, rotate: 0 },
          { id: 'ov_1b', kind: 'sfx', text: '휘이이잉...', x: 42, y: 315, tail: 'none', fontSize: 27, rotate: -12, color: '#e4f0fa' },
        ],
        gutter: {
          height: 360,
          theme: 'white-breath',
          stepTexts: [
            { text: '세상은 그를 돌부처라 불렀다.', align: 'left', dark: false },
            { text: '아홉 번째 겨울이 끝나던 밤,', align: 'right', dark: false },
            { text: '돌부처의 손끝이 미세하게 떨렸다.', align: 'center', dark: true },
          ],
          sfx: '',
        },
      },
      {
        id: 'cut_02',
        title: '2컷 · 20mm 로우 앵글 각성',
        aspect: '3:4',
        shotType: '20mm 로우 앵글 + 전경 손',
        poseId: 'turn_beads',
        poseFile: 'assets/poses/cut_02.png',
        imageFile: 'raw/cut_02.png',
        promptAction: '20mm extreme low-angle wide shot close to Damo. Oversized scarred right hand gripping bronze prayer beads pushes close to the foreground lens while his angular head turns 45 degrees toward viewer with deep black ink shadow splitting half his face.',
        frame: { type: 'framed', height: 930, slantDeg: 0, cropY: 50, zoom: 100 },
        overlays: [
          { id: 'ov_2a', kind: 'bubble', text: '“…왔느냐.”', x: 22, y: 122, tail: 'right', fontSize: 23, rotate: 0 },
          { id: 'ov_2b', kind: 'bubble', text: '“네놈들이 세운 율법은,”', x: 20, y: 325, tail: 'right', fontSize: 20, rotate: 0 },
          { id: 'ov_2c', kind: 'sfx', text: '드드득—', x: 24, y: 645, tail: 'none', fontSize: 35, rotate: -8, color: '#e8c374' },
          { id: 'ov_2d', kind: 'bubble', text: '“오늘 여기서 깨진다.”', x: 128, y: 896, tail: 'top-right', fontSize: 20, rotate: 0 },
        ],
        gutter: {
          height: 390,
          theme: 'crescendo-dark',
          stepTexts: [],
          sfx: '우우우웅——!!',
        },
      },
      {
        id: 'cut_03',
        title: '3컷 · 14mm 어안 파계 일격',
        aspect: '3:4',
        shotType: '14mm 광각 거대 주먹·포효',
        poseId: 'fisheye_punch',
        poseFile: 'assets/poses/cut_03.png',
        imageFile: 'raw/cut_03.png',
        promptAction: '14mm fisheye lens climax! Damo slams his giant clenched right fist directly at the camera lens filling nearly half the frame while throwing his head back in a wild heroic roaring laugh, golden Baihao blazing, ink speed lines and flying granite shards.',
        frame: { type: 'diagonal', height: 960, slantDeg: -3.5, cropY: 50, zoom: 100 },
        overlays: [
          { id: 'ov_3a', kind: 'shout', text: '파계(破界)!!', x: 16, y: 34, tail: 'right', fontSize: 31, rotate: 0 },
          { id: 'ov_3b', kind: 'shout', text: '하하핫—!\n이 돌벽째로 부숴 주마!', x: 16, y: 230, tail: 'right', fontSize: 21, rotate: 0 },
          { id: 'ov_3c', kind: 'sfx', text: '콰아악!!', x: 14, y: 860, tail: 'none', fontSize: 62, rotate: -10, color: '#fff5d6' },
        ],
        gutter: {
          height: 410,
          theme: 'portal-rift',
          stepTexts: [
            { text: '산산이 부서진 돌벽 너머—', align: 'left', dark: true },
            { text: '그곳에 있던 것은 숭산의 설원이 아니었다.', align: 'right', dark: true },
          ],
          sfx: '쩌저정——!!',
        },
      },
      {
        id: 'cut_04',
        title: '4컷 · 판타지 이세계 돌파',
        aspect: '3:4',
        shotType: '풀블리드 · 이세계 조망',
        locationId: 'loc_2',
        poseId: 'portal_overlook',
        poseFile: 'assets/poses/cut_04.png',
        imageFile: 'raw/cut_04.png',
        promptAction: 'Standing on the shattered stone cliff threshold with smoke rising from his lowered fist, Damo gazes out over a vast high-fantasy world with twin moons, golden arcane magic circles, floating citadel with glowing cyan crystal waterfalls, and distant dragons.',
        frame: { type: 'fullbleed', height: 1000, slantDeg: 0, cropY: 50, zoom: 100 },
        overlays: [
          { id: 'ov_4a', kind: 'bubble', text: '“…허어. 극락이냐, 마계(魔界)냐.”', x: 18, y: 20, tail: 'bottom-right', fontSize: 20, rotate: 0 },
          { id: 'ov_4b', kind: 'narration', text: '아홉 해의 벽을 깬 달마 — 이세계(異世界)로 발을 내딛다.', x: 250, y: 904, tail: 'none', fontSize: 19, rotate: 0 },
        ],
        gutter: {
          height: 180,
          theme: 'end-fade',
          stepTexts: [],
          sfx: '',
        },
      },
    ],
  };

  fs.writeFileSync(path.join(dest, 'project.json'), JSON.stringify(project, null, 2));
  // Ensure pose PNGs exist if pilot hadn't generated one of them
  for (const sc of project.scenes) {
    const pAbs = path.join(dest, sc.poseFile);
    if (!fs.existsSync(pAbs)) {
      renderPosePNG(POSE_PRESETS[sc.poseId] || POSE_PRESETS.meditate, pAbs);
    }
  }
  return dest;
}
