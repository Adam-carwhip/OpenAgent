import type { ChatMessage, ConversationSummary, LocalDbStatus } from '../types';

const CACHE_KEY = 'openagent.localdb.v1';

interface CachePayload {
  conversations: ConversationSummary[];
  messages: Record<string, ChatMessage[]>;
}

export function makeSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'id';
  const rand = Math.random().toString(36).slice(2, 10);
  return `${cleanPrefix}-${Date.now()}-${rand}`.slice(0, 128);
}

function readCache(): CachePayload {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return { conversations: [], messages: {} };
    const parsed = JSON.parse(raw) as Partial<CachePayload>;
    return {
      conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
      messages: parsed.messages && typeof parsed.messages === 'object' ? parsed.messages : {},
    };
  } catch {
    return { conversations: [], messages: {} };
  }
}

function writeCache(payload: CachePayload): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export async function getLocalDbStatus(): Promise<LocalDbStatus> {
  try {
    const res = await fetch('/api/local-db/status');
    if (res.ok) {
      return (await res.json()) as LocalDbStatus;
    }
  } catch {
    // Fallback to browser cache status
  }
  const cache = readCache();
  const messageCount = Object.values(cache.messages).reduce((acc, list) => acc + list.length, 0);
  return {
    ok: true,
    mode: 'browser-local',
    fileName: 'Browser LocalStorage',
    conversationCount: cache.conversations.length,
    messageCount,
    updatedAtMs: Date.now(),
  };
}

export async function listLocalConversations(): Promise<ConversationSummary[]> {
  try {
    const res = await fetch('/api/local-db/conversations');
    if (res.ok) {
      const data = (await res.json()) as { conversations?: ConversationSummary[] };
      const items = Array.isArray(data.conversations) ? data.conversations : [];
      const cache = readCache();
      writeCache({ ...cache, conversations: items });
      return items;
    }
  } catch {
    // Use local cache fallback
  }
  return [...readCache().conversations].sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export async function loadLocalConversationMessages(conversationId: string): Promise<ChatMessage[]> {
  try {
    const res = await fetch(`/api/local-db/conversations/${encodeURIComponent(conversationId)}/messages`);
    if (res.ok) {
      const data = (await res.json()) as { messages?: ChatMessage[] };
      const msgs = Array.isArray(data.messages) ? data.messages : [];
      const cache = readCache();
      writeCache({ ...cache, messages: { ...cache.messages, [conversationId]: msgs } });
      return msgs;
    }
  } catch {
    // Use local cache fallback
  }
  return readCache().messages[conversationId] ?? [];
}

export async function createLocalConversation(params: {
  id: string;
  title: string;
  preview: string;
  model: string;
}): Promise<ConversationSummary> {
  const now = Date.now();
  const localRecord: ConversationSummary = {
    id: params.id,
    ownerId: 'local',
    title: params.title.trim() || 'New chat',
    lastMessagePreview: params.preview.trim().slice(0, 200),
    messageCount: 0,
    model: params.model,
    createdAtMs: now,
    updatedAtMs: now,
  };

  const cache = readCache();
  writeCache({
    conversations: [localRecord, ...cache.conversations.filter((c) => c.id !== params.id)],
    messages: { ...cache.messages, [params.id]: cache.messages[params.id] ?? [] },
  });

  try {
    const res = await fetch('/api/local-db/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(localRecord),
    });
    if (res.ok) {
      const data = (await res.json()) as { conversation?: ConversationSummary };
      if (data.conversation) return data.conversation;
    }
  } catch {
    // Already persisted in local cache
  }
  return localRecord;
}

