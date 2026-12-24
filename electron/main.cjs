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

const DEFAULT_ENV_TEMPLATE = `# OpenAgent local AI provider keys (stored only on this PC)
NVIDIA_API_KEY=""
GEMINI_API_KEY=""
GROQ_API_KEY=""
OPENROUTER_API_KEY=""
`;

function getStandardEnvPath() {
  return path.join(app.getPath('appData'), 'OpenAgent', '.env');
}

function getLocalDbPath() {
  return path.join(app.getPath('appData'), 'OpenAgent', 'data', 'openagent-db.json');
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

const PROVIDER_ENV_VARS = ['NVIDIA_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY'];

function hasAnyProviderKeyInEnvFile(envFile) {
  for (const name of PROVIDER_ENV_VARS) {
    const val = (process.env[name] || '').trim();
    if (val && !val.startsWith('MY_')) return true;
  }
  if (!envFile || !fs.existsSync(envFile)) return false;
  try {
    const content = fs.readFileSync(envFile, 'utf8');
    for (const name of PROVIDER_ENV_VARS) {
      const match = content.match(new RegExp(`^${name}=(.*)$`, 'm'));
      if (!match) continue;
      const val = match[1].trim().replace(/^["']|["']$/g, '').trim();
      if (val && !val.startsWith('MY_')) return true;
    }
    return false;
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
  if (hasAnyProviderKeyInEnvFile(activeEnvFile)) return;
  const result = await dialog.showMessageBox(mainWindow || undefined, {
    type: 'info',
    title: 'OpenAgent AI Setup',
    message: 'No AI provider API key is configured yet.',
    detail: `Add at least one key (NVIDIA, Gemini, Groq, or OpenRouter) in your local .env file:\n${activeEnvFile || getStandardEnvPath()}\n\nAfter saving, click "AI Providers > Reload .env".`,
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
      label: 'AI Providers',
      submenu: [
        {
          label: 'Run API Key Setup Wizard',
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
          label: 'Open Local DB Folder',
          click: () => {
            const dbPath = getLocalDbPath();
            try { fs.mkdirSync(path.dirname(dbPath), { recursive: true }); } catch { /* ignore */ }
            shell.openPath(path.dirname(dbPath));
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
            const readyList = Array.isArray(data?.providers)
              ? data.providers.filter((p) => p.configured).map((p) => p.name).join(', ')
              : '';
            dialog.showMessageBox(mainWindow || undefined, {
              type: data?.configured ? 'info' : 'warning',
              title: 'OpenAgent',
              message: data?.configured
                ? `Loaded providers: ${readyList || 'Ready'}`
                : 'No provider API keys found in .env yet.',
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
  process.env.OPENAGENT_DB_PATH = getLocalDbPath();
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
  'open_in_app',
  'open_url',
  'open_path',
  'list_windows',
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
  'draw_path',
  'focus_window',
  'wait',
  'screen_info',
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

const EXTERNAL_APP_SPECS = [
  {
    id: 'capcut',
    name: 'CapCut',
    category: 'video',
    aliases: ['capcut', 'cap cut'],
    windowTitle: 'CapCut',
    winPaths: ['%LOCALAPPDATA%\\CapCut\\Apps\\CapCut.exe', '%LOCALAPPDATA%\\CapCut\\CapCut.exe', '%ProgramFiles%\\CapCut\\CapCut.exe'],
    winFallback: 'CapCut',
    macName: 'CapCut',
    linuxBins: ['capcut'],
  },
  {
    id: 'premiere',
    name: 'Premiere Pro',
    category: 'video',
    aliases: ['premiere', 'premiere pro', 'adobe premiere', 'adobe premiere pro'],
    windowTitle: 'Premiere Pro',
    winGlobDirs: [{ base: '%ProgramFiles%\\Adobe', prefix: 'Adobe Premiere Pro', rel: 'Adobe Premiere Pro.exe' }],
    winFallback: 'Adobe Premiere Pro',
    macName: 'Adobe Premiere Pro',
    linuxBins: [],
  },
  {
    id: 'davinci',
    name: 'DaVinci Resolve',
    category: 'video',
    aliases: ['davinci', 'resolve', 'davinci resolve'],
    windowTitle: 'DaVinci Resolve',
    winPaths: ['%ProgramFiles%\\Blackmagic Design\\DaVinci Resolve\\Resolve.exe'],
    winFallback: 'Resolve',
    macName: 'DaVinci Resolve',
    linuxBins: ['/opt/resolve/bin/resolve'],
  },
  {
    id: 'aftereffects',
    name: 'After Effects',
    category: 'video',
    aliases: ['after effects', 'aftereffects', 'ae', 'adobe after effects'],
    windowTitle: 'After Effects',
    winGlobDirs: [{ base: '%ProgramFiles%\\Adobe', prefix: 'Adobe After Effects', rel: 'Support Files\\AfterFX.exe' }],
    winFallback: 'AfterFX',
    macName: 'Adobe After Effects',
    linuxBins: [],
  },
  {
    id: 'shotcut',
    name: 'Shotcut',
    category: 'video',
    aliases: ['shotcut'],
    windowTitle: 'Shotcut',
    winPaths: ['%ProgramFiles%\\Shotcut\\shotcut.exe'],
    winFallback: 'shotcut',
    macName: 'Shotcut',
    linuxBins: ['shotcut'],
  },
  {
    id: 'obs',
    name: 'OBS Studio',
    category: 'video',
    aliases: ['obs', 'obs studio'],
    windowTitle: 'OBS',
    winPaths: ['%ProgramFiles%\\obs-studio\\bin\\64bit\\obs64.exe'],
    winFallback: 'obs64',
    macName: 'OBS',
    linuxBins: ['obs'],
  },
  {
    id: 'mspaint',
    name: 'MS Paint',
    category: 'draw',
    aliases: ['paint', 'ms paint', 'mspaint', 'mspaint.exe'],
    windowTitle: 'Paint',
    winPaths: ['C:\\Windows\\System32\\mspaint.exe', '%LOCALAPPDATA%\\Microsoft\\WindowsApps\\mspaint.exe'],
    winFallback: 'mspaint.exe',
    macName: 'Preview',
    linuxBins: ['pinta', 'kolourpaint'],
  },
  {
    id: 'photoshop',
    name: 'Photoshop',
    category: 'draw',
    aliases: ['photoshop', 'ps', 'adobe photoshop'],
    windowTitle: 'Photoshop',
    winGlobDirs: [{ base: '%ProgramFiles%\\Adobe', prefix: 'Adobe Photoshop', rel: 'Photoshop.exe' }],
    winFallback: 'Photoshop',
    macName: 'Adobe Photoshop',
    linuxBins: [],
  },
  {
    id: 'krita',
    name: 'Krita',
    category: 'draw',
    aliases: ['krita'],
    windowTitle: 'Krita',
    winPaths: ['%ProgramFiles%\\Krita (x64)\\bin\\krita.exe', '%ProgramFiles%\\Krita\\bin\\krita.exe'],
    winFallback: 'krita',
    macName: 'Krita',
    linuxBins: ['krita'],
  },
  {
    id: 'illustrator',
    name: 'Illustrator',
    category: 'draw',
    aliases: ['illustrator', 'ai', 'adobe illustrator'],
    windowTitle: 'Illustrator',
    winGlobDirs: [{ base: '%ProgramFiles%\\Adobe', prefix: 'Adobe Illustrator', rel: 'Support Files\\Contents\\Windows\\Illustrator.exe' }],
    winFallback: 'Illustrator',
    macName: 'Adobe Illustrator',
    linuxBins: [],
  },
  {
    id: 'gimp',
    name: 'GIMP',
    category: 'draw',
    aliases: ['gimp'],
    windowTitle: 'GIMP',
    winGlobDirs: [{ base: '%ProgramFiles%', prefix: 'GIMP', rel: 'bin\\gimp-2.10.exe' }],
    winPaths: ['%LOCALAPPDATA%\\Programs\\GIMP 2\\bin\\gimp-2.10.exe'],
    winFallback: 'gimp',
    macName: 'GIMP',
    linuxBins: ['gimp'],
  },
  {
    id: 'figma',
    name: 'Figma',
    category: 'draw',
    aliases: ['figma'],
    windowTitle: 'Figma',
    winPaths: ['%LOCALAPPDATA%\\Figma\\Figma.exe'],
    winFallback: 'Figma',
    macName: 'Figma',
    linuxBins: ['figma-linux'],
  },
  {
    id: 'autocad',
    name: 'AutoCAD',
    category: 'cad',
    aliases: ['autocad', 'acad', 'auto cad'],
    windowTitle: 'AutoCAD',
    winGlobDirs: [{ base: '%ProgramFiles%\\Autodesk', prefix: 'AutoCAD', rel: 'acad.exe' }],
    winFallback: 'acad',
    macName: 'AutoCAD',
    linuxBins: [],
  },
  {
    id: 'freecad',
    name: 'FreeCAD',
    category: 'cad',
    aliases: ['freecad', 'free cad'],
    windowTitle: 'FreeCAD',
    winGlobDirs: [{ base: '%ProgramFiles%', prefix: 'FreeCAD', rel: 'bin\\FreeCAD.exe' }],
    winPaths: ['%LOCALAPPDATA%\\Programs\\FreeCAD 0.21\\bin\\FreeCAD.exe', '%LOCALAPPDATA%\\Programs\\FreeCAD 1.0\\bin\\FreeCAD.exe'],
    winFallback: 'FreeCAD',
    macName: 'FreeCAD',
    linuxBins: ['freecad', 'FreeCAD'],
  },
  {
    id: 'blender',
    name: 'Blender',
    category: 'cad',
    aliases: ['blender', 'blender 3d'],
    windowTitle: 'Blender',
    winGlobDirs: [{ base: '%ProgramFiles%\\Blender Foundation', prefix: 'Blender', rel: 'blender.exe' }],
    winFallback: 'blender',
    macName: 'Blender',
    linuxBins: ['blender'],
  },
  {
    id: 'librecad',
    name: 'LibreCAD',
    category: 'cad',
    aliases: ['librecad', 'libre cad'],
    windowTitle: 'LibreCAD',
    winPaths: ['%ProgramFiles(x86)%\\LibreCAD\\LibreCAD.exe', '%ProgramFiles%\\LibreCAD\\LibreCAD.exe'],
    winFallback: 'LibreCAD',
    macName: 'LibreCAD',
    linuxBins: ['librecad'],
  },
  {
    id: 'fusion360',
    name: 'Fusion 360',
    category: 'cad',
    aliases: ['fusion', 'fusion 360', 'fusion360'],
    windowTitle: 'Fusion',
    winPaths: ['%LOCALAPPDATA%\\Autodesk\\webdeploy\\production\\FusionLauncher.exe'],
    winFallback: 'FusionLauncher',
    macName: 'Autodesk Fusion',
    linuxBins: [],
  },
  {
    id: 'solidworks',
    name: 'SolidWorks',
    category: 'cad',
    aliases: ['solidworks', 'solid works'],
    windowTitle: 'SOLIDWORKS',
    winGlobDirs: [{ base: '%ProgramFiles%\\SOLIDWORKS Corp', prefix: 'SOLIDWORKS', rel: 'SLDWORKS.exe' }],
    winFallback: 'SLDWORKS',
    macName: '',
    linuxBins: [],
  },
  {
    id: 'vscode',
    name: 'VS Code',
    category: 'general',
    aliases: ['vs code', 'vscode', 'code'],
    windowTitle: 'Visual Studio Code',
    winPaths: ['%LOCALAPPDATA%\\Programs\\Microsoft VS Code\\Code.exe', '%ProgramFiles%\\Microsoft VS Code\\Code.exe'],
    winFallback: 'code',
    macName: 'Visual Studio Code',
    linuxBins: ['code'],
  },
  {
    id: 'chrome',
    name: 'Chrome',
    category: 'general',
    aliases: ['chrome', 'google chrome'],
    windowTitle: 'Chrome',
    winPaths: ['%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe', '%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe'],
    winFallback: 'chrome',
    macName: 'Google Chrome',
    linuxBins: ['google-chrome', 'chromium'],
  },
  {
    id: 'notepad',
    name: 'Notepad',
    category: 'general',
    aliases: ['notepad', 'notepad.exe'],
    windowTitle: 'Notepad',
    winPaths: ['C:\\Windows\\System32\\notepad.exe'],
    winFallback: 'notepad.exe',
    macName: 'TextEdit',
    linuxBins: ['gedit', 'kate'],
  },
];

function expandWinEnv(raw) {
  const homeDir = app.getPath('home') || os.homedir();
  return String(raw || '')
    .replace(/%USERPROFILE%/gi, homeDir)
    .replace(/%LOCALAPPDATA%/gi, process.env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local'))
    .replace(/%APPDATA%/gi, app.getPath('appData'))
    .replace(/%ProgramFiles\(x86\)%/gi, process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)')
    .replace(/%ProgramFiles%/gi, process.env.ProgramFiles || 'C:\\Program Files');
}

function resolveExternalAppPath(spec) {
  if (!spec) return '';
  if (process.platform === 'win32') {
    if (Array.isArray(spec.winPaths)) {
      for (const candidate of spec.winPaths) {
        const expanded = expandWinEnv(candidate);
        if (expanded && fs.existsSync(expanded)) return expanded;
      }
    }
    if (Array.isArray(spec.winGlobDirs)) {
      for (const rule of spec.winGlobDirs) {
        try {
          const base = expandWinEnv(rule.base);
          if (!fs.existsSync(base)) continue;
          const entries = fs
            .readdirSync(base, { withFileTypes: true })
            .filter((d) => d.isDirectory() && d.name.toLowerCase().startsWith(rule.prefix.toLowerCase()))
            .sort((a, b) => b.name.localeCompare(a.name));
          for (const ent of entries) {
            const full = path.join(base, ent.name, rule.rel);
            if (fs.existsSync(full)) return full;
          }
        } catch {
          // ignore unreadable dir
        }
      }
    }
    // Check CapCut versioned subfolder (%LOCALAPPDATA%\CapCut\Apps\<ver>\CapCut.exe)
    if (spec.id === 'capcut') {
      try {
        const base = expandWinEnv('%LOCALAPPDATA%\\CapCut\\Apps');
        if (fs.existsSync(base)) {
          const vers = fs
            .readdirSync(base, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .sort((a, b) => b.name.localeCompare(a.name));
          for (const v of vers) {
            const exe = path.join(base, v.name, 'CapCut.exe');
            if (fs.existsSync(exe)) return exe;
          }
        }
      } catch {
        // ignore
      }
    }
    return '';
  }

  if (process.platform === 'darwin' && spec.macName) {
    const macApp = `/Applications/${spec.macName}.app`;
    return fs.existsSync(macApp) ? macApp : '';
  }

  if (Array.isArray(spec.linuxBins)) {
    const pathDirs = (process.env.PATH || '').split(':').filter(Boolean);
    for (const bin of spec.linuxBins) {
      if (bin.startsWith('/')) {
        if (fs.existsSync(bin)) return bin;
      } else {
        for (const dir of pathDirs) {
          const candidate = path.join(dir, bin);
          if (fs.existsSync(candidate)) return candidate;
        }
      }
    }
  }
  return '';
}

function findAppSpec(rawName) {
  const lower = String(rawName || '').trim().toLowerCase();
  if (!lower) return null;
  return (
    EXTERNAL_APP_SPECS.find(
      (s) => s.id === lower || s.name.toLowerCase() === lower || s.aliases.includes(lower)
    ) ||
    EXTERNAL_APP_SPECS.find(
      (s) => lower.includes(s.id) || s.aliases.some((a) => lower.includes(a))
    ) ||
    null
  );
}

function discoverExternalApps() {
  return EXTERNAL_APP_SPECS.map((spec) => {
    const resolvedPath = resolveExternalAppPath(spec);
    return {
      id: spec.id,
      name: spec.name,
      category: spec.category,
      windowTitle: spec.windowTitle,
      installed: Boolean(resolvedPath),
      path: resolvedPath || undefined,
    };
  });
}

function listOpenWindows() {
  return new Promise((resolve) => {
    if (process.platform === 'win32') {
      const ps = `Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | Select-Object -ExpandProperty MainWindowTitle | Sort-Object -Unique`;
      execFile('powershell', ['-NoProfile', '-Command', ps], { timeout: 6000 }, (err, stdout) => {
        if (err) return resolve({ ok: false, windows: [], error: err.message });
        const windows = String(stdout || '')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .slice(0, 60);
        resolve({ ok: true, windows });
      });
    } else if (process.platform === 'linux') {
      execFile('wmctrl', ['-l'], { timeout: 4000 }, (err, stdout) => {
        if (err) return resolve({ ok: true, windows: [] });
        const windows = String(stdout || '')
          .split(/\r?\n/)
          .map((line) => line.split(/\s+/).slice(3).join(' ').trim())
          .filter(Boolean)
          .slice(0, 60);
        resolve({ ok: true, windows });
      });
    } else {
      resolve({ ok: true, windows: [] });
    }
  });
}

function openDesktopApp(appName, workspaceDir, fileToOpen) {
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
    if (folderAliases[lower] && !fileToOpen) {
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

    const spec = findAppSpec(clean);
    const resolvedExe = spec ? resolveExternalAppPath(spec) : '';
    const resolvedFile = fileToOpen ? resolvePcPath(fileToOpen, workspaceDir) : '';

    if (resolvedExe && (isWin || process.platform === 'linux')) {
      try {
        const args = resolvedFile ? [resolvedFile] : spec?.id === 'vscode' ? [workspaceDir] : [];
        const child = spawn(resolvedExe, args, {
          cwd: workspaceDir,
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        resolve({
          ok: true,
          output: resolvedFile
            ? `Launched ${spec.name} with ${path.basename(resolvedFile)}`
            : `Launched ${spec.name} (${resolvedExe})`,
        });
        return;
      } catch (err) {
        // Fall through to shell launch
      }
    }

    // If a file was requested and the specific exe wasn't found, open with OS default app
    if (resolvedFile && fs.existsSync(resolvedFile)) {
      shell.openPath(resolvedFile).then((errText) => {
        resolve(
          errText
            ? { ok: false, error: errText }
            : { ok: true, output: `Opened ${path.basename(resolvedFile)} with default PC app` }
        );
      });
      return;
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
      const targetApp = spec?.winFallback || winAliases[lower] || clean;
      cmd = resolvedFile ? `start "" "${targetApp}" "${resolvedFile}"` : `start "" "${targetApp}"`;
    } else if (isMac) {
      const macTarget = spec?.macName || clean;
      cmd = resolvedFile ? `open -a "${macTarget}" "${resolvedFile}"` : `open -a "${macTarget}"`;
    } else {
      cmd = resolvedFile ? `xdg-open "${resolvedFile}"` : `xdg-open "${clean}" || ${clean.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    }

    exec(cmd, { timeout: 8000 }, (err, stdout, stderr) => {
      if (err) return resolve({ ok: false, error: stderr || err.message });
      resolve({ ok: true, output: stdout || `Launched ${spec?.name || clean}` });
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

function parseBridgePoints(spec) {
  if (Array.isArray(spec)) {
    return spec
      .slice(0, 400)
      .map((p) => {
        if (Array.isArray(p) && p.length >= 2) return [Math.max(0, Math.round(Number(p[0]) || 0)), Math.max(0, Math.round(Number(p[1]) || 0))];
        if (p && typeof p === 'object') return [Math.max(0, Math.round(Number(p.x) || 0)), Math.max(0, Math.round(Number(p.y) || 0))];
        return null;
      })
      .filter(Boolean);
  }
  const raw = String(spec || '').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) {
    try {
      return parseBridgePoints(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  return raw
    .split(/[;|]/)
    .slice(0, 400)
    .map((pair) => {
      const m = pair.trim().match(/^(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)$/);
      if (!m) return null;
      return [Math.max(0, Math.min(10000, Math.round(Number(m[1])))), Math.max(0, Math.min(10000, Math.round(Number(m[2]))))];
    })
    .filter(Boolean);
}

function drawBridgePath(spec) {
  return new Promise((resolve) => {
    const pts = parseBridgePoints(spec);
    if (pts.length < 2) {
      return resolve({ ok: false, error: 'Provide at least 2 points ("x1,y1;x2,y2;...") for draw_path.' });
    }
    if (process.platform === 'win32') {
      const encoded = pts.map(([x, y]) => `${x},${y}`).join(';');
      const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Name M -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int dx,int dy,int d,int e);'
$raw = '${encoded}'.Split(';')
$first = $raw[0].Split(',')
[System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point([int]$first[0],[int]$first[1])
Start-Sleep -Milliseconds 35
[W.M]::mouse_event(0x0002,0,0,0,0)
Start-Sleep -Milliseconds 20
for ($i = 1; $i -lt $raw.Length; $i++) {
  $p = $raw[$i].Split(',')
  [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point([int]$p[0],[int]$p[1])
  Start-Sleep -Milliseconds 8
}
Start-Sleep -Milliseconds 20
[W.M]::mouse_event(0x0004,0,0,0,0)
`.trim();
      execFile('powershell', ['-NoProfile', '-Command', ps], { timeout: 25000 }, (err) =>
        resolve({ ok: !err, output: `Drew smooth stroke (${pts.length} pts)`, error: err?.message })
      );
    } else if (process.platform === 'linux') {
      const args = ['mousemove', String(pts[0][0]), String(pts[0][1]), 'mousedown', '1'];
      for (let i = 1; i < pts.length; i++) {
        args.push('mousemove', String(pts[i][0]), String(pts[i][1]));
      }
      args.push('mouseup', '1');
      execFile('xdotool', args, { timeout: 25000 }, (err) =>
        resolve({ ok: !err, output: `Drew smooth stroke (${pts.length} pts)`, error: err?.message })
      );
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native drawing paths.' });
    }
  });
}

function focusBridgeWindow(rawTitle) {
  return new Promise((resolve) => {
    const clean = String(rawTitle || '').replace(/[^a-zA-Z0-9 ._-]/g, '').trim().slice(0, 64);
    if (!clean) return resolve({ ok: false, error: 'Missing window title' });
    if (process.platform === 'win32') {
      const ps = `
Add-Type -Name W -Namespace OA -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
$p = Get-Process | Where-Object { $_.MainWindowTitle -like '*${clean}*' } | Select-Object -First 1
if ($p -and $p.MainWindowHandle -ne 0) {
  [OA.W]::ShowWindow($p.MainWindowHandle, 3) | Out-Null
  [OA.W]::SetForegroundWindow($p.MainWindowHandle) | Out-Null
  exit 0
}
$ws = New-Object -ComObject WScript.Shell
if ($ws.AppActivate('${clean}')) { exit 0 } else { exit 1 }
`.trim();
      execFile('powershell', ['-NoProfile', '-Command', ps], { timeout: 6000 }, (err) =>
        resolve({ ok: !err, output: !err ? `Focused & maximized ${clean}` : undefined, error: err ? `Window "${clean}" not found` : undefined })
      );
    } else if (process.platform === 'linux') {
      execFile('wmctrl', ['-ia', clean], { timeout: 5000 }, () => {
        execFile('wmctrl', ['-a', clean], { timeout: 5000 }, (err) =>
          resolve({ ok: !err, output: !err ? `Focused ${clean}` : undefined, error: err?.message })
        );
      });
    } else {
      resolve({ ok: false, error: 'Window focus not supported on this OS.' });
    }
  });
}

function getBridgeScreenInfo() {
  try {
    const primary = screen.getPrimaryDisplay();
    const cursor = screen.getCursorScreenPoint();
    return {
      ok: true,
      width: primary?.bounds?.width || 1920,
      height: primary?.bounds?.height || 1080,
      scaleFactor: primary?.scaleFactor || 1,
      cursorX: cursor?.x || 0,
      cursorY: cursor?.y || 0,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to read display metrics' };
  }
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

    if (req.url === '/screen' && req.method === 'GET') {
      const info = getBridgeScreenInfo();
      res.writeHead(info.ok ? 200 : 500);
      res.end(JSON.stringify(info));
      return;
    }

    if (req.url === '/apps' && req.method === 'GET') {
      const apps = discoverExternalApps();
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, platform: process.platform, apps }));
      return;
    }

    if (req.url === '/windows' && req.method === 'GET') {
      const out = await listOpenWindows();
      res.writeHead(out.ok ? 200 : 500);
      res.end(JSON.stringify(out));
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

      if (type === 'open_in_app') {
        const [appPart, ...fileParts] = String(value || '').split('|');
        const filePart = (content ? String(content) : fileParts.join('|')).trim();
        const out = await openDesktopApp(appPart.trim(), workspaceDir, filePart);
        res.writeHead(out.ok ? 200 : 500);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'list_windows') {
        const out = await listOpenWindows();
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

      if (type === 'draw_path') {
        const out = await drawBridgePath(content ?? value);
        res.writeHead(out.ok ? 200 : 500);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'focus_window') {
        const out = await focusBridgeWindow(value);
        res.writeHead(out.ok ? 200 : 404);
        res.end(JSON.stringify(out));
        return;
      }

      if (type === 'wait') {
        const ms = Math.max(50, Math.min(15000, Math.round(Number(value) || 400)));
        await new Promise((r) => setTimeout(r, ms));
        res.writeHead(200);
        res.end(JSON.stringify({ ok: true, output: `Waited ${ms}ms` }));
        return;
      }

      if (type === 'screen_info') {
        const out = getBridgeScreenInfo();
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
