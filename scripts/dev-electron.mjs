import { watch } from 'node:fs';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import process from 'node:process';

const projectRoot = process.cwd();
const watchTargets = ['src/main', 'src/preload', 'src/shared'];
const tscBin = join(projectRoot, 'node_modules', '.bin', 'tsc');
const electronBin = join(projectRoot, 'node_modules', '.bin', 'electron');
const electronEnv = {
  ...process.env,
  VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173'
};

delete electronEnv.ELECTRON_RUN_AS_NODE;

let electronProcess = null;
let isRebuilding = false;
let pendingRestart = false;
let restartTimer = null;

function runCommand(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: projectRoot,
      stdio: 'inherit',
      shell: false
    });

    child.on('exit', (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${command} ${args.join(' ')} exited with code ${code ?? signal ?? 'unknown'}`));
    });
  });
}

async function buildMainProcess() {
  await runCommand(tscBin, ['-p', 'tsconfig.main.json']);
  await runCommand(tscBin, ['-p', 'tsconfig.preload.json']);
}

function stopElectron() {
  if (!electronProcess) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const current = electronProcess;
    electronProcess = null;

    current.once('exit', () => resolve());
    current.kill('SIGTERM');
  });
}

function startElectron() {
  electronProcess = spawn(electronBin, ['.'], {
    cwd: projectRoot,
    stdio: 'inherit',
    env: electronEnv,
    shell: false
  });

  electronProcess.on('exit', (code, signal) => {
    const exitedElectron = electronProcess;
    electronProcess = null;

    if (!exitedElectron) {
      return;
    }

    if (signal === 'SIGTERM') {
      return;
    }

    if (code && code !== 0) {
      console.error(`[dev:electron] Electron exited with code ${code}. Waiting for next source change...`);
    }
  });
}

async function rebuildAndRestart() {
  if (isRebuilding) {
    pendingRestart = true;
    return;
  }

  isRebuilding = true;

  try {
    await buildMainProcess();
    await stopElectron();
    startElectron();
  } catch (error) {
    console.error(`[dev:electron] ${error instanceof Error ? error.message : String(error)}`);
  } finally {
    isRebuilding = false;

    if (pendingRestart) {
      pendingRestart = false;
      void rebuildAndRestart();
    }
  }
}

function scheduleRestart() {
  if (restartTimer) {
    clearTimeout(restartTimer);
  }

  restartTimer = setTimeout(() => {
    restartTimer = null;
    void rebuildAndRestart();
  }, 150);
}

for (const target of watchTargets) {
  watch(target, { recursive: true }, () => {
    scheduleRestart();
  });
}

process.on('SIGINT', async () => {
  await stopElectron();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await stopElectron();
  process.exit(0);
});

void rebuildAndRestart();
