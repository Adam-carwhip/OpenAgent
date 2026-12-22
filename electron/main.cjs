const { app, BrowserWindow, shell, dialog } = require('electron');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let startupErrorShown = false;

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

function resolveEnvFile() {
  const candidates = [
    path.join(path.dirname(process.execPath), '.env'),
    path.join(app.getPath('userData'), '.env'),
    path.join(app.getAppPath(), '.env'),
  ];
  return candidates.find((file) => fs.existsSync(file)) || '';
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

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: 'OpenAgent',
    autoHideMenuBar: true,
    backgroundColor: '#0b0b0c',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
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
