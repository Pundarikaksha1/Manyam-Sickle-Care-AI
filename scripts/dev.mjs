import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(rootDir, 'backend');

function isPortOpen(host, port) {
  return new Promise(resolve => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(500);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => { socket.destroy(); resolve(false); });
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}

function resolvePython() {
  const candidates = process.platform === 'win32'
    ? [
        path.join(backendDir, '.venv', 'Scripts', 'python.exe'),
        path.join(rootDir, '.venv', 'Scripts', 'python.exe'),
        'python',
      ]
    : [
        path.join(backendDir, '.venv', 'bin', 'python'),
        path.join(rootDir, '.venv', 'bin', 'python'),
        'python3',
        'python',
      ];
  return candidates.find(c => !path.isAbsolute(c) || fs.existsSync(c)) || 'python';
}

const children = [];
let shuttingDown = false;

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    try { child.kill('SIGTERM'); } catch { /* ignore */ }
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

const backendUp = await isPortOpen('127.0.0.1', 8000);
if (backendUp) {
  console.log('[dev] FastAPI backend already running on http://127.0.0.1:8000');
} else {
  const pythonBin = resolvePython();
  console.log('[dev] Starting FastAPI backend on http://127.0.0.1:8000 ...');
  const backend = spawn(
    pythonBin,
    ['-m', 'uvicorn', 'main:app', '--host', '127.0.0.1', '--port', '8000'],
    {
      cwd: backendDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        TF_CPP_MIN_LOG_LEVEL: process.env.TF_CPP_MIN_LOG_LEVEL || '2',
        TF_ENABLE_ONEDNN_OPTS: process.env.TF_ENABLE_ONEDNN_OPTS || '0',
      },
    },
  );
  backend.on('error', err => {
    console.error(`[dev] Failed to start backend: ${err.message}`);
  });
  backend.on('exit', code => {
    if (!shuttingDown && code) {
      console.error(`[dev] Backend exited with code ${code}`);
    }
  });
  children.push(backend);
}

const viteArgs = [path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '0.0.0.0', ...process.argv.slice(2)];
console.log('[dev] Starting Vite frontend ...');
const frontend = spawn(process.execPath, viteArgs, { cwd: rootDir, stdio: 'inherit' });
frontend.on('exit', code => shutdown(code ?? 0));
children.push(frontend);
