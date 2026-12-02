import {
  BUILTIN_BUBBLE_STYLES,
  BUILTIN_FRAME_STYLES,
  computeFrameLayout,
  renderOverlayMarkup,
} from './style_render.js';
import {
  DEFAULT_LAYER_ORDER,
  LAYER_LABELS,
  buildMannequinPrimitives,
  computePoseSummary,
  drawMannequinPrimitivesToCtx,
  getEffectiveHeadAngles,
  normalizeLayerOrder,
} from './mannequin_render.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

let state = {
  presets: {
    styles: {},
    poses: {},
    bubbleStyles: BUILTIN_BUBBLE_STYLES,
    frameStyles: BUILTIN_FRAME_STYLES,
  },
  ideas: [],
  projects: [],
  project: null,
  lastMtimeMs: 0,
  dirty: false,
  activeTab: 'vault',
  poseSceneId: 'cut_01',
  poseDraft: null,
  frameSceneId: 'cut_01',
  draggingJoint: null,
  draggingOv: null,
  cacheBust: Date.now(),
  globalUndoStack: [],
  globalRedoStack: [],
};

const TRASH_LABELS = {
  location: '배경 세트',
  cut: '콘티 컷',
  cast: '캐스팅 배역',
  skill: '기술·마법진',
  arc: '큰 단락',
  subBeat: '소단락',
  loop: '떡밥·문제',
  overlay: '말풍선·식자',
  idea: '이야기 소재',
};

function escUi(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function setStatus(txt) {
  $('#saveStatus').textContent = txt;
}

function imgUrl(rel) {
  if (!state.project || !rel) return '';
  return `/projects/${state.project.id}/${rel}?t=${state.cacheBust}`;
}

let saveChain = Promise.resolve();
let autoSaveTimer = null;

function showToast(msg, type = 'info', ms = 3600) {
  const stack = $('#toastStack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast-item ${type}`;
  el.textContent = String(msg || '');
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, ms);
}

function openLightbox(src, title = '이미지 확대 보기') {
  if (!src) return;
  const bd = $('#lightboxBackdrop');
  const img = $('#lightboxImg');
  const tt = $('#lightboxTitle');
  if (!bd || !img) return;
  img.src = src;
  if (tt) tt.textContent = title || '이미지 확대 보기';
  bd.classList.remove('hidden');
}

function markDirtyEdit() {
  state.dirty = true;
  state.editRev = (state.editRev || 0) + 1;
  const sb = $('#btnSaveProject');
  if (sb) sb.classList.add('btn-save-dirty');
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    if (state.project && state.dirty && !state.draggingJoint && !state.draggingOv && !state.writerJobRunning) {
      saveProject(true).catch(() => {});
    }
  }, 2400);
}

async function saveProject(quiet = false) {
  if (!state.project) return;
  clearTimeout(autoSaveTimer);
  const run = async () => {
    if (!state.project) return;
    state.savingProject = true;
    const revAtStart = state.editRev || 0;
    const targetId = state.project.id;
    const bodyStr = JSON.stringify(state.project);
    if (!quiet) setStatus('저장 중...');
    try {
      await api(`/api/projects/${targetId}`, {
        method: 'PUT',
        body: bodyStr,
      });
      if ((state.editRev || 0) === revAtStart) {
        state.dirty = false;
        const sb = $('#btnSaveProject');
        if (sb) sb.classList.remove('btn-save-dirty');
      }
      const mt = await api(`/api/projects/${targetId}/mtime`).catch(() => ({ mtimeMs: 0 }));
      if (mt.mtimeMs) state.lastMtimeMs = mt.mtimeMs;
      setStatus(quiet ? '자동 저장됨' : '저장 완료');
      if (!quiet) refreshScrollIframe();
    } finally {
      state.savingProject = false;
    }
  };
  const next = saveChain.then(run, run);
  saveChain = next.catch(() => {});
  return next;
}

function updateUndoRedoUi() {
  const uBtn = $('#btnGlobalUndo');
  const rBtn = $('#btnGlobalRedo');
  const tBtn = $('#btnOpenTrashModal');
  const uLen = state.globalUndoStack?.length || 0;
  const rLen = state.globalRedoStack?.length || 0;
  const tLen = state.project?.trash?.length || 0;
  if (uBtn) {
    uBtn.disabled = uLen === 0;
    const lastLbl = uLen ? state.globalUndoStack[uLen - 1].label : '';
    uBtn.textContent = `↩ 뒤로 (${uLen})`;
    uBtn.title = uLen ? `되돌리기: ${lastLbl} (Ctrl+Z)` : '되돌릴 작업 없음 (Ctrl+Z)';
  }
  if (rBtn) {
    rBtn.disabled = rLen === 0;
    rBtn.textContent = `↪ 다시 (${rLen})`;
  }
  if (tBtn) {
    tBtn.textContent = `🗑 휴지통 (${tLen})`;
    tBtn.classList.toggle('btn-accent', tLen > 0);
    tBtn.classList.toggle('btn-ghost', tLen === 0);
  }
}

function pushGlobalUndo(label = '작업') {
  if (!state.project) return;
  const snapStr = JSON.stringify(state.project);
  const top = state.globalUndoStack[state.globalUndoStack.length - 1];
  if (top && top.project === snapStr) return;
  state.globalUndoStack.push({
    label,
    project: snapStr,
    poseSceneId: state.poseSceneId,
    frameSceneId: state.frameSceneId,
  });
  if (state.globalUndoStack.length > 35) state.globalUndoStack.shift();
  state.globalRedoStack = [];
  updateUndoRedoUi();
}

function refreshAllViews() {
  if (!state.project) return;
  syncSceneDropdowns();
  renderVaultAndArcsTab();
  renderWriterRoom();
  renderStoryTab();
  loadPoseDraftForScene(state.poseSceneId);
  renderForgeRoom();
  renderFrameEditor();
  renderAllTrashBoxes();
  renderTrashModal();
  updateUndoRedoUi();
  refreshScrollIframe();
}

function undoGlobal() {
  if (!state.globalUndoStack?.length) {
    setStatus('더 이상 뒤로 돌릴 작업이 없습니다.');
    return;
  }
  const curSnap = {
    label: state.globalUndoStack[state.globalUndoStack.length - 1].label,
    project: JSON.stringify(state.project),
    poseSceneId: state.poseSceneId,
    frameSceneId: state.frameSceneId,
  };
  state.globalRedoStack.push(curSnap);
  const prev = state.globalUndoStack.pop();
  state.project = JSON.parse(prev.project);
  if (prev.poseSceneId && state.project.scenes?.some((s) => s.id === prev.poseSceneId)) {
    state.poseSceneId = prev.poseSceneId;
  }
  if (prev.frameSceneId && state.project.scenes?.some((s) => s.id === prev.frameSceneId)) {
    state.frameSceneId = prev.frameSceneId;
  }
  markDirtyEdit();
  refreshAllViews();
  queueMicrotask(() => saveProject(true).catch(() => {}));
  setStatus(`↩ 뒤로 돌림: ${prev.label}`);
}

function redoGlobal() {
  if (!state.globalRedoStack?.length) return;
  const curSnap = {
    label: state.globalRedoStack[state.globalRedoStack.length - 1].label,
    project: JSON.stringify(state.project),
    poseSceneId: state.poseSceneId,
    frameSceneId: state.frameSceneId,
  };
  state.globalUndoStack.push(curSnap);
  const next = state.globalRedoStack.pop();
  state.project = JSON.parse(next.project);
  markDirtyEdit();
  refreshAllViews();
  queueMicrotask(() => saveProject(true).catch(() => {}));
  setStatus(`↪ 다시 적용: ${next.label}`);
}

