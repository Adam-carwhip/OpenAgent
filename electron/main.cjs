const { app, BrowserWindow, shell, dialog, Menu, clipboard, desktopCapturer, screen } = require('electron');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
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
      label: 'PC Access',
      submenu: [
        {
          label: 'Open Workspace Folder',
          click: () => {
            const ws = path.join(app.getPath('home'), 'OpenAgent-Workspace');
            try { fs.mkdirSync(ws, { recursive: true }); } catch { /* ignore */ }
            shell.openPath(ws);
          },
        },
        {
          label: 'Open Desktop Folder',
          click: () => shell.openPath(path.join(app.getPath('home'), 'Desktop')),
        },
        {
          label: 'Open Downloads Folder',
          click: () => shell.openPath(path.join(app.getPath('home'), 'Downloads')),
        },
        { type: 'separator' },
        {
          label: 'Take Screenshot',
          click: async () => {
            const ws = path.join(app.getPath('home'), 'OpenAgent-Workspace');
            const out = await captureDesktopScreenshot(ws);
            if (out.ok && out.path) {
              shell.showItemInFolder(out.path);
            } else {
              dialog.showMessageBox(mainWindow || undefined, {
                type: 'warning',
                title: 'OpenAgent Screenshot',
                message: out.error || 'Could not capture screenshot.',
                buttons: ['OK'],
              });
            }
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
      if (size > 10 * 1024 * 1024) {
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

const BRIDGE_CAPABILITIES = [
  'open_app',
  'open_url',
  'open_path',
  'run_command',
  'read_file',
  'write_file',
  'list_dir',
  'delete_file',
  'type_text',
  'press_key',
  'move_mouse',
  'click',
  'scroll',
  'drag_mouse',
  'clipboard_read',
  'clipboard_write',
  'screenshot',
];

function resolvePcPath(rawPath, workspaceDir) {
  const homeDir = app.getPath('home') || os.homedir();
  const trimmed = String(rawPath || '').trim().replace(/^["']|["']$/g, '');
  if (!trimmed || trimmed === '.') return workspaceDir;

  let expanded = trimmed
    .replace(/^%USERPROFILE%/i, homeDir)
    .replace(/^%APPDATA%/i, app.getPath('appData'))
    .replace(/^%LOCALAPPDATA%/i, path.join(homeDir, 'AppData', 'Local'))
    .replace(/^%TEMP%/i, app.getPath('temp'))
    .replace(/^%DESKTOP%/i, path.join(homeDir, 'Desktop'))
    .replace(/^%DOCUMENTS%/i, path.join(homeDir, 'Documents'))
    .replace(/^%DOWNLOADS%/i, path.join(homeDir, 'Downloads'));

  if (expanded === '~') return homeDir;
  if (expanded.startsWith('~/') || expanded.startsWith('~\\')) {
    return path.resolve(homeDir, expanded.slice(2));
  }

  const shortcutMatch = expanded.match(/^(desktop|documents|downloads|pictures|music|videos|workspace)(?:[\\/](.*))?$/i);
  if (shortcutMatch) {
    const key = shortcutMatch[1].toLowerCase();
    const rest = shortcutMatch[2] || '';
    const base =
      key === 'workspace'
        ? workspaceDir
        : path.join(homeDir, key.charAt(0).toUpperCase() + key.slice(1));
    return rest ? path.resolve(base, rest) : base;
  }

  if (path.isAbsolute(expanded) || /^[A-Za-z]:[\\/]/.test(expanded)) {
    return path.resolve(expanded);
  }

  return path.resolve(workspaceDir, expanded);
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function listDirectory(rawPath, workspaceDir) {
  const target = resolvePcPath(rawPath || '.', workspaceDir);
  if (!fs.existsSync(target)) {
    return { ok: false, error: `Folder not found: ${target}` };
  }
  let stat;
  try {
    stat = fs.statSync(target);
  } catch (err) {
    return { ok: false, error: err?.message || `Cannot access ${target}` };
  }
  if (!stat.isDirectory()) {
    return { ok: false, error: `Not a folder: ${target}` };
  }
  try {
    const entries = fs.readdirSync(target, { withFileTypes: true });
    const sorted = entries
      .slice()
      .sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
      });
    const maxItems = 200;
    const lines = sorted.slice(0, maxItems).map((ent) => {
      if (ent.isDirectory()) return `[DIR]  ${ent.name}`;
      let sizeStr = '';
      try {
        sizeStr = ` (${formatBytes(fs.statSync(path.join(target, ent.name)).size)})`;
      } catch {
        sizeStr = '';
      }
      return `[FILE] ${ent.name}${sizeStr}`;
    });
    if (sorted.length > maxItems) {
      lines.push(`... and ${sorted.length - maxItems} more items`);
    }
    return {
      ok: true,
      output: `${target} (${sorted.length} items)\n${lines.join('\n') || '(empty)'}`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || `Failed to list ${target}` };
  }
}

function readPcFile(rawPath, workspaceDir) {
  const target = resolvePcPath(rawPath, workspaceDir);
  if (!fs.existsSync(target)) {
    return { ok: false, error: `File not found: ${target}` };
  }
  try {
    const stat = fs.statSync(target);
    if (stat.isDirectory()) {
      return listDirectory(target, workspaceDir);
    }
    const maxBytes = 200 * 1024;
    const buffer = fs.readFileSync(target);
    const truncated = buffer.length > maxBytes;
    const slice = truncated ? buffer.subarray(0, maxBytes) : buffer;
    const text = slice.toString('utf8');
    return {
      ok: true,
      output: `${target} (${formatBytes(stat.size)}${truncated ? ', truncated to first 200 KB' : ''})\n${text}`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || `Failed to read ${target}` };
  }
}

async function deletePcPath(rawPath, workspaceDir) {
  const target = resolvePcPath(rawPath, workspaceDir);
  if (!fs.existsSync(target)) {
    return { ok: false, error: `Path not found: ${target}` };
  }
  try {
    await shell.trashItem(target);
    return { ok: true, output: `Moved to Recycle Bin: ${target}` };
  } catch (err) {
    return { ok: false, error: err?.message || `Failed to move ${target} to Recycle Bin` };
  }
}

async function captureDesktopScreenshot(workspaceDir) {
  try {
    const primary = screen.getPrimaryDisplay();
    const { width, height } = primary.size || { width: 1280, height: 720 };
    const scale = Math.min(1, 1600 / Math.max(width, 1));
    const thumbSize = {
      width: Math.max(320, Math.round(width * scale)),
      height: Math.max(180, Math.round(height * scale)),
    };
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: thumbSize,
    });
    const source = sources[0];
    if (!source || source.thumbnail.isEmpty()) {
      return { ok: false, error: 'Could not capture screen image (permission denied or no display).' };
    }
    const shotsDir = path.join(workspaceDir, 'screenshots');
    fs.mkdirSync(shotsDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outPath = path.join(shotsDir, `shot-${stamp}.png`);
    fs.writeFileSync(outPath, source.thumbnail.toPNG());

    const previewWidth = Math.min(thumbSize.width, 960);
    const previewImg = source.thumbnail.resize({ width: previewWidth });
    const imageDataUrl = `data:image/jpeg;base64,${previewImg.toJPEG(78).toString('base64')}`;

    return {
      ok: true,
      output: `Saved screenshot: ${outPath}`,
      path: outPath,
      imageDataUrl,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Screenshot capture failed' };
  }
}

function openDesktopApp(appName, workspaceDir) {
  return new Promise((resolve) => {
    const clean = String(appName || '').trim().replace(/["&|;<>^`\r\n]/g, '');
    if (!clean) return resolve({ ok: false, error: 'Missing app name' });

    const lower = clean.toLowerCase();
    const isWin = process.platform === 'win32';
    const isMac = process.platform === 'darwin';
    const homeDir = app.getPath('home') || os.homedir();

    const folderAliases = {
      explorer: workspaceDir,
      files: workspaceDir,
      finder: workspaceDir,
      workspace: workspaceDir,
      desktop: path.join(homeDir, 'Desktop'),
      downloads: path.join(homeDir, 'Downloads'),
      documents: path.join(homeDir, 'Documents'),
      pictures: path.join(homeDir, 'Pictures'),
      music: path.join(homeDir, 'Music'),
      videos: path.join(homeDir, 'Videos'),
      home: homeDir,
    };
    if (folderAliases[lower]) {
      shell.openPath(folderAliases[lower]).then((errText) => {
        resolve(errText ? { ok: false, error: errText } : { ok: true, output: `Opened ${folderAliases[lower]}` });
      });
      return;
    }

    if (lower === 'settings' && isWin) {
      shell.openExternal('ms-settings:').then(
        () => resolve({ ok: true, output: 'Opened Windows Settings' }),
        (err) => resolve({ ok: false, error: err?.message || 'Failed to open Settings' })
      );
      return;
    }

    if (lower === 'terminal' || lower === 'cmd' || lower === 'powershell') {
      if (isWin) {
        const exe = lower === 'powershell' ? 'powershell.exe' : 'cmd.exe';
        const child = spawn('cmd.exe', ['/c', 'start', exe], {
          cwd: workspaceDir,
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        resolve({ ok: true, output: `Launched ${lower}` });
        return;
      }
    }

    const winAliases = {
      calc: 'calc.exe',
      calculator: 'calc.exe',
      notepad: 'notepad.exe',
      paint: 'mspaint.exe',
      mspaint: 'mspaint.exe',
      taskmgr: 'taskmgr.exe',
      'task manager': 'taskmgr.exe',
      chrome: 'chrome',
      edge: 'msedge',
      firefox: 'firefox',
    };

    let cmd = '';
    if (lower.includes('vs code') || lower === 'vscode' || lower === 'code') {
      cmd = `code "${workspaceDir}"`;
    } else if (isWin) {
      const targetApp = winAliases[lower] || clean;
      cmd = `start "" "${targetApp}"`;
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

function runBridgeCommand(command, cwd) {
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
        cwd,
        env: utf8Env,
        timeout: 300000,
        maxBuffer: 1024 * 1024 * 10,
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
          cwd,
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

function scrollBridgeMouse(spec = 'down:5') {
  return new Promise((resolve) => {
    const raw = String(spec || 'down:5').trim().toLowerCase();
    let direction = 'down';
    let amount = 5;
    const colonMatch = raw.match(/^(up|down)\s*[:,\s]\s*(\d+)$/);
    if (colonMatch) {
      direction = colonMatch[1];
      amount = Math.max(1, Math.min(40, Number(colonMatch[2]) || 5));
    } else if (raw === 'up' || raw === 'down') {
      direction = raw;
      amount = 5;
    } else if (/^-?\d+$/.test(raw)) {
      const n = Number(raw);
      direction = n > 0 ? 'up' : 'down';
      amount = Math.max(1, Math.min(40, Math.abs(n) || 5));
    }
    const delta = (direction === 'up' ? 1 : -1) * amount * 120;

    if (process.platform === 'win32') {
      const ps = `Add-Type -Name M -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int dx,int dy,int d,int e);'; [W.M]::mouse_event(0x0800,0,0,${delta},0)`;
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) =>
        resolve({ ok: !err, output: `Scrolled ${direction} (${amount})`, error: err?.message })
      );
    } else if (process.platform === 'linux') {
      const btn = direction === 'up' ? '4' : '5';
      execFile('xdotool', ['click', '--repeat', String(amount), btn], (err) =>
        resolve({ ok: !err, output: `Scrolled ${direction} (${amount})`, error: err?.message })
      );
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native scrolling.' });
    }
  });
}

function dragBridgeMouse(spec) {
  return new Promise((resolve) => {
    const nums = String(spec || '').match(/\d+/g);
    if (!nums || nums.length < 4) {
      return resolve({ ok: false, error: 'Use format "x1,y1->x2,y2" for drag_mouse.' });
    }
    const [x1, y1, x2, y2] = nums.slice(0, 4).map((n) => Math.max(0, Math.round(Number(n) || 0)));

    if (process.platform === 'win32') {
      const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Name M -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int dx,int dy,int d,int e);'
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(${x1},${y1})
Start-Sleep -Milliseconds 60
[W.M]::mouse_event(0x0002,0,0,0,0)
for ($i = 1; $i -le 12; $i++) {
  $nx = [int](${x1} + (${x2} - ${x1}) * $i / 12)
  $ny = [int](${y1} + (${y2} - ${y1}) * $i / 12)
  [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point($nx,$ny)
  Start-Sleep -Milliseconds 18
}
[W.M]::mouse_event(0x0004,0,0,0,0)
`.trim();
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) =>
        resolve({ ok: !err, output: `Dragged from ${x1},${y1} to ${x2},${y2}`, error: err?.message })
      );
    } else if (process.platform === 'linux') {
      execFile(
        'xdotool',
        ['mousemove', String(x1), String(y1), 'mousedown', '1', 'mousemove', '--sync', String(x2), String(y2), 'mouseup', '1'],
        (err) => resolve({ ok: !err, output: `Dragged from ${x1},${y1} to ${x2},${y2}`, error: err?.message })
      );
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native drag.' });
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

function pressBridgeKey(rawCombo) {
  return new Promise((resolve) => {
    const combo = String(rawCombo || '').trim();
    if (!combo) return resolve({ ok: false, error: 'Empty key combo' });

    const parts = combo.split('+').map((p) => p.trim()).filter(Boolean);
    const upperParts = parts.map((p) => p.toUpperCase());

    if (process.platform === 'win32') {
      const winKeyMap = {
        ENTER: '{ENTER}', RETURN: '{ENTER}', ESC: '{ESC}', ESCAPE: '{ESC}',
        TAB: '{TAB}', BACKSPACE: '{BS}', BS: '{BS}', DELETE: '{DEL}', DEL: '{DEL}',
        SPACE: ' ', UP: '{UP}', DOWN: '{DOWN}', LEFT: '{LEFT}', RIGHT: '{RIGHT}',
        HOME: '{HOME}', END: '{END}', PGUP: '{PGUP}', PAGEUP: '{PGUP}',
        PGDN: '{PGDN}', PAGEDOWN: '{PGDN}', INSERT: '{INS}', INS: '{INS}',
        CAPSLOCK: '{CAPSLOCK}', PRINTSCREEN: '{PRTSC}',
        F1: '{F1}', F2: '{F2}', F3: '{F3}', F4: '{F4}', F5: '{F5}', F6: '{F6}',
        F7: '{F7}', F8: '{F8}', F9: '{F9}', F10: '{F10}', F11: '{F11}', F12: '{F12}',
      };

      const hasWin = upperParts.includes('WIN') || upperParts.includes('META') || upperParts.includes('SUPER');
      if (hasWin) {
        const keyToken = upperParts.find((p) => !['WIN', 'META', 'SUPER'].includes(p));
        let vkLine = '';
        if (keyToken && /^[A-Z0-9]$/.test(keyToken)) {
          const vk = keyToken.charCodeAt(0);
          vkLine = `[W.K]::keybd_event(0x${vk.toString(16)},0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 30; [W.K]::keybd_event(0x${vk.toString(16)},0,2,[UIntPtr]::Zero);`;
        }
        const ps = `Add-Type -Name K -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte b,byte s,uint f,UIntPtr e);'; [W.K]::keybd_event(0x5B,0,0,[UIntPtr]::Zero); Start-Sleep -Milliseconds 30; ${vkLine} [W.K]::keybd_event(0x5B,0,2,[UIntPtr]::Zero)`;
        execFile('powershell', ['-NoProfile', '-Command', ps], (err) =>
          resolve({ ok: !err, output: `Pressed ${combo}`, error: err?.message })
        );
        return;
      }

      let modifiers = '';
      let mainKey = '';
      for (const part of parts) {
        const up = part.toUpperCase();
        if (up === 'CTRL' || up === 'CONTROL') modifiers += '^';
        else if (up === 'SHIFT') modifiers += '+';
        else if (up === 'ALT') modifiers += '%';
        else if (winKeyMap[up]) mainKey = winKeyMap[up];
        else if (part.length === 1) mainKey = part.toLowerCase();
        else mainKey = `{${up}}`;
      }
      const sendExpr = `${modifiers}${mainKey}`.replace(/'/g, "''");
      const ps = `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${sendExpr}')`;
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) =>
        resolve({ ok: !err, output: `Pressed ${combo}`, error: err?.message })
      );
    } else if (process.platform === 'linux') {
      const xdoMap = {
        CTRL: 'ctrl', CONTROL: 'ctrl', ALT: 'alt', SHIFT: 'shift',
        WIN: 'Super_L', META: 'Super_L', SUPER: 'Super_L',
        ENTER: 'Return', RETURN: 'Return', ESC: 'Escape', ESCAPE: 'Escape',
        TAB: 'Tab', BACKSPACE: 'BackSpace', DELETE: 'Delete', DEL: 'Delete',
        SPACE: 'space', UP: 'Up', DOWN: 'Down', LEFT: 'Left', RIGHT: 'Right',
        HOME: 'Home', END: 'End', PGUP: 'Prior', PGDN: 'Next',
      };
      const mapped = parts.map((p) => xdoMap[p.toUpperCase()] || (p.length === 1 ? p.toLowerCase() : p)).join('+');
      execFile('xdotool', ['key', mapped], (err) =>
        resolve({ ok: !err, output: `Pressed ${combo}`, error: err?.message })
      );
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native key shortcuts.' });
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
        home: app.getPath('home'),
        capabilities: BRIDGE_CAPABILITIES,
      }));
      return;
    }

    if (req.url === '/execute' && req.method === 'POST') {
      const body = await readBridgeJson(req);
      const { type, value, content, cwd } = body;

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

      if (type === 'open_path') {
        const target = resolvePcPath(value, workspaceDir);
        const errText = await shell.openPath(target);
        res.writeHead(errText ? 500 : 200);
        res.end(JSON.stringify(errText ? { ok: false, error: errText } : { ok: true, output: `Opened ${target}` }));
        return;
      }

      if (type === 'list_dir') {
        const out = listDirectory(value, workspaceDir);
        res.writeHead(out.ok ? 200 : 400);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'read_file') {
        const out = readPcFile(value, workspaceDir);
        res.writeHead(out.ok ? 200 : 400);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'write_file') {
        const dest = resolvePcPath(value || 'output.txt', workspaceDir);
        try {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.writeFileSync(dest, String(content ?? ''), 'utf8');
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, output: `Saved ${dest}` }));
        } catch (err) {
          res.writeHead(500);
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Failed to save file' }));
        }
        return;
      }

      if (type === 'delete_file') {
        const out = await deletePcPath(value, workspaceDir);
        res.writeHead(out.ok ? 200 : 400);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'run_command') {
        const runDir = cwd ? resolvePcPath(cwd, workspaceDir) : workspaceDir;
        const out = await runBridgeCommand(value, runDir);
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

      if (type === 'scroll') {
        const out = await scrollBridgeMouse(value);
        res.writeHead(out.ok ? 200 : 500);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'drag_mouse') {
        const out = await dragBridgeMouse(value);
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

      if (type === 'press_key') {
        const out = await pressBridgeKey(value);
        res.writeHead(out.ok ? 200 : 500);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'clipboard_read') {
        try {
          const text = clipboard.readText() || '';
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, output: text || '(clipboard is empty)' }));
        } catch (err) {
          res.writeHead(500);
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Failed to read clipboard' }));
        }
        return;
      }

      if (type === 'clipboard_write') {
        try {
          const text = String(content ?? value ?? '');
          clipboard.writeText(text);
          res.writeHead(200);
          res.end(JSON.stringify({ ok: true, output: `Copied ${text.length} chars to clipboard` }));
        } catch (err) {
          res.writeHead(500);
          res.end(JSON.stringify({ ok: false, error: err?.message || 'Failed to write clipboard' }));
        }
        return;
      }

      if (type === 'screenshot') {
        const out = await captureDesktopScreenshot(workspaceDir);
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
  const localCheckUrl = `http://127.0.0.1:${port}`;
  // Firebase Auth authorizes "localhost" by default (not "127.0.0.1").
  const url = `http://localhost:${port}`;

  startBuiltinBridgeServer();
  await startInProcessServer(port);
  await waitForServer(localCheckUrl);
  buildAppMenu();

  const iconCandidates =
    process.platform === 'win32'
      ? [path.join(__dirname, 'icon.ico'), path.join(__dirname, '..', 'build', 'icon.ico'), path.join(__dirname, 'icon.png')]
      : [path.join(__dirname, 'icon.png'), path.join(__dirname, '..', 'build', 'icon.png')];
  const windowIcon = iconCandidates.find((p) => fs.existsSync(p));

  if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
    app.setAppUserModelId('com.openagent.desktop');
  }

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'OpenAgent',
    icon: windowIcon,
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
    let isAuthPopup = false;
    try {
      const parsed = new URL(targetUrl);
      const host = parsed.hostname.toLowerCase();
      isAuthPopup =
        parsed.protocol === 'https:' &&
        (host === 'inspiring-hope-n5zxv.firebaseapp.com' ||
          host.endsWith('.firebaseapp.com') ||
          host === 'accounts.google.com' ||
          host === 'apis.google.com' ||
          host.endsWith('.google.com'));
    } catch {
      isAuthPopup = targetUrl === 'about:blank';
    }

    if (isAuthPopup || targetUrl === 'about:blank') {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          parent: mainWindow || undefined,
          icon: windowIcon,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
          },
        },
      };
    }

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