export async function updateLocalConversationSummary(params: {
  id: string;
  preview: string;
  messageCount: number;
  model: string;
  title?: string;
}): Promise<void> {
  const cache = readCache();
  const updated = cache.conversations.map((c) =>
    c.id === params.id
      ? {
          ...c,
          title: params.title?.trim() || c.title,
          lastMessagePreview: params.preview.trim().slice(0, 200),
          messageCount: params.messageCount,
          model: params.model,
          updatedAtMs: Date.now(),
        }
      : c
  );
  writeCache({ ...cache, conversations: updated });

  try {
    await fetch(`/api/local-db/conversations/${encodeURIComponent(params.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: params.title,
        lastMessagePreview: params.preview,
        messageCount: params.messageCount,
        model: params.model,
      }),
    });
  } catch {
    // Already persisted in local cache
  }
}

export async function renameLocalConversation(id: string, title: string): Promise<void> {
  const clean = title.trim().slice(0, 120);
  if (!clean) return;
  const cache = readCache();
  writeCache({
    ...cache,
    conversations: cache.conversations.map((c) =>
      c.id === id ? { ...c, title: clean, updatedAtMs: Date.now() } : c
    ),
  });

  try {
    await fetch(`/api/local-db/conversations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: clean }),
    });
  } catch {
    // Already persisted in local cache
  }
}

export async function saveLocalMessage(conversationId: string, message: ChatMessage): Promise<void> {
  const cache = readCache();
  const list = [...(cache.messages[conversationId] ?? [])];
  const idx = list.findIndex((m) => m.id === message.id);
  if (idx >= 0) {
    list[idx] = message;
  } else {
    list.push(message);
  }
  const updatedConvs = cache.conversations.map((c) =>
    c.id === conversationId
      ? {
          ...c,
          messageCount: list.length,
          lastMessagePreview: message.text.trim().slice(0, 200) || c.lastMessagePreview,
          updatedAtMs: Date.now(),
        }
      : c
  );
  writeCache({
    conversations: updatedConvs,
    messages: { ...cache.messages, [conversationId]: list },
  });

  try {
    await fetch(`/api/local-db/conversations/${encodeURIComponent(conversationId)}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });
  } catch {
    // Already persisted in local cache
  }
}

export async function deleteLocalConversation(id: string): Promise<void> {
  const cache = readCache();
  const nextMessages = { ...cache.messages };
  delete nextMessages[id];
  writeCache({
    conversations: cache.conversations.filter((c) => c.id !== id),
    messages: nextMessages,
  });

  try {
    await fetch(`/api/local-db/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  } catch {
    // Already deleted from local cache
  }
}

export async function exportLocalDatabase(): Promise<void> {
  try {
    const res = await fetch('/api/local-db/export');
    if (res.ok) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'openagent-local-backup.json';
      a.click();
      URL.revokeObjectURL(url);
      return;
    }
  } catch {
    // Fallback to exporting local cache
  }
  const blob = new Blob([JSON.stringify(readCache(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'openagent-local-backup.json';
  a.click();
  URL.revokeObjectURL(url);
}

export async function importLocalDatabase(rawJson: string): Promise<{ ok: boolean; count: number; error?: string }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, count: 0, error: 'Invalid JSON backup file.' };
  }
  try {
    const res = await fetch('/api/local-db/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed),
    });
    const data = (await res.json()) as { ok?: boolean; conversationCount?: number; error?: string };
    if (!res.ok) {
      return { ok: false, count: 0, error: data.error || 'Import failed.' };
    }
    const items = await listLocalConversations();
    return { ok: true, count: data.conversationCount ?? items.length };
  } catch {
    const obj = parsed as Partial<CachePayload>;
    if (!Array.isArray(obj.conversations) || !obj.messages) {
      return { ok: false, count: 0, error: 'Backup format is invalid.' };
    }
    writeCache({ conversations: obj.conversations, messages: obj.messages });
    return { ok: true, count: obj.conversations.length };
  }
}

export async function clearLocalDatabase(): Promise<void> {
  writeCache({ conversations: [], messages: {} });
  try {
    await fetch('/api/local-db/clear', { method: 'POST' });
  } catch {
    // Local cache already cleared
  }
}
