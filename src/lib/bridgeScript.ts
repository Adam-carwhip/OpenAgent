export const COMPANION_BRIDGE_SCRIPT = `#!/usr/bin/env node
/**
 * OpenAgent Local Desktop Companion Bridge
 * Connects the OpenAgent web app directly to your REAL computer:
 *   - Opens any real desktop app (VS Code, Godot, Chrome, Notepad, Explorer, Terminal, etc.)
 *   - Moves mouse & clicks (via PowerShell on Windows, xdotool on Linux)
 *   - Writes files & runs build/test commands inside ./openagent-workspace/
 *   - Supports your own API key & provider locally inside your local .env file
 *
 * Usage:
 *   1. Save .env.example as .env and choose your preferred provider
 *   2. Run: node openagent-bridge.mjs
 */
import http from 'node:http';
import { exec, execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\\r?\\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      if (!process.env[k]) process.env[k] = v;
    }
  }
}

const PORT = Number(process.env.OPENAGENT_BRIDGE_PORT || 4747);
const PROVIDER = process.env.OPENAGENT_PROVIDER || 'gemini';
const WORKSPACE_DIR = path.resolve(process.cwd(), 'openagent-workspace');
if (!fs.existsSync(WORKSPACE_DIR)) fs.mkdirSync(WORKSPACE_DIR, { recursive: true });

function readJson(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch { resolve({}); }
    });
  });
}

function openRealApp(appName) {
  return new Promise((resolve) => {
    const name = String(appName || '').trim();
    if (!name) return resolve({ ok: false, error: 'Missing app name' });

    const lower = name.toLowerCase();
    const isWin = process.platform === 'win32';
    const isMac = process.platform === 'darwin';

    let cmd = '';
    if (lower.includes('vs code') || lower === 'vscode' || lower === 'code') {
      cmd = \`code "\${WORKSPACE_DIR}"\`;
    } else if (isWin) {
      cmd = \`start "" "\${name.replace(/"/g, '')}"\`;
    } else if (isMac) {
      cmd = \`open -a "\${name.replace(/"/g, '')}"\`;
    } else {
      cmd = \`xdg-open "\${name.replace(/"/g, '')}" || \${name.replace(/[^a-zA-Z0-9_-]/g, '')}\`;
    }

    exec(cmd, { timeout: 8000 }, (err, stdout, stderr) => {
      if (err) return resolve({ ok: false, error: stderr || err.message });
      resolve({ ok: true, output: stdout || \`Launched \${name}\` });
    });
  });
}

function runWorkspaceCommand(command) {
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
    const wrappedCmd = isWin ? \`chcp 65001 >nul & \${rawCmd}\` : rawCmd;
    exec(
      wrappedCmd,
      {
        cwd: WORKSPACE_DIR,
        env: utf8Env,
        timeout: 300000,
        maxBuffer: 1024 * 1024 * 10,
      },
      (err, stdout, stderr) => {
        resolve({
          ok: !err,
          exitCode: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
          cwd: WORKSPACE_DIR,
          stdout: String(stdout || ''),
          stderr: String(stderr || (err ? err.message : '')),
        });
      }
    );
  });
}

function moveMouseNative(x, y) {
  return new Promise((resolve) => {
    const px = Math.max(0, Math.round(Number(x) || 0));
    const py = Math.max(0, Math.round(Number(y) || 0));
    if (process.platform === 'win32') {
      const ps = \`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Cursor]::Position = New-Object System.Drawing.Point(\${px},\${py})\`;
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) => resolve({ ok: !err, error: err?.message }));
    } else if (process.platform === 'linux') {
      execFile('xdotool', ['mousemove', String(px), String(py)], (err) => resolve({ ok: !err, error: err?.message }));
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native mouse movement.' });
    }
  });
}

function clickMouseNative(button = 'left') {
  return new Promise((resolve) => {
    const btn = String(button || 'left').toLowerCase();
    if (process.platform === 'win32') {
      const seq = btn === 'right'
        ? '[M]::mouse_event(0x0008,0,0,0,0);[M]::mouse_event(0x0010,0,0,0,0)'
        : btn === 'double'
          ? '[M]::mouse_event(0x0002,0,0,0,0);[M]::mouse_event(0x0004,0,0,0,0);Start-Sleep -Milliseconds 70;[M]::mouse_event(0x0002,0,0,0,0);[M]::mouse_event(0x0004,0,0,0,0)'
          : '[M]::mouse_event(0x0002,0,0,0,0);[M]::mouse_event(0x0004,0,0,0,0)';
      const ps = \`Add-Type -Name M -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void mouse_event(int f,int dx,int dy,int d,int e);'; \${seq}\`;
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) => resolve({ ok: !err, output: \`Clicked (\${btn})\`, error: err?.message }));
    } else if (process.platform === 'linux') {
      const args = btn === 'right' ? ['click', '3'] : btn === 'double' ? ['click', '--repeat', '2', '1'] : ['click', '1'];
      execFile('xdotool', args, (err) => resolve({ ok: !err, output: \`Clicked (\${btn})\`, error: err?.message }));
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native clicks.' });
    }
  });
}

function typeTextNative(text) {
  return new Promise((resolve) => {
    const clean = String(text || '');
    if (!clean) return resolve({ ok: false, error: 'Empty text' });
    if (process.platform === 'win32') {
      const escaped = clean.replace(/([+^%~(){}[\]])/g, '{$1}').replace(/'/g, "''");
      const ps = \`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('\${escaped}')\`;
      execFile('powershell', ['-NoProfile', '-Command', ps], (err) => resolve({ ok: !err, output: 'Typed text into active window', error: err?.message }));
    } else if (process.platform === 'linux') {
      execFile('xdotool', ['type', '--delay', '18', clean], (err) => resolve({ ok: !err, output: 'Typed text into active window', error: err?.message }));
    } else {
      resolve({ ok: false, error: 'Install cliclick on macOS for native typing.' });
    }
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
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
      provider: PROVIDER,
      platform: process.platform,
      workspace: WORKSPACE_DIR,
    }));
    return;
  }

  if (req.url === '/execute' && req.method === 'POST') {
    const body = await readJson(req);
    const { type, value, content } = body;

    if (type === 'open_app') {
      const out = await openRealApp(value);
      res.writeHead(out.ok ? 200 : 500);
      res.end(JSON.stringify(out));
      return;
    }

    if (type === 'open_url') {
      const rawUrl = String(value || '').trim();
      let safeUrl = '';
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
          safeUrl = parsed.toString();
        }
      } catch {
        safeUrl = '';
      }
      if (!safeUrl) {
        res.writeHead(400);
        res.end(JSON.stringify({ ok: false, error: 'Only http:// and https:// URLs are allowed.' }));
        return;
      }
      const isWin = process.platform === 'win32';
      const isMac = process.platform === 'darwin';
      if (isWin) {
        execFile('cmd', ['/c', 'start', '', safeUrl], { timeout: 8000 }, (err) => {
          res.writeHead(err ? 500 : 200);
          res.end(JSON.stringify(err ? { ok: false, error: err.message } : { ok: true, output: \`Opened \${safeUrl}\` }));
        });
      } else if (isMac) {
        execFile('open', [safeUrl], { timeout: 8000 }, (err) => {
          res.writeHead(err ? 500 : 200);
          res.end(JSON.stringify(err ? { ok: false, error: err.message } : { ok: true, output: \`Opened \${safeUrl}\` }));
        });
      } else {
        execFile('xdg-open', [safeUrl], { timeout: 8000 }, (err) => {
          res.writeHead(err ? 500 : 200);
          res.end(JSON.stringify(err ? { ok: false, error: err.message } : { ok: true, output: \`Opened \${safeUrl}\` }));
        });
      }
      return;
    }

    if (type === 'write_file') {
      const rawRel = String(value || 'output.txt').replace(/^[/\\\\]+/, '');
      const dest = path.resolve(WORKSPACE_DIR, rawRel);
      if (!dest.startsWith(WORKSPACE_DIR + path.sep) && dest !== WORKSPACE_DIR) {
        res.writeHead(400);
        res.end(JSON.stringify({ ok: false, error: 'Path outside workspace is not allowed.' }));
        return;
      }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, String(content || ''), 'utf8');
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, output: \`Saved \${dest}\` }));
      return;
    }

    if (type === 'run_command') {
      const out = await runWorkspaceCommand(value);
      res.writeHead(200);
      res.end(JSON.stringify(out));
      return;
    }

    if (type === 'move_mouse') {
      const [x, y] = String(value || '640,360').split(',').map(Number);
      const out = await moveMouseNative(x, y);
      res.writeHead(out.ok ? 200 : 500);
      res.end(JSON.stringify(out));
      return;
    }

    if (type === 'click') {
      const out = await clickMouseNative(value);
      res.writeHead(out.ok ? 200 : 500);
      res.end(JSON.stringify(out));
      return;
    }

    if (type === 'type_text') {
      const out = await typeTextNative(value);
      res.writeHead(out.ok ? 200 : 500);
      res.end(JSON.stringify(out));
      return;
    }

    res.writeHead(400);
    res.end(JSON.stringify({ ok: false, error: \`Unsupported action: \${type}\` }));
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ ok: false, error: 'Route not found' }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(\`OpenAgent Local Bridge listening on http://127.0.0.1:\${PORT}\`);
  console.log(\`Workspace: \${WORKSPACE_DIR}\`);
  console.log(\`Provider: \${PROVIDER}\`);
});
`;

export const COMPANION_ENV_EXAMPLE = `# Choose your preferred provider locally: gemini | nvidia | openai | anthropic | groq | deepseek | openrouter | mistral | xai | ollama
OPENAGENT_PROVIDER="gemini"
OPENAGENT_BRIDGE_PORT="4747"

# Set only the API keys you want to use locally on your computer
GEMINI_API_KEY=""
NVIDIA_API_KEY=""
OPENAI_API_KEY=""
ANTHROPIC_API_KEY=""
GROQ_API_KEY=""
DEEPSEEK_API_KEY=""
OPENROUTER_API_KEY=""
MISTRAL_API_KEY=""
XAI_API_KEY=""
OLLAMA_BASE_URL="http://127.0.0.1:11434"
`;

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
