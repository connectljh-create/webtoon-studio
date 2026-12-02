import fs from 'node:fs';
import path from 'node:path';
import { computeFrameLayout, escHtml, renderOverlayMarkup } from '../public/style_render.js';
import { getAllStyles } from './style_library.mjs';

function esc(s) {
  return escHtml(s);
}

function renderGutter(gutter = {}) {
  const h = Number(gutter.height ?? 280);
  const theme = gutter.theme || 'white-breath';
  const steps = Array.isArray(gutter.stepTexts) ? gutter.stepTexts : [];
  const sfx = gutter.sfx ? esc(gutter.sfx) : '';

  if (theme === 'end-fade') {
    return `<div style="width:800px; height:${Math.max(80, h)}px; background:linear-gradient(180deg,#07070a 0%,#262730 52%,#ffffff 100%);"></div>`;
  }

  const bg =
    theme === 'crescendo-dark'
      ? 'linear-gradient(180deg, #ffffff 0%, #dcdde2 22%, #2b2930 56%, #07070a 84%, #07070a 100%)'
      : theme === 'portal-rift'
        ? 'linear-gradient(180deg, #07070a 0%, #0b0a10 42%, #19121a 78%, #0c0c12 100%)'
        : '#ffffff';

  const stepsHtml = steps
    .map((st, idx) => {
      const top = Math.round(((idx + 0.4) / Math.max(1, steps.length)) * (h - 70));
      const pos =
        st.align === 'right'
          ? 'right: 54px;'
          : st.align === 'center'
            ? 'left: 50%; transform: translateX(-50%); white-space: nowrap;'
            : 'left: 54px;';
      const cls = st.dark ? 'wt-step-dark' : 'wt-step-white';
      return `<div class="${cls}" style="${pos} top:${top}px;">${esc(st.text)}</div>`;
    })
    .join('\n');

  const decoSvg =
    theme === 'crescendo-dark'
      ? `<svg style="position:absolute; inset:0; width:100%; height:100%;" viewBox="0 0 800 ${h}" preserveAspectRatio="none">
          <polyline points="402,${Math.round(h * 0.34)} 390,${Math.round(h * 0.52)} 416,${Math.round(h * 0.65)} 396,${Math.round(h * 0.82)} 412,${h}" fill="none" stroke="#f5cb6e" stroke-width="3.5" stroke-opacity="0.88"/>
          <polyline points="402,${Math.round(h * 0.34)} 390,${Math.round(h * 0.52)} 416,${Math.round(h * 0.65)} 396,${Math.round(h * 0.82)} 412,${h}" fill="none" stroke="#c94132" stroke-width="8" stroke-opacity="0.32"/>
          ${sfx ? `<text x="400" y="${Math.round(h * 0.78)}" text-anchor="middle" font-family="'Malgun Gothic','맑은 고딕',sans-serif" font-weight="900" font-size="38" letter-spacing="4" fill="#f5cb6e" stroke="#07070a" stroke-width="10" paint-order="stroke" stroke-linejoin="round" transform="rotate(-3 400 ${Math.round(h * 0.78)})">${sfx}</text>` : ''}
        </svg>`
      : theme === 'portal-rift'
        ? `<svg style="position:absolute; inset:0; width:100%; height:100%;" viewBox="0 0 800 ${h}" preserveAspectRatio="none">
            <polygon points="180,55 196,46 190,72" fill="#4f5463" stroke="#06070a" stroke-width="2" />
            <polygon points="620,120 638,112 630,136" fill="#4f5463" stroke="#06070a" stroke-width="2" />
            ${sfx ? `<text x="530" y="92" text-anchor="middle" font-family="'Malgun Gothic','맑은 고딕',sans-serif" font-weight="900" font-size="36" letter-spacing="2" fill="#d7dce6" stroke="#07070a" stroke-width="9" paint-order="stroke" stroke-linejoin="round" transform="rotate(-6 530 82)">${sfx}</text>` : ''}
          </svg>`
        : sfx
          ? `<svg style="position:absolute; inset:0; width:100%; height:100%;" viewBox="0 0 800 ${h}"><text x="400" y="${Math.round(h * 0.55)}" text-anchor="middle" font-family="'Malgun Gothic','맑은 고딕',sans-serif" font-weight="900" font-size="32" fill="#222530">${sfx}</text></svg>`
          : '';

  return `<div style="position:relative; z-index:1; width:800px; height:${h}px; background:${bg}; overflow:visible;">${decoSvg}${stepsHtml}</div>`;
}

