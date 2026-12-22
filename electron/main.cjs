const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const { spawn, exec, execFile } = require('node:child_process');
const { pathToFileURL } = require('node:url');

app.setName('OpenAgent');

let mainWindow = null;
let bridgeServer = null;
let startupErrorShown = false;
let activeServerPort = 3000;
let activeEnvFile = '';

function writeStartupLog(message) {
  try {
    const logPath = path.join(app.getPath('userData'), 'openagent-startup.log');
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch {
    // Ignore log write failures
  }
}

function showFatalError(title, err) {
  const text = err instanceof Error ? err.stack || err.message : String(err);
  writeStartupLog(`${title}: ${text}`);
  if (!startupErrorShown && app.isReady()) {
    startupErrorShown = true;
    dialog.showErrorBox(title, `${text}\n\nLog saved in:\n${path.join(app.getPath('userData'), 'openagent-startup.log')}`);
  }
}

function getFreePort(preferred = 3000) {
  const tryPort = (port) =>
    new Promise((resolve) => {
      const tester = net
        .createServer()
        .once('error', () => resolve(0))
        .once('listening', () => {
          const addr = tester.address();
          const chosen = typeof addr === 'object' && addr ? addr.port : preferred;
          tester.close(() => resolve(chosen));
        })
        .listen(port, '127.0.0.1');
    });

  return tryPort(preferred).then((p) => {
    if (p !== 0) return p;
    return tryPort(0).then((fallback) => fallback || 3000);
  });
}

const DEFAULT_ENV_TEMPLATE = `# OpenAgent local NVIDIA NIM configuration (stored only on this PC)
NVIDIA_API_KEY=""
`;

function getStandardEnvPath() {
  return path.join(app.getPath('appData'), 'OpenAgent', '.env');
}

function resolveEnvFile() {
  const candidates = [
    path.join(path.dirname(process.execPath), '.env'),
    getStandardEnvPath(),
    path.join(app.getAppPath(), '.env'),
  ];
  const existing = candidates.find((file) => fs.existsSync(file));
  if (existing) return existing;

  try {
    const userEnvPath = getStandardEnvPath();
    fs.mkdirSync(path.dirname(userEnvPath), { recursive: true });
    fs.writeFileSync(userEnvPath, DEFAULT_ENV_TEMPLATE, 'utf8');
    return userEnvPath;
  } catch {
    return '';
  }
}

function hasNvidiaKeyInEnvFile(envFile) {
  if (process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim() && !process.env.NVIDIA_API_KEY.trim().startsWith('MY_')) {
    return true;
  }
  if (!envFile || !fs.existsSync(envFile)) return false;
  try {
    const content = fs.readFileSync(envFile, 'utf8');
    const match = content.match(/^NVIDIA_API_KEY=(.*)$/m);
    if (!match) return false;
    const val = match[1].trim().replace(/^["']|["']$/g, '').trim();
    return Boolean(val && !val.startsWith('MY_'));
  } catch {
    return false;
  }
}

function reloadServerEnv() {
  return new Promise((resolve) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: activeServerPort,
        path: '/api/agent/reload-env',
        method: 'POST',
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve({ reloaded: false });
          }
        });
      }
    );
    req.on('error', () => resolve({ reloaded: false }));
    req.end();
  });
}