function moveToTrash(kind, title, payload, meta = {}, thumbFile = '') {
  if (!state.project) return;
  state.project.trash ||= [];
  state.project.trash.unshift({
    id: `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    kind,
    kindLabel: TRASH_LABELS[kind] || kind,
    title: String(title || '이름 없음'),
    thumbFile: thumbFile || '',
    deletedAt: new Date().toLocaleTimeString('ko-KR', { hour12: false }),
    payload: JSON.parse(JSON.stringify(payload)),
    meta: JSON.parse(JSON.stringify(meta || {})),
  });
  if (state.project.trash.length > 80) state.project.trash.length = 80;
  markDirtyEdit();
  updateUndoRedoUi();
  renderAllTrashBoxes();
  renderTrashModal();
  queueMicrotask(() => saveProject(true).catch(() => {}));
}

async function restoreTrashItem(trashId, batchMode = false) {
  const p = state.project;
  if (!p?.trash?.length) return;
  const tIdx = p.trash.findIndex((t) => t.id === trashId);
  if (tIdx < 0) return;
  const item = p.trash[tIdx];
  if (!batchMode) pushGlobalUndo(`휴지통 복원 (${item.title})`);
  p.trash.splice(tIdx, 1);

  const payload = JSON.parse(JSON.stringify(item.payload || {}));
  const meta = item.meta || {};
  if (item.kind === 'location') {
    p.locations ||= [];
    if (!p.locations.some((l) => l.id === payload.id)) {
      const insertAt = Math.min(meta.idx ?? p.locations.length, p.locations.length);
      p.locations.splice(insertAt, 0, payload);
    }
    if (Array.isArray(meta.sceneIds)) {
      (p.scenes || []).forEach((s) => {
        if (meta.sceneIds.includes(s.id)) s.locationId = payload.id;
      });
    }
  } else if (item.kind === 'cut') {
    p.scenes ||= [];
    if (!p.scenes.some((s) => s.id === payload.id)) {
      const insertAt = Math.min(meta.idx ?? p.scenes.length, p.scenes.length);
      p.scenes.splice(insertAt, 0, payload);
    }
  } else if (item.kind === 'cast') {
    p.cast ||= [];
    if (!p.cast.some((c) => c.id === payload.id)) {
      const insertAt = Math.min(meta.idx ?? p.cast.length, p.cast.length);
      p.cast.splice(insertAt, 0, payload);
    }
  } else if (item.kind === 'skill') {
    p.skills ||= [];
    if (!p.skills.some((sk) => sk.id === payload.id)) {
      const insertAt = Math.min(meta.idx ?? p.skills.length, p.skills.length);
      p.skills.splice(insertAt, 0, payload);
    }
    if (Array.isArray(meta.sceneIds)) {
      (p.scenes || []).forEach((s) => {
        if (meta.sceneIds.includes(s.id)) {
          s.skillIds ||= [];
          if (!s.skillIds.includes(payload.id)) s.skillIds.push(payload.id);
        }
      });
    }
  } else if (item.kind === 'arc') {
    p.arcs ||= [];
    p.arcs.splice(Math.min(meta.idx ?? p.arcs.length, p.arcs.length), 0, payload);
  } else if (item.kind === 'subBeat') {
    p.arcs ||= [];
    const targetArc = p.arcs.find((a) => a.id === meta.arcId) || p.arcs[0];
    if (targetArc) {
      targetArc.subBeats ||= [];
      targetArc.subBeats.splice(Math.min(meta.idx ?? targetArc.subBeats.length, targetArc.subBeats.length), 0, payload);
    }
  } else if (item.kind === 'loop') {
    p.openLoops ||= [];
    p.openLoops.splice(Math.min(meta.idx ?? p.openLoops.length, p.openLoops.length), 0, payload);
  } else if (item.kind === 'overlay') {
    const sc = (p.scenes || []).find((s) => s.id === meta.sceneId) || p.scenes?.[0];
    if (sc) {
      sc.overlays ||= [];
      sc.overlays.splice(Math.min(meta.idx ?? sc.overlays.length, sc.overlays.length), 0, payload);
    }
  } else if (item.kind === 'idea') {
    try {
      const res = await api('/api/ideas', {
        method: 'POST',
        body: JSON.stringify({
          title: payload.title,
          note: payload.note || '',
          source: payload.source || '',
          tags: payload.tags || [],
        }),
      });
      state.ideas = res.ideas || state.ideas;
    } catch {}
  }

  state.dirty = true;
  if (!batchMode) {
    refreshAllViews();
    saveProject(true).catch(() => {});
    setStatus(`♻ 복원 완료: ${item.title}`);
  }
}

function purgeTrashItem(trashId) {
  const p = state.project;
  if (!p?.trash?.length) return;
  pushGlobalUndo('휴지통 영구삭제');
  p.trash = p.trash.filter((t) => t.id !== trashId);
  markDirtyEdit();
  renderAllTrashBoxes();
  renderTrashModal();
  updateUndoRedoUi();
  queueMicrotask(() => saveProject(true).catch(() => {}));
}

function renderTrashRowsHtml(items) {
  return items
    .map(
      (it) => `
    <div class="trash-row" data-trash-id="${escUi(it.id)}">
      ${it.thumbFile ? `<img class="trash-thumb" src="${imgUrl(it.thumbFile)}" onerror="this.style.display='none'" alt="" />` : ''}
      <div class="trash-meta">
        <strong>[${escUi(it.kindLabel)}] ${escUi(it.title)}</strong>
        <small>삭제 시각: ${escUi(it.deletedAt)}</small>
      </div>
      <button type="button" class="btn btn-sm btn-accent btn-trash-restore" data-trash-id="${escUi(it.id)}">↩ 복원</button>
      <button type="button" class="btn btn-sm btn-danger btn-trash-purge" data-trash-id="${escUi(it.id)}">영구삭제</button>
    </div>`,
    )
    .join('');
}

function wireTrashButtons(rootEl) {
  if (!rootEl) return;
  rootEl.querySelectorAll('.btn-trash-restore').forEach((b) => {
    b.onclick = () => restoreTrashItem(b.dataset.trashId);
  });
  rootEl.querySelectorAll('.btn-trash-purge').forEach((b) => {
    b.onclick = () => purgeTrashItem(b.dataset.trashId);
  });
}

function renderInlineTrashBox(selector, kinds, label = '휴지통') {
  const box = $(selector);
  if (!box || !state.project) return;
  const all = (state.project.trash || []).filter((t) => kinds.includes(t.kind));
  const wasOpen = box.querySelector('details')?.open;
  box.innerHTML = `
    <details class="inline-trash-details ${all.length ? 'has-items' : ''}" ${all.length && wasOpen !== false ? 'open' : ''}>
      <summary>
        <span>🗑 ${escUi(label)} (${all.length})</span>
        <span style="font-weight:400;font-size:11px;">${all.length ? '클릭해 복원' : '삭제된 항목 보관'}</span>
      </summary>
      ${
        all.length
          ? `<div class="trash-item-list">${renderTrashRowsHtml(all)}</div>`
          : `<div class="hint-text" style="margin-top:6px;">이 항목에서 삭제한 내용이 여기에 안전하게 보관됩니다.</div>`
      }
    </details>
  `;
  wireTrashButtons(box);
}

function renderAllTrashBoxes() {
  renderInlineTrashBox('#ideaVaultTrash', ['idea'], '소재 휴지통');
  renderInlineTrashBox('#arcTreeTrash', ['arc', 'subBeat'], '단락·소단락 휴지통');
  renderInlineTrashBox('#openLoopsTrash', ['loop'], '떡밥 휴지통');
  renderInlineTrashBox('#castTrash', ['cast'], '캐스팅 휴지통');
  renderInlineTrashBox('#skillsTrash', ['skill'], '기술·마법진 휴지통');
  renderInlineTrashBox('#sceneDirectorTrash', ['cut'], '콘티 컷 휴지통');
  renderInlineTrashBox('#locationTrash', ['location'], '배경 세트 휴지통');
  renderInlineTrashBox('#overlayTrash', ['overlay'], '말풍선·식자 휴지통');
}

function renderTrashModal() {
  const listEl = $('#trashModalList');
  if (!listEl || !state.project) return;
  const items = state.project.trash || [];
  listEl.innerHTML = items.length
    ? renderTrashRowsHtml(items)
    : '<div class="hint-text">휴지통이 비어 있습니다.</div>';
  wireTrashButtons(listEl);
}

function switchTab(tab) {
  state.activeTab = tab;
  $$('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  if (tab === 'vault') renderVaultAndArcsTab();
  if (tab === 'writer') renderWriterRoom();
  if (tab === 'story') renderStoryTab();
  if (tab === 'pose') drawPoseCanvas();
  if (tab === 'frame') renderFrameEditor();
  if (tab === 'forge') renderForgeRoom();
  if (tab === 'export') refreshScrollIframe();
  renderAllTrashBoxes();
  updateUndoRedoUi();
}

// ---------- TAB 01: IDEA VAULT & HIERARCHICAL STORY ARCS ----------
function allSubBeats() {
  const out = [];
  for (const arc of state.project?.arcs || []) {
    for (const sb of arc.subBeats || []) {
      out.push({ arc, sb });
    }
  }
  return out;
}

function renderVaultAndArcsTab() {
  const p = state.project;
  if (!p) return;
  p.characterProgression ||= { stageTitle: '1화', appearanceDelta: '', episodeLog: [] };
  $('#inpStoryDirection').value = p.storyDirection || '';
  $('#inpProgStage').value = p.characterProgression.stageTitle || '';
  $('#inpProgDelta').value = p.characterProgression.appearanceDelta || '';

  // Render Shared Idea Vault
  const ideaEl = $('#ideaVaultList');
  ideaEl.innerHTML = (state.ideas || [])
    .map(
      (x) => `
    <div class="idea-card" data-idea-id="${x.id}">
      <div class="card-row-head" style="margin-bottom:4px;">
        <strong>${x.title}</strong>
        <div style="display:flex; gap:4px;">
          <button class="btn btn-sm btn-ghost idea-use">작가에게 쓰기</button>
          <button class="btn btn-sm btn-danger idea-del">삭제</button>
        </div>
      </div>
      <div class="idea-tags">
        ${x.source ? `<span class="tag-badge" style="background:rgba(201,65,50,0.2);color:#ff9e92;">${x.source}</span>` : ''}
        ${(x.tags || []).map((t) => `<span class="tag-badge">#${t}</span>`).join('')}
      </div>
      <div style="font-size:12px; color:var(--muted); line-height:1.45;">${x.note || ''}</div>
    </div>`,
    )
    .join('');

  $$('#ideaVaultList .idea-card').forEach((el) => {
    const iid = el.dataset.ideaId;
    const item = state.ideas.find((x) => x.id === iid);
    el.querySelector('.idea-del').onclick = async () => {
      if (!item) return;
      pushGlobalUndo(`소재 삭제 (${item.title})`);
      moveToTrash('idea', item.title, item, {});
      const res = await api(`/api/ideas/${iid}`, { method: 'DELETE' });
      state.ideas = res.ideas;
      renderVaultAndArcsTab();
    };
    el.querySelector('.idea-use').onclick = () => {
      $('#inpChatMsg').value = `[소재 창고 적용: ${item.title}]\n"${item.note}"\n이 소재를 지금 이야기 흐름에 녹여서 전개해 보자.`;
      switchTab('writer');
    };
  });

  // Render Big Arcs -> Sub-beats
  const tree = $('#arcTreeContainer');
  p.arcs ||= [];
  tree.innerHTML = p.arcs
    .map(
      (arc, ai) => `
    <div class="arc-card" data-arc-idx="${ai}">
      <div class="card-row-head" style="margin-bottom:6px;">
        <input class="arc-title" value="${escUi(arc.title || '')}" style="font-weight:800; flex:1; margin-right:6px;" />
        <button class="btn btn-sm btn-accent arc-add-sub">+ 소단락</button>
        <button class="btn btn-sm btn-danger arc-del">삭제</button>
      </div>
      <textarea class="arc-summary" rows="2" placeholder="큰 단락 핵심 줄거리">${escUi(arc.summary || '')}</textarea>
      <div class="sub-beat-list">
        ${(arc.subBeats || [])
          .map(
            (sb, si) => `
          <div class="sub-beat-card" data-sub-idx="${si}">
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <input class="sb-ep-label" value="${escUi(sb.episodeLabel || '')}" placeholder="예: 1화" style="width:62px; text-align:center; font-weight:800; color:var(--accent);" />
              <input class="sb-title" value="${escUi(sb.title || '')}" style="font-weight:700; flex:1; min-width:160px;" />
              <span class="status-pill">${escUi(sb.status || '구상')}${sb.novelText ? ` · ${sb.novelText.length}자` : ''}</span>
              <button class="btn btn-sm btn-accent sb-go-novel">소설/각색 →</button>
              <button class="btn btn-sm btn-ghost sb-start-ep" title="이 소단락을 다음 회차 웹툰 프로젝트로 분리 생성">회차 시작 →</button>
              <button class="btn btn-sm btn-danger sb-del">삭제</button>
            </div>
            <input class="sb-summary" value="${escUi(sb.summary || '')}" placeholder="소단락 사건 요약" />
            <textarea class="sb-omitted" rows="2" placeholder="웹툰 생략분 · 소설로 풀 내용 (내면 심리, 세계관 설정, 복선)">${escUi(sb.webtoonOmittedNotes || '')}</textarea>
          </div>`,
          )
          .join('')}
      </div>
    </div>`,
    )
    .join('');

  $$('#arcTreeContainer .arc-card').forEach((arcEl) => {
    const ai = Number(arcEl.dataset.arcIdx);
    const arc = p.arcs[ai];
    arcEl.querySelector('.arc-title').oninput = (e) => { arc.title = e.target.value; };
    arcEl.querySelector('.arc-summary').oninput = (e) => { arc.summary = e.target.value; };
    arcEl.querySelector('.arc-del').onclick = () => {
      pushGlobalUndo(`큰 단락 삭제 (${arc.title || '단락'})`);
      p.arcs.splice(ai, 1);
      moveToTrash('arc', arc.title || '큰 단락', arc, { idx: ai });
      renderVaultAndArcsTab();
    };
    arcEl.querySelector('.arc-add-sub').onclick = () => {
      pushGlobalUndo('소단락 추가');
      const n = (arc.subBeats?.length || 0) + 1;
      arc.subBeats ||= [];
      arc.subBeats.push({
        id: `sub_${ai + 1}_${Date.now().toString(36).slice(-3)}`,
        episodeLabel: `${n}화`,
        title: `${ai + 1}-${n}장 · 새 소단락`,
        summary: '',
        webtoonOmittedNotes: '',
        novelText: '',
        status: '구상',
      });
      renderVaultAndArcsTab();
    };
    arcEl.querySelectorAll('.sub-beat-card').forEach((sbEl) => {
      const si = Number(sbEl.dataset.subIdx);
      const sb = arc.subBeats[si];
      sbEl.querySelector('.sb-ep-label').oninput = (e) => { sb.episodeLabel = e.target.value; };
      sbEl.querySelector('.sb-title').oninput = (e) => { sb.title = e.target.value; };
      sbEl.querySelector('.sb-summary').oninput = (e) => { sb.summary = e.target.value; };
      sbEl.querySelector('.sb-omitted').oninput = (e) => { sb.webtoonOmittedNotes = e.target.value; };
      sbEl.querySelector('.sb-del').onclick = () => {
        pushGlobalUndo(`소단락 삭제 (${sb.title || '소단락'})`);
        arc.subBeats.splice(si, 1);
        moveToTrash('subBeat', sb.title || '소단락', sb, { arcId: arc.id, idx: si });
        renderVaultAndArcsTab();
      };
      sbEl.querySelector('.sb-go-novel').onclick = () => {
        p.activeSubBeatId = sb.id;
        switchTab('writer');
      };
      sbEl.querySelector('.sb-start-ep').onclick = async () => {
        await saveProject(true);
        const { project } = await api(`/api/projects/${p.id}/next-episode`, {
          method: 'POST',
          body: JSON.stringify({ subBeatId: sb.id, episodeTitle: sb.title }),
        });
        const listRes = await api('/api/projects');
        state.projects = listRes.projects;
        const sel = $('#projectSelect');
        sel.innerHTML = state.projects.map((x) => `<option value="${x.id}">${x.title} · ${x.episodeTitle}</option>`).join('');
        sel.value = project.id;
        await loadProject(project.id);
        switchTab('writer');
      };
    });
  });

  // Render Open Loops Checklist
  p.openLoops ||= [];
  const loopsEl = $('#openLoopsList');
  loopsEl.innerHTML = p.openLoops.length
    ? p.openLoops
        .map(
          (l, idx) => `
      <div class="scene-item" data-loop-idx="${idx}" style="border-left:4px solid ${l.status === '회수완료' ? '#36b37e' : l.status === '진행중' ? '#e59838' : '#c94132'};">
        <div class="scene-item-head">
          <input class="lp-title" value="${l.title || ''}" style="flex:1; font-weight:700;" />
          <select class="lp-status" style="width:105px;">
            <option value="미해결" ${l.status === '미해결' ? 'selected' : ''}>미해결</option>
            <option value="진행중" ${l.status === '진행중' ? 'selected' : ''}>진행중</option>
            <option value="회수완료" ${l.status === '회수완료' ? 'selected' : ''}>회수완료</option>
          </select>
          <button class="btn btn-sm btn-danger lp-del">삭제</button>
        </div>
        <div style="display:grid; grid-template-columns:110px 100px 1fr; gap:6px;">
          <input class="lp-kind" value="${l.kind || ''}" placeholder="분류" />
          <input class="lp-intro" value="${l.introducedIn || ''}" placeholder="발생 화수" />
          <input class="lp-note" value="${l.resolutionNote || ''}" placeholder="해결/회수 방법 메모" />
        </div>
      </div>`,
        )
        .join('')
    : '<div class="hint-text">아직 등록된 떡밥이 없습니다. 위 [자동 분석]을 눌러 추출하세요.</div>';

  $$('#openLoopsList .scene-item').forEach((el) => {
    const idx = Number(el.dataset.loopIdx);
    const l = p.openLoops[idx];
    el.querySelector('.lp-title').oninput = (e) => (l.title = e.target.value);
    el.querySelector('.lp-status').onchange = (e) => { l.status = e.target.value; renderVaultAndArcsTab(); };
    el.querySelector('.lp-kind').oninput = (e) => (l.kind = e.target.value);
    el.querySelector('.lp-intro').oninput = (e) => (l.introducedIn = e.target.value);
    el.querySelector('.lp-note').oninput = (e) => (l.resolutionNote = e.target.value);
    el.querySelector('.lp-del').onclick = () => {
      pushGlobalUndo(`떡밥 삭제 (${l.title || '떡밥'})`);
      p.openLoops.splice(idx, 1);
      moveToTrash('loop', l.title || '떡밥·문제', l, { idx });
      renderVaultAndArcsTab();
    };
  });
  renderAllTrashBoxes();

  // Render Natural Next-Episode Hooks
  p.nextEpisodeHooks ||= [];
  const hooksEl = $('#nextHooksList');
  hooksEl.innerHTML = p.nextEpisodeHooks.length
    ? p.nextEpisodeHooks
        .map(
          (h, idx) => `
      <div class="scene-item" data-hook-idx="${idx}">
        <div class="card-row-head" style="margin-bottom:4px;">
          <strong>${h.title}</strong>
          <div style="display:flex; gap:4px;">
            <button class="btn btn-sm btn-ghost hk-add-sub">+ 소단락 추가</button>
            <button class="btn btn-sm btn-accent hk-chat">작가와 전개 →</button>
          </div>
        </div>
        <div style="font-size:12.5px; color:var(--muted); line-height:1.45;">${h.summary || ''}</div>
      </div>`,
        )
        .join('')
    : '<div class="hint-text">스토리·소설 작성 후 [자동 분석]을 누르면 다음 화 사건 후보가 자동 도출됩니다.</div>';

  $$('#nextHooksList .scene-item').forEach((el) => {
    const h = p.nextEpisodeHooks[Number(el.dataset.hookIdx)];
    el.querySelector('.hk-add-sub').onclick = () => {
      p.arcs ||= [{ id: 'arc_1', title: '1부', summary: '', subBeats: [] }];
      const lastArc = p.arcs[p.arcs.length - 1];
      lastArc.subBeats ||= [];
      const sid = `sub_${Date.now().toString(36).slice(-4)}`;
      lastArc.subBeats.push({
        id: sid,
        title: h.title,
        summary: h.summary,
        webtoonOmittedNotes: `회수 대상 떡밥 ID: ${(h.resolvesLoopIds || []).join(', ')}`,
        novelText: '',
        status: '구상',
      });
      p.activeSubBeatId = sid;
      renderVaultAndArcsTab();
    };
    el.querySelector('.hk-chat').onclick = () => {
      $('#inpChatMsg').value = `[도출된 다음 사건 전개]\n"${h.title}" — ${h.summary}\n연결된 미해결 떡밥을 자연스럽게 회수하면서 이 사건을 2~3장면으로 구체화해 보자.`;
      switchTab('writer');
    };
  });
}

function setupVaultTab() {
  $('#inpStoryDirection').oninput = (e) => { state.project.storyDirection = e.target.value; };
  $('#inpProgStage').oninput = (e) => {
    state.project.characterProgression ||= {};
    state.project.characterProgression.stageTitle = e.target.value;
  };
  $('#inpProgDelta').oninput = (e) => {
    state.project.characterProgression ||= {};
    state.project.characterProgression.appearanceDelta = e.target.value;
  };
  $('#btnAddIdea').onclick = async () => {
    const title = $('#newIdeaTitle').value.trim();
    const note = $('#newIdeaNote').value.trim();
    if (!title && !note) return;
    const res = await api('/api/ideas', {
      method: 'POST',
      body: JSON.stringify({
        title: title || '새 아이디어',
        source: $('#newIdeaSource').value.trim(),
        tags: $('#newIdeaTags').value.trim(),
        note,
      }),
    });
    state.ideas = res.ideas;
    $('#newIdeaTitle').value = '';
    $('#newIdeaSource').value = '';
    $('#newIdeaTags').value = '';
    $('#newIdeaNote').value = '';
    renderVaultAndArcsTab();
  };
  $('#btnAddArc').onclick = () => {
    state.project.arcs ||= [];
    const n = state.project.arcs.length + 1;
    state.project.arcs.push({
      id: `arc_${Date.now().toString(36).slice(-4)}`,
      title: `${n}부 · 새 큰 단락`,
      summary: '',
      subBeats: [],
    });
    renderVaultAndArcsTab();
  };
  $('#btnOrganizeArcs').onclick = async () => {
    await saveProject(true);
    const logEl = $('#organizeLog');
    logEl.style.display = 'block';
    logEl.textContent = 'Antigravity 제미나이 작가가 대화 내용을 큰·소 단락으로 정리 중...';
    const { jobId } = await api(`/api/projects/${state.project.id}/story/organize`, { method: 'POST', body: '{}' });
    await pollWriterJob(jobId, logEl, () => {
      renderVaultAndArcsTab();
      logEl.textContent += '\n단락 정리 완료!';
    });
  };
  $('#btnAddLoop').onclick = () => {
    state.project.openLoops ||= [];
    state.project.openLoops.unshift({
      id: `loop_${Date.now().toString(36).slice(-4)}`,
      title: '새로 체크할 미해결 문제/떡밥',
      kind: '핵심 떡밥',
      introducedIn: `${state.project.episodeNumber || 1}화`,
      status: '미해결',
      resolutionNote: '',
    });
    renderVaultAndArcsTab();
  };
  $('#btnSyncLoops').onclick = async () => {
    await saveProject(true);
    const logEl = $('#loopsSyncLog');
    logEl.style.display = 'block';
    logEl.textContent = 'Antigravity 제미나이 작가가 미해결 떡밥 회수 여부와 다음화 사건을 분석 중...';
    const { jobId } = await api(`/api/projects/${state.project.id}/story/sync-loops`, { method: 'POST', body: '{}' });
    await pollWriterJob(jobId, logEl, (res) => {
      renderVaultAndArcsTab();
      logEl.textContent += `\n완료! (떡밥 ${res.loopsCount}건 · 다음화 사건 ${res.hooksCount}건 업데이트됨)`;
    });
  };
}

// ---------- TAB 02: INTERACTIVE STORY WRITER & AUTO WEBNOVEL ----------
function syncNovelEditorToSubBeat() {
  const p = state.project;
  if (!p) return;
  const list = allSubBeats();
  const sel = $('#selNovelSubBeat');
  sel.innerHTML = list
    .map(({ arc, sb }) => `<option value="${sb.id}">[${arc.title}] ${sb.episodeLabel ? `(${sb.episodeLabel}) ` : ''}${sb.title}</option>`)
    .join('');
  const active = list.find((x) => x.sb.id === p.activeSubBeatId) || list[0];
  if (active) {
    p.activeSubBeatId = active.sb.id;
    sel.value = active.sb.id;
    const txt = active.sb.novelText || '';
    $('#inpNovelText').value = txt;
    $('#lblNovelCount').textContent = `${txt.length.toLocaleString()}자`;
  } else {
    $('#inpNovelText').value = '';
    $('#lblNovelCount').textContent = '0자';
  }
}

function renderWriterRoom() {
  const p = state.project;
  if (!p) return;
  syncNovelEditorToSubBeat();
  $('#inpStorySynopsis').value = p.storySynopsis || '';
  const logEl = $('#storyChatLog');
  const msgs = p.storyChat?.messages || [];
  logEl.innerHTML = msgs
    .map(
      (m) => `
    <div class="chat-msg ${m.role === 'user' ? 'user' : 'assistant'}">
      <div class="chat-role-tag">${m.role === 'user' ? '나 (메인 작가)' : '제미나이 스토리 작가'}</div>
      <div>${String(m.text || '').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>
    </div>`,
    )
    .join('');
  logEl.scrollTop = logEl.scrollHeight;
}

async function pollWriterJob(jobId, statusEl, onDone) {
  state.writerJobRunning = true;
  clearTimeout(autoSaveTimer);
  try {
    while (true) {
      const j = await api(`/api/jobs/${jobId}`);
      if (statusEl) {
        if (statusEl.tagName === 'PRE') {
          statusEl.style.display = 'block';
          statusEl.textContent = (j.logs || []).join('\n') || '진행 중...';
        } else {
          statusEl.textContent = (j.logs || []).slice(-1)[0] || '응답 중...';
        }
      }
      if (j.status === 'done') {
        state.cacheBust = Date.now();
        state.dirty = false;
        await loadProject(state.project.id);
        if (onDone) onDone(j.result);
        return;
      }
      if (j.status === 'error') {
        if (statusEl) statusEl.textContent = `오류: ${j.error}`;
        return;
      }
      await new Promise((r) => setTimeout(r, 1400));
    }
  } finally {
    state.writerJobRunning = false;
  }
}

function setupWriterRoom() {
  $('#selNovelSubBeat').onchange = (e) => {
    state.project.activeSubBeatId = e.target.value;
    syncNovelEditorToSubBeat();
  };
  $('#inpNovelText').oninput = (e) => {
    const item = allSubBeats().find((x) => x.sb.id === state.project.activeSubBeatId);
    if (item) {
      item.sb.novelText = e.target.value;
      if (e.target.value.trim()) item.sb.status = '소설 집필됨';
    }
    $('#lblNovelCount').textContent = `${e.target.value.length.toLocaleString()}자`;
    markDirtyEdit();
  };
  $('#inpStorySynopsis').oninput = (e) => {
    state.project.storySynopsis = e.target.value;
    markDirtyEdit();
  };

  const sendMsg = async (txt) => {
    const message = (txt ?? $('#inpChatMsg').value).trim();
    if (!message) return;
    if (!txt) $('#inpChatMsg').value = '';
    await saveProject(true);
    state.project.storyChat ||= { threadUrl: '', messages: [] };
    state.project.storyChat.messages.push({ role: 'user', text: message });
    renderWriterRoom();
    $('#storyStatusText').textContent = 'Antigravity 제미나이 작가가 답변 작성 중...';
    const { jobId } = await api(`/api/projects/${state.project.id}/story/chat`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
    await pollWriterJob(jobId, $('#storyStatusText'), () => {
      $('#storyStatusText').textContent = '답변 도착!';
      renderWriterRoom();
    });
  };

  $('#btnSendStoryChat').onclick = () => sendMsg();
  $('#inpChatMsg').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMsg();
    }
  });
  $$('.quick-prompt').forEach((btn) => {
    btn.onclick = () => sendMsg(btn.dataset.msg);
  });

  $('#btnWriteNovel').onclick = async () => {
    await saveProject(true);
    const logEl = $('#writerJobLog');
    logEl.style.display = 'block';
    logEl.textContent = '선택한 소단락의 웹소설 본문을 자동 집필 중 (약 10~20초)...';
    const { jobId } = await api(`/api/projects/${state.project.id}/story/write-novel`, {
      method: 'POST',
      body: JSON.stringify({ subBeatId: state.project.activeSubBeatId }),
    });
    await pollWriterJob(jobId, logEl, (res) => {
      syncNovelEditorToSubBeat();
      logEl.textContent += `\n웹소설 자동 집필 완료! (${res.chars}자 저장됨)`;
    });
  };

  const runPipeline = async (autoRunArt) => {
    await saveProject(true);
    const logEl = $('#writerJobLog');
    logEl.style.display = 'block';
    logEl.textContent = autoRunArt
      ? '소설/스토리 각색 → 감독 콘티 → 시트·원화 전체 자동 파이프라인 시작...'
      : '소설/스토리 → 웹툰 감독 콘티 각색 중...';
    const { jobId } = await api(`/api/projects/${state.project.id}/story/to-storyboard`, {
      method: 'POST',
      body: JSON.stringify({ autoRunArt, subBeatId: state.project.activeSubBeatId }),
    });
    await pollWriterJob(jobId, logEl, (res) => {
      logEl.textContent += `\n완료! (${res.scenesCount}컷 각색 완료${autoRunArt ? ' · 이미지 담당 대기열 일괄 등록됨' : ''})`;
      switchTab(autoRunArt ? 'forge' : 'story');
    });
  };

  $('#btnToStoryboardSemi').onclick = () => runPipeline(false);
  $('#btnToStoryboardAuto').onclick = () => runPipeline(true);

  let currentReflectPlan = null;
  const closeReflectModal = () => {
    $('#reflectBackdrop').classList.add('hidden');
    $('#reflectApplyLog').style.display = 'none';
  };
  $('#btnCancelReflect').onclick = closeReflectModal;
  $('#btnCloseReflectX').onclick = closeReflectModal;

  const esc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  const renderReflectModal = (plan) => {
    currentReflectPlan = plan;
    $('#reflectDigest').textContent = plan.digestSummary || '대화 내용을 정리했습니다. 아래에서 반영할 항목만 체크한 뒤 적용하세요.';

    const dir = plan.storyDirection || {};
    const syn = plan.storySynopsis || {};
    $('#reflectCoreBox').innerHTML = `
      <div class="scene-item">
        <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;">
          <input type="checkbox" id="chkRefDir" ${dir.changed ? 'checked' : ''} />
          <span>작품 큰 방향 ${dir.changed ? '<small style="color:var(--accent)">(변경 제안)</small>' : '<small class="hint-text">(유지)</small>'}</span>
        </label>
        ${dir.current ? `<div class="hint-text" style="margin-top:4px;">기존: ${esc(dir.current)}</div>` : ''}
        <textarea id="txtRefDir" rows="2" style="width:100%;margin-top:6px;">${esc(dir.proposed || '')}</textarea>
      </div>
      <div class="scene-item">
        <label style="display:flex;align-items:center;gap:8px;font-weight:700;cursor:pointer;">
          <input type="checkbox" id="chkRefSyn" ${syn.changed ? 'checked' : ''} />
          <span>현재 회차 시놉시스 ${syn.changed ? '<small style="color:var(--accent)">(변경 제안)</small>' : '<small class="hint-text">(유지)</small>'}</span>
        </label>
        ${syn.current ? `<div class="hint-text" style="margin-top:4px;">기존: ${esc(syn.current)}</div>` : ''}
        <textarea id="txtRefSyn" rows="2" style="width:100%;margin-top:6px;">${esc(syn.proposed || '')}</textarea>
      </div>`;

    const arcsHtml = (plan.arcsAndEpisodes || []).length
      ? plan.arcsAndEpisodes
          .map(
            (a, ai) => `
          <div class="arc-card reflect-arc-card" data-ai="${ai}">
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
              <input type="checkbox" class="ref-arc-chk" checked />
              <span class="status-pill">${a.action === 'add' ? '큰 단락 신규' : '큰 단락 갱신'}</span>
              <input class="ref-arc-title" value="${esc(a.arcTitle)}" style="flex:1;min-width:0;font-weight:800;" />
            </div>
            <input class="ref-arc-sum" value="${esc(a.arcSummary || '')}" placeholder="큰 단락 요약" style="width:100%;margin-bottom:8px;" />
            <div class="sub-beat-list">
              ${(a.subBeats || [])
                .map(
                  (sb, si) => `
                <div class="sub-beat-card reflect-sb-card" data-si="${si}">
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    <input type="checkbox" class="ref-sb-chk" checked />
                    <span class="status-pill" style="${sb.action === 'add' ? 'border-color:#36b37e;color:#36b37e;' : 'border-color:var(--accent);color:var(--accent);'}">${sb.action === 'add' ? '신규 화/단락' : '기존 수정'}</span>
                    <input class="ref-sb-ep" value="${esc(sb.episodeLabel || `${si + 1}화`)}" style="width:86px;text-align:center;font-weight:800;" />
                    <input class="ref-sb-title" value="${esc(sb.title)}" style="flex:1;min-width:180px;font-weight:700;" />
                  </div>
                  ${sb.staleNovelNotice ? `<div style="font-size:11.5px;color:#e59838;margin-top:3px;">⚠ ${esc(sb.staleNovelNotice)}</div>` : ''}
                  <textarea class="ref-sb-sum" rows="2" style="width:100%;margin-top:4px;">${esc(sb.summary || '')}</textarea>
                  <input class="ref-sb-omit" value="${esc(sb.webtoonOmittedNotes || '')}" placeholder="소설 보강 메모" style="width:100%;margin-top:4px;" />
                </div>`,
                )
                .join('')}
            </div>
          </div>`,
          )
          .join('')
      : '<div class="hint-text">단락·화 분할 변경 사항이 없습니다.</div>';
    $('#reflectArcsBox').innerHTML = arcsHtml;

    const castCards = (plan.castChanges || []).map(
      (c, idx) => `
      <div class="scene-item reflect-cast-item" data-idx="${idx}" style="display:flex;gap:8px;align-items:flex-start;">
        <input type="checkbox" class="ref-cast-chk" checked style="margin-top:4px;" />
        <div style="flex:1;font-size:12.5px;">
          <b>[인물 ${c.action === 'add' ? '추가' : '수정'}] ${esc(c.name)} (${esc(c.role)})</b>
          <div class="hint-text">${esc(c.look)} ${c.appearanceDelta ? `| 변화: ${esc(c.appearanceDelta)}` : ''}</div>
        </div>
      </div>`,
    );
    const locCards = (plan.locationChanges || []).map(
      (l, idx) => `
      <div class="scene-item reflect-loc-item" data-idx="${idx}" style="display:flex;gap:8px;align-items:flex-start;">
        <input type="checkbox" class="ref-loc-chk" checked style="margin-top:4px;" />
        <div style="flex:1;font-size:12.5px;">
          <b>[장소 ${l.action === 'add' ? '추가' : '수정'}] ${esc(l.name)}</b>
          <div class="hint-text">${esc(l.description)}</div>
        </div>
      </div>`,
    );
    const skillCards = (plan.skillChanges || []).map(
      (sk, idx) => `
      <div class="scene-item reflect-skill-item" data-idx="${idx}" style="display:flex;gap:8px;align-items:flex-start;">
        <input type="checkbox" class="ref-skill-chk" checked style="margin-top:4px;" />
        <div style="flex:1;font-size:12.5px;">
          <b>[기술·이펙트 ${sk.action === 'add' ? '추가' : '수정'}] ${esc(sk.name)} (${esc(sk.category)})</b>
          <div class="hint-text">색감: ${esc(sk.colorPalette)} | 문양: ${esc(sk.motifDesc)}${sk.intensityRule ? ` | 강약: ${esc(sk.intensityRule)}` : ''}</div>
        </div>
      </div>`,
    );
    const loopCards = (plan.loopChanges || []).map(
      (lp, idx) => `
      <div class="scene-item reflect-loop-item" data-idx="${idx}" style="display:flex;gap:8px;align-items:flex-start;">
        <input type="checkbox" class="ref-loop-chk" checked style="margin-top:4px;" />
        <div style="flex:1;font-size:12.5px;">
          <b>[떡밥 ${lp.action === 'resolve' ? '회수' : lp.action === 'add' ? '추가' : '수정'}] ${esc(lp.title)}</b>
          <div class="hint-text">[${esc(lp.status)} · ${esc(lp.introducedIn)}] ${esc(lp.resolutionNote || '')}</div>
        </div>
      </div>`,
    );
    const hooksHtml = (plan.nextEpisodeHooks || []).length
      ? `<div class="scene-item" style="display:flex;gap:8px;align-items:flex-start;">
          <input type="checkbox" id="chkRefHooks" checked style="margin-top:4px;" />
          <div style="flex:1;font-size:12.5px;">
            <b>[다음 화 도출 사건 ${plan.nextEpisodeHooks.length}건]</b>
            <div class="hint-text">${plan.nextEpisodeHooks.map((h) => `• ${esc(h.title)}`).join(' / ')}</div>
          </div>
        </div>`
      : '';

    const assetAll = [...castCards, ...locCards, ...skillCards, ...loopCards, hooksHtml].filter(Boolean);
    $('#reflectAssetsBox').innerHTML = assetAll.length ? assetAll.join('') : '<div class="hint-text">캐스팅·장소·기술·떡밥 변경 사항이 없습니다.</div>';

    // Populate target novel beat selector (prioritize planned beats, then existing beats)
    const beatChoices = [];
    for (const a of plan.arcsAndEpisodes || []) {
      for (const sb of a.subBeats || []) {
        beatChoices.push({ id: sb.id, label: `[${sb.episodeLabel || '새 화'}] ${sb.title}` });
      }
    }
    for (const { sb } of allSubBeats()) {
      if (!beatChoices.some((x) => x.id === sb.id)) {
        beatChoices.push({ id: sb.id, label: `${sb.episodeLabel ? `[${sb.episodeLabel}] ` : ''}${sb.title}` });
      }
    }
    const selNovel = $('#selReflectNovelBeat');
    selNovel.innerHTML = beatChoices.map((b) => `<option value="${esc(b.id)}">${esc(b.label)}</option>`).join('');
    if (state.project?.activeSubBeatId && beatChoices.some((b) => b.id === state.project.activeSubBeatId)) {
      selNovel.value = state.project.activeSubBeatId;
    }

    $('#reflectBackdrop').classList.remove('hidden');
  };

  $('#btnReflectPreview').onclick = async () => {
    await saveProject(true);
    const btn = $('#btnReflectPreview');
    btn.disabled = true;
    btn.textContent = '대화 정리·화별 분할 분석 중...';
    $('#storyStatusText').textContent = 'Antigravity 제미나이가 대화 전체를 정리해 반영안을 만들고 있습니다...';
    try {
      const { jobId } = await api(`/api/projects/${state.project.id}/story/reflect/preview`, {
        method: 'POST',
        body: '{}',
      });
      while (true) {
        const j = await api(`/api/jobs/${jobId}`);
        $('#storyStatusText').textContent = (j.logs || []).slice(-1)[0] || '정리 중...';
        if (j.status === 'done') {
          $('#storyStatusText').textContent = '반영 미리보기 준비 완료!';
          renderReflectModal(j.result.plan);
          break;
        }
        if (j.status === 'error') {
          $('#storyStatusText').textContent = `오류: ${j.error}`;
          alert('대화 정리 오류: ' + j.error);
          break;
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '📋 대화 정리 → 스토리·각 화 분할 반영 미리보기';
    }
  };

  $('#btnApplyReflect').onclick = async () => {
    if (!currentReflectPlan) return;
    const btn = $('#btnApplyReflect');
    btn.disabled = true;
    btn.textContent = '스토리에 반영 중...';
    try {
      const arcsAndEpisodes = [...$$('.reflect-arc-card')].map((aEl) => {
        const ai = Number(aEl.dataset.ai);
        const origArc = currentReflectPlan.arcsAndEpisodes[ai];
        const subBeats = [...aEl.querySelectorAll('.reflect-sb-card')].map((sEl) => {
          const si = Number(sEl.dataset.si);
          const origSb = origArc.subBeats[si];
          return {
            ...origSb,
            selected: sEl.querySelector('.ref-sb-chk').checked,
            episodeLabel: sEl.querySelector('.ref-sb-ep').value.trim(),
            title: sEl.querySelector('.ref-sb-title').value.trim(),
            summary: sEl.querySelector('.ref-sb-sum').value.trim(),
            webtoonOmittedNotes: sEl.querySelector('.ref-sb-omit').value.trim(),
          };
        });
        return {
          ...origArc,
          selected: aEl.querySelector('.ref-arc-chk').checked,
          arcTitle: aEl.querySelector('.ref-arc-title').value.trim(),
          arcSummary: aEl.querySelector('.ref-arc-sum').value.trim(),
          subBeats,
        };
      });

      const castChanges = [...$$('.reflect-cast-item')].map((el) => ({
        ...currentReflectPlan.castChanges[Number(el.dataset.idx)],
        selected: el.querySelector('.ref-cast-chk').checked,
      }));
      const locationChanges = [...$$('.reflect-loc-item')].map((el) => ({
        ...currentReflectPlan.locationChanges[Number(el.dataset.idx)],
        selected: el.querySelector('.ref-loc-chk').checked,
      }));
      const skillChanges = [...$$('.reflect-skill-item')].map((el) => ({
        ...currentReflectPlan.skillChanges[Number(el.dataset.idx)],
        selected: el.querySelector('.ref-skill-chk').checked,
      }));
      const loopChanges = [...$$('.reflect-loop-item')].map((el) => ({
        ...currentReflectPlan.loopChanges[Number(el.dataset.idx)],
        selected: el.querySelector('.ref-loop-chk').checked,
      }));

      const selections = {
        applyDirection: $('#chkRefDir')?.checked || false,
        storyDirectionText: $('#txtRefDir')?.value || '',
        applySynopsis: $('#chkRefSyn')?.checked || false,
        storySynopsisText: $('#txtRefSyn')?.value || '',
        arcsAndEpisodes,
        castChanges,
        locationChanges,
        skillChanges,
        loopChanges,
        applyHooks: $('#chkRefHooks')?.checked || false,
        nextEpisodeHooks: currentReflectPlan.nextEpisodeHooks || [],
      };

      const rewriteNovelSubBeatId = $('#chkReflectRewriteNovel')?.checked ? $('#selReflectNovelBeat')?.value : null;
      const res = await api(`/api/projects/${state.project.id}/story/reflect/apply`, {
        method: 'POST',
        body: JSON.stringify({ selections, rewriteNovelSubBeatId }),
      });

      if (res.jobId) {
        const logEl = $('#reflectApplyLog');
        await pollWriterJob(res.jobId, logEl, (jobRes) => {
          closeReflectModal();
          setStatus(`스토리 반영 + 웹소설 ${jobRes.chars || 0}자 갱신 완료!`);
        });
      } else {
        closeReflectModal();
        await loadProject(state.project.id);
        setStatus(`스토리 반영 완료 (단락 ${res.summaryCounts.beatsUpdated + res.summaryCounts.beatsAdded}건 · 인물 ${res.summaryCounts.castChanged}건)`);
      }
    } catch (err) {
      alert('스토리 반영 오류: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = '선택 항목 스토리에 반영하기';
    }
  };
}

function renderCastingBoard() {
  const p = state.project;
  if (!p) return;
  p.cast ||= [];
  const grid = $('#castingBoardGrid');
  if (!grid) return;

  grid.innerHTML = p.cast
    .map(
      (c, idx) => `
    <div class="cast-card" data-cast-idx="${idx}">
      <div class="cast-top">
        <img class="cast-thumb" src="${imgUrl(c.sheetFile)}" onerror="this.style.opacity=0.25" alt="${c.name}" />
        <div style="flex:1; display:flex; flex-direction:column; gap:6px;">
          <div style="display:flex; gap:6px;">
            <input class="ca-name" value="${c.name || ''}" placeholder="인물 이름" style="font-weight:700; flex:1;" />
            <input class="ca-role" value="${c.role || ''}" placeholder="주연/조연" style="width:95px;" />
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-sm btn-accent ca-forge">이미지 담당 요청</button>
            ${idx > 0 ? '<button class="btn btn-sm btn-danger ca-del">제거</button>' : ''}
          </div>
        </div>
      </div>
      <label class="field" style="margin:0"><span>외형·인상</span><input class="ca-casting" value="${c.casting || ''}" /></label>
      <label class="field" style="margin:0"><span>특징·흉터·안광</span><input class="ca-makeup" value="${c.makeup || ''}" /></label>
      <label class="field" style="margin:0"><span>고정 의상·소품</span><input class="ca-stylist" value="${c.stylist || ''}" /></label>
      <label class="field" style="margin:0"><span>현재 성장 단계</span><input class="ca-stage" value="${c.progression?.stageTitle || ''}" /></label>
      <label class="field" style="margin:0"><span>이번 화 외형/무기 변화</span><input class="ca-delta" value="${c.progression?.appearanceDelta || ''}" /></label>
    </div>`,
    )
    .join('');

  $$('#castingBoardGrid .cast-card').forEach((card) => {
    const idx = Number(card.dataset.castIdx);
    const c = p.cast[idx];
    c.progression ||= { stageTitle: '', appearanceDelta: '', episodeLog: [] };
    card.querySelector('.ca-name').oninput = (e) => { c.name = e.target.value; };
    card.querySelector('.ca-role').oninput = (e) => { c.role = e.target.value; };
    card.querySelector('.ca-casting').oninput = (e) => { c.casting = e.target.value; if (idx === 0) p.crew.casting = e.target.value; };
    card.querySelector('.ca-makeup').oninput = (e) => { c.makeup = e.target.value; if (idx === 0) p.crew.makeup = e.target.value; };
    card.querySelector('.ca-stylist').oninput = (e) => { c.stylist = e.target.value; if (idx === 0) p.crew.stylist = e.target.value; };
    card.querySelector('.ca-stage').oninput = (e) => { c.progression.stageTitle = e.target.value; };
    card.querySelector('.ca-delta').oninput = (e) => { c.progression.appearanceDelta = e.target.value; };
    const delBtn = card.querySelector('.ca-del');
    if (delBtn) {
      delBtn.onclick = () => {
        pushGlobalUndo(`배역 삭제 (${c.name || '배역'})`);
        const removedId = c.id;
        p.cast.splice(idx, 1);
        const fallbackCastId = p.cast[0]?.id || 'common';
        (p.scenes || []).forEach((s) => {
          if (Array.isArray(s.castIds)) s.castIds = s.castIds.filter((x) => x !== removedId);
        });
        (p.skills || []).forEach((sk) => {
          if (sk.ownerCastId === removedId) sk.ownerCastId = fallbackCastId;
        });
        moveToTrash('cast', c.name || '배역', c, { idx }, c.sheetFile || '');
        renderCastingBoard();
        renderStoryTab();
        renderForgeRoom();
      };
    }
    card.querySelector('.ca-forge').onclick = async () => {
      await requestImageCrew('cast', c.id);
      switchTab('forge');
    };
  });
}

function renderSkillsBoard() {
  const p = state.project;
  if (!p) return;
  p.skills ||= [];
  const grid = $('#skillsBoardGrid');
  if (!grid) return;

  grid.innerHTML = p.skills.length
    ? p.skills
        .map(
          (sk, idx) => `
      <div class="cast-card" data-skill-idx="${idx}">
        <div class="cast-top">
          <img class="cast-thumb" src="${imgUrl(sk.fxSheetFile)}" onerror="this.style.opacity=0.25" alt="${sk.name}" style="background:#0b0c12;" />
          <div style="flex:1; display:flex; flex-direction:column; gap:6px; min-width:0;">
            <input class="sk-name" value="${sk.name || ''}" placeholder="기술 / 마법명" style="font-weight:700;" />
            <div style="display:flex; gap:6px;">
              <select class="sk-owner" style="flex:1; min-width:0;">
                ${(p.cast || []).map((c) => `<option value="${c.id}" ${sk.ownerCastId === c.id ? 'selected' : ''}>${c.name}</option>`).join('')}
                <option value="common" ${sk.ownerCastId === 'common' ? 'selected' : ''}>공용 기술</option>
              </select>
              <input class="sk-cat" value="${sk.category || ''}" placeholder="무술/마법" style="width:92px;" />
            </div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button class="btn btn-sm btn-accent sk-forge">이미지 담당 요청</button>
              <label class="btn btn-sm btn-ghost" style="cursor:pointer;margin:0;">
                📤 이미지 교체
                <input type="file" class="sk-upload-inp" accept="image/*" style="display:none;" />
              </label>
              <button class="btn btn-sm btn-danger sk-del">제거</button>
            </div>
          </div>
        </div>
        <label class="field" style="margin:0"><span>고정 색상·광채 팔레트</span><input class="sk-color" value="${sk.colorPalette || ''}" placeholder="예: 황금빛 육각 균열 + 먹선 파편" /></label>
        <label class="field" style="margin:0"><span>마법진·문양·오러 형태 (핵심 고정)</span><textarea class="sk-motif" rows="2" placeholder="예: 겹겹이 회전하는 8각 천공 마법진과 은빛 직선 섬광">${sk.motifDesc || ''}</textarea></label>
        <label class="field" style="margin:0"><span>강약 스케일링 규칙 (약할 때 vs 강할 때 동일 문양 유지)</span><textarea class="sk-scale" rows="2" placeholder="예: 약타는 작은 단일 고리로, 필살기는 다중 중첩 대형 마법진으로 동일 형태 유지">${sk.intensityRule || ''}</textarea></label>
      </div>`,
        )
        .join('')
    : '<div class="hint-text">아직 등록된 고유 기술·마법이 없습니다. [+ 기술 / 마법 추가]를 눌러 문양·색상·강약 규칙을 고정하세요.</div>';

  $$('#skillsBoardGrid .cast-card').forEach((card) => {
    const idx = Number(card.dataset.skillIdx);
    const sk = p.skills[idx];
    card.querySelector('.sk-name').oninput = (e) => { sk.name = e.target.value; state.dirty = true; };
    card.querySelector('.sk-owner').onchange = (e) => { sk.ownerCastId = e.target.value; state.dirty = true; };
    card.querySelector('.sk-cat').oninput = (e) => { sk.category = e.target.value; state.dirty = true; };
    card.querySelector('.sk-color').oninput = (e) => { sk.colorPalette = e.target.value; state.dirty = true; };
    card.querySelector('.sk-motif').oninput = (e) => { sk.motifDesc = e.target.value; state.dirty = true; };
    card.querySelector('.sk-scale').oninput = (e) => { sk.intensityRule = e.target.value; state.dirty = true; };
    card.querySelector('.sk-del').onclick = () => {
      pushGlobalUndo(`기술 삭제 (${sk.name || '기술'})`);
      const removedId = sk.id;
      const linkedSceneIds = (p.scenes || []).filter((s) => Array.isArray(s.skillIds) && s.skillIds.includes(removedId)).map((s) => s.id);
      p.skills.splice(idx, 1);
      (p.scenes || []).forEach((s) => {
        if (Array.isArray(s.skillIds)) s.skillIds = s.skillIds.filter((x) => x !== removedId);
      });
      moveToTrash('skill', sk.name || '기술·마법진', sk, { idx, sceneIds: linkedSceneIds }, sk.fxSheetFile || '');
      renderStoryTab();
      renderForgeRoom();
    };
    card.querySelector('.sk-forge').onclick = async () => {
      await requestImageCrew('skill', sk.id);
      switchTab('forge');
    };
    const skUp = card.querySelector('.sk-upload-inp');
    if (skUp) {
      skUp.onchange = async (e) => {
        const file = e.target.files?.[0];
        if (file) await uploadForgeAssetFile('skill', sk.id, file);
      };
    }
  });
}

// ---------- TAB 1: STORY & DIRECTOR ----------
function renderStoryTab() {
  renderCastingBoard();
  renderSkillsBoard();
  const p = state.project;
  if (!p) return;
  $('#inpTitle').value = p.title || '';
  $('#inpEpisode').value = p.episodeTitle || '';
  $('#inpGenre').value = p.genre || '';
  $('#inpCasting').value = p.crew?.casting || '';
  $('#inpMakeup').value = p.crew?.makeup || '';
  $('#inpStylist').value = p.crew?.stylist || '';
  $('#inpLocation').value = p.crew?.artDirector || '';

  const styleSel = $('#inpStylePreset');
  styleSel.innerHTML = Object.values(state.presets.styles)
    .map((s) => `<option value="${s.id}">${s.name}</option>`)
    .join('');
  styleSel.value = p.stylePreset || 'S1';

  const list = $('#sceneDirectorList');
  const poseOpts = Object.values(state.presets.poses);
  list.innerHTML = (p.scenes || [])
    .map(
      (sc, idx) => `
    <div class="scene-item" data-scene-idx="${idx}">
      <div class="scene-item-head">
        <input class="sc-title" value="${escUi(sc.title || '')}" style="font-weight:700; flex:1;" />
        <button type="button" class="btn btn-sm btn-ghost sc-jump-pose" title="이 컷 포즈 마네킹실(04)로 이동">📐 포즈</button>
        <button type="button" class="btn btn-sm btn-ghost sc-jump-forge" title="이 컷 원화 생성실(05)로 이동">🎨 원화</button>
        <button type="button" class="btn btn-sm btn-ghost sc-jump-frame" title="이 컷 프레임·식자실(06)로 이동">💬 식자</button>
        <button class="btn btn-sm btn-ghost sc-up">▲</button>
        <button class="btn btn-sm btn-ghost sc-down">▼</button>
        <button class="btn btn-sm btn-danger sc-del">삭제</button>
      </div>
      <div class="scene-item-row" style="grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));">
        <input class="sc-shot" value="${escUi(sc.shotType || '')}" placeholder="샷/카메라 연출" />
        <select class="sc-aspect">
          <option value="3:4" ${sc.aspect === '3:4' ? 'selected' : ''}>3:4 세로</option>
          <option value="16:9" ${sc.aspect === '16:9' ? 'selected' : ''}>16:9 와이드</option>
          <option value="9:16" ${sc.aspect === '9:16' ? 'selected' : ''}>9:16 롱스크롤</option>
        </select>
        <select class="sc-pose">
          ${poseOpts.map((po) => `<option value="${escUi(po.id)}" ${sc.poseId === po.id ? 'selected' : ''}>${escUi(po.name)}</option>`).join('')}
        </select>
        <select class="sc-loc">
          ${(p.locations || []).map((loc) => `<option value="${escUi(loc.id)}" ${(sc.locationId || p.locations?.[0]?.id) === loc.id ? 'selected' : ''}>장소: ${escUi(loc.name)}</option>`).join('')}
          <option value="none" ${sc.locationId === 'none' ? 'selected' : ''}>배경 참조 없음(효과/단색)</option>
        </select>
      </div>
      <div class="cast-badges">
        <span style="font-size:11px;color:var(--muted);align-self:center;">등장 배역:</span>
        ${(p.cast || []).map((c) => {
          const checked = (sc.castIds?.length ? sc.castIds : [p.cast?.[0]?.id]).includes(c.id);
          return `<label class="cast-chk"><input type="checkbox" class="sc-cast-cb" value="${escUi(c.id)}" ${checked ? 'checked' : ''} /> ${escUi(c.name)}</label>`;
        }).join('')}
      </div>
      <div class="cast-badges">
        <span style="font-size:11px;color:var(--muted);align-self:center;">시전 기술·마법:</span>
        ${(p.skills || []).map((sk) => {
          const checked = (sc.skillIds || []).includes(sk.id);
          return `<label class="cast-chk"><input type="checkbox" class="sc-skill-cb" value="${escUi(sk.id)}" ${checked ? 'checked' : ''} /> ✨ ${escUi(sk.name)}</label>`;
        }).join('') || '<span class="hint-text">등록된 기술 없음</span>'}
      </div>
      <div class="scene-item-row" style="grid-template-columns: 165px 1fr;">
        <select class="sc-extras">
          <option value="none" ${!sc.extrasMode || sc.extrasMode === 'none' ? 'selected' : ''}>조연/엑스트라 없음</option>
          <option value="silhouette" ${sc.extrasMode === 'silhouette' ? 'selected' : ''}>먹면 실루엣 군중</option>
          <option value="named" ${sc.extrasMode === 'named' ? 'selected' : ''}>1회성 조연 등장</option>
        </select>
        <input class="sc-extras-desc" value="${escUi(sc.extrasDesc || '')}" placeholder="조연/엑스트라 묘사 (예: 투구 쓴 은갑옷 기사단 5명)" />
      </div>
      <div style="margin-top:6px;padding:7px 9px;background:var(--surface-2);border:1px solid var(--border);border-radius:6px;display:flex;flex-direction:column;gap:5px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
          <span style="font-size:11px;font-weight:700;color:var(--accent);">🎬 감독에게 한글로 지시하기 (적고 버튼 누르면 알아서 연출·영문 변환)</span>
          <button type="button" class="btn btn-sm btn-accent sc-ai-stage">🎬 AI 감독 연출·영문 변환</button>
        </div>
        <textarea class="sc-kr-note" rows="2" placeholder="예: 달마가 부서진 벽 사이로 걸어 나오고, 위에서 내려다보는 앵글로 카리스마 있게, 뒤에는 천공 마법진이 푸르게 빛나게 연출해 줘">${escUi(sc.directorNote || '')}</textarea>
        ${sc.directorNoteSummary ? `<div class="hint-text" style="font-size:11px;color:#7dd3fc;">💡 감독 연출: ${escUi(sc.directorNoteSummary)}</div>` : ''}
        <div style="display:flex;align-items:center;justify-content:space-between;font-size:10.5px;color:var(--muted);">
          <span>실제 원화 AI 전달용 영문 프롬프트</span>
          ${
            (sc.directorNote && sc.directorNote.trim() !== (sc._stagedFromNote || '').trim()) || /[가-힣]/.test(sc.promptAction || '') || !(sc.promptAction || '').trim()
              ? `<span style="color:#fbbf24;">⚠ 영문 변환 필요 (위 버튼 또는 원화 생성 시 자동 변환)</span>`
              : `<span style="color:#4ade80;">✓ 영문 연출 준비됨</span>`
          }
        </div>
        <textarea class="sc-action" rows="2" placeholder="AI 감독이 작성한 영문 이미지 프롬프트 (직접 수정 가능)">${escUi(sc.promptAction || '')}</textarea>
      </div>
    </div>`,
    )
    .join('');

  $$('#sceneDirectorList .scene-item').forEach((el) => {
    const idx = Number(el.dataset.sceneIdx);
    const sc = p.scenes[idx];
    el.querySelector('.sc-title').oninput = (e) => { sc.title = e.target.value; state.dirty = true; };
    el.querySelector('.sc-shot').oninput = (e) => { sc.shotType = e.target.value; state.dirty = true; };
    el.querySelector('.sc-aspect').onchange = (e) => { sc.aspect = e.target.value; state.dirty = true; };
    el.querySelector('.sc-pose').onchange = (e) => { sc.poseId = e.target.value; state.dirty = true; };
    el.querySelector('.sc-loc').onchange = (e) => { sc.locationId = e.target.value; state.dirty = true; };
    el.querySelector('.sc-extras').onchange = (e) => { sc.extrasMode = e.target.value; state.dirty = true; };
    el.querySelector('.sc-extras-desc').oninput = (e) => { sc.extrasDesc = e.target.value; state.dirty = true; };
    el.querySelector('.sc-kr-note').oninput = (e) => { sc.directorNote = e.target.value; state.dirty = true; };
    el.querySelectorAll('.sc-cast-cb').forEach((cb) => {
      cb.onchange = () => {
        sc.castIds = [...el.querySelectorAll('.sc-cast-cb:checked')].map((x) => x.value);
        state.dirty = true;
      };
    });
    el.querySelectorAll('.sc-skill-cb').forEach((cb) => {
      cb.onchange = () => {
        sc.skillIds = [...el.querySelectorAll('.sc-skill-cb:checked')].map((x) => x.value);
        state.dirty = true;
        renderForgeRoom();
      };
    });
    el.querySelector('.sc-action').oninput = (e) => { sc.promptAction = e.target.value; state.dirty = true; };
    el.querySelector('.sc-ai-stage').onclick = async () => {
      const btn = el.querySelector('.sc-ai-stage');
      const krNote = (el.querySelector('.sc-kr-note')?.value || el.querySelector('.sc-action')?.value || '').trim();
      if (!krNote) return alert('감독에게 지시할 한글 내용(원하는 구도·동작·분위기)을 먼저 적어 주세요.');
      sc.directorNote = krNote;
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = '🎬 감독 연출 중...';
      setStatus(`AI 감독이 [${sc.title}] 한글 지시를 영문 연출로 변환 중...`);
      try {
        pushGlobalUndo(`AI 감독 연출 (${sc.title})`);
        await saveProject(true);
        const res = await api(`/api/projects/${p.id}/director/stage`, {
          method: 'POST',
          body: JSON.stringify({ sceneId: sc.id, koreanNote: krNote }),
        });
        state.project = res.project;
        state.dirty = false;
        renderStoryTab();
        renderForgeRoom();
        setStatus(`✓ 감독 연출·영문 변환 완료: ${res.scene?.directorNoteSummary || sc.title}`);
      } catch (err) {
        alert(`감독 연출 변환 오류: ${err.message}`);
        setStatus(`오류: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    };
    el.querySelector('.sc-del').onclick = () => {
      if (p.scenes.length <= 1) return alert('최소 1컷은 유지해야 합니다.');
      pushGlobalUndo(`컷 삭제 (${sc.title || sc.id})`);
      p.scenes.splice(idx, 1);
      if (state.poseSceneId === sc.id) state.poseSceneId = p.scenes[0]?.id || 'cut_01';
      if (state.frameSceneId === sc.id) state.frameSceneId = p.scenes[0]?.id || 'cut_01';
      moveToTrash('cut', sc.title || sc.id, sc, { idx }, sc.imageFile || sc.poseFile || '');
      syncSceneDropdowns();
      renderStoryTab();
    };
    el.querySelector('.sc-jump-pose').onclick = () => {
      state.poseSceneId = sc.id;
      $('#poseSceneSelect').value = sc.id;
      loadPoseDraftForScene(sc.id);
      switchTab('pose');
    };
    el.querySelector('.sc-jump-forge').onclick = () => {
      state.openFixCutId = sc.id;
      switchTab('forge');
    };
    el.querySelector('.sc-jump-frame').onclick = () => {
      state.frameSceneId = sc.id;
      $('#frameSceneSelect').value = sc.id;
      switchTab('frame');
    };
    el.querySelector('.sc-up').onclick = () => {
      if (idx <= 0) return;
      pushGlobalUndo('컷 순서 위로');
      [p.scenes[idx - 1], p.scenes[idx]] = [p.scenes[idx], p.scenes[idx - 1]];
      markDirtyEdit();
      syncSceneDropdowns();
      renderStoryTab();
    };
    el.querySelector('.sc-down').onclick = () => {
      if (idx >= p.scenes.length - 1) return;
      pushGlobalUndo('컷 순서 아래로');
      [p.scenes[idx + 1], p.scenes[idx]] = [p.scenes[idx], p.scenes[idx + 1]];
      markDirtyEdit();
      syncSceneDropdowns();
      renderStoryTab();
    };
  });
  renderAllTrashBoxes();
}

