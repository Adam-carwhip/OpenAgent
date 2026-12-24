export type Lang = 'en';
export type ThemeMode = 'light' | 'dark';
export type FontId = 'outfit' | 'inter' | 'space' | 'cairo' | 'mono' | 'serif';
export type WallpaperDim = 'soft' | 'medium' | 'strong';
export type WallpaperId =
  | 'solid'
  | 'doodle'
  | 'grid'
  | 'topo'
  | 'waves'
  | 'emerald'
  | 'sand'
  | 'cyper'
  | 'carbon'
  | 'linen'
  | 'marble'
  | 'terrazzo'
  | 'blueprint'
  | 'brushed'
  | 'noise'
  | 'hex';
export type LiveBackgroundId = 'off' | 'aurora' | 'particles' | 'grid' | 'matrix' | 'waves';
export type ViewId = 'chat' | 'browser' | 'editor' | 'skydive' | 'providers' | 'skills' | 'media' | 'hack' | 'terminal' | 'settings';
export type ProviderId = 'nvidia' | 'gemini' | 'groq' | 'openrouter';
export type ModelId = string;
export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';
export type CursorTarget = 'chat' | 'browser' | 'timeline' | 'desktop';

export interface AiModelProfile {
  id: string;
  provider: ProviderId;
  model: string;
  label: string;
  description: string;
  custom?: boolean;
  freeTier?: boolean;
  rank?: number;
  bestFor?: string;
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  envVar: string;
  configured: boolean;
  localOnly?: boolean;
  keyUrl?: string;
  freeTierNote?: string;
  defaultModel?: string;
  rank?: number;
  bestFor?: string;
  strengths?: string[];
}

export interface AutoRouteEntry {
  task: string;
  label: string;
  description: string;
  activeProvider: ProviderId | null;
  activeProviderName: string | null;
  activeModel: string | null;
  preferredChain: Array<{
    provider: ProviderId;
    providerName: string;
    model: string;
    configured: boolean;
  }>;
}

export interface LocalDbStatus {
  ok: boolean;
  mode: 'local-file' | 'browser-local';
  fileName: string;
  conversationCount: number;
  messageCount: number;
  updatedAtMs: number;
}

export interface PermissionState {
  mouseControl: boolean;
  codeAndTerminal: boolean;
  webSearch: boolean;
  mediaEditing: boolean;
  microphone: boolean;
  camera: boolean;
  screenCapture: boolean;
  notifications: boolean;
}

export interface OsAction {
  type:
    | 'open_app'
    | 'open_url'
    | 'open_path'
    | 'run_command'
    | 'read_file'
    | 'write_file'
    | 'list_dir'
    | 'delete_file'
    | 'type_text'
    | 'press_key'
    | 'move_mouse'
    | 'click'
    | 'scroll'
    | 'drag_mouse'
    | 'draw_path'
    | 'focus_window'
    | 'wait'
    | 'screen_info'
    | 'clipboard_read'
    | 'clipboard_write'
    | 'screenshot';
  value: string;
  label: string;
  status?: 'pending' | 'running' | 'done' | 'error';
  result?: string;
  imageDataUrl?: string;
}

export type SkydiveSpeed = 'slow' | 'normal' | 'fast';

export interface SkydiveLogItem {
  id: string;
  label: string;
  detail: string;
  status: 'pending' | 'running' | 'done' | 'error';
  kind: 'move' | 'draw' | 'click' | 'type' | 'key' | 'wait' | 'vision' | 'edit';
  time: string;
  imageDataUrl?: string;
}

export interface CursorTrailPoint {
  x: number;
  y: number;
  at: number;
  drawing?: boolean;
}

export interface SearchSource {
  url: string;
  title?: string;
}

export interface AgentStep {
  label: string;
  target: CursorTarget;
  status: 'pending' | 'running' | 'done' | 'error';
}

export interface PlanQuestion {
  id: string;
  question: string;
  options: string[];
  allowCustom?: boolean;
}

export interface AgentPlanData {
  kind: 'code' | 'video';
  title: string;
  summary: string;
  steps: string[];
  files: string[];
  questions: PlanQuestion[];
}

export interface EditorFile {
  name: string;
  language: string;
  content: string;
}

export interface EditorTab {
  id: string;
  title: string;
  kind: 'code' | 'video';
  prompt: string;
  status: 'planning' | 'writing' | 'ready' | 'error';
  currentAction: string;
  files: EditorFile[];
  activeFile: string;
  createdAt: number;
  error?: string;
  aspectRatio?: '16:9' | '9:16' | '1:1';
  messageId?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  time: string;
  category?: 'desktop' | 'search' | 'media' | 'code' | 'video' | 'chat';
  steps?: AgentStep[];
  osActions?: OsAction[];
  sources?: SearchSource[];
  actionLabel?: string;
  actionView?: ViewId;
  liveStatus?: string;
  liveBusy?: boolean;
  codeTabId?: string;
  codeTabKind?: 'code' | 'video';
  planData?: AgentPlanData;
  planStatus?: 'awaiting' | 'building' | 'done' | 'skipped';
  planAnswers?: Record<string, string>;
  isError?: boolean;
}

export interface ConversationSummary {
  id: string;
  ownerId: string;
  title: string;
  lastMessagePreview: string;
  messageCount: number;
  model: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface MediaClip {
  id: string;
  label: string;
  startSec: number;
  endSec: number;
  caption: string;
  transition: string;
  audioCue: string;
}

export interface MediaProject {
  title: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  filterPreset: 'original' | 'monochrome' | 'noir' | 'fade';
  summary: string;
  durationSec: number;
  clips: MediaClip[];
}

export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  instruction: string;
  enabled: boolean;
  builtIn?: boolean;
}

export interface AgentPlugin {
  id: string;
  name: string;
  description: string;
  kind: 'browser' | 'media' | 'bridge' | 'webhook';
  endpoint?: string;
  enabled: boolean;
  builtIn?: boolean;
}

export interface AgentTool {
  id: string;
  name: string;
  description: string;
  kind: 'command' | 'url' | 'app';
  template: string;
  enabled: boolean;
  builtIn?: boolean;
}

export interface AgentPlanResponse {
  category: 'desktop' | 'search' | 'media' | 'code' | 'video' | 'chat';
  title: string;
  summary: string;
  actionQuery: string;
  appToOpen?: string;
  steps: Array<{ label: string; target: CursorTarget }>;
  osActions: OsAction[];
}