function launchSetupWizard() {
  const scriptPath = path.join(app.getAppPath(), 'electron', 'setup-api.ps1');
  const targetEnv = activeEnvFile || getStandardEnvPath();
  if (!fs.existsSync(scriptPath)) {
    if (activeEnvFile) shell.openPath(activeEnvFile);
    return;
  }
  if (process.platform === 'win32') {
    const child = spawn(
      'cmd.exe',
      ['/c', 'start', 'OpenAgent NVIDIA NIM Setup', 'powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, '-EnvFile', targetEnv],
      { detached: true, stdio: 'ignore' }
    );
    child.unref();
  } else if (activeEnvFile) {
    shell.openPath(activeEnvFile);
  }
}

async function promptForMissingKeyIfNeeded() {
  if (hasNvidiaKeyInEnvFile(activeEnvFile)) return;
  const result = await dialog.showMessageBox(mainWindow || undefined, {
    type: 'info',
    title: 'NVIDIA NIM Setup',
    message: 'NVIDIA_API_KEY is not set yet.',
    detail: `You only need to configure it once on this PC.\n\nFile:\n${activeEnvFile || getStandardEnvPath()}\n\nAfter saving your key, use "API Key > Reload .env" (or click Reload .env in Settings).`,
    buttons: ['Open Setup Wizard', 'Open .env File', 'Later'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  if (result.response === 0) {
    launchSetupWizard();
  } else if (result.response === 1 && activeEnvFile) {
    shell.openPath(activeEnvFile);
  }
}

function buildAppMenu() {
  const menu = Menu.buildFromTemplate([
    {
      label: 'API Key',
      submenu: [
        {
          label: 'Run NVIDIA Setup Wizard',
          click: () => launchSetupWizard(),
        },
        {
          label: 'Open .env File',
          click: () => {
            const target = activeEnvFile || resolveEnvFile();
            if (target) shell.openPath(target);
          },
        },
        {
          label: 'Open .env Folder',
          click: () => {
            const target = activeEnvFile || resolveEnvFile();
            if (target) shell.showItemInFolder(target);
          },
        },
        { type: 'separator' },
        {
          label: 'Reload .env',
          click: async () => {
            const data = await reloadServerEnv();
            dialog.showMessageBox(mainWindow || undefined, {
              type: data?.configured ? 'info' : 'warning',
              title: 'OpenAgent',
              message: data?.configured
                ? 'NVIDIA_API_KEY loaded successfully.'
                : 'NVIDIA_API_KEY is still empty or invalid.',
              buttons: ['OK'],
            });
            mainWindow?.webContents.reload();
          },
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'togglefullscreen' },
        { type: 'separator' },
        { role: 'toggleDevTools' },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);
}

function waitForServer(url, timeoutMs = 20000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const ping = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) {
          reject(new Error(`OpenAgent local server did not respond at ${url}`));
          return;
        }
        setTimeout(ping, 150);
      });
      req.setTimeout(1000, () => {
        req.destroy();
      });
    };
    ping();
  });
}

async function startInProcessServer(port) {
  const appRoot = app.getAppPath();
  const serverEntry = path.join(appRoot, 'dist-server', 'server.mjs');
  const distDir = path.join(appRoot, 'dist');
  const envFile = resolveEnvFile();
  activeEnvFile = envFile;
  activeServerPort = port;

  if (!fs.existsSync(serverEntry)) {
    throw new Error(`Missing bundled server file: ${serverEntry}`);
  }
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(`Missing built frontend: ${path.join(distDir, 'index.html')}`);
  }

  process.env.NODE_ENV = 'production';
  process.env.HOST = '127.0.0.1';
  process.env.PORT = String(port);
  process.env.STATIC_DIR = distDir;
  if (envFile) {
    process.env.DOTENV_CONFIG_PATH = envFile;
  }

  writeStartupLog(`Starting in-process server on http://127.0.0.1:${port} (root: ${appRoot})`);
  await import(pathToFileURL(serverEntry).href);
}