export function buildWebtoonHTML(project, { assetBase = '.', projectDir = null, styleLibrary = null } = {}) {
  const { frameStyles, bubbleStyles } = styleLibrary || getAllStyles();
  const scenesHtml = (project.scenes || [])
    .map((sc, idx) => {
      const f = sc.frame || { type: 'framed', height: 900, slantDeg: 0, cropY: 50, zoom: 100 };
      const layout = computeFrameLayout(f, frameStyles, 1);
      const cropY = Math.max(0, Math.min(100, Number(f.cropY ?? 50)));
      const zoom = Math.max(100, Math.min(220, Number(f.zoom ?? 100)));
      const isDarkScene =
        idx > 0 && ['crescendo-dark', 'portal-rift'].includes(project.scenes[idx - 1]?.gutter?.theme);
      const outerBg = f.type === 'fullbleed' || isDarkScene ? '#07070a' : '#ffffff';

      const hasRealFile = Boolean(sc.imageFile) && (!projectDir || fs.existsSync(path.join(projectDir, sc.imageFile)));
      const imgSrc = hasRealFile ? `${assetBase}/${sc.imageFile}` : '';
      const imgTag = imgSrc
        ? `<img src="${esc(imgSrc)}" alt="${esc(sc.title)}" style="width:100%; height:100%; display:block; object-fit:cover; object-position:50% ${cropY}%; transform:scale(${zoom / 100}); transform-origin:50% ${cropY}%;" />`
        : `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; color:#8892a8; background:#141720; font-size:20px; font-weight:700;">원화 미생성 (${esc(sc.title)})</div>`;

      const overlays = (sc.overlays || [])
        .map((ov) => renderOverlayMarkup(ov, bubbleStyles, { scale: 1 }))
        .join('\n');
      const innerBg = layout.hasFade || layout.clipCss ? 'transparent' : '#0d0e12';

      return `<section style="position:relative; z-index:2; width:800px; padding:12px ${layout.padSide}px 0; background:${outerBg};">
        <div style="position:relative; width:${layout.boxWidth}px; height:${layout.height}px; overflow:visible;">
          <div style="width:100%; height:100%; overflow:hidden; position:relative; background:${innerBg}; ${layout.borderCss} ${layout.clipCss} ${layout.vMaskCss}">
            <div style="width:100%; height:100%; ${layout.hMaskCss}">
              ${imgTag}
            </div>
            ${layout.borderSvgOverlay}
          </div>
          ${overlays}
        </div>
      </section>
      ${renderGutter(sc.gutter)}`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(project.title)} — ${esc(project.episodeTitle)}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    background: #ebecef;
    color: #121318;
    font-family: 'Malgun Gothic', '맑은 고딕', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .webtoon-canvas {
    width: 800px;
    margin: 0 auto;
    background: #ffffff;
    position: relative;
    overflow: hidden;
  }
  .ep-header {
    width: 800px;
    padding: 52px 40px 34px;
    background: #ffffff;
    border-bottom: 1px solid #e5e7ec;
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
  }
  .ep-series { font-size: 13px; font-weight: 800; letter-spacing: 0.14em; color: #a63428; margin-bottom: 8px; }
  .ep-title { font-size: 35px; font-weight: 900; letter-spacing: -0.025em; color: #121318; line-height: 1.15; }
  .ep-num { font-size: 14px; font-weight: 700; color: #6b707d; }
  .wt-narration {
    position: absolute; z-index: 12;
    background: rgba(11, 12, 17, 0.92); color: #f8f5ee;
    border: 1.5px solid rgba(214, 165, 86, 0.75); border-left: 6px solid #c94132;
    padding: 13px 22px; font-weight: 800; line-height: 1.48; letter-spacing: -0.02em;
    box-shadow: 0 10px 24px rgba(0,0,0,0.45);
  }
  .wt-step-white {
    position: absolute; z-index: 10; background: #ffffff; color: #121318;
    border: 2.5px solid #121318; padding: 13px 22px; font-size: 20px; font-weight: 800;
    line-height: 1.48; box-shadow: 4px 5px 0 rgba(18,19,24,0.14);
  }
  .wt-step-dark {
    position: absolute; z-index: 10; background: #121318; color: #f8f5ee;
    border: 1.5px solid rgba(214,165,86,0.7); border-left: 5px solid #d6a556;
    padding: 13px 22px; font-size: 20px; font-weight: 800; line-height: 1.48;
    box-shadow: 0 8px 22px rgba(0,0,0,0.48);
  }
  .wt-bubble-wrap { position: absolute; z-index: 14; }
  .wt-bubble {
    position: relative; background: #ffffff; color: #111216;
    border: 3px solid #111216; border-radius: 30px; padding: 14px 24px;
    font-weight: 800; line-height: 1.42; letter-spacing: -0.025em;
    text-align: center; white-space: nowrap;
    box-shadow: 4px 5px 0 rgba(15,16,22,0.25);
  }
  .wt-bubble.tail-right::before { content:''; position:absolute; right:-19px; top:34%; border-style:solid; border-width:9px 0 11px 21px; border-color:transparent transparent transparent #111216; }
  .wt-bubble.tail-right::after { content:''; position:absolute; right:-12px; top:calc(34% + 3px); border-style:solid; border-width:6px 0 8px 16px; border-color:transparent transparent transparent #ffffff; }
  .wt-bubble.tail-left::before { content:''; position:absolute; left:-19px; top:34%; border-style:solid; border-width:9px 21px 11px 0; border-color:transparent #111216 transparent transparent; }
  .wt-bubble.tail-left::after { content:''; position:absolute; left:-12px; top:calc(34% + 3px); border-style:solid; border-width:6px 16px 8px 0; border-color:transparent #ffffff transparent transparent; }
  .wt-bubble.tail-top-right::before { content:''; position:absolute; right:42px; top:-22px; border-style:solid; border-width:0 12px 22px 6px; border-color:transparent transparent #111216 transparent; }
  .wt-bubble.tail-top-right::after { content:''; position:absolute; right:45px; top:-15px; border-style:solid; border-width:0 9px 17px 4px; border-color:transparent transparent #ffffff transparent; }
  .wt-bubble.tail-bottom-right::before { content:''; position:absolute; right:34px; bottom:-21px; border-style:solid; border-width:22px 6px 0 12px; border-color:#111216 transparent transparent transparent; }
  .wt-bubble.tail-bottom-right::after { content:''; position:absolute; right:37px; bottom:-14px; border-style:solid; border-width:17px 4px 0 9px; border-color:#ffffff transparent transparent transparent; }
  .wt-bubble.tail-bottom-left::before { content:''; position:absolute; left:48px; bottom:-21px; border-style:solid; border-width:22px 12px 0 6px; border-color:#111216 transparent transparent transparent; }
  .wt-bubble.tail-bottom-left::after { content:''; position:absolute; left:51px; bottom:-14px; border-style:solid; border-width:17px 9px 0 4px; border-color:#ffffff transparent transparent transparent; }
  .wt-shout { position:absolute; z-index:15; display:flex; align-items:center; justify-content:center; }
  .wt-shout svg { position:absolute; inset:0; width:100%; height:100%; filter:drop-shadow(5px 6px 0 rgba(8,8,12,0.7)); }
  .wt-shout-text { position:relative; z-index:2; color:#101114; font-weight:900; text-align:center; line-height:1.3; padding:0 28px; }
  .wt-sfx { position:absolute; z-index:13; pointer-events:none; }
  .ep-footer {
    width:800px; height:104px; background:#ffffff;
    display:flex; align-items:center; justify-content:space-between;
    padding:0 44px; font-size:14px; color:#6b707d; font-weight:700;
  }
  .ep-footer strong { color:#121318; font-weight:900; }
</style>
</head>
<body>
  <div class="webtoon-canvas" id="webtoon-root">
    <header class="ep-header">
      <div>
        <div class="ep-series">${esc(project.title)} · ${esc(project.genre)}</div>
        <h1 class="ep-title">${esc(project.episodeTitle)}</h1>
      </div>
      <span class="ep-num">웹툰 스튜디오</span>
    </header>
    ${scenesHtml}
    <footer class="ep-footer">
      <span><strong>${esc(project.title)}</strong> · ${esc(project.episodeTitle)}</span>
      <span>끝</span>
    </footer>
  </div>
</body>
</html>`;
}
