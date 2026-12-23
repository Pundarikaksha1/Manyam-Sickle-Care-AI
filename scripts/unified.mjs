import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(rootDir, 'backend');
const staticOutDir = path.join(backendDir, 'static');
const port = String(process.env.PORT || 8000);
const host = process.env.PORT ? '0.0.0.0' : '127.0.0.1';

function resolvePythonAndEnv() {
  const env = {
    ...process.env,
    MANYAM_SERVE_STATIC: 'true',
    MANYAM_STATIC_DIR: staticOutDir,
    TF_CPP_MIN_LOG_LEVEL: process.env.TF_CPP_MIN_LOG_LEVEL || '2',
    TF_ENABLE_ONEDNN_OPTS: process.env.TF_ENABLE_ONEDNN_OPTS || '0',
  };

  if (process.platform === 'win32') {
    const venvSitePackages = path.join(backendDir, '.venv', 'Lib', 'site-packages');
    const venvPython = path.join(backendDir, '.venv', 'Scripts', 'python.exe');
    const localAppData = process.env.LOCALAPPDATA || '';
    const storePython = path.join(
      localAppData,
      'Microsoft',
      'WindowsApps',
      'PythonSoftwareFoundation.Python.3.13_qbz5n2kfra8p0',
      'python.exe',
    );
    if (fs.existsSync(storePython) && fs.existsSync(venvSitePackages)) {
      env.PYTHONPATH = env.PYTHONPATH
        ? `${venvSitePackages}${path.delimiter}${env.PYTHONPATH}`
        : venvSitePackages;
      return { pythonBin: storePython, env };
    }
    if (fs.existsSync(venvPython)) {
      return { pythonBin: venvPython, env };
    }
    return { pythonBin: 'python', env };
  }

  const unixCandidates = [
    path.join(backendDir, '.venv', 'bin', 'python'),
    path.join(rootDir, '.venv', 'bin', 'python'),
    'python3',
    'python',
  ];
  const pythonBin = unixCandidates.find((c) => !path.isAbsolute(c) || fs.existsSync(c)) || 'python3';
  return { pythonBin, env };
}

console.log('[unified] Building frontend into backend/static ...');
const viteBin = path.join(rootDir, 'node_modules', 'vite', 'bin', 'vite.js');
const buildResult = spawnSync(
  process.execPath,
  [viteBin, 'build', '--outDir', 'backend/static', '--emptyOutDir'],
  { cwd: rootDir, stdio: 'inherit' },
);
if (buildResult.status !== 0) {
  process.exit(buildResult.status ?? 1);
}

const { pythonBin, env } = resolvePythonAndEnv();
console.log(`[unified] Starting single combined server on http://${host}:${port}/ ...`);
const server = spawn(
  pythonBin,
  ['-m', 'uvicorn', 'main:app', '--host', host, '--port', port],
  { cwd: backendDir, stdio: 'inherit', env },
);

const forwardSignal = (sig) => {
  try { server.kill(sig); } catch { /* ignore */ }
};
process.on('SIGINT', () => forwardSignal('SIGINT'));
process.on('SIGTERM', () => forwardSignal('SIGTERM'));
server.on('exit', (code) => process.exit(code ?? 0));
