import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_URL = 'http://127.0.0.1:4310';
const CAB_BIN = path.join(os.homedir(), '.connect-ai', 'connect-ai-browser', '0.7.0', 'bin', 'cab.mjs');

async function isServerAlive() {
  try {
    const res = await fetch(`${STUDIO_URL}/api/health`, { signal: AbortSignal.timeout(1200) });
    return res.ok;
  } catch {
    return false;
  }
}

function openInELDO(url) {
  if (!fs.existsSync(CAB_BIN)) {
    console.log('[안내] ELDO를 찾지 못해 기본 브라우저로 엽니다.');
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    return;
  }
  const st = spawnSync(process.execPath, [CAB_BIN, 'start', '--mode', 'ext'], { encoding: 'utf8' });
  if (st.stdout) process.stdout.write(st.stdout);
  const op = spawnSync(process.execPath, [CAB_BIN, 'open', url], { encoding: 'utf8' });
  if (op.status === 0) {
    console.log(`[ELDO] 창에서 열었습니다: ${url}`);
  } else {
    console.error('[ELDO 열기 실패]', op.stderr || op.stdout);
  }
}

async function main() {
  const alreadyUp = await isServerAlive();
  if (alreadyUp) {
    console.log('[웹툰 스튜디오] 서버가 이미 실행 중입니다.');
    openInELDO(STUDIO_URL);
    return;
  }

  console.log('[웹툰 스튜디오] 로컬 서버를 시작하는 중...');
  const srv = spawn(process.execPath, [path.join(__dirname, 'server.mjs')], {
    cwd: __dirname,
    stdio: 'inherit',
  });

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 300));
    if (await isServerAlive()) break;
  }
  openInELDO(STUDIO_URL);
  console.log('[웹툰 스튜디오] 실행 중입니다. (종료하려면 이 창을 닫으세요)');

  srv.on('exit', (code) => process.exit(code ?? 0));
}

main().catch((err) => {
  console.error('LAUNCH_ERROR:', err);
  process.exit(1);
});
