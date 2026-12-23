import { FontId, LiveBackgroundId, WallpaperId } from '../types';

export const FONT_OPTIONS: Array<{
  id: FontId;
  name: string;
  sample: string;
  previewClass: string;
  rootClass: string;
}> = [
  { id: 'outfit', name: 'Outfit', sample: 'Clean modern geometric', previewClass: 'font-preview-outfit', rootClass: 'font-app-outfit' },
  { id: 'inter', name: 'Inter', sample: 'Sharp interface clarity', previewClass: 'font-preview-inter', rootClass: 'font-app-inter' },
  { id: 'space', name: 'Space Grotesk', sample: 'Tech & cyber display', previewClass: 'font-preview-space', rootClass: 'font-app-space' },
  { id: 'cairo', name: 'Cairo', sample: 'Balanced Arabic & Latin', previewClass: 'font-preview-cairo', rootClass: 'font-app-cairo' },
  { id: 'mono', name: 'JetBrains Mono', sample: 'Code & terminal style', previewClass: 'font-preview-mono', rootClass: 'font-app-mono' },
  { id: 'serif', name: 'Playfair Display', sample: 'Editorial classic serif', previewClass: 'font-preview-serif', rootClass: 'font-app-serif' },
];

export const WALLPAPERS: Array<{
  id: WallpaperId;
  name: string;
  desc?: string;
  tier?: 'classic' | 'studio';
  className: string;
}> = [
  { id: 'carbon', name: 'Carbon Weave', desc: 'Twill fiber', tier: 'studio', className: 'wp-carbon' },
  { id: 'brushed', name: 'Brushed Metal', desc: 'Titanium grain', tier: 'studio', className: 'wp-brushed' },
  { id: 'noise', name: 'Film Grain', desc: '35mm matte', tier: 'studio', className: 'wp-noise' },
  { id: 'linen', name: 'Fine Linen', desc: 'Woven paper', tier: 'studio', className: 'wp-linen' },
  { id: 'marble', name: 'Mineral Stone', desc: 'Soft veining', tier: 'studio', className: 'wp-marble' },
  { id: 'blueprint', name: 'Blueprint', desc: 'Drafting grid', tier: 'studio', className: 'wp-blueprint' },
  { id: 'terrazzo', name: 'Micro Terrazzo', desc: 'Architectural speck', tier: 'studio', className: 'wp-terrazzo' },
  { id: 'hex', name: 'Precision Hex', desc: 'Isometric mesh', tier: 'studio', className: 'wp-hex' },
  { id: 'doodle', name: 'Doodle', desc: 'Sketch pattern', tier: 'classic', className: 'wp-doodle' },
  { id: 'solid', name: 'Calm Solid', desc: 'Pure matte', tier: 'classic', className: 'wp-solid' },
  { id: 'grid', name: 'Grid Dots', desc: 'Clean dot matrix', tier: 'classic', className: 'wp-grid' },
  { id: 'topo', name: 'Topography', desc: 'Contour lines', tier: 'classic', className: 'wp-topo' },
  { id: 'waves', name: 'Waves', desc: 'Layered lines', tier: 'classic', className: 'wp-waves' },
  { id: 'emerald', name: 'Muted Sage', desc: 'Organic tint', tier: 'classic', className: 'wp-emerald' },
  { id: 'sand', name: 'Warm Sand', desc: 'Editorial beige', tier: 'classic', className: 'wp-sand' },
  { id: 'cyper', name: 'Cyper', desc: 'Cinematic red', tier: 'classic', className: 'wp-cyper' },
];

export const LIVE_BACKGROUNDS: Array<{
  id: LiveBackgroundId;
  name: string;
  desc: string;
}> = [
  { id: 'off', name: 'Static', desc: 'Use wallpaper without motion' },
  { id: 'aurora', name: 'Aurora Drift', desc: 'Flowing ambient gradient waves' },
  { id: 'particles', name: 'Starfield Drift', desc: 'Mouse-reactive particle network' },
  { id: 'grid', name: 'Horizon Grid', desc: 'Slow gliding perspective grid' },
  { id: 'matrix', name: 'Signal Rain', desc: 'Minimal falling light streaks' },
  { id: 'waves', name: 'Liquid Contours', desc: 'Layered undulating wave ribbons' },
];

