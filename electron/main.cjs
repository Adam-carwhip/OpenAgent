const { app, BrowserWindow, shell, dialog, Menu } = require('electron');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { pathToFileURL } = require('node:url');

app.setName('OpenAgent');

let mainWindow = null;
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

async function createWindow() {
  const port = await getFreePort(3000);
  const url = `http://127.0.0.1:${port}`;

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

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