function isAllowedLocalOrigin(origin) {
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

function readBridgeJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 5 * 1024 * 1024) {
        req.destroy();
        resolve({});
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function openDesktopApp(appName, workspaceDir) {
  return new Promise((resolve) => {
    const clean = String(appName || '').trim().replace(/["&|;<>^`\r\n]/g, '');
    if (!clean) return resolve({ ok: false, error: 'Missing app name' });

    const lower = clean.toLowerCase();
    const isWin = process.platform === 'win32';
    const isMac = process.platform === 'darwin';

    if (lower === 'explorer' || lower === 'files' || lower === 'finder') {
      shell.openPath(workspaceDir).then((errText) => {
        resolve(errText ? { ok: false, error: errText } : { ok: true, output: `Opened ${workspaceDir}` });
      });
      return;
    }

    if (lower === 'terminal' || lower === 'cmd' || lower === 'powershell') {
      if (isWin) {
        const child = spawn('cmd.exe', ['/c', 'start', 'cmd.exe'], {
          cwd: workspaceDir,
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        resolve({ ok: true, output: 'Launched Terminal' });
        return;
      }
    }

    let cmd = '';
    if (lower.includes('vs code') || lower === 'vscode' || lower === 'code') {
      cmd = `code "${workspaceDir}"`;
    } else if (isWin) {
      cmd = `start "" "${clean}"`;
    } else if (isMac) {
      cmd = `open -a "${clean}"`;
    } else {
      cmd = `xdg-open "${clean}" || ${clean.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    }

    exec(cmd, { timeout: 8000 }, (err, stdout, stderr) => {
      if (err) return resolve({ ok: false, error: stderr || err.message });
      resolve({ ok: true, output: stdout || `Launched ${clean}` });
    });
  });
}

function runBridgeCommand(command, workspaceDir) {
  return new Promise((resolve) => {
    const rawCmd = String(command || '');
    const isWin = process.platform === 'win32';
    const utf8Env = {
      ...process.env,
      PYTHONIOENCODING: 'utf-8',
      PYTHONUTF8: '1',
      LANG: isWin ? 'en_US.UTF-8' : 'C.UTF-8',
      LC_ALL: isWin ? 'en_US.UTF-8' : 'C.UTF-8',
    };
    const wrappedCmd = isWin ? `chcp 65001 >nul & ${rawCmd}` : rawCmd;
    exec(
      wrappedCmd,
      {
        cwd: workspaceDir,
        env: utf8Env,
        timeout: 300000,
        maxBuffer: 1024 * 1024 * 10,
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
          cwd: workspaceDir,
          stdout: String(stdout || ''),
          stderr: String(stderr || (err ? err.message : '')),
        });
      }
    );
  });
}

function moveBridgeMouse(x, y) {
  return new Promise((resolve) => {
    const px = Math.max(0, Math.round(Number(x) || 0));
    const py = Math.max(0, Math.round(Number(y) || 0));
    if (process.platform === 'win32') {
      const ps = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${px},${py})`;
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) => resolve({ ok: !err, output: `Moved mouse to ${px},${py}`, error: err?.message }));
    } else if (process.platform === 'linux') {
      execFile('xdotool', ['mousemove', String(px), String(py)], (err) => resolve({ ok: !err, output: `Moved mouse to ${px},${py}`, error: err?.message }));
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native mouse movement.' });
    }
  });
}

function clickBridgeMouse(button = 'left') {
  return new Promise((resolve) => {
    const btn = String(button || 'left').toLowerCase();
    if (process.platform === 'win32') {
      const seq = btn === 'right'
        ? '[M]::mouse_event(0x0008,0,0,0,0);[M]::mouse_event(0x0010,0,0,0,0)'
        : btn === 'double'
          ? '[M]::mouse_event(0x0002,0,0,0,0);[M]::mouse_event(0x0004,0,0,0,0);Start-Sleep -Milliseconds 70;[M]::mouse_event(0x0002,0,0,0,0);[M]::mouse_event(0x0004,0,0,0,0)'
          : '[M]::mouse_event(0x0002,0,0,0,0);[M]::mouse_event(0x0004,0,0,0,0)';
      const ps = `Add-Type -Name M -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int dx,int dy,int d,int e);'; ${seq}`;
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) => resolve({ ok: !err, output: `Clicked (${btn})`, error: err?.message }));
    } else if (process.platform === 'linux') {
      const args = btn === 'right' ? ['click', '3'] : btn === 'double' ? ['click', '--repeat', '2', '1'] : ['click', '1'];
      execFile('xdotool', args, (err) => resolve({ ok: !err, output: `Clicked (${btn})`, error: err?.message }));
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native clicks.' });
    }
  });
}

function typeBridgeText(text) {
  return new Promise((resolve) => {
    const clean = String(text || '');
    if (!clean) return resolve({ ok: false, error: 'Empty text' });
    if (process.platform === 'win32') {
      const escaped = clean.replace(/([+^%~(){}[\]])/g, '{$1}').replace(/'/g, "''");
      const ps = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${escaped}')`;
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) => resolve({ ok: !err, output: 'Typed text into active window', error: err?.message }));
    } else if (process.platform === 'linux') {
      execFile('xdotool', ['type', '--delay', '18', clean], (err) => resolve({ ok: !err, output: 'Typed text into active window', error: err?.message }));
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native typing.' });
    }
  });
}