export const copy = {
  brand: 'OpenAgent',
  nav: {
    chat: 'Agent',
    browser: 'Browser',
    skills: 'Skills',
    media: 'Media',
    bridge: 'QR',
    settings: 'Settings',
  },
  common: {
    save: 'Save',
    cancel: 'Cancel',
    reset: 'Reset',
    copy: 'Copy',
    copied: 'Copied',
    download: 'Download',
    run: 'Run',
    stop: 'Stop',
    loading: 'Working...',
    open: 'Open',
    clear: 'Clear',
    light: 'Light',
    dark: 'Dark',
    enabled: 'Enabled',
    disabled: 'Disabled',
  },
  permissions: {
    title: 'Workspace Permissions',
    subtitle:
      'Before OpenAgent begins, choose the permissions the agent may use inside the workspace and optionally via your local desktop bridge.',
    grantAll: 'Grant All & Start',
    continueSelected: 'Continue With Selected',
    browserPrompt: 'Test browser permission',
    grantedLabel: 'Granted',
    deniedLabel: 'Blocked by browser',
    items: {
      mouseControl: {
        title: 'Mouse & Cursor Control',
        desc: 'Move the virtual cursor, click UI targets, and drive remote desktop actions.',
      },
      codeAndTerminal: {
        title: 'Apps & Terminal Execution',
        desc: 'Open real desktop apps (VS Code, Godot, Chrome, etc.) and run build commands via the local bridge.',
      },
      webSearch: {
        title: 'Web Search & Browser',
        desc: 'Run live web research, read URLs, and cite real sources automatically.',
      },
      mediaEditing: {
        title: 'Media & Video Editor',
        desc: 'Build timelines, trim scenes, layer captions and filters, and export plans.',
      },
      microphone: {
        title: 'Microphone & Voice',
        desc: 'Dictate commands hands-free from desktop or your paired phone.',
      },
      camera: {
        title: 'Camera',
        desc: 'Optional visual capture permission for future attachments.',
      },
      screenCapture: {
        title: 'Screen Capture',
        desc: 'Optional real browser screen preview to inspect workflows.',
      },
      notifications: {
        title: 'Notifications & Mobile Alerts',
        desc: 'Alert you when an app launch or build command finishes.',
      },
    },
  },
  chat: {
    placeholder: 'Ask anything: open an app, build a game, search the web, or plan a video edit...',
    send: 'Send',
    voiceStart: 'Voice input',
    voiceStop: 'Stop voice',
    emptyTitle: 'Your dream is real here',
    emptyDesc:
      'Ask to open any real app on your computer (VS Code, Godot, Chrome, Terminal), search the live web, or turn on Skydive mode to drive your real mouse and keyboard.',
    clearChat: 'New session',
    cursorLabel: 'Live cursor',
    sources: 'Sources',
    quickPrompts: [
      'Open VS Code on my computer and start a new Rust game project',
      'Search the latest advances in autonomous computer-use AI agents',
      'Create a 30s calm cinematic reel edit plan for OpenAgent',
      'Open Chrome and search for the best free C++ game engines',
    ],
  },
  media: {
    title: 'Quick Media Studio',
    upload: 'Upload video or image',
    aiPromptPlaceholder: 'Example: A calm 25s monochrome reel introducing OpenAgent...',
    generatePlan: 'Generate Edit Plan',
    exportJson: 'Export JSON',
    addClip: 'Add Clip',
    filter: 'Filter',
    aspect: 'Ratio',
    duration: 'Duration (s)',
    play: 'Play',
    pause: 'Pause',
    caption: 'On-screen caption',
    transition: 'Transition',
    audioCue: 'Audio cue',
    filters: {
      original: 'Original',
      monochrome: 'Monochrome',
      noir: 'High Noir',
      fade: 'Calm Fade',
    },
    noMediaHint:
      'Upload a local video/image or use the built-in motion canvas to preview filters and captions.',
  },
  bridge: {
    title: 'Mobile QR Remote & Native Core',
    subtitle:
      'Scan the QR code to drive OpenAgent from your phone browser with touch and voice, or run the local Rust/C++/Node bridge for real OS app and mouse control.',
    trackpadTitle: 'Touch Trackpad (Mobile Remote)',
    trackpadHint: 'Drag here to glide the live cursor, tap to click.',
    clickBtn: 'Click',
    scrollUp: 'Up',
    scrollDown: 'Down',
    localTitle: 'Local Desktop Companion Bridge',
    localNote:
      'Web browsers restrict direct OS mouse control for security. To launch native desktop apps, drive your real mouse, or use your local NVIDIA_API_KEY, run the bridge script locally with your own .env file.',
    downloadScript: 'Download openagent-bridge.mjs',
    downloadEnv: 'Download .env.example',
    commandLabel: 'Run on your computer',
  },
  settings: {
    title: 'Settings & Appearance',
    appearance: 'Appearance & Wallpaper',
    themeMode: 'Color mode',
    wallpaper: 'Chat wallpaper theme',
    aiEngine: 'NVIDIA NIM Models',
    aiEngineNote:
      'Switch between NVIDIA NIM models or add custom NVIDIA model IDs. Keep NVIDIA_API_KEY strictly in AI Studio Settings > Secrets (or your local .env file on desktop).',
    modelLabel: 'Active model',
    thinkingLabel: 'Reasoning depth',
    cursorSpeed: 'Cursor motion speed',
    speeds: {
      slow: 'Calm (Visual)',
      normal: 'Balanced',
      fast: 'Fast',
    },
    thinking: {
      minimal: 'Minimal',
      low: 'Low',
      medium: 'Medium',
      high: 'High',
    },
    managePermissions: 'Permissions',
    openPermissionsModal: 'Open Permissions Screen',
    serverReady: 'NVIDIA NIM connected',
    serverMissing: 'NVIDIA_API_KEY missing in Secrets',
    localBridgeLink: 'Configure NVIDIA_API_KEY in local bridge',
  },
} as const;

export function getCopy() {
  return copy;
}