function bindStoryInputs() {
  const p = () => state.project;
  $('#inpTitle').oninput = (e) => (p().title = e.target.value);
  $('#inpEpisode').oninput = (e) => (p().episodeTitle = e.target.value);
  $('#inpGenre').oninput = (e) => (p().genre = e.target.value);
  $('#inpStylePreset').onchange = (e) => (p().stylePreset = e.target.value);
  $('#inpCasting').oninput = (e) => (p().crew.casting = e.target.value);
  $('#inpMakeup').oninput = (e) => (p().crew.makeup = e.target.value);
  $('#inpStylist').oninput = (e) => (p().crew.stylist = e.target.value);
  $('#inpLocation').oninput = (e) => (p().crew.artDirector = e.target.value);

  $('#btnAddCast').onclick = () => {
    const num = (p().cast?.length || 0) + 1;
    const cid = `sub_${Date.now().toString(36).slice(-4)}`;
    p().cast ||= [];
    p().cast.push({
      id: cid,
      name: `조연 ${num}`,
      role: '조연',
      casting: '새 조연의 나이와 인상 특징',
      makeup: '얼굴 특징 또는 흉터',
      stylist: '고정 복장 및 무기',
      sheetFile: `assets/cast/${cid}.png`,
      progression: { stageTitle: `${p().episodeNumber || 1}화 · 첫 등장`, appearanceDelta: '', episodeLog: [] },
    });
    renderStoryTab();
  };

  $('#btnAddSkill').onclick = () => {
    p().skills ||= [];
    const n = p().skills.length + 1;
    const sid = `skill_${n}_${Date.now().toString(36).slice(-3)}`;
    p().skills.push({
      id: sid,
      name: `새 무술·마법 ${n}`,
      ownerCastId: p().cast?.[0]?.id || 'hero',
      category: '무술/기공',
      colorPalette: '고정 색감 (예: 황금빛·먹선, 청록 마나)',
      motifDesc: '고정 마법진 기하학·오러·붓선 형태',
      intensityRule: '약하게 쓸 때 vs 강하게 쓸 때 동일 문양 유지 규칙',
      fxSheetFile: `assets/skills/${sid}.png`,
    });
    state.dirty = true;
    renderStoryTab();
    renderForgeRoom();
  };

  if ($('#btnStageAllScenes')) {
    $('#btnStageAllScenes').onclick = async () => {
      const btn = $('#btnStageAllScenes');
      const orig = btn.textContent;
      btn.disabled = true;
      btn.textContent = '🎬 전체 컷 감독 연출 중...';
      setStatus('AI 감독이 모든 컷의 한글 지시를 영문 연출로 일괄 변환 중...');
      try {
        pushGlobalUndo('전체 컷 AI 감독 연출');
        await saveProject(true);
        const res = await api(`/api/projects/${p().id}/director/stage`, {
          method: 'POST',
          body: JSON.stringify({ sceneId: 'ALL' }),
        });
        state.project = res.project;
        state.dirty = false;
        renderStoryTab();
        renderForgeRoom();
        setStatus(res.stagedCount ? `✓ ${res.stagedCount}개 컷 영문 연출 변환 완료` : '새로 변환할 한글 지시가 없습니다.');
      } catch (err) {
        alert(`일괄 연출 오류: ${err.message}`);
        setStatus(`오류: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
      }
    };
  }

  $('#btnAddScene').onclick = async () => {
    pushGlobalUndo('새 컷 추가');
    const n = (p().scenes?.length || 0) + 1;
    const id = `cut_${String(n).padStart(2, '0')}_${Date.now().toString(36).slice(-3)}`;
    const poseId = 'turn_beads';
    p().scenes.push({
      id,
      title: `${n}컷 · 새 장면`,
      aspect: '3:4',
      shotType: 'MS · 중간 샷',
      poseId,
      locationId: p().locations?.[0]?.id || 'loc_1',
      poseFile: `assets/poses/${id}.png`,
      imageFile: `raw/${id}.png`,
      directorNote: '',
      promptAction: '',
      frame: { type: 'framed', height: 860, slantDeg: 0, cropY: 50, zoom: 100 },
      overlays: [{ id: `ov_${Date.now()}`, kind: 'bubble', text: '“새 대사를 입력하세요.”', x: 30, y: 80, tail: 'right', fontSize: 20, rotate: 0 }],
      gutter: { height: 280, theme: 'white-breath', stepTexts: [], sfx: '' },
    });
    markDirtyEdit();
    syncSceneDropdowns();
    renderStoryTab();
    await saveProject(true).catch(() => {});
    // Auto-generate default Pose Mannequin PNG immediately so Tab 05 never shows broken 404 pose!
    api(`/api/projects/${p().id}/pose`, {
      method: 'POST',
      body: JSON.stringify({ sceneId: id, presetId: poseId }),
    }).then(() => {
      state.cacheBust = Date.now();
      renderForgeRoom();
    }).catch(() => {});
    showToast(`${n}컷이 추가되고 기본 포즈 마네킹 PNG가 자동 생성되었습니다.`, 'success');
  };
}

// ---------- TAB 2: POSE STUDIO ----------
const JOINT_KEYS = ['head', 'lShoulder', 'rShoulder', 'lElbow', 'rElbow', 'lHand', 'rHand', 'hip', 'lKnee', 'rKnee', 'lFoot', 'rFoot'];
const JOINT_LABELS = {
  head: '머리',
  lShoulder: 'L어깨',
  rShoulder: 'R어깨',
  lElbow: 'L팔꿈치',
  rElbow: 'R팔꿈치',
  lHand: 'L손',
  rHand: 'R주먹',
  hip: '골반',
  lKnee: 'L무릎',
  rKnee: 'R무릎',
  lFoot: 'L발',
  rFoot: 'R발',
};
const CANVAS_SCALE = 0.6; // 480x600 preview -> 800x1000 render

function updatePoseOrientBadge() {
  const box = $('#poseOrientSummary');
  if (!box || !state.poseDraft) return;
  const sum = computePoseSummary(state.poseDraft);
  box.innerHTML =
    `<div><b>얼굴 방향:</b> ${sum.headText}</div>` +
    `<div><b>상체 방향:</b> ${sum.torsoText}</div>` +
    `<div style="margin-top:3px;color:var(--muted);">파랑=왼쪽(L) · 주황=오른쪽(R) · 빨간선=앞면(얼굴·가슴) / 남색선=뒷면(뒤통수·등)</div>`;
}

function getPoseHandles(poseDraft) {
  const j = poseDraft.joints;
  const headR_raw = Math.max(26, 56 * (poseDraft.headScale || 1));
  const headPt = j.head || [400, 260];
  const yawDeg = Number(poseDraft.headYaw || 0);
  const pitchDeg = Number(poseDraft.headPitch || 0);
  const yawRad = (yawDeg * Math.PI) / 180;
  const pitchRad = (pitchDeg * Math.PI) / 180;
  const faceX = headPt[0] + Math.sin(yawRad) * headR_raw * 0.78;
  const faceY = headPt[1] - headR_raw * 0.14 - Math.sin(pitchRad) * headR_raw * 0.35;
  const headMoveX = headPt[0];
  const headMoveY = headPt[1] + headR_raw * 0.78;

  const ls = j.lShoulder || [320, 400];
  const rs = j.rShoulder || [480, 400];
  const hip = j.hip || [400, 680];
  const midSx = (ls[0] + rs[0]) / 2;
  const midSy = (ls[1] + rs[1]) / 2;
  const tYawDeg = Number(poseDraft.torsoYaw || 0);
  const tYawRad = (tYawDeg * Math.PI) / 180;
  const chestCenterX = midSx + (hip[0] - midSx) * 0.36;
  const chestCenterY = midSy + (hip[1] - midSy) * 0.36;
  const torsoX = chestCenterX + Math.sin(tYawRad) * 44;
  const torsoY = chestCenterY;

  return {
    headR_raw, headPt, yawDeg, pitchDeg, faceX, faceY,
    headMoveX, headMoveY, tYawDeg, chestCenterX, chestCenterY, torsoX, torsoY,
  };
}

function drawBadgePill(ctx, text, x, y, bgColor, textColor) {
  ctx.save();
  ctx.font = 'bold 11px "Malgun Gothic", sans-serif';
  const w = ctx.measureText(text).width + 12;
  const h = 18;
  const rx = x - w / 2;
  const ry = y - h;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(rx, ry, w, h, 4) : ctx.rect(rx, ry, w, h);
  ctx.fill();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, ry + h / 2);
  ctx.restore();
}

function isJointBehindTorso(poseDraft, key) {
  const order = normalizeLayerOrder(poseDraft?.layerOrder);
  const torsoIdx = order.indexOf('torso');
  if (['lShoulder', 'lElbow', 'lHand'].includes(key)) return order.indexOf('lArm') < torsoIdx;
  if (['rShoulder', 'rElbow', 'rHand'].includes(key)) return order.indexOf('rArm') < torsoIdx;
  if (['lKnee', 'lFoot'].includes(key)) return order.indexOf('lLeg') < torsoIdx;
  if (['rKnee', 'rFoot'].includes(key)) return order.indexOf('rLeg') < torsoIdx;
  if (key === 'head') return order.indexOf('head') < torsoIdx;
  return false;
}

function renderPoseLayerPanel() {
  if (!state.poseDraft) return;
  const order = normalizeLayerOrder(state.poseDraft.layerOrder);
  state.poseDraft.layerOrder = order;
  const torsoIdx = order.indexOf('torso');

  $$('#poseLayerQuick .layer-quick-btn').forEach((btn) => {
    const part = btn.dataset.part;
    const rel = btn.dataset.rel;
    const idx = order.indexOf(part);
    const active = rel === 'behind' ? idx < torsoIdx : idx > torsoIdx;
    btn.classList.toggle('active', active);
  });

  const listEl = $('#poseLayerList');
  if (!listEl) return;
  // Display Top (Frontmost) -> Bottom (Backmost behind torso)
  const frontToBack = [...order].reverse();
  listEl.innerHTML = frontToBack
    .map((part, viewIdx) => {
      const idx = order.indexOf(part);
      const isBehind = part !== 'torso' && idx < torsoIdx;
      const isLegFront = (part === 'lLeg' || part === 'rLeg') && idx > torsoIdx;
      const tag = isBehind ? '몸통뒤' : isLegFront ? '몸통위' : '';
      return `
        <div class="pose-layer-pill ${isBehind ? 'behind-torso' : ''}" data-part="${part}">
          <span class="layer-name"><b>${viewIdx + 1}.</b> ${LAYER_LABELS[part] || part}${tag ? `<span class="layer-tag">[${tag}]</span>` : ''}</span>
          <span class="layer-arrows">
            <button type="button" class="layer-up" data-part="${part}" title="앞으로(위로)" ${viewIdx === 0 ? 'disabled' : ''}>▲</button>
            <button type="button" class="layer-down" data-part="${part}" title="뒤로(아래로)" ${viewIdx === frontToBack.length - 1 ? 'disabled' : ''}>▼</button>
          </span>
        </div>
      `;
    })
    .join('');
}

function loadPoseDraftForScene(sceneId) {
  if (state.poseLastLoadedSceneId !== sceneId) {
    state.poseUndoStack = [];
    state.poseLastLoadedSceneId = sceneId;
  }
  state.poseSceneId = sceneId;
  const p = state.project;
  const sc = p.scenes.find((s) => s.id === sceneId) || p.scenes[0];
  const saved = p.poseCustom?.[sc.id];
  const preset = state.presets.poses[sc.poseId] || state.presets.poses.meditate;
  state.poseDraft = JSON.parse(JSON.stringify(saved || preset));
  state.poseDraft.layerOrder = normalizeLayerOrder(state.poseDraft.layerOrder);

  const ang = getEffectiveHeadAngles(state.poseDraft);
  state.poseDraft.headYaw = ang.headYaw;
  state.poseDraft.headPitch = ang.headPitch;
  state.poseDraft.torsoYaw = ang.torsoYaw;

  $('#rngFistScale').value = state.poseDraft.fistScale ?? 1;
  $('#lblFistScale').textContent = Number(state.poseDraft.fistScale ?? 1).toFixed(1);
  $('#rngHeadScale').value = state.poseDraft.headScale ?? 1;
  $('#lblHeadScale').textContent = Number(state.poseDraft.headScale ?? 1).toFixed(2);
  if ($('#rngHeadYaw')) {
    $('#rngHeadYaw').value = ang.headYaw;
    $('#lblHeadYaw').textContent = ang.headYaw;
  }
  if ($('#rngHeadPitch')) {
    $('#rngHeadPitch').value = ang.headPitch;
    $('#lblHeadPitch').textContent = ang.headPitch;
  }
  if ($('#rngTorsoYaw')) {
    $('#rngTorsoYaw').value = ang.torsoYaw;
    $('#lblTorsoYaw').textContent = ang.torsoYaw;
  }
  $('#rngMouth').value = state.poseDraft.mouthOpen ?? 0;
  $('#lblMouth').textContent = Number(state.poseDraft.mouthOpen ?? 0).toFixed(1);
  $('#chkSpeedLines').checked = !!state.poseDraft.speedLines;

  $$('#posePresetBtns .chip-btn').forEach((b) => b.classList.toggle('active', b.dataset.preset === state.poseDraft.id));
  renderPoseLayerPanel();
  updatePoseOrientBadge();
  drawPoseCanvas();
}

function drawPoseCanvas() {
  const cv = $('#poseCanvas');
  if (!cv || !state.poseDraft) return;
  const ctx = cv.getContext('2d');
  const s = CANVAS_SCALE;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = '#f8f7f3';
  ctx.fillRect(0, 0, cv.width, cv.height);

  // Rule of thirds grid
  ctx.strokeStyle = 'rgba(170,185,205,0.5)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo((cv.width * i) / 3, 0); ctx.lineTo((cv.width * i) / 3, cv.height); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, (cv.height * i) / 3); ctx.lineTo(cv.width, (cv.height * i) / 3); ctx.stroke();
  }

  // Draw unified 3D anatomical wooden mannequin
  drawMannequinPrimitivesToCtx(ctx, buildMannequinPrimitives(state.poseDraft, s));

  const h = getPoseHandles(state.poseDraft);
  const faceX = h.faceX * s;
  const faceY = h.faceY * s;
  const torsoX = h.torsoX * s;
  const torsoY = h.torsoY * s;

  // Direct-drag Torso Rotation handle (↻ 상체)
  ctx.save();
  if (state.draggingTorsoRot || state.hoverPoseTarget === '__torsoRotate') {
    ctx.beginPath();
    ctx.arc(torsoX, torsoY, 15, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34,211,238,0.22)';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(torsoX, torsoY - 8.5);
  ctx.lineTo(torsoX + 8.5, torsoY);
  ctx.lineTo(torsoX, torsoY + 8.5);
  ctx.lineTo(torsoX - 8.5, torsoY);
  ctx.closePath();
  ctx.fillStyle = state.draggingTorsoRot ? '#67e8f9' : '#06b6d4';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#083344';
  ctx.stroke();
  ctx.restore();
  drawBadgePill(ctx, `↻ 상체 ${h.tYawDeg}°`, torsoX, torsoY - 12, 'rgba(8,51,68,0.88)', '#cffafe');

  // Direct-drag Face Rotation handle (↻ 얼굴)
  ctx.save();
  if (state.draggingFaceRot || state.hoverPoseTarget === '__faceRotate') {
    ctx.beginPath();
    ctx.arc(faceX, faceY, 16, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(245,158,11,0.25)';
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(faceX, faceY - 9.5);
  ctx.lineTo(faceX + 9.5, faceY);
  ctx.lineTo(faceX, faceY + 9.5);
  ctx.lineTo(faceX - 9.5, faceY);
  ctx.closePath();
  ctx.fillStyle = state.draggingFaceRot ? '#fde047' : '#f59e0b';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#7c2d12';
  ctx.stroke();
  ctx.restore();
  drawBadgePill(ctx, `↻ 얼굴 ${h.yawDeg}°`, faceX, faceY - 13, 'rgba(67,20,7,0.9)', '#fef3c7');

  // Draggable color-coded joint handles + hover ring + L/R labels
  const j = state.poseDraft.joints;
  ctx.font = 'bold 10px "Malgun Gothic", sans-serif';
  ctx.textBaseline = 'middle';
  for (const key of JOINT_KEYS) {
    const isLeft = key.startsWith('l');
    const isRight = key.startsWith('r');
    const isActive = key === state.draggingJoint || key === state.hoverPoseTarget;
    const fillCol =
      key === state.draggingJoint
        ? '#f5c04f'
        : isLeft
          ? '#267eb8'
          : isRight
            ? '#d45234'
            : '#475569';
    const hx = j[key][0] * s;
    const hy = (key === 'head' ? j[key][1] + h.headR_raw * 0.78 : j[key][1]) * s;
    const behindTorso = isJointBehindTorso(state.poseDraft, key);
    if (behindTorso) {
      ctx.save();
      ctx.setLineDash([2.5, 2.5]);
      ctx.beginPath();
      ctx.arc(hx, hy, 10.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#3898d0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    }
    if (isActive) {
      ctx.beginPath();
      ctx.arc(hx, hy, 12, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(245,192,79,0.28)';
      ctx.fill();
    }
    ctx.fillStyle = fillCol;
    ctx.beginPath(); ctx.arc(hx, hy, isActive ? 8 : 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke();

    if (isActive || ['lShoulder', 'rShoulder', 'lHand', 'rHand', 'lKnee', 'rKnee'].includes(key)) {
      const lbl = JOINT_LABELS[key] || key;
      const offX = isLeft ? -36 : 11;
      ctx.fillStyle = isActive ? 'rgba(15,23,42,0.9)' : 'rgba(248,247,243,0.88)';
      ctx.fillRect(hx + offX - 3, hy - 7.5, lbl.length * 9 + 7, 14);
      ctx.fillStyle = isActive ? '#fde047' : (isLeft ? '#185b8a' : isRight ? '#a8341c' : '#334155');
      ctx.fillText(lbl, hx + offX, hy);
    }
  }
}

function setupPoseStudio() {
  let poseAutoSaveTimer = null;

  const commitPoseChange = (skipAutoSave = false) => {
    state.dirty = true;
    if (state.project && state.poseSceneId && state.poseDraft) {
      state.project.poseCustom ||= {};
      state.project.poseCustom[state.poseSceneId] = state.poseDraft;
    }
    if (!skipAutoSave && $('#chkAutoSavePose')?.checked) {
      clearTimeout(poseAutoSaveTimer);
      $('#poseSaveMsg').textContent = '변경 감지됨 (자동 저장 대기 중...)';
      poseAutoSaveTimer = setTimeout(() => savePoseNow(true), 420);
    }
  };

  const pushPoseUndo = () => {
    if (!state.poseDraft) return;
    state.poseUndoStack ||= [];
    const snap = JSON.stringify(state.poseDraft);
    if (state.poseUndoStack[state.poseUndoStack.length - 1] !== snap) {
      state.poseUndoStack.push(snap);
      if (state.poseUndoStack.length > 30) state.poseUndoStack.shift();
    }
  };

  const savePoseNow = async (isAuto = false) => {
    if (!state.project || !state.poseSceneId || !state.poseDraft) return;
    clearTimeout(poseAutoSaveTimer);
    const targetProjId = state.project.id;
    const targetSceneId = state.poseSceneId;
    $('#poseSaveMsg').textContent = isAuto ? '포즈 PNG 자동 저장 중...' : '포즈 마네킹 PNG 생성 중...';
    const res = await api(`/api/projects/${targetProjId}/pose`, {
      method: 'POST',
      body: JSON.stringify({ sceneId: targetSceneId, poseSpec: state.poseDraft }),
    });
    if (state.project?.id === targetProjId) {
      state.project.poseCustom = { ...(state.project.poseCustom || {}), [targetSceneId]: JSON.parse(JSON.stringify(state.poseDraft)) };
      const sc = state.project.scenes?.find((s) => s.id === targetSceneId);
      if (sc && res.poseFile) sc.poseFile = res.poseFile;
      const mt = await api(`/api/projects/${targetProjId}/mtime`).catch(() => ({ mtimeMs: 0 }));
      if (mt.mtimeMs) state.lastMtimeMs = mt.mtimeMs;
    }
    state.cacheBust = Date.now();
    $('#poseSaveMsg').textContent = `${isAuto ? '✓ 자동 저장 완료' : '✓ 저장 완료'}: ${res.poseFile}`;
  };

  const undoPose = () => {
    if (!state.poseUndoStack?.length) {
      $('#poseSaveMsg').textContent = '더 이상 되돌릴 기록이 없습니다.';
      return;
    }
    const prev = JSON.parse(state.poseUndoStack.pop());
    state.poseDraft = prev;
    state.project.poseCustom = { ...(state.project.poseCustom || {}), [state.poseSceneId]: prev };
    loadPoseDraftForScene(state.poseSceneId);
    commitPoseChange(false);
  };

  const mirrorPose = () => {
    if (!state.poseDraft) return;
    pushPoseUndo();
    const nj = JSON.parse(JSON.stringify(state.poseDraft.joints));
    for (const k of JOINT_KEYS) {
      if (nj[k]) nj[k] = [Math.round(800 - nj[k][0]), nj[k][1]];
    }
    for (const [lKey, rKey] of [
      ['lShoulder', 'rShoulder'],
      ['lElbow', 'rElbow'],
      ['lHand', 'rHand'],
      ['lKnee', 'rKnee'],
      ['lFoot', 'rFoot'],
    ]) {
      const tmp = nj[lKey];
      nj[lKey] = nj[rKey];
      nj[rKey] = tmp;
    }
    state.poseDraft.joints = nj;
    state.poseDraft.layerOrder = normalizeLayerOrder(state.poseDraft.layerOrder).map((part) => {
      if (part === 'lArm') return 'rArm';
      if (part === 'rArm') return 'lArm';
      if (part === 'lLeg') return 'rLeg';
      if (part === 'rLeg') return 'lLeg';
      return part;
    });
    const hy = Number(state.poseDraft.headYaw || 0);
    const ty = Number(state.poseDraft.torsoYaw || 0);
    state.poseDraft.headYaw = Math.abs(hy) === 180 ? 180 : -hy;
    state.poseDraft.torsoYaw = Math.abs(ty) === 180 ? 180 : -ty;
    state.poseDraft.gazeDx = -(Number(state.poseDraft.gazeDx || 0));
    state.project.poseCustom = { ...(state.project.poseCustom || {}), [state.poseSceneId]: state.poseDraft };
    loadPoseDraftForScene(state.poseSceneId);
    commitPoseChange(false);
  };

  const resetPoseToPreset = () => {
    if (!state.project || !state.poseSceneId) return;
    pushPoseUndo();
    const sc = state.project.scenes.find((s) => s.id === state.poseSceneId) || state.project.scenes[0];
    const preset = state.presets.poses[state.poseDraft?.id || sc?.poseId] || state.presets.poses.meditate;
    state.poseDraft = JSON.parse(JSON.stringify(preset));
    state.project.poseCustom = { ...(state.project.poseCustom || {}), [state.poseSceneId]: state.poseDraft };
    loadPoseDraftForScene(state.poseSceneId);
    commitPoseChange(false);
  };

  const chips = $('#posePresetBtns');
  chips.innerHTML = Object.values(state.presets.poses)
    .map((po) => `<button class="chip-btn" data-preset="${po.id}">${po.name}</button>`)
    .join('');
  $$('#posePresetBtns .chip-btn').forEach((btn) => {
    btn.onclick = () => {
      pushPoseUndo();
      const preset = state.presets.poses[btn.dataset.preset];
      state.poseDraft = JSON.parse(JSON.stringify(preset));
      state.project.poseCustom = { ...(state.project.poseCustom || {}), [state.poseSceneId]: state.poseDraft };
      loadPoseDraftForScene(state.poseSceneId);
      commitPoseChange(false);
    };
  });

  const applyHeadYaw = (val, skipAuto = false) => {
    const deg = Math.max(-180, Math.min(180, Number(val)));
    state.poseDraft.headYaw = deg;
    state.poseDraft.gazeDx = Math.max(-1, Math.min(1, Number((deg / 90).toFixed(2))));
    if ($('#rngHeadYaw')) $('#rngHeadYaw').value = deg;
    if ($('#lblHeadYaw')) $('#lblHeadYaw').textContent = deg;
    commitPoseChange(skipAuto);
    updatePoseOrientBadge();
    drawPoseCanvas();
  };
  const applyTorsoYaw = (val, skipAuto = false) => {
    const deg = Math.max(-180, Math.min(180, Number(val)));
    state.poseDraft.torsoYaw = deg;
    if ($('#rngTorsoYaw')) $('#rngTorsoYaw').value = deg;
    if ($('#lblTorsoYaw')) $('#lblTorsoYaw').textContent = deg;
    commitPoseChange(skipAuto);
    updatePoseOrientBadge();
    drawPoseCanvas();
  };

  const stepScene = async (delta) => {
    if (!state.project?.scenes?.length) return;
    if ($('#chkAutoSavePose')?.checked && state.dirty) {
      await savePoseNow(true);
    }
    const scenes = state.project.scenes;
    const curIdx = Math.max(0, scenes.findIndex((s) => s.id === state.poseSceneId));
    const nextIdx = (curIdx + delta + scenes.length) % scenes.length;
    const nextId = scenes[nextIdx].id;
    $('#poseSceneSelect').value = nextId;
    loadPoseDraftForScene(nextId);
  };

  $('#poseSceneSelect').onchange = async (e) => {
    if ($('#chkAutoSavePose')?.checked && state.dirty) {
      await savePoseNow(true);
    }
    loadPoseDraftForScene(e.target.value);
  };
  if ($('#btnPosePrevCut')) $('#btnPosePrevCut').onclick = () => stepScene(-1);
  if ($('#btnPoseNextCut')) $('#btnPoseNextCut').onclick = () => stepScene(1);
  if ($('#btnPoseUndo')) $('#btnPoseUndo').onclick = undoPose;
  if ($('#btnPoseMirror')) $('#btnPoseMirror').onclick = mirrorPose;
  if ($('#btnPoseReset')) $('#btnPoseReset').onclick = resetPoseToPreset;
  if ($('#btnPoseMoveAll')) {
    $('#btnPoseMoveAll').onclick = () => {
      state.poseMoveAllMode = !state.poseMoveAllMode;
      $('#btnPoseMoveAll').classList.toggle('active', state.poseMoveAllMode);
      $('#poseCanvas').style.cursor = state.poseMoveAllMode ? 'move' : 'grab';
    };
  }
  if ($('#btnPoseToForge')) {
    $('#btnPoseToForge').onclick = async () => {
      await savePoseNow(false);
      state.openFixCutId = state.poseSceneId;
      switchTab('forge');
      renderForgeRoom();
    };
  }

  const applyLayerChange = (newOrder) => {
    state.poseDraft.layerOrder = normalizeLayerOrder(newOrder);
    renderPoseLayerPanel();
    drawPoseCanvas();
    commitPoseChange(false);
  };

  $$('#poseLayerQuick .layer-quick-btn').forEach((btn) => {
    btn.onclick = () => {
      if (!state.poseDraft) return;
      pushPoseUndo();
      const part = btn.dataset.part;
      const rel = btn.dataset.rel;
      const cur = normalizeLayerOrder(state.poseDraft.layerOrder).filter((p) => p !== part);
      const tIdx = cur.indexOf('torso');
      if (rel === 'behind') {
        const alreadyBehind = normalizeLayerOrder(state.poseDraft.layerOrder).indexOf(part) < normalizeLayerOrder(state.poseDraft.layerOrder).indexOf('torso');
        if (alreadyBehind) {
          // Restore back to front (after head / end)
          cur.push(part);
        } else {
          // Place directly behind torso
          cur.splice(Math.max(0, tIdx), 0, part);
        }
      } else {
        const alreadyFront = normalizeLayerOrder(state.poseDraft.layerOrder).indexOf(part) > normalizeLayerOrder(state.poseDraft.layerOrder).indexOf('torso');
        if (alreadyFront) {
          // Restore below torso
          cur.splice(Math.max(0, tIdx), 0, part);
        } else {
          // Place right above torso
          cur.splice(tIdx + 1, 0, part);
        }
      }
      applyLayerChange(cur);
    };
  });

  if ($('#btnResetLayers')) {
    $('#btnResetLayers').onclick = () => {
      if (!state.poseDraft) return;
      pushPoseUndo();
      applyLayerChange([...DEFAULT_LAYER_ORDER]);
    };
  }

  if ($('#poseLayerList')) {
    $('#poseLayerList').onclick = (e) => {
      const upBtn = e.target.closest('.layer-up');
      const downBtn = e.target.closest('.layer-down');
      if (!upBtn && !downBtn) return;
      if (!state.poseDraft) return;
      const part = (upBtn || downBtn).dataset.part;
      const order = normalizeLayerOrder(state.poseDraft.layerOrder);
      const idx = order.indexOf(part);
      if (idx < 0) return;
      // Front-to-back display reverses array: ▲ means idx + 1 (toward front), ▼ means idx - 1 (toward back/under torso)
      const targetIdx = upBtn ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= order.length) return;
      pushPoseUndo();
      const tmp = order[idx];
      order[idx] = order[targetIdx];
      order[targetIdx] = tmp;
      applyLayerChange(order);
    };
  }

  $('#rngFistScale').oninput = (e) => { state.poseDraft.fistScale = Number(e.target.value); $('#lblFistScale').textContent = Number(e.target.value).toFixed(1); commitPoseChange(false); drawPoseCanvas(); };
  $('#rngHeadScale').oninput = (e) => { state.poseDraft.headScale = Number(e.target.value); $('#lblHeadScale').textContent = Number(e.target.value).toFixed(2); commitPoseChange(false); drawPoseCanvas(); };
  if ($('#rngHeadYaw')) $('#rngHeadYaw').oninput = (e) => applyHeadYaw(e.target.value);
  if ($('#rngHeadPitch')) $('#rngHeadPitch').oninput = (e) => { state.poseDraft.headPitch = Number(e.target.value); $('#lblHeadPitch').textContent = e.target.value; commitPoseChange(false); updatePoseOrientBadge(); drawPoseCanvas(); };
  if ($('#rngTorsoYaw')) $('#rngTorsoYaw').oninput = (e) => applyTorsoYaw(e.target.value);
  $$('.yaw-quick').forEach((b) => { b.onclick = () => { pushPoseUndo(); applyHeadYaw(b.dataset.yaw); }; });
  $$('.torso-quick').forEach((b) => { b.onclick = () => { pushPoseUndo(); applyTorsoYaw(b.dataset.tyaw); }; });
  $('#rngMouth').oninput = (e) => { state.poseDraft.mouthOpen = Number(e.target.value); $('#lblMouth').textContent = Number(e.target.value).toFixed(1); commitPoseChange(false); drawPoseCanvas(); };
  $('#chkSpeedLines').onchange = (e) => { state.poseDraft.speedLines = e.target.checked; commitPoseChange(false); drawPoseCanvas(); };

  window.__undoActivePose = undoPose;

  const cv = $('#poseCanvas');
  const toCanvasCoords = (e) => {
    const r = cv.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * 800) / (r.width || 480),
      ((e.clientY - r.top) * 1000) / (r.height || 600),
    ];
  };

  const hitTestTarget = (mx, my, forceMoveAll = false) => {
    if (!state.poseDraft) return null;
    if (forceMoveAll || state.poseMoveAllMode) return '__moveAll';
    const h = getPoseHandles(state.poseDraft);
    const distFace = Math.hypot(mx - h.faceX, my - h.faceY);
    const distHeadCenter = Math.hypot(mx - h.headPt[0], my - h.headPt[1]);
    const distHeadMove = Math.hypot(mx - h.headMoveX, my - h.headMoveY);
    if (distFace <= 26 || (distHeadCenter <= h.headR_raw * 0.92 && distHeadMove > 16)) {
      return '__faceRotate';
    }
    const distTorso = Math.hypot(mx - h.torsoX, my - h.torsoY);
    if (distTorso <= 24) return '__torsoRotate';

    let best = null;
    let bestD = 32;
    for (const k of JOINT_KEYS) {
      const [jx, jy] = state.poseDraft.joints[k];
      const hitY = k === 'head' ? jy + h.headR_raw * 0.78 : jy;
      const d = Math.hypot(mx - jx, my - hitY);
      if (d < bestD) { bestD = d; best = k; }
    }
    return best || '__moveAll';
  };

  cv.onmousedown = (e) => {
    if (!state.poseDraft) return;
    pushPoseUndo();
    const [mx, my] = toCanvasCoords(e);
    const target = hitTestTarget(mx, my, e.shiftKey);
    state.draggingFaceRot = null;
    state.draggingTorsoRot = null;
    state.draggingMoveAll = null;
    state.draggingJoint = null;

    if (target === '__faceRotate') {
      state.draggingFaceRot = {
        startX: mx, startY: my,
        origYaw: Number(state.poseDraft.headYaw || 0),
        origPitch: Number(state.poseDraft.headPitch || 0),
      };
    } else if (target === '__torsoRotate') {
      state.draggingTorsoRot = {
        startX: mx,
        origTorsoYaw: Number(state.poseDraft.torsoYaw || 0),
      };
    } else if (target === '__moveAll') {
      state.draggingMoveAll = {
        startX: mx, startY: my,
        origJoints: JSON.parse(JSON.stringify(state.poseDraft.joints)),
      };
    } else {
      state.draggingJoint = target;
    }
    cv.style.cursor = 'grabbing';
    drawPoseCanvas();
  };

  window.addEventListener('mouseup', () => {
    const wasDragging = !!(state.draggingFaceRot || state.draggingTorsoRot || state.draggingMoveAll || state.draggingJoint);
    state.draggingFaceRot = null;
    state.draggingTorsoRot = null;
    state.draggingMoveAll = null;
    state.draggingJoint = null;
    if (cv) cv.style.cursor = state.poseMoveAllMode ? 'move' : 'grab';
    if (wasDragging) {
      commitPoseChange(false);
      drawPoseCanvas();
    }
  });

  window.addEventListener('mousemove', (e) => {
    if (!state.poseDraft) return;
    const [mx, my] = toCanvasCoords(e);
    if (state.draggingFaceRot) {
      const dx = mx - state.draggingFaceRot.startX;
      const dy = my - state.draggingFaceRot.startY;
      const nextYaw = Math.max(-180, Math.min(180, Math.round(state.draggingFaceRot.origYaw + dx * 0.95)));
      const nextPitch = Math.max(-40, Math.min(40, Math.round(state.draggingFaceRot.origPitch - dy * 0.45)));
      state.poseDraft.headPitch = nextPitch;
      if ($('#rngHeadPitch')) $('#rngHeadPitch').value = nextPitch;
      if ($('#lblHeadPitch')) $('#lblHeadPitch').textContent = nextPitch;
      applyHeadYaw(nextYaw, true);
      return;
    }
    if (state.draggingTorsoRot) {
      const dx = mx - state.draggingTorsoRot.startX;
      const nextTYaw = Math.max(-180, Math.min(180, Math.round(state.draggingTorsoRot.origTorsoYaw + dx * 0.95)));
      applyTorsoYaw(nextTYaw, true);
      return;
    }
    if (state.draggingMoveAll) {
      const dx = Math.round(mx - state.draggingMoveAll.startX);
      const dy = Math.round(my - state.draggingMoveAll.startY);
      for (const k of JOINT_KEYS) {
        const orig = state.draggingMoveAll.origJoints[k];
        if (!orig) continue;
        state.poseDraft.joints[k] = [
          Math.max(15, Math.min(785, orig[0] + dx)),
          Math.max(15, Math.min(985, orig[1] + dy)),
        ];
      }
      commitPoseChange(true);
      drawPoseCanvas();
      return;
    }
    if (state.draggingJoint) {
      const headR_raw = Math.max(26, 56 * (state.poseDraft.headScale || 1));
      const offsetY = state.draggingJoint === 'head' ? headR_raw * 0.78 : 0;
      state.poseDraft.joints[state.draggingJoint] = [
        Math.max(15, Math.min(785, Math.round(mx))),
        Math.max(15, Math.min(985, Math.round(my - offsetY))),
      ];
      commitPoseChange(true);
      drawPoseCanvas();
      return;
    }

    // Lightweight hover highlight only when cursor is inside canvas bounds
    if (e.target === cv) {
      const nextHover = hitTestTarget(mx, my, e.shiftKey);
      if (nextHover !== state.hoverPoseTarget) {
        state.hoverPoseTarget = nextHover;
        cv.style.cursor =
          nextHover === '__moveAll'
            ? 'move'
            : (nextHover === '__faceRotate' || nextHover === '__torsoRotate')
              ? 'ew-resize'
              : 'grab';
        drawPoseCanvas();
      }
    }
  });

  $('#btnSavePose').onclick = () => savePoseNow(false);
}

// ---------- TAB 3: FORGE ROOM ----------
async function uploadForgeAssetFile(kind, assetId, file) {
  if (!state.project || !file) return;
  const p = state.project;
  const dataUrl = await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
  pushGlobalUndo(`자산 이미지 교체 (${kind}:${assetId})`);
  await saveProject(true);
  const res = await api(`/api/projects/${p.id}/forge/asset/upload`, {
    method: 'POST',
    body: JSON.stringify({ kind, assetId, dataUrl }),
  });
  state.project = res.project;
  state.cacheBust = Date.now();
  renderForgeRoom();
  renderStoryTab();
  setStatus(`✓ 이미지 교체 완료: ${res.file}`);
  if ($('#forgeLog')) $('#forgeLog').textContent = `[${assetId}] 새 이미지(${file.name} -> ${res.file}) 저장 완료!`;
}

function renderForgeQueueBar() {
  const bar = $('#forgeQueueBar');
  if (!bar) return;
  const entries = Object.values(state.activeForgeJobs || {});
  if (!entries.length) {
    bar.innerHTML = '진행 중인 작업 없음';
    return;
  }
  bar.innerHTML = entries
    .map((e) => `<span class="forge-queue-pill">${escUi(e.label || e.id)} · ${e.status === 'running' ? '진행/대기 중' : e.status}</span>`)
    .join('');
}

async function pollJob(jobId) {
  const box = $('#forgeLog');
  const startProjId = state.project?.id;
  state.activeForgeJobs ||= {};
  state.activeForgeJobs[jobId] = { id: jobId, label: jobId, status: 'running', logs: [] };
  renderForgeQueueBar();

  const renderCombinedLogs = () => {
    if (!box) return;
    const blocks = Object.values(state.activeForgeJobs || {}).map(
      (rec) => `[${rec.label}] (${rec.status})\n${(rec.logs || []).join('\n') || '작업 시작됨...'}`,
    );
    box.textContent = blocks.join('\n\n----------------\n\n') || '대기 중...';
  };

  while (true) {
    try {
      const j = await api(`/api/jobs/${jobId}`);
      state.activeForgeJobs[jobId] = { id: jobId, label: j.label || jobId, status: j.status, logs: j.logs || [] };
      renderForgeQueueBar();
      renderCombinedLogs();

      if (j.status === 'done') {
        state.cacheBust = Date.now();
        if (state.project?.id === startProjId) {
          if (state.dirty) await saveProject(true).catch(() => {});
          const { project } = await api(`/api/projects/${startProjId}`);
          state.project = project;
          const mt = await api(`/api/projects/${startProjId}/mtime`).catch(() => ({ mtimeMs: 0 }));
          if (mt.mtimeMs) state.lastMtimeMs = mt.mtimeMs;
          state.dirty = false;
          renderForgeRoom();
          renderStoryTab();
          renderFrameEditor();
        }
        state.activeForgeJobs[jobId].logs.push('[완료] ' + JSON.stringify(j.result));
        renderCombinedLogs();
        showToast(`✓ ELDO 작업 완료 (${j.label || jobId})`, 'success');
        setTimeout(() => {
          delete state.activeForgeJobs[jobId];
          renderForgeQueueBar();
        }, 4500);
        return;
      }
      if (j.status === 'error') {
        state.activeForgeJobs[jobId].logs.push('[오류] ' + j.error);
        renderCombinedLogs();
        showToast(`ELDO 작업 오류 (${j.label || jobId}): ${j.error}`, 'error', 6500);
        setTimeout(() => {
          delete state.activeForgeJobs[jobId];
          renderForgeQueueBar();
        }, 8000);
        return;
      }
    } catch (err) {
      if (state.activeForgeJobs[jobId]) {
        state.activeForgeJobs[jobId].status = 'error';
        state.activeForgeJobs[jobId].logs.push(`[연결 중단] ${err.message}`);
        renderCombinedLogs();
      }
      showToast(`작업 상태 조회 실패: ${err.message}`, 'error', 5000);
      delete state.activeForgeJobs[jobId];
      renderForgeQueueBar();
      return;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
}

function resolveSceneOutfit(p, sIdx) {
  const scenes = p?.scenes || [];
  let inherited = '';
  for (let i = 0; i <= sIdx; i++) {
    const sc = scenes[i];
    if (!sc) continue;
    const note = (sc.outfitNote || '').trim();
    if (i === sIdx && note) return note;
    if (note && (sc.outfitScope || 'onward') === 'onward') inherited = note;
  }
  return inherited;
}

async function requestImageCrew(kind, targetId, extra = {}) {
  const p = state.project;
  if (!p) return;
  await saveProject(true);
  let title = targetId;
  let targetPath = '';
  let prompt = '';
  let directorNote = '';
  const refs = [];

  if (kind === 'cast') {
    const c = (p.cast || []).find((x) => x.id === targetId) || p.cast?.[0];
    if (!c) return;
    title = `배역 시트 · ${c.name}`;
    targetPath = c.sheetFile || `projects/${p.id}/assets/cast_${c.id}.png`;
    if (p.assets?.characterSheet) refs.push(`projects/${p.id}/${p.assets.characterSheet}`);
    prompt = `${c.name} (${c.role || '배역'}) 캐릭터 3면도/시트. 외형: ${c.casting || ''}. 특징: ${c.makeup || ''}. 의상/소품: ${c.stylist || ''}. 성장단계: ${c.progression?.stageTitle || ''} (${c.progression?.appearanceDelta || ''})`;
  } else if (kind === 'location') {
    const loc = (p.locations || []).find((x) => x.id === targetId);
    if (!loc) return;
    title = `배경 세트 · ${loc.name || loc.id}`;
    targetPath = `projects/${p.id}/${loc.file || `assets/locations/${loc.id}.png`}`;
    if (p.assets?.locationSet) refs.push(`projects/${p.id}/${p.assets.locationSet}`);
    prompt = `장소: ${loc.name}. 분위기: ${loc.mood || ''}. 묘사: ${loc.description || ''}. 인물 없는 빈 배경 세트.`;
  } else if (kind === 'skill') {
    const sk = (p.skills || []).find((x) => x.id === targetId);
    if (!sk) return;
    title = `기술·이펙트 시트 · ${sk.name}`;
    targetPath = `projects/${p.id}/${sk.fxSheetFile || `assets/skills/${sk.id}.png`}`;
    prompt = `기술명: ${sk.name} (${sk.category || '기술'}). 색상: ${sk.colorPalette || ''}. 형태: ${sk.motifDesc || ''}. 강약 규칙: ${sk.intensityRule || ''}`;
  } else {
    const sc = (p.scenes || []).find((x) => x.id === targetId);
    if (!sc) return;
    title = kind === 'revise' ? `부분 수정 · ${sc.title}` : `컷 원화 · ${sc.title}`;
    targetPath = `projects/${p.id}/${sc.imageFile || `raw/${sc.id}.png`}`;
    if (p.assets?.characterSheet) refs.push(`projects/${p.id}/${p.assets.characterSheet}`);
    const loc = (p.locations || []).find((l) => l.id === sc.locationId);
    if (loc?.file) refs.push(`projects/${p.id}/${loc.file}`);
    (sc.skillIds || []).forEach((sid) => {
      const sk = (p.skills || []).find((k) => k.id === sid);
      if (sk?.fxSheetFile) refs.push(`projects/${p.id}/${sk.fxSheetFile}`);
    });
    if (sc.poseFile) refs.push(`projects/${p.id}/${sc.poseFile}`);
    if (kind === 'revise' && extra.keepBaseArt && sc.imageFile) refs.unshift(`projects/${p.id}/${sc.imageFile}`);
    if (kind === 'revise' && sc.maskFile) refs.push(`projects/${p.id}/${sc.maskFile}`);
    const sIdx = (p.scenes || []).findIndex((x) => x.id === sc.id);
    const activeOutfit = resolveSceneOutfit(p, sIdx);
    prompt = sc.promptAction || sc.title;
    const outfitLine = activeOutfit ? `[의상·상태 승계: ${activeOutfit}]` : '';
    directorNote = kind === 'revise'
      ? `[부분 수정] ${extra.fixNote || ''} ${extra.presetKey ? `(프리셋: ${extra.presetKey})` : ''} ${sc.maskFile ? `(마스크: ${sc.maskFile})` : ''} ${outfitLine}`.trim()
      : `${sc.directorNote || ''} ${outfitLine}`.trim();
  }

  const briefText = [
    `[이미지 담당 작업 지시] ${p.title} (${p.id}) - ${title}`,
    `• 저장 대상 경로: ${targetPath}`,
    refs.length ? `• 참조 시트:\n  - ${refs.join('\n  - ')}` : '',
    `• 연출 프롬프트: ${prompt}`,
    directorNote ? `• 감독 노트: ${directorNote}` : '',
    `• 공통 규칙: 대사·말풍선·텍스트 금지, S1 거친 무협 먹선+명암 분할 유지.`,
  ].filter(Boolean).join('\n');

  const res = await api(`/api/projects/${p.id}/image-requests`, {
    method: 'POST',
    body: JSON.stringify({ kind, targetId, title, targetPath, refs, prompt, directorNote, briefText }),
  });

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(briefText).catch(() => {});
  }
  const logEl = $('#forgeLog');
  if (logEl) logEl.textContent = `✓ 이미지 담당 대기열에 등록 & 브리프 복사됨:\n\n${briefText}`;
  const barEl = $('#forgeQueueBar');
  if (barEl) barEl.textContent = `이미지 담당 대기열 ${(res.requests || []).length}건 (채팅에서 "이미지 만들어줘"로 실행)`;
  setStatus('이미지 담당 요청 등록 완료');
  showToast(`[${title}] 이미지 담당 요청 등록 & 브리프 복사 완료!`, 'success', 4500);
}

function openMaskModal(sc) {
  const bd = $('#maskBackdrop');
  if (!bd || !sc) return;
  const img = $('#maskBaseImg');
  const canvas = $('#maskCanvas');
  const ctx = canvas.getContext('2d');
  $('#maskSceneTitle').textContent = sc.title || sc.id;
  img.onload = () => {
    canvas.width = img.naturalWidth || 800;
    canvas.height = img.naturalHeight || 1000;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
  img.src = imgUrl(sc.imageFile);
  bd.classList.remove('hidden');

  let painting = false;
  const drawAt = (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const r = Number($('#maskBrushSize')?.value || 28) * (canvas.width / Math.max(1, rect.width));
    ctx.fillStyle = 'rgba(239, 68, 68, 0.72)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  canvas.onmousedown = (ev) => { painting = true; drawAt(ev); };
  canvas.onmousemove = (ev) => { if (painting) drawAt(ev); };
  window.addEventListener('mouseup', () => { painting = false; }, { once: false });

  $('#btnMaskClear').onclick = () => ctx.clearRect(0, 0, canvas.width, canvas.height);
  $('#btnCloseMaskX').onclick = () => bd.classList.add('hidden');
  $('#btnMaskSave').onclick = async () => {
    const dataUrl = canvas.toDataURL('image/png');
    const res = await api(`/api/projects/${state.project.id}/mask`, {
      method: 'POST',
      body: JSON.stringify({ sceneId: sc.id, dataUrl }),
    });
    state.project = res.project;
    bd.classList.add('hidden');
    renderForgeRoom();
    showToast(`[${sc.title}] 부분 수정 마스크 저장 완료!`, 'success');
  };
}

function openCompareModal(sc, histFile, note) {
  const bd = $('#compareBackdrop');
  if (!bd || !sc) return;
  $('#compareTitle').textContent = sc.title || sc.id;
  $('#compareOldNote').textContent = note || '백업';
  $('#compareOldImg').src = imgUrl(histFile);
  $('#compareCurImg').src = imgUrl(sc.imageFile);
  bd.classList.remove('hidden');
  $('#btnCloseCompareX').onclick = () => bd.classList.add('hidden');
  $('#btnCompareRevert').onclick = async () => {
    const res = await api(`/api/projects/${state.project.id}/forge/cut/revert`, {
      method: 'POST',
      body: JSON.stringify({ sceneId: sc.id, historyFile: histFile }),
    });
    state.project = res.project;
    state.cacheBust = Date.now();
    bd.classList.add('hidden');
    renderForgeRoom();
    showToast(`[${sc.title}] 이전 버전으로 복원 완료!`, 'success');
  };
}

function renderForgeRoom() {
  const p = state.project;
  if (!p) return;
  p.locations ||= [{ id: 'loc_1', name: '기본 배경 세트', description: p.bible?.locationDesc || '', mood: '', file: p.assets?.locationSet || 'assets/location_set.png' }];
  $('#threadUrlDisplay').textContent = '원화 담당: Antigravity 이미지 생성 직원 (지피티 미사용)';

  api(`/api/projects/${p.id}/image-requests`).then((res) => {
    const reqs = res.requests || [];
    const barEl = $('#forgeQueueBar');
    if (barEl) barEl.textContent = reqs.length ? `이미지 담당 대기열 ${reqs.length}건 (채팅에서 "이미지 만들어줘"로 실행)` : '대기 중인 요청 없음';
  }).catch(() => {});

  const btnAllCuts = $('#btnRequestAllCuts');
  if (btnAllCuts) {
    btnAllCuts.onclick = async () => {
      const scenes = p.scenes || [];
      if (!scenes.length) return showToast('요청할 컷이 없습니다.', 'error');
      for (const sc of scenes) {
        await requestImageCrew('cut', sc.id);
      }
      showToast(`전체 ${scenes.length}컷 이미지 담당 대기열 일괄 등록 완료!`, 'success', 4500);
    };
  }
  const btnClearReqs = $('#btnClearImgReqs');
  if (btnClearReqs) {
    btnClearReqs.onclick = async () => {
      await api(`/api/projects/${p.id}/image-requests`, { method: 'DELETE' });
      const barEl = $('#forgeQueueBar');
      if (barEl) barEl.textContent = '대기 중인 요청 없음';
      const logEl = $('#forgeLog');
      if (logEl) logEl.textContent = '이미지 담당 요청 대기열을 비웠습니다.';
      showToast('대기열을 비웠습니다.');
    };
  }

  const runContinuity = async (autoFix) => {
    await saveProject(true);
    const box = $('#continuityBox');
    if (box) {
      box.style.display = 'block';
      box.textContent = autoFix ? '모순 검사 및 자동 교정 중...' : '연재 설정·시트·프롬프트 모순 검사 중...';
    }
    const res = await api(`/api/projects/${p.id}/continuity-check`, {
      method: 'POST',
      body: JSON.stringify({ autoFix }),
    });
    if (autoFix && res.fixedCount > 0) {
      state.project = res.project;
      renderForgeRoom();
      renderStoryTab();
    }
    if (box) {
      box.style.display = 'block';
      if (!res.findings?.length) {
        box.innerHTML = '<span style="color:#36b37e;font-weight:700;">✓ 모순 없음:</span> 회차 시트·배역·프롬프트·감독 노트가 모두 일치합니다.';
      } else {
        box.innerHTML = `
          <div style="font-weight:700;color:#fbbf24;margin-bottom:6px;">⚠ 검출된 모순 ${res.findings.length}건 ${res.fixedCount ? `(자동 교정 ${res.fixedCount}건 반영됨)` : ''}</div>
          ${res.findings.map((f) => `<div style="margin-bottom:4px;">• <b>[${escUi(f.where)}]</b> ${escUi(f.message)}</div>`).join('')}
        `;
      }
    }
  };
  const btnCont = $('#btnRunContinuity');
  if (btnCont) btnCont.onclick = () => runContinuity(false);
  const btnContFix = $('#btnAutoFixContinuity');
  if (btnContFix) btnContFix.onclick = () => runContinuity(true);

  const castGrid = $('#castForgeGrid');
  if (castGrid) {
    castGrid.innerHTML = (p.cast || [])
      .map(
        (c) => `
      <div class="forge-cut-card">
        <div class="card-row-head">
          <strong>${c.name} <small class="hint-text">(${c.role || '배역'})</small></strong>
          <div class="row-gap">
            <label class="btn btn-sm btn-ghost" style="cursor:pointer;margin:0;" title="PC에서 직접 배역 시트 이미지 업로드">
              📤 교체
              <input type="file" class="cast-upload-inp" data-id="${c.id}" accept="image/*" style="display:none;" />
            </label>
            <button class="btn btn-sm btn-accent btn-forge-cast" data-id="${c.id}">이미지 담당 요청</button>
          </div>
        </div>
        <img class="asset-thumb" src="${imgUrl(c.sheetFile || p.assets?.characterSheet)}" onerror="this.style.opacity=0.25" alt="${c.name}" />
        <small class="hint-text" style="display:block;margin-top:6px;">${(c.look || '').slice(0, 80)}${(c.look || '').length > 80 ? '...' : ''}</small>
      </div>`,
      )
      .join('');

    $$('.btn-forge-cast').forEach((btn) => {
      btn.onclick = async () => {
        await requestImageCrew('cast', btn.dataset.id);
      };
    });
    $$('.cast-upload-inp').forEach((inp) => {
      inp.onchange = async (e) => {
        const file = e.target.files?.[0];
        if (file) await uploadForgeAssetFile('cast', inp.dataset.id, file);
      };
    });
  }

  const locGrid = $('#locationForgeGrid');
  if (locGrid) {
    locGrid.innerHTML = p.locations
      .map(
        (loc, idx) => `
      <div class="forge-cut-card" data-loc-idx="${idx}">
        <div class="card-row-head">
          <input class="loc-name" value="${escUi(loc.name || '')}" placeholder="장소 이름 (예: 숭산 절벽 석굴)" style="flex:1;margin-right:8px;" />
          <div class="row-gap">
            <label class="btn btn-sm btn-ghost" style="cursor:pointer;margin:0;" title="PC에서 배경 이미지 직접 업로드">
              📤 교체
              <input type="file" class="loc-upload-inp" accept="image/*" style="display:none;" />
            </label>
            <button class="btn btn-sm btn-accent btn-forge-loc" data-id="${escUi(loc.id)}">이미지 담당 요청</button>
            ${p.locations.length > 1 ? `<button class="btn btn-sm btn-danger btn-del-loc" data-idx="${idx}">삭제</button>` : ''}
          </div>
        </div>
        <img class="asset-thumb" src="${imgUrl(loc.file)}" onerror="this.style.opacity=0.25" alt="${escUi(loc.name)}" style="margin:8px 0;" />
        <input class="loc-mood" value="${escUi(loc.mood || '')}" placeholder="조명 / 분위기 (예: 촛불, 푸른 차원 균열빛)" style="width:100%;margin-bottom:6px;" />
        <textarea class="loc-desc" rows="2" placeholder="장소·배경 묘사 (영문/한글, 빈 배경 세트 기준)" style="width:100%;">${escUi(loc.description || '')}</textarea>
      </div>`,
      )
      .join('');

    $$('#locationForgeGrid .forge-cut-card').forEach((card) => {
      const idx = Number(card.dataset.locIdx);
      const loc = p.locations[idx];
      card.querySelector('.loc-name').oninput = (e) => { loc.name = e.target.value; state.dirty = true; };
      card.querySelector('.loc-mood').oninput = (e) => { loc.mood = e.target.value; state.dirty = true; };
      card.querySelector('.loc-desc').oninput = (e) => { loc.description = e.target.value; state.dirty = true; };
      const locUp = card.querySelector('.loc-upload-inp');
      if (locUp) {
        locUp.onchange = async (e) => {
          const file = e.target.files?.[0];
          if (file) await uploadForgeAssetFile('location', loc.id, file);
        };
      }
      const delBtn = card.querySelector('.btn-del-loc');
      if (delBtn) {
        delBtn.onclick = () => {
          if (p.locations.length <= 1) return;
          pushGlobalUndo(`배경 삭제 (${loc.name || loc.id})`);
          const removedId = loc.id;
          const linkedSceneIds = (p.scenes || []).filter((s) => s.locationId === removedId).map((s) => s.id);
          p.locations.splice(idx, 1);
          const fallbackId = p.locations[0]?.id || 'none';
          (p.scenes || []).forEach((s) => { if (s.locationId === removedId) s.locationId = fallbackId; });
          moveToTrash('location', loc.name || loc.id, loc, { idx, sceneIds: linkedSceneIds }, loc.file || '');
          renderForgeRoom();
          renderStoryTab();
        };
      }
      card.querySelector('.btn-forge-loc').onclick = async () => {
        await requestImageCrew('location', loc.id);
      };
    });
  }

  const skillGrid = $('#skillForgeGrid');
  if (skillGrid) {
    skillGrid.innerHTML = (p.skills || []).length
      ? (p.skills || [])
          .map(
            (sk) => `
        <div class="forge-cut-card">
          <div class="card-row-head">
            <strong>✨ ${sk.name} <small class="hint-text">(${sk.category || '기술'})</small></strong>
            <div class="row-gap">
              <label class="btn btn-sm btn-ghost" style="cursor:pointer;margin:0;" title="PC에서 직접 기술/마법진 이미지 업로드">
                📤 이미지 교체
                <input type="file" class="skill-upload-inp" data-id="${sk.id}" accept="image/*" style="display:none;" />
              </label>
              <button class="btn btn-sm btn-accent btn-forge-skill" data-id="${sk.id}">이미지 담당 요청</button>
            </div>
          </div>
          <img class="asset-thumb" src="${imgUrl(sk.fxSheetFile)}" onerror="this.style.opacity=0.25" alt="${sk.name}" style="background:#0b0c12;" />
          <small class="hint-text" style="display:block;margin-top:4px;"><b>색감:</b> ${sk.colorPalette || '-'}</small>
          <small class="hint-text" style="display:block;"><b>강약 통일:</b> ${(sk.intensityRule || sk.motifDesc || '').slice(0, 72)}</small>
        </div>`,
          )
          .join('')
      : '<div class="hint-text">03 기술·무술·마법 도감에 기술을 추가하면 여기서 이펙트·마법진 참조 시트를 생성할 수 있습니다.</div>';

    $$('.btn-forge-skill').forEach((btn) => {
      btn.onclick = async () => {
        await requestImageCrew('skill', btn.dataset.id);
      };
    });
    $$('.skill-upload-inp').forEach((inp) => {
      inp.onchange = async (e) => {
        const file = e.target.files?.[0];
        if (file) await uploadForgeAssetFile('skill', inp.dataset.id, file);
      };
    });
  }

  const anatomyPresets = Object.entries(state.presets?.anatomyPresets || {
    neck: { label: '목·고개 각도 교정' },
    legs: { label: '다리·무릎 자세 교정' },
    hands: { label: '손·주먹·무기 교정' },
    pose: { label: '포즈 마네킹대로 재정렬' },
  });

  const grid = $('#forgeCutGrid');
  grid.innerHTML = (p.scenes || [])
    .map((sc, sIdx) => {
      const activeLocId = sc.locationId || p.locations?.[0]?.id || 'loc_1';
      const activeLoc = activeLocId === 'none' ? null : p.locations.find((l) => l.id === activeLocId) || p.locations[0];
      const activeCast = (sc.castIds?.length ? sc.castIds : [p.cast?.[0]?.id])
        .map((cid) => (p.cast || []).find((c) => c.id === cid))
        .filter(Boolean);
      const activeSkills = (p.skills || []).filter((sk) => (sc.skillIds || []).includes(sk.id));
      const isFixOpen = state.openFixCutId === sc.id;
      const activePreset = (state.selectedFixPresetMap || {})[sc.id] || '';
      const hist = sc.history || [];
      return `
    <div class="forge-cut-card" data-scene-idx="${sIdx}">
      <div class="card-row-head">
        <strong style="flex:1;min-width:0;">${escUi(sc.title)}</strong>
        <div class="row-gap">
          <button class="btn btn-sm btn-ghost btn-cut-to-frame" data-id="${escUi(sc.id)}" title="06 프레임·식자 편집실로 이동">💬 식자</button>
          <button class="btn btn-sm btn-ghost btn-toggle-prompt" data-id="${escUi(sc.id)}" title="전달될 영문 프롬프트·시트 미리보기">👁 프롬프트</button>
          <button class="btn btn-sm btn-ghost btn-toggle-fix" data-id="${escUi(sc.id)}" style="border-color:var(--accent);color:var(--accent);">🔧 수정·교정</button>
          <button class="btn btn-sm btn-accent btn-forge-cut" data-id="${escUi(sc.id)}">이미지 담당 요청</button>
        </div>
      </div>
      <img class="cut-art" src="${imgUrl(sc.imageFile)}" onerror="this.style.opacity=0.25" alt="${escUi(sc.title)}" title="클릭하면 크게 확대됩니다" />
      <select class="forge-cut-loc" style="width:100%;margin-top:8px;">
        ${p.locations.map((l) => `<option value="${escUi(l.id)}" ${activeLocId === l.id ? 'selected' : ''}>장소: ${escUi(l.name)}</option>`).join('')}
        <option value="none" ${activeLocId === 'none' ? 'selected' : ''}>배경 참조 없음 (효과/단색)</option>
      </select>
      <div class="ref-strip">
        ${activeCast.map((c) => `<img src="${imgUrl(c.sheetFile || p.assets?.characterSheet)}" onerror="this.style.opacity=0.2" title="배역: ${escUi(c.name)}" />`).join('')}
        ${activeLoc ? `<img src="${imgUrl(activeLoc.file)}" onerror="this.style.opacity=0.2" title="배경: ${escUi(activeLoc.name)}" />` : `<span class="badge">배경 없음</span>`}
        ${activeSkills.map((sk) => `<img src="${imgUrl(sk.fxSheetFile)}" onerror="this.style.opacity=0.2" title="기술/마법진: ${escUi(sk.name)}" />`).join('')}
        <img src="${imgUrl(sc.poseFile)}" onerror="this.style.opacity=0.2" title="포즈 마네킹" />
      </div>
      <small class="hint-text">${escUi(sc.shotType)} · ${escUi(sc.aspect)} · ${activeLoc ? escUi(activeLoc.name) : '배경 참조 없음'}${activeSkills.length ? ` · ✨${activeSkills.map((s) => escUi(s.name)).join(', ')}` : ''}</small>

      <div class="cut-prompt-drawer ${state.openPromptCutId === sc.id ? '' : 'hidden'}" style="margin-top:8px;padding:10px;background:#0b0d13;border:1px solid var(--border);border-radius:8px;display:${state.openPromptCutId === sc.id ? 'flex' : 'none'};flex-direction:column;gap:6px;">
        <div style="font-size:11px;font-weight:700;color:#93c5fd;">👁 프롬프트 & 의상 승계 미리보기 (직접 수정 가능)</div>
        <textarea class="forge-cut-prompt-inp" rows="3" style="font-size:11.5px;">${escUi(sc.promptAction || '')}</textarea>
        <div style="display:flex;gap:6px;align-items:center;">
          <input class="forge-cut-outfit-inp" value="${escUi(sc.outfitNote || '')}" placeholder="의상·상태 변화 (비우면 앞 컷 자동 승계: ${escUi(resolveSceneOutfit(p, sIdx) || '기본 의상')})" style="flex:1;font-size:11px;" />
          <select class="forge-cut-outfit-scope" style="width:110px;font-size:11px;">
            <option value="onward" ${(sc.outfitScope || 'onward') === 'onward' ? 'selected' : ''}>이후 계속 승계</option>
            <option value="panel" ${sc.outfitScope === 'panel' ? 'selected' : ''}>이 컷만 적용</option>
          </select>
        </div>
        <div style="font-size:11px;color:var(--muted);">감독 노트: ${escUi(sc.directorNote || '없음')}</div>
      </div>

      <div class="cut-fix-drawer ${isFixOpen ? '' : 'hidden'}" style="margin-top:8px;padding:10px;background:#0e1017;border:1px solid rgba(229,152,56,0.4);border-radius:8px;display:${isFixOpen ? 'flex' : 'none'};flex-direction:column;gap:8px;">
        <div style="font-size:11.5px;font-weight:700;color:var(--accent);">완성 원화 부분 수정 · 해부학/포즈 교정 (한글 입력 시 AI 감독이 영문 자동 변환)</div>
        <div class="chip-row">
          ${anatomyPresets.map(([key, pr]) => `<button type="button" class="chip-btn fix-preset-btn ${activePreset === key ? 'active' : ''}" data-preset="${escUi(key)}" style="font-size:11px;padding:3px 7px;">${escUi(pr.label)}</button>`).join('')}
        </div>
        <textarea class="fix-note-inp" rows="2" placeholder="예: 고개가 왼쪽으로 너무 돌아가 있음 → 정면에서 약간 우측만 보게 고치고 왼다리 무릎 방향도 교정">${escUi(sc._draftFixNote || '')}</textarea>
        <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;cursor:pointer;">
          <input type="checkbox" class="fix-keep-base" checked />
          <span>현재 완성본(배경·색감·표정) 유지하며 해당 부위만 수정 (해제 시 마네킹 기준 새로 그리기)</span>
        </label>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <button type="button" class="btn btn-sm btn-ghost btn-goto-pose" data-id="${sc.id}">📐 포즈</button>
          <button type="button" class="btn btn-sm btn-ghost btn-open-mask" data-id="${sc.id}" style="border-color:${sc.maskFile ? '#36b37e' : 'var(--border)'};">${sc.maskFile ? '🖌 마스크됨' : '🖌 부위 칠하기'}</button>
          <button type="button" class="btn btn-sm btn-accent btn-run-revise" data-id="${sc.id}" style="flex:1;">🎨 이미지 담당 수정 요청</button>
          <label class="btn btn-sm btn-ghost" style="cursor:pointer;margin:0;">
            📤 수정본 업로드
            <input type="file" class="fix-upload-inp" accept="image/*" style="display:none;" />
          </label>
        </div>
        ${hist.length ? `
          <div style="border-top:1px solid var(--border);padding-top:6px;">
            <div style="font-size:11px;color:var(--muted);margin-bottom:4px;">백업된 이전 버전 (${hist.length}개 · 비교/복원)</div>
            <div style="display:flex;gap:6px;overflow-x:auto;">
              ${hist.map((h) => `
                <div style="display:flex;flex-direction:column;align-items:center;gap:2px;min-width:62px;">
                  <img src="${imgUrl(h.file)}" style="width:52px;height:66px;object-fit:cover;border-radius:4px;border:1px solid var(--border);" title="${h.note || ''}" />
                  <div style="display:flex;gap:2px;">
                    <button type="button" class="btn btn-sm btn-ghost btn-compare-cut" data-hist="${h.file}" data-note="${escUi(h.note || '백업')}" style="font-size:10px;padding:2px 4px;">⚖</button>
                    <button type="button" class="btn btn-sm btn-ghost btn-revert-cut" data-hist="${h.file}" style="font-size:10px;padding:2px 4px;">↩</button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>` : ''}
      </div>
    </div>`;
    })
    .join('');

  $$('#forgeCutGrid .forge-cut-loc').forEach((sel) => {
    sel.onchange = (e) => {
      const idx = Number(sel.closest('.forge-cut-card').dataset.sceneIdx);
      p.scenes[idx].locationId = e.target.value;
      state.dirty = true;
      renderForgeRoom();
      renderStoryTab();
    };
  });

  $$('#forgeCutGrid .btn-toggle-fix').forEach((btn) => {
    btn.onclick = () => {
      state.openFixCutId = state.openFixCutId === btn.dataset.id ? null : btn.dataset.id;
      renderForgeRoom();
    };
  });
  $$('#forgeCutGrid .btn-toggle-prompt').forEach((btn) => {
    btn.onclick = () => {
      state.openPromptCutId = state.openPromptCutId === btn.dataset.id ? null : btn.dataset.id;
      renderForgeRoom();
    };
  });

  $$('#forgeCutGrid .forge-cut-card').forEach((card) => {
    const idx = Number(card.dataset.sceneIdx);
    const sc = p.scenes[idx];
    const promptInp = card.querySelector('.forge-cut-prompt-inp');
    if (promptInp) {
      promptInp.oninput = (e) => {
        sc.promptAction = e.target.value;
        markDirtyEdit();
      };
    }
    const outfitInp = card.querySelector('.forge-cut-outfit-inp');
    if (outfitInp) {
      outfitInp.oninput = (e) => {
        sc.outfitNote = e.target.value;
        markDirtyEdit();
      };
    }
    const outfitScope = card.querySelector('.forge-cut-outfit-scope');
    if (outfitScope) {
      outfitScope.onchange = (e) => {
        sc.outfitScope = e.target.value;
        markDirtyEdit();
      };
    }
    const maskBtn = card.querySelector('.btn-open-mask');
    if (maskBtn) {
      maskBtn.onclick = () => openMaskModal(sc);
    }
    card.querySelectorAll('.btn-compare-cut').forEach((cb) => {
      cb.onclick = () => openCompareModal(sc, cb.dataset.hist, cb.dataset.note);
    });
    const noteEl = card.querySelector('.fix-note-inp');
    if (noteEl) noteEl.oninput = (e) => { sc._draftFixNote = e.target.value; };
    card.querySelectorAll('.fix-preset-btn').forEach((pb) => {
      pb.onclick = () => {
        state.selectedFixPresetMap ||= {};
        const next = state.selectedFixPresetMap[sc.id] === pb.dataset.preset ? '' : pb.dataset.preset;
        state.selectedFixPresetMap[sc.id] = next;
        card.querySelectorAll('.fix-preset-btn').forEach((x) => x.classList.toggle('active', x.dataset.preset === next));
      };
    });
    const toFrameBtn = card.querySelector('.btn-cut-to-frame');
    if (toFrameBtn) {
      toFrameBtn.onclick = () => {
        state.frameSceneId = sc.id;
        $('#frameSceneSelect').value = sc.id;
        switchTab('frame');
      };
    }
    const poseBtn = card.querySelector('.btn-goto-pose');
    if (poseBtn) {
      poseBtn.onclick = () => {
        state.poseSceneId = sc.id;
        $('#poseSceneSelect').value = sc.id;
        loadPoseDraftForScene(sc.id);
        switchTab('pose');
      };
    }
    const revBtn = card.querySelector('.btn-run-revise');
    if (revBtn) {
      revBtn.onclick = async () => {
        const fixNote = (card.querySelector('.fix-note-inp')?.value || '').trim();
        const presetKey = (state.selectedFixPresetMap || {})[sc.id] || '';
        const keepBaseArt = card.querySelector('.fix-keep-base')?.checked !== false;
        if (!fixNote && !presetKey) return showToast('교정 프리셋을 선택하거나 수정할 부위(예: 목·다리·손)를 적어주세요.', 'error');
        await requestImageCrew('revise', sc.id, { fixNote, presetKey, keepBaseArt });
      };
    }
    const upInp = card.querySelector('.fix-upload-inp');
    if (upInp) {
      upInp.onchange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const dataUrl = await new Promise((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = reject;
          r.readAsDataURL(file);
        });
        await saveProject(true);
        const res = await api(`/api/projects/${p.id}/forge/cut/upload`, {
          method: 'POST',
          body: JSON.stringify({ sceneId: sc.id, dataUrl, note: `수동 업로드 (${file.name})` }),
        });
        state.project = res.project;
        state.cacheBust = Date.now();
        renderForgeRoom();
        $('#forgeLog').textContent = `[${sc.id}] 직접 수정 이미지(${file.name}) 반영 완료 (이전 버전 백업됨)`;
      };
    }
    card.querySelectorAll('.btn-revert-cut').forEach((rb) => {
      rb.onclick = async () => {
        const res = await api(`/api/projects/${p.id}/forge/cut/revert`, {
          method: 'POST',
          body: JSON.stringify({ sceneId: sc.id, historyFile: rb.dataset.hist }),
        });
        state.project = res.project;
        state.cacheBust = Date.now();
        renderForgeRoom();
        $('#forgeLog').textContent = `[${sc.id}] 이전 백업 버전으로 복원 완료!`;
      };
    });
  });

  $$('.btn-forge-cut').forEach((btn) => {
    btn.onclick = async () => {
      await requestImageCrew('cut', btn.dataset.id);
    };
  });
  renderAllTrashBoxes();
}

function setupForgeRoom() {
  const btnAddLoc = $('#btnAddLocation');
  if (btnAddLoc) {
    btnAddLoc.onclick = () => {
      const p = state.project;
      if (!p) return;
      pushGlobalUndo('새 배경 추가');
      p.locations ||= [];
      const n = p.locations.length + 1;
      const slug = `loc_${n}_${Date.now().toString(36).slice(-3)}`;
      p.locations.push({
        id: slug,
        name: `장소 ${n} (워프·이동 구역)`,
        description: '',
        mood: '',
        file: `assets/locations/${slug}.png`,
      });
      markDirtyEdit();
      renderForgeRoom();
      renderStoryTab();
    };
  }
}

// ---------- TAB 4: NON-RECTANGULAR FRAME & LETTERING EDITOR ----------
function getFrameStyles() {
  return state.presets?.frameStyles?.length ? state.presets.frameStyles : BUILTIN_FRAME_STYLES;
}
function getBubbleStyles() {
  return state.presets?.bubbleStyles?.length ? state.presets.bubbleStyles : BUILTIN_BUBBLE_STYLES;
}

function buildStyleOptionsHtml(styles, selectedId) {
  const builtins = styles.filter((s) => !s.isCustom);
  const customs = styles.filter((s) => s.isCustom);
  let html = `<optgroup label="기본 프리셋">${builtins
    .map((s) => `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${s.name}</option>`)
    .join('')}</optgroup>`;
  if (customs.length) {
    html += `<optgroup label="AI 추가 스타일">${customs
      .map((s) => `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>✨ ${s.name}</option>`)
      .join('')}</optgroup>`;
  }
  return html;
}

function renderCustomStyleChips() {
  const frameCustoms = getFrameStyles().filter((s) => s.isCustom);
  const frameBox = $('#customFrameChips');
  if (frameBox) {
    frameBox.innerHTML = frameCustoms
      .map(
        (f) =>
          `<span class="chip-btn" style="display:inline-flex;align-items:center;gap:5px;padding:3px 7px;font-size:11px;">` +
          `<span class="use-custom-frame" data-id="${f.id}" style="cursor:pointer;">✨ ${f.name}</span>` +
          `<span class="del-custom-style" data-kind="frame" data-id="${f.id}" style="cursor:pointer;color:#e06c75;font-weight:900;">×</span></span>`,
      )
      .join('');
    $$('.use-custom-frame').forEach((el) => {
      el.onclick = () => {
        const sc = currentFrameScene();
        if (!sc) return;
        sc.frame.type = el.dataset.id;
        state.dirty = true;
        renderFrameEditor();
      };
    });
  }

  const bubCustoms = getBubbleStyles().filter((s) => s.isCustom);
  const bubBox = $('#customBubbleChips');
  if (bubBox) {
    bubBox.innerHTML = bubCustoms
      .map(
        (b) =>
          `<span class="chip-btn" style="display:inline-flex;align-items:center;gap:5px;padding:3px 7px;font-size:11px;">` +
          `<span class="use-custom-bubble" data-id="${b.id}" style="cursor:pointer;">+ ${b.name}</span>` +
          `<span class="del-custom-style" data-kind="bubble" data-id="${b.id}" style="cursor:pointer;color:#e06c75;font-weight:900;">×</span></span>`,
      )
      .join('');
    $$('.use-custom-bubble').forEach((el) => {
      el.onclick = () => {
        const sc = currentFrameScene();
        if (!sc) return;
        const spec = getBubbleStyles().find((x) => x.id === el.dataset.id);
        sc.overlays.push({
          id: `ov_${Date.now()}`,
          kind: el.dataset.id,
          text: spec?.name || '새 대사',
          x: 70,
          y: 130,
          tail: spec?.tailMode === 'none' ? 'none' : 'right',
          fontSize: 21,
          rotate: 0,
        });
        state.dirty = true;
        renderFrameEditor();
      };
    });
  }

  $$('.del-custom-style').forEach((btn) => {
    btn.onclick = async () => {
      const res = await api(`/api/styles/${btn.dataset.kind}/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
      state.presets.bubbleStyles = res.bubbleStyles;
      state.presets.frameStyles = res.frameStyles;
      renderFrameEditor();
    };
  });
}

function currentFrameScene() {
  return state.project.scenes.find((s) => s.id === state.frameSceneId) || state.project.scenes[0];
}

function renderFrameEditor() {
  const sc = currentFrameScene();
  if (!sc) return;
  const f = (sc.frame ||= { type: 'framed', height: 900, slantDeg: 0, cropY: 50, zoom: 100 });
  const g = (sc.gutter ||= { height: 280, theme: 'white-breath', stepTexts: [], sfx: '' });

  const frameStyles = getFrameStyles();
  const bubbleStyles = getBubbleStyles();

  const selFrame = $('#selFrameType');
  selFrame.innerHTML = buildStyleOptionsHtml(frameStyles, f.type || 'framed');
  selFrame.value = frameStyles.some((x) => x.id === f.type) ? f.type : 'framed';

  const selNewBub = $('#selNewBubbleKind');
  if (selNewBub) {
    const prevNew = selNewBub.value || 'bubble';
    selNewBub.innerHTML = buildStyleOptionsHtml(bubbleStyles, prevNew);
    selNewBub.value = bubbleStyles.some((x) => x.id === prevNew) ? prevNew : 'bubble';
  }
  renderCustomStyleChips();

  $('#rngFrameH').value = f.height ?? 900;
  $('#lblFrameH').textContent = f.height ?? 900;
  $('#rngSlant').value = f.slantDeg ?? 0;
  $('#lblSlant').textContent = f.slantDeg ?? 0;
  $('#rngCropY').value = f.cropY ?? 50;
  $('#lblCropY').textContent = f.cropY ?? 50;
  $('#rngZoom').value = f.zoom ?? 100;
  $('#lblZoom').textContent = f.zoom ?? 100;

  $('#rngGutterH').value = g.height ?? 280;
  $('#lblGutterH').textContent = g.height ?? 280;
  $('#selGutterTheme').value = g.theme || 'white-breath';
  $('#inpGutterSfx').value = g.sfx || '';

  g.stepTexts ||= [];
  const gtList = $('#gutterStepList');
  if (gtList) {
    gtList.innerHTML = g.stepTexts.length
      ? g.stepTexts
          .map(
            (st, gi) => `
      <div class="ov-card" data-gt-idx="${gi}" style="padding:7px 8px;">
        <div class="ov-row" style="margin-bottom:5px;">
          <select class="gt-align">
            <option value="left" ${st.align === 'left' ? 'selected' : ''}>왼쪽 정렬</option>
            <option value="center" ${st.align === 'center' ? 'selected' : ''}>가운데 정렬</option>
            <option value="right" ${st.align === 'right' ? 'selected' : ''}>오른쪽 정렬</option>
          </select>
          <select class="gt-dark">
            <option value="0" ${!st.dark ? 'selected' : ''}>밝은 말박스</option>
            <option value="1" ${st.dark ? 'selected' : ''}>어두운 말박스</option>
          </select>
          <button type="button" class="btn btn-sm btn-danger gt-del">삭제</button>
        </div>
        <textarea class="gt-text" rows="2" placeholder="컷과 컷 사이 여백에 들어갈 독백·대사">${escUi(st.text || '')}</textarea>
      </div>`,
          )
          .join('')
      : '<div class="hint-text" style="font-size:11px;">컷과 컷 사이 여백에 넣을 계단식 대사가 없습니다. 위 [+ 사이 대사]를 눌러 추가하거나, 말풍선을 프레임 아래 여백으로 드래그하세요.</div>';

    $$('#gutterStepList .ov-card').forEach((card) => {
      const gi = Number(card.dataset.gtIdx);
      const st = g.stepTexts[gi];
      card.querySelector('.gt-align').onchange = (e) => { st.align = e.target.value; markDirtyEdit(); renderInteractiveStage(); };
      card.querySelector('.gt-dark').onchange = (e) => { st.dark = e.target.value === '1'; markDirtyEdit(); renderInteractiveStage(); };
      card.querySelector('.gt-text').oninput = (e) => { st.text = e.target.value; markDirtyEdit(); renderInteractiveStage(); };
      card.querySelector('.gt-del').onclick = () => {
        pushGlobalUndo(`컷 사이 대사 삭제`);
        g.stepTexts.splice(gi, 1);
        markDirtyEdit();
        renderFrameEditor();
      };
    });
  }

  const ovList = $('#overlayList');
  ovList.innerHTML = (sc.overlays || [])
    .map(
      (ov, idx) => `
    <div class="ov-card ${state.selectedOvIdx === idx ? 'selected' : ''}" data-ov-idx="${idx}">
      <div class="ov-row">
        <select class="ov-kind">${buildStyleOptionsHtml(bubbleStyles, ov.kind || 'bubble')}</select>
        <select class="ov-tail">
          <option value="right" ${ov.tail === 'right' ? 'selected' : ''}>꼬리 오른쪽</option>
          <option value="left" ${ov.tail === 'left' ? 'selected' : ''}>꼬리 왼쪽</option>
          <option value="top-right" ${ov.tail === 'top-right' ? 'selected' : ''}>꼬리 위-우</option>
          <option value="bottom-right" ${ov.tail === 'bottom-right' ? 'selected' : ''}>꼬리 아래-우</option>
          <option value="bottom-left" ${ov.tail === 'bottom-left' ? 'selected' : ''}>꼬리 아래-좌</option>
          <option value="none" ${ov.tail === 'none' ? 'selected' : ''}>꼬리 없음</option>
        </select>
        <button class="btn btn-sm btn-danger ov-del">삭제</button>
      </div>
      <textarea class="ov-text" rows="2">${escUi(ov.text || '')}</textarea>
      <div class="ov-row">
        <label class="field" style="margin:0"><span>글자크기</span><input class="ov-fs" type="number" min="12" max="88" value="${ov.fontSize ?? 20}" /></label>
        <label class="field" style="margin:0"><span>기울기(°)</span><input class="ov-rot" type="number" min="-45" max="45" value="${ov.rotate ?? 0}" /></label>
        <label class="field" style="margin:0"><span>가로W</span><input class="ov-w" type="number" min="70" max="760" placeholder="자동" value="${ov.boxWidth ? Math.round(ov.boxWidth) : ''}" /></label>
        <label class="field" style="margin:0"><span>세로H</span><input class="ov-h" type="number" min="44" max="680" placeholder="자동" value="${ov.boxHeight ? Math.round(ov.boxHeight) : ''}" /></label>
        <button type="button" class="btn btn-sm btn-ghost ov-size-reset" style="align-self:end;" title="자동 크기로 복원">자동</button>
        <div class="ov-coords" style="font-size:11px;color:var(--muted);align-self:end;">X:${Math.round(ov.x || 0)} Y:${Math.round(ov.y || 0)}</div>
      </div>
    </div>`,
    )
    .join('');

  $$('#overlayList .ov-card').forEach((card) => {
    const idx = Number(card.dataset.ovIdx);
    const ov = sc.overlays[idx];
    card.onmouseenter = () => {
      if (state.selectedOvIdx !== idx) {
        state.selectedOvIdx = idx;
        $$('#overlayList .ov-card').forEach((c) => c.classList.toggle('selected', Number(c.dataset.ovIdx) === idx));
        $$('#stagePreviewViewport .drag-ov').forEach((el) => el.classList.toggle('selected', Number(el.dataset.ovIdx) === idx));
      }
    };
    card.querySelector('.ov-kind').onchange = (e) => { ov.kind = e.target.value; markDirtyEdit(); renderInteractiveStage(); };
    card.querySelector('.ov-tail').onchange = (e) => { ov.tail = e.target.value; markDirtyEdit(); renderInteractiveStage(); };
    card.querySelector('.ov-text').oninput = (e) => { ov.text = e.target.value; markDirtyEdit(); renderInteractiveStage(); };
    card.querySelector('.ov-fs').oninput = (e) => { ov.fontSize = Number(e.target.value); markDirtyEdit(); renderInteractiveStage(); };
    card.querySelector('.ov-rot').oninput = (e) => { ov.rotate = Number(e.target.value); markDirtyEdit(); renderInteractiveStage(); };
    card.querySelector('.ov-w').oninput = (e) => { const v = Number(e.target.value); ov.boxWidth = v >= 68 ? v : null; markDirtyEdit(); renderInteractiveStage(); };
    card.querySelector('.ov-h').oninput = (e) => { const v = Number(e.target.value); ov.boxHeight = v >= 44 ? v : null; markDirtyEdit(); renderInteractiveStage(); };
    card.querySelector('.ov-size-reset').onclick = () => {
      pushGlobalUndo('말풍선 크기 초기화');
      delete ov.boxWidth;
      delete ov.boxHeight;
      markDirtyEdit();
      renderFrameEditor();
    };
    card.querySelector('.ov-del').onclick = () => {
      pushGlobalUndo(`말풍선 삭제 (${(ov.text || '').slice(0, 12) || ov.kind})`);
      sc.overlays.splice(idx, 1);
      moveToTrash('overlay', ov.text || `${ov.kind} 말풍선`, ov, { sceneId: sc.id, idx });
      renderFrameEditor();
    };
  });
  renderAllTrashBoxes();

  renderInteractiveStage();
}

function renderInteractiveStage() {
  const sc = currentFrameScene();
  if (!sc) return;
  const f = sc.frame;
  const scale = 0.7; // 560px preview represents 800px
  const frameStyles = getFrameStyles();
  const bubbleStyles = getBubbleStyles();
  const layout = computeFrameLayout(f, frameStyles, scale);
  const innerBg = layout.hasFade || layout.clipCss ? 'transparent' : '#111319';

  const ovsHtml = (sc.overlays || [])
    .map((ov, idx) => renderOverlayMarkup(ov, bubbleStyles, { scale, interactiveIdx: idx }))
    .join('');

  const g = sc.gutter || { height: 280, theme: 'white-breath', stepTexts: [], sfx: '' };
  const gH = Math.max(56, Math.round((Number(g.height ?? 280)) * scale));
  const gBg =
    g.theme === 'crescendo-dark'
      ? 'linear-gradient(180deg, #ffffff 0%, #dcdde2 22%, #2b2930 56%, #07070a 84%, #07070a 100%)'
      : g.theme === 'portal-rift'
        ? 'linear-gradient(180deg, #07070a 0%, #0b0a10 42%, #19121a 78%, #0c0c12 100%)'
        : g.theme === 'end-fade'
          ? 'linear-gradient(180deg, #07070a 0%, #262730 52%, #ffffff 100%)'
          : '#ffffff';
  const gStepsHtml = (g.stepTexts || [])
    .map((st, idx) => {
      const top = Math.round(((idx + 0.35) / Math.max(1, g.stepTexts.length)) * Math.max(24, gH - 42));
      const pos =
        st.align === 'right'
          ? 'right: 34px;'
          : st.align === 'center'
            ? 'left: 50%; transform: translateX(-50%); white-space: nowrap;'
            : 'left: 34px;';
      const bgStyle = st.dark
        ? 'background:rgba(13,14,20,0.92); color:#f5f2ea; border:1px solid rgba(255,255,255,0.2);'
        : 'background:rgba(255,255,255,0.94); color:#121318; border:1.5px solid #161820;';
      return `<div style="position:absolute; ${pos} top:${top}px; ${bgStyle} padding:5px 10px; border-radius:6px; font-size:12px; font-weight:700; line-height:1.35; box-shadow:0 2px 6px rgba(0,0,0,0.16); max-width:78%;">${escUi(st.text || '')}</div>`;
    })
    .join('');
  const gSfxHtml = g.sfx
    ? `<div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:22px; font-weight:900; color:${g.theme === 'white-breath' ? '#1e293b' : '#f5cb6e'}; text-shadow:0 2px 4px rgba(0,0,0,0.65); pointer-events:none;">${escUi(g.sfx)}</div>`
    : '';

  $('#stagePreviewViewport').innerHTML = `
    <div class="interactive-cut-host" style="padding:10px ${layout.padSide}px 0; background:#ffffff; position:relative; z-index:2; overflow:visible;">
      <div style="position:relative; width:${layout.boxWidth}px; height:${layout.height}px; overflow:visible;">
        <div style="width:100%; height:100%; overflow:hidden; position:relative; background:${innerBg}; ${layout.borderCss} ${layout.clipCss} ${layout.vMaskCss}">
          <div style="width:100%; height:100%; ${layout.hMaskCss}">
            <img src="${imgUrl(sc.imageFile)}" onerror="this.style.opacity=0.2" style="width:100%; height:100%; object-fit:cover; object-position:50% ${f.cropY ?? 50}%; transform:scale(${(f.zoom ?? 100) / 100}); transform-origin:50% ${f.cropY ?? 50}%; pointer-events:none;" />
          </div>
          ${layout.borderSvgOverlay}
        </div>
        ${ovsHtml}
      </div>
    </div>
    <div style="position:relative; z-index:1; width:560px; height:${gH}px; background:${gBg}; border-top:1px dashed rgba(148,163,184,0.45); overflow:visible;">
      <span style="position:absolute; left:8px; top:4px; font-size:10px; color:rgba(148,163,184,0.85); pointer-events:none;">▼ 컷 사이 연결 여백(브릿지 ${g.height ?? 280}px)</span>
      ${gSfxHtml}
      ${gStepsHtml}
    </div>`;

  $$('#stagePreviewViewport .drag-ov').forEach((el) => {
    const idx = Number(el.dataset.ovIdx);
    if (state.selectedOvIdx === idx) el.classList.add('selected');
    el.onmousedown = (e) => {
      e.preventDefault();
      const ov = sc.overlays[idx];
      state.selectedOvIdx = idx;
      $$('#overlayList .ov-card').forEach((c) => c.classList.toggle('selected', Number(c.dataset.ovIdx) === idx));
      $$('#stagePreviewViewport .drag-ov').forEach((d) => d.classList.toggle('selected', Number(d.dataset.ovIdx) === idx));
      const resizeDir = e.target?.dataset?.resize;
      if (resizeDir) {
        pushGlobalUndo(`말풍선 크기 조절 (${(ov.text || '').slice(0, 10) || ov.kind})`);
        const origW = Number(ov.boxWidth) > 0 ? Number(ov.boxWidth) : Math.max(80, Math.round(el.offsetWidth / 0.7));
        const origH = Number(ov.boxHeight) > 0 ? Number(ov.boxHeight) : Math.max(48, Math.round(el.offsetHeight / 0.7));
        state.resizingOv = {
          idx,
          dir: resizeDir,
          startX: e.clientX,
          startY: e.clientY,
          origW,
          origH,
          origFs: Number(ov.fontSize ?? 20),
        };
        return;
      }
      pushGlobalUndo(`말풍선 이동 (${(ov.text || '').slice(0, 10) || ov.kind})`);
      state.draggingOv = { idx, el, startX: e.clientX, startY: e.clientY, origX: Number(ov.x || 0), origY: Number(ov.y || 0) };
    };
  });
}

function setupFrameEditor() {
  const stepFrameScene = (delta) => {
    const scenes = state.project?.scenes || [];
    if (!scenes.length) return;
    const curIdx = Math.max(0, scenes.findIndex((s) => s.id === state.frameSceneId));
    const nextId = scenes[(curIdx + delta + scenes.length) % scenes.length].id;
    state.frameSceneId = nextId;
    $('#frameSceneSelect').value = nextId;
    state.selectedOvIdx = null;
    renderFrameEditor();
  };
  if ($('#btnFramePrevCut')) $('#btnFramePrevCut').onclick = () => stepFrameScene(-1);
  if ($('#btnFrameNextCut')) $('#btnFrameNextCut').onclick = () => stepFrameScene(1);
  $('#frameSceneSelect').onchange = (e) => { state.frameSceneId = e.target.value; state.selectedOvIdx = null; renderFrameEditor(); };
  $('#selFrameType').onchange = (e) => {
    const sc = currentFrameScene();
    const spec = getFrameStyles().find((x) => x.id === e.target.value);
    sc.frame.type = e.target.value;
    if (e.target.value === 'slit' && sc.frame.height > 460) sc.frame.height = 380;
    else if (spec?.isCustom && spec.defaultHeight) sc.frame.height = spec.defaultHeight;
    if (spec?.defaultSlantDeg != null && (e.target.value === 'diagonal' || e.target.value.startsWith('bottom-drop'))) {
      sc.frame.slantDeg = spec.defaultSlantDeg;
    }
    state.dirty = true;
    renderFrameEditor();
  };
  $('#rngFrameH').oninput = (e) => { currentFrameScene().frame.height = Number(e.target.value); $('#lblFrameH').textContent = e.target.value; renderInteractiveStage(); };
  $('#rngSlant').oninput = (e) => { currentFrameScene().frame.slantDeg = Number(e.target.value); $('#lblSlant').textContent = e.target.value; renderInteractiveStage(); };
  $('#rngCropY').oninput = (e) => { currentFrameScene().frame.cropY = Number(e.target.value); $('#lblCropY').textContent = e.target.value; renderInteractiveStage(); };
  $('#rngZoom').oninput = (e) => { currentFrameScene().frame.zoom = Number(e.target.value); $('#lblZoom').textContent = e.target.value; renderInteractiveStage(); };
  $('#rngGutterH').oninput = (e) => { currentFrameScene().gutter.height = Number(e.target.value); $('#lblGutterH').textContent = e.target.value; markDirtyEdit(); renderInteractiveStage(); };
  $('#selGutterTheme').onchange = (e) => { currentFrameScene().gutter.theme = e.target.value; markDirtyEdit(); renderInteractiveStage(); };
  $('#inpGutterSfx').oninput = (e) => { currentFrameScene().gutter.sfx = e.target.value; markDirtyEdit(); renderInteractiveStage(); };
  if ($('#btnAddGutterStep')) {
    $('#btnAddGutterStep').onclick = () => {
      const sc = currentFrameScene();
      if (!sc) return;
      pushGlobalUndo('컷 사이 대사 추가');
      sc.gutter ||= { height: 280, theme: 'white-breath', stepTexts: [], sfx: '' };
      sc.gutter.stepTexts ||= [];
      sc.gutter.stepTexts.push({
        text: '새 컷 사이 독백/대사를 입력하세요.',
        align: sc.gutter.stepTexts.length % 2 === 0 ? 'left' : 'right',
        dark: sc.gutter.theme !== 'white-breath',
      });
      markDirtyEdit();
      renderFrameEditor();
    };
  }

  const BUBBLE_SAMPLE_TEXT = {
    thought: '어디서 본 듯한 기운인데...',
    'monologue-mist': '결국 이곳까지\n오게 되었군.',
    'monologue-dark': '돌이킬 수 없다.',
    shout: '거기 서라!!',
    burst: '네놈이\n무엄하게!!',
    aura: '죽고 싶지 않으면\n물러서라.',
    tremble: '이, 이건 대체\n무슨 기운이야...!',
    whisper: '...조용히 해.',
    narration: '그 순간, 차원의 경계가 갈라졌다.',
    'narration-ornate': '제1장 · 아홉 해의 면벽',
    sfx: '쿠구구궁!!',
  };
  $('#btnAddOverlay').onclick = () => {
    const sc = currentFrameScene();
    const kind = $('#selNewBubbleKind')?.value || 'bubble';
    const spec = getBubbleStyles().find((x) => x.id === kind);
    sc.overlays.push({
      id: `ov_${Date.now()}`,
      kind,
      text: BUBBLE_SAMPLE_TEXT[kind] || '네놈들이 세운 율법은\n오늘 깨진다.',
      x: 60,
      y: 120,
      tail: spec?.tailMode === 'none' ? 'none' : 'right',
      fontSize: kind === 'sfx' ? 38 : kind === 'whisper' ? 17 : kind === 'shout' || kind === 'burst' ? 23 : 20,
      rotate: 0,
    });
    state.dirty = true;
    renderFrameEditor();
  };

  $('#btnAiFrame').onclick = async () => {
    const prompt = $('#inpAiFramePrompt').value.trim();
    if (!prompt) return alert('AI에게 만들게 할 프레임 형태를 설명해 주세요.');
    const btn = $('#btnAiFrame');
    btn.disabled = true;
    btn.textContent = '생성 중...';
    try {
      const res = await api('/api/styles/ai-frame', {
        method: 'POST',
        body: JSON.stringify({ projectId: state.project?.id, prompt }),
      });
      state.presets.frameStyles = res.frameStyles;
      state.presets.bubbleStyles = res.bubbleStyles;
      const sc = currentFrameScene();
      if (sc && res.style?.id) {
        sc.frame.type = res.style.id;
        if (res.style.defaultHeight) sc.frame.height = res.style.defaultHeight;
      }
      $('#inpAiFramePrompt').value = '';
      state.dirty = true;
      renderFrameEditor();
      setStatus(`AI 프레임 추가 완료: ${res.style.name}`);
    } catch (err) {
      alert('AI 프레임 생성 오류: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'AI 추가';
    }
  };

  $('#btnAiBubble').onclick = async () => {
    const prompt = $('#inpAiBubblePrompt').value.trim();
    if (!prompt) return alert('AI에게 만들게 할 말풍선 스타일을 설명해 주세요.');
    const btn = $('#btnAiBubble');
    btn.disabled = true;
    btn.textContent = '생성 중...';
    try {
      const res = await api('/api/styles/ai-bubble', {
        method: 'POST',
        body: JSON.stringify({ projectId: state.project?.id, prompt }),
      });
      state.presets.bubbleStyles = res.bubbleStyles;
      state.presets.frameStyles = res.frameStyles;
      const sc = currentFrameScene();
      if (sc && res.style?.id) {
        sc.overlays.push({
          id: `ov_${Date.now()}`,
          kind: res.style.id,
          text: res.style.name,
          x: 75,
          y: 130,
          tail: res.style.tailMode === 'none' ? 'none' : 'right',
          fontSize: 21,
          rotate: 0,
        });
      }
      $('#inpAiBubblePrompt').value = '';
      state.dirty = true;
      renderFrameEditor();
      setStatus(`AI 말풍선 추가 완료: ${res.style.name}`);
    } catch (err) {
      alert('AI 말풍선 생성 오류: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'AI 추가';
    }
  };

  window.addEventListener('mousemove', (e) => {
    if (state.resizingOv) {
      const sc = currentFrameScene();
      const ov = sc?.overlays?.[state.resizingOv.idx];
      if (!ov) return;
      const dx = (e.clientX - state.resizingOv.startX) / 0.7;
      const dy = (e.clientY - state.resizingOv.startY) / 0.7;
      const { dir, origW, origH, origFs } = state.resizingOv;
      if (dir === 'e') {
        ov.boxWidth = Math.max(70, Math.min(760, Math.round(origW + dx)));
      } else if (dir === 's') {
        ov.boxHeight = Math.max(44, Math.min(680, Math.round(origH + dy)));
      } else if (dir === 'se') {
        const factor = Math.max(0.45, Math.min(3.0, (origW + dx) / Math.max(70, origW)));
        ov.boxWidth = Math.max(70, Math.min(760, Math.round(origW * factor)));
        ov.boxHeight = Math.max(44, Math.min(680, Math.round(origH * factor)));
        ov.fontSize = Math.max(12, Math.min(88, Math.round(origFs * factor)));
      }
      renderInteractiveStage();
      return;
    }
    if (!state.draggingOv) return;
    const sc = currentFrameScene();
    const ov = sc.overlays[state.draggingOv.idx];
    if (!ov) return;
    ov.x = Math.round(state.draggingOv.origX + (e.clientX - state.draggingOv.startX) / 0.7);
    ov.y = Math.round(state.draggingOv.origY + (e.clientY - state.draggingOv.startY) / 0.7);
    if (state.draggingOv.el) {
      state.draggingOv.el.style.left = `${Math.round(ov.x * 0.7)}px`;
      state.draggingOv.el.style.top = `${Math.round(ov.y * 0.7)}px`;
    }
    const coordEl = $(`#overlayList .ov-card[data-ov-idx="${state.draggingOv.idx}"] .ov-coords`);
    if (coordEl) coordEl.textContent = `X:${ov.x} Y:${ov.y}`;
  });
  window.addEventListener('mouseup', () => {
    if (state.resizingOv) {
      state.resizingOv = null;
      markDirtyEdit();
      renderFrameEditor();
    }
    if (state.draggingOv) {
      const scDrag = currentFrameScene();
      const ovDrag = scDrag?.overlays?.[state.draggingOv.idx];
      if (ovDrag) {
        const frameH = Math.max(200, Number(scDrag.frame?.height || 1000));
        ovDrag.xNorm = Number(((ovDrag.x || 0) / 800).toFixed(4));
        ovDrag.yNorm = Number(((ovDrag.y || 0) / frameH).toFixed(4));
      }
      state.draggingOv = null;
      markDirtyEdit();
      renderFrameEditor();
    }
  });
}

// ---------- TAB 5: SCROLL PREVIEW & EXPORT ----------
function refreshScrollIframe() {
  if (!state.project) return;
  const f = $('#webtoonIframe');
  if (f) f.src = `/api/projects/${state.project.id}/preview.html?t=${Date.now()}`;
}

function setupExportTab() {
  $('#btnRefreshScroll').onclick = async () => {
    await saveProject(true);
    refreshScrollIframe();
    showToast('세로 스크롤 미리보기를 최신 상태로 새로고침했습니다.', 'success');
  };
  $('#btnRunExport').onclick = async () => {
    await saveProject(true);
    const box = $('#exportResultBox');
    box.innerHTML = '로컬 렌더 + FFmpeg로 800px 웹툰 내보내는 중 (약 5~10초)...';
    const maxSliceHeight = Number($('#inpMaxSliceH').value || 1200);
    const { export: ex } = await api(`/api/projects/${state.project.id}/export`, {
      method: 'POST',
      body: JSON.stringify({ maxSliceHeight }),
    });
    const pId = state.project.id;
    box.innerHTML = `
      <div><b>내보내기 완료!</b> (${ex.width}×${ex.height}px)</div>
      <div>• 웹툰 통이미지: <a href="/projects/${pId}/${ex.fullPng}" target="_blank" style="color:var(--accent)">${ex.fullPng}</a></div>
      <div>• 도전만화/캔버스 분할: <b>${ex.slices.length}장</b> (${ex.slices[0]?.width}×${ex.slices[0]?.height} 이하)</div>
      ${ex.teaserFile ? `<div>• SNS 4:5 티저: <a href="/projects/${pId}/${ex.teaserFile}" target="_blank" style="color:var(--accent)">${ex.teaserFile}</a></div>` : ''}
      ${ex.novelTxt ? `<div>• 웹소설 원고 전체: <a href="/projects/${pId}/${ex.novelTxt}" target="_blank" style="color:var(--accent)">${ex.novelTxt} (TXT 다운로드/열기)</a></div>` : ''}
      <div class="slice-grid">
        ${ex.slices.map((s) => `<img src="/projects/${pId}/${s.file}?t=${Date.now()}" title="${s.file}" />`).join('')}
      </div>
    `;
  };
}

// ---------- INIT & PROJECT SWITCHING ----------
function syncSceneDropdowns() {
  const scenes = state.project?.scenes || [];
  const opts = scenes.map((s) => `<option value="${escUi(s.id)}">${escUi(s.title)}</option>`).join('');
  $('#poseSceneSelect').innerHTML = opts;
  $('#frameSceneSelect').innerHTML = opts;
  if (!scenes.some((s) => s.id === state.poseSceneId)) state.poseSceneId = scenes[0]?.id || '';
  if (!scenes.some((s) => s.id === state.frameSceneId)) state.frameSceneId = scenes[0]?.id || '';
  $('#poseSceneSelect').value = state.poseSceneId;
  $('#frameSceneSelect').value = state.frameSceneId;
}

async function loadProject(id) {
  setStatus('불러오는 중...');
  const [{ project }, mt] = await Promise.all([
    api(`/api/projects/${id}`),
    api(`/api/projects/${id}/mtime`).catch(() => ({ mtimeMs: 0 })),
  ]);
  state.project = project;
  state.project.trash ||= [];
  state.globalUndoStack = [];
  state.globalRedoStack = [];
  state.lastMtimeMs = mt.mtimeMs || 0;
  state.dirty = false;
  state.cacheBust = Date.now();
  history.replaceState(null, '', `?project=${encodeURIComponent(project.id)}`);
  refreshAllViews();
  setStatus('준비됨');
}

async function boot() {
  $$('.nav-tab').forEach((b) => (b.onclick = () => switchTab(b.dataset.tab)));
  const [health, presets, projList, ideaRes] = await Promise.all([
    api('/api/health'),
    api('/api/presets'),
    api('/api/projects'),
    api('/api/ideas'),
  ]);
  state.presets = presets;
  state.ideas = ideaRes.ideas || [];
  state.projects = projList.projects;
  $('#healthBox').innerHTML = `
    <b>로컬 엔진 상태</b><br/>
    스토리 작가: ${health.storyEngine || 'Antigravity Gemini'}<br/>
    원화 생성: 이미지 담당 (Antigravity)<br/>
    분할 출력: ${health.ffmpeg ? 'FFmpeg 연결됨' : '미설치'}<br/>
    보관 작품: ${health.projectsCount}개
  `;

  const sel = $('#projectSelect');
  sel.innerHTML = state.projects.map((p) => `<option value="${escUi(p.id)}">${escUi(p.title)} · ${escUi(p.episodeTitle)}</option>`).join('');
  sel.onchange = async () => {
    if (state.dirty) await saveProject(true).catch(() => {});
    loadProject(sel.value);
  };

  // Global Lightbox (click any cut/asset/cast thumbnail to inspect full resolution)
  if ($('#btnCloseLightbox')) $('#btnCloseLightbox').onclick = () => $('#lightboxBackdrop').classList.add('hidden');
  if ($('#lightboxBackdrop')) {
    $('#lightboxBackdrop').onclick = (e) => {
      if (e.target.id === 'lightboxBackdrop') $('#lightboxBackdrop').classList.add('hidden');
    };
  }
  document.addEventListener('click', (e) => {
    const img = e.target?.closest?.('img.cut-art, img.asset-thumb, img.cast-thumb');
    if (img && img.src && img.naturalWidth > 0) {
      openLightbox(img.src, img.alt || '이미지 확대 보기');
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      $('#lightboxBackdrop')?.classList.add('hidden');
      $('#trashBackdrop')?.classList.add('hidden');
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (state.dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  setupVaultTab();
  bindStoryInputs();
  setupWriterRoom();
  setupPoseStudio();
  setupForgeRoom();
  setupFrameEditor();
  setupExportTab();

  $('#btnSaveProject').onclick = () => saveProject(false);
  if ($('#btnGlobalUndo')) $('#btnGlobalUndo').onclick = () => undoGlobal();
  if ($('#btnGlobalRedo')) $('#btnGlobalRedo').onclick = () => redoGlobal();
  if ($('#btnOpenTrashModal')) {
    $('#btnOpenTrashModal').onclick = () => {
      renderTrashModal();
      $('#trashBackdrop').classList.remove('hidden');
    };
  }
  if ($('#btnCloseTrashX')) $('#btnCloseTrashX').onclick = () => $('#trashBackdrop').classList.add('hidden');
  if ($('#trashBackdrop')) {
    $('#trashBackdrop').onclick = (e) => {
      if (e.target.id === 'trashBackdrop') $('#trashBackdrop').classList.add('hidden');
    };
  }
  if ($('#btnRestoreAllTrash')) {
    $('#btnRestoreAllTrash').onclick = async () => {
      const items = [...(state.project?.trash || [])];
      if (!items.length) return;
      pushGlobalUndo('휴지통 전체 복원');
      for (const it of items) await restoreTrashItem(it.id, true);
      refreshAllViews();
      saveProject(true).catch(() => {});
      setStatus(`♻ ${items.length}개 항목 모두 복원 완료`);
    };
  }
  if ($('#btnEmptyTrash')) {
    $('#btnEmptyTrash').onclick = () => {
      if (!state.project?.trash?.length) return;
      if (!confirm('휴지통을 완전히 비울까요?')) return;
      pushGlobalUndo('휴지통 비우기');
      state.project.trash = [];
      state.dirty = true;
      refreshAllViews();
      saveProject(true).catch(() => {});
      setStatus('🗑 휴지통 비움 완료');
    };
  }

  // Capture undo snapshot before any text/select edit finishes
  let pendingFieldSnap = null;
  document.addEventListener('focusin', (e) => {
    const tag = e.target?.tagName;
    if (!state.project || !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
    if (e.target.id === 'projectSelect' || e.target.closest('.modal-backdrop')) return;
    pendingFieldSnap = { el: e.target, project: JSON.stringify(state.project) };
  });
  document.addEventListener('change', (e) => {
    if (!pendingFieldSnap || pendingFieldSnap.el !== e.target || !state.project) return;
    const nowStr = JSON.stringify(state.project);
    if (nowStr !== pendingFieldSnap.project) {
      state.globalUndoStack.push({
        label: '입력/설정 변경',
        project: pendingFieldSnap.project,
        poseSceneId: state.poseSceneId,
        frameSceneId: state.frameSceneId,
      });
      if (state.globalUndoStack.length > 35) state.globalUndoStack.shift();
      state.globalRedoStack = [];
      updateUndoRedoUi();
    }
    pendingFieldSnap = null;
  });

  window.addEventListener('keydown', (e) => {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      if ($('#tab-pose')?.classList.contains('active') && state.poseUndoStack?.length && window.__undoActivePose) {
        window.__undoActivePose();
      } else {
        undoGlobal();
      }
    } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      redoGlobal();
    }
  });
  $('#btnOpenWindow').onclick = () => {
    if (state.project) window.open(`/?project=${encodeURIComponent(state.project.id)}`, '_blank');
  };
  $('#btnNextEpisode').onclick = () => {
    if (!state.project) return;
    const nextN = Number(state.project.episodeNumber || 1) + 1;
    $('#nextEpTitle').value = `${nextN}화. 새로운 전개`;
    $('#nextEpStage').value = `${nextN}화 · 성장 단계`;
    $('#nextEpDelta').value = state.project.characterProgression?.appearanceDelta || '';
    $('#nextEpBackdrop').classList.remove('hidden');
  };
  $('#btnCancelNextEp').onclick = () => $('#nextEpBackdrop').classList.add('hidden');
  $('#btnConfirmNextEp').onclick = async () => {
    await saveProject(true);
    const { project } = await api(`/api/projects/${state.project.id}/next-episode`, {
      method: 'POST',
      body: JSON.stringify({
        episodeTitle: $('#nextEpTitle').value.trim(),
        stageTitle: $('#nextEpStage').value.trim(),
        appearanceDelta: $('#nextEpDelta').value.trim(),
      }),
    });
    $('#nextEpBackdrop').classList.add('hidden');
    const listRes = await api('/api/projects');
    state.projects = listRes.projects;
    sel.innerHTML = state.projects.map((p) => `<option value="${p.id}">${p.title} · ${p.episodeTitle}</option>`).join('');
    sel.value = project.id;
    await loadProject(project.id);
    switchTab('writer');
  };

  $('#btnNewProject').onclick = () => $('#modalBackdrop').classList.remove('hidden');
  $('#btnCancelModal').onclick = () => $('#modalBackdrop').classList.add('hidden');
  $('#btnCreateModal').onclick = async () => {
    const id = $('#newProjId').value.trim() || `wt-${Date.now().toString(36)}`;
    const { project } = await api('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        id,
        title: $('#newProjTitle').value.trim() || '새 웹툰',
        episodeTitle: $('#newProjEp').value.trim() || '1화. 프롤로그',
        genre: $('#newProjGenre').value.trim() || '판타지',
        characterDesc: $('#newProjChar').value.trim(),
      }),
    });
    $('#modalBackdrop').classList.add('hidden');
    const listRes = await api('/api/projects');
    state.projects = listRes.projects;
    sel.innerHTML = state.projects.map((p) => `<option value="${p.id}">${p.title} · ${p.episodeTitle}</option>`).join('');
    sel.value = project.id;
    await loadProject(project.id);
  };

  const urlProj = new URLSearchParams(location.search).get('project');
  const startId = state.projects.some((p) => p.id === urlProj) ? urlProj : state.projects[0]?.id;
  if (startId) {
    sel.value = startId;
    await loadProject(startId);
  }

  // Mark dirty when typing so auto-sync never clobbers unsaved edits in browser
  document.addEventListener('input', () => { markDirtyEdit(); });
  setInterval(async () => {
    if (!state.project || state.dirty || state.savingProject || state.draggingJoint || state.draggingOv) return;
    try {
      const mt = await api(`/api/projects/${state.project.id}/mtime`);
      if (mt.mtimeMs && state.lastMtimeMs && mt.mtimeMs > state.lastMtimeMs) {
        await loadProject(state.project.id);
        setStatus('외부(AI 직원) 변경 자동 반영됨');
      }
    } catch {}
  }, 2500);
}

boot().catch((err) => {
  console.error(err);
  setStatus(`오류: ${err.message}`);
});