function startBuiltinBridgeServer() {
  if (bridgeServer) return;
  const bridgePort = Number(process.env.OPENAGENT_BRIDGE_PORT || 4747);
  const workspaceDir = path.join(app.getPath('home'), 'OpenAgent-Workspace');
  try {
    fs.mkdirSync(workspaceDir, { recursive: true });
  } catch {
    // Ignore mkdir error
  }

  const srv = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (!isAllowedLocalOrigin(origin)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Blocked non-local origin' }));
      return;
    }

    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Content-Type', 'application/json');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.url === '/health') {
      res.writeHead(200);
      res.end(JSON.stringify({
        ok: true,
        engine: 'desktop-builtin',
        provider: 'nvidia',
        platform: process.platform,
        workspace: workspaceDir,
      }));
      return;
    }

    if (req.url === '/execute' && req.method === 'POST') {
      const body = await readBridgeJson(req);
      const { type, value, content } = body;

      if (type === 'open_app') {
        const out = await openDesktopApp(value, workspaceDir);
        res.writeHead(out.ok ? 200 : 500);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'open_url') {
        try {
          const parsed = new URL(String(value || '').trim());
          if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
            throw new Error('Invalid protocol');
          }
          await shell.openExternal(parsed.toString());
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, output: `Opened ${parsed.toString()}` }));
        } catch {
          res.writeHead(400);
          res.end(JSON.stringify({ ok: false, error: 'Only http:// and https:// URLs are allowed.' }));
        }
        return;
      }

      if (type === 'write_file') {
        const rawRel = String(value || 'output.txt').replace(/^[/\\]+/, '');
        const dest = path.resolve(workspaceDir, rawRel);
        if (!dest.startsWith(workspaceDir + path.sep) && dest !== workspaceDir) {
          res.writeHead(400);
          res.end(JSON.stringify({ ok: false, error: 'Path outside workspace is not allowed.' }));
          return;
        }
        try {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, String(content || ''), 'utf8');
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, output: `Saved ${dest}` }));
        } catch (err) {
          res.writeHead(500);
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Failed to save file' }));
        }
        return;
      }

      if (type === 'run_command') {
        const out = await runBridgeCommand(value, workspaceDir);
        res.writeHead(200);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'move_mouse') {
        const [x, y] = String(value || '640,360').split(',').map(Number);
        const out = await moveBridgeMouse(x, y);
        res.writeHead(out.ok ? 200 : 500);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'click') {
        const out = await clickBridgeMouse(value);
        res.writeHead(out.ok ? 200 : 500);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'type_text') {
        const out = await typeBridgeText(value);
        res.writeHead(out.ok ? 200 : 500);
        res.end(JSON.stringify(out));
        return;
      }

      res.writeHead(400);
      res.end(JSON.stringify({ ok: false, error: `Unsupported action: ${type}` }));
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ ok: false, error: 'Route not found' }));
  });

  srv.on('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      writeStartupLog(`Port ${bridgePort} is already in use; assuming an external local bridge is running.`);
      return;
    }
    writeStartupLog(`Built-in bridge server error: ${err?.message || err}`);
  });

  srv.listen(bridgePort, '127.0.0.1', () => {
    bridgeServer = srv;
    writeStartupLog(`Built-in PC bridge listening on http://127.0.0.1:${bridgePort} (workspace: ${workspaceDir})`);
  });
}

async function createWindow() {
  const port = await getFreePort(3000);
  const url = `http://127.0.0.1:${port}`;

  startBuiltinBridgeServer();
  await startInProcessServer(port);
  await waitForServer(url);
  buildAppMenu();

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'OpenAgent',
    autoHideMenuBar: false,
    backgroundColor: '#0b0b0c',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
    promptForMissingKeyIfNeeded().catch((err) => writeStartupLog(`Prompt error: ${err?.message || err}`));
  });

  mainWindow.webContents.on('did-fail-load', (_event, code, desc) => {
    showFatalError('OpenAgent failed to load UI', `Error ${code}: ${desc}`);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (/^https?:\/\//i.test(targetUrl)) {
      shell.openExternal(targetUrl);
    }
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(url);
}

process.on('uncaughtException', (err) => {
  showFatalError('OpenAgent unexpected error', err);
});

process.on('unhandledRejection', (err) => {
  showFatalError('OpenAgent startup error', err);
});

app.whenReady().then(() => {
  createWindow().catch((err) => {
    showFatalError('OpenAgent failed to start', err);
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow().catch((err) => showFatalError('OpenAgent failed to reopen', err));
    }
  });
});

app.on('before-quit', () => {
  if (bridgeServer) {
    bridgeServer.close();
    bridgeServer = null;
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
