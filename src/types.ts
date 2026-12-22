export type Lang = 'en';
export type ThemeMode = 'light' | 'dark';
export type FontId = 'outfit' | 'inter' | 'space' | 'cairo' | 'mono' | 'serif';
export type WallpaperDim = 'soft' | 'medium' | 'strong';
export type WallpaperId = 'solid' | 'doodle' | 'grid' | 'topo' | 'waves' | 'emerald' | 'sand' | 'cyper';
export type ViewId = 'chat' | 'browser' | 'skills' | 'media' | 'bridge' | 'hack' | 'terminal' | 'settings';
export type ProviderId =
  | 'gemini'
  | 'nvidia'
  | 'openai'
  | 'anthropic'
  | 'groq'
  | 'deepseek'
  | 'openrouter'
  | 'mistral'
  | 'xai'
  | 'ollama';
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
}

export interface ProviderStatus {
  id: ProviderId;
  name: string;
  envVar: string;
  configured: boolean;
  localOnly?: boolean;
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
  type: 'open_app' | 'open_url' | 'run_command' | 'write_file' | 'type_text' | 'move_mouse' | 'click';
  value: string;
  label: string;
  status?: 'pending' | 'running' | 'done' | 'error';
  result?: string;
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

export interface ChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  time: string;
  category?: 'desktop' | 'search' | 'media' | 'chat';
  steps?: AgentStep[];
  osActions?: OsAction[];
  sources?: SearchSource[];
  actionLabel?: string;
  actionView?: ViewId;
  isError?: boolean;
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
  category: 'desktop' | 'search' | 'media' | 'chat';
  title: string;
  summary: string;
  actionQuery: string;
  appToOpen?: string;
  steps: Array<{ label: string; target: CursorTarget }>;
  osActions: OsAction[];
}
