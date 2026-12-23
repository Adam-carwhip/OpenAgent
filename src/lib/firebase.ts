import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { ChatMessage, ConversationSummary } from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

// Blueprint validation constants (mirrors firebase-blueprint.json verbatim)
const ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const MAX_ID_LEN = 128;
const MAX_DISPLAY_NAME = 100;
const MAX_EMAIL = 160;
const MAX_PHOTO_URL = 500;
const MAX_TITLE = 120;
const MAX_PREVIEW = 200;
const MAX_MODEL = 120;
const MAX_MESSAGE_COUNT = 5000;
const MAX_TEXT = 32000;
const MAX_TIME_LABEL = 32;
const MAX_ACTION_LABEL = 80;
const MAX_ACTION_VIEW = 32;
const MAX_STEPS = 15;
const MAX_OS_ACTIONS = 15;
const MAX_SOURCES = 10;

export function makeSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12) || 'id';
  const rand = Math.random().toString(36).slice(2, 10);
  return `${cleanPrefix}-${Date.now()}-${rand}`.slice(0, MAX_ID_LEN);
}

function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '-').slice(0, MAX_ID_LEN);
  return ID_PATTERN.test(cleaned) && cleaned.length >= 1 ? cleaned : makeSafeId(fallbackPrefix);
}

function clampStr(raw: unknown, maxLen: number): string {
  return String(raw ?? '').slice(0, maxLen);
}

function tsToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (val && typeof val === 'object' && 'toMillis' in val && typeof (val as { toMillis: unknown }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export async function signInWithGoogle(): Promise<User | null> {
  const cred = await signInWithPopup(auth, googleProvider);
  if (cred.user) {
    await upsertUserProfile(cred.user);
  }
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

export async function upsertUserProfile(user: User): Promise<void> {
  if (!user.emailVerified) return;
  const uid = sanitizeId(user.uid, 'usr');
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    const baseData = {
      displayName: clampStr(user.displayName || '', MAX_DISPLAY_NAME),
      email: clampStr(user.email || '', MAX_EMAIL),
      photoURL: clampStr(user.photoURL || '', MAX_PHOTO_URL),
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(ref, {
        uid,
        ...baseData,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, baseData);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeConversations(
  ownerId: string,
  onData: (items: ConversationSummary[]) => void
): Unsubscribe {
  const colPath = 'conversations';
  const q = query(
    collection(db, colPath),
    where('ownerId', '==', ownerId),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: ConversationSummary[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId ?? ''),
          title: String(data.title ?? 'Untitled chat'),
          lastMessagePreview: String(data.lastMessagePreview ?? ''),
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
          model: String(data.model ?? ''),
          createdAtMs: tsToMs(data.createdAt),
          updatedAtMs: tsToMs(data.updatedAt),
        };
      });
      items.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  );
}

export async function loadConversationMessages(
  conversationId: string,
  ownerId: string
): Promise<ChatMessage[]> {
  const safeConvId = sanitizeId(conversationId, 'conv');
  const colPath = `conversations/${safeConvId}/messages`;
  try {
    const q = query(
      collection(db, 'conversations', safeConvId, 'messages'),
      where('ownerId', '==', ownerId),
      limit(200)
    );
    const snap = await getDocs(q);
    const records = snap.docs.map((d) => {
      const data = d.data();
      const msg: ChatMessage = {
        id: d.id,
        role: data.role === 'user' ? 'user' : 'agent',
        text: String(data.text ?? ''),
        time: String(data.time ?? ''),
      };
      if (data.category === 'desktop' || data.category === 'search' || data.category === 'media' || data.category === 'chat') {
        msg.category = data.category;
      }
      if (typeof data.isError === 'boolean') msg.isError = data.isError;
      if (Array.isArray(data.steps)) msg.steps = data.steps as ChatMessage['steps'];
      if (Array.isArray(data.osActions)) msg.osActions = data.osActions as ChatMessage['osActions'];
      if (Array.isArray(data.sources)) msg.sources = data.sources as ChatMessage['sources'];
      if (typeof data.actionLabel === 'string') msg.actionLabel = data.actionLabel;
      if (typeof data.actionView === 'string') msg.actionView = data.actionView as ChatMessage['actionView'];
      return { msg, createdAtMs: tsToMs(data.createdAt) };
    });
    records.sort((a, b) => {
      if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
      return a.msg.id.localeCompare(b.msg.id);
    });
    return records.map((r) => r.msg);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createConversationRecord(params: {
  id: string;
  ownerId: string;
  title: string;
  preview: string;
  model: string;
}): Promise<void> {
  const safeId = sanitizeId(params.id, 'conv');
  const path = `conversations/${safeId}`;
  const cleanTitle = clampStr(params.title.trim() || 'New chat', MAX_TITLE);
  try {
    await setDoc(doc(db, 'conversations', safeId), {
      ownerId: params.ownerId,
      title: cleanTitle,
      lastMessagePreview: clampStr(params.preview.trim(), MAX_PREVIEW),
      messageCount: 0,
      model: clampStr(params.model, MAX_MODEL),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateConversationSummary(params: {
  id: string;
  preview: string;
  messageCount: number;
  model: string;
  title?: string;
}): Promise<void> {
  const safeId = sanitizeId(params.id, 'conv');
  const path = `conversations/${safeId}`;
  try {
    const payload: Record<string, unknown> = {
      lastMessagePreview: clampStr(params.preview.trim(), MAX_PREVIEW),
      messageCount: Math.max(0, Math.min(MAX_MESSAGE_COUNT, Math.round(params.messageCount))),
      model: clampStr(params.model, MAX_MODEL),
      updatedAt: serverTimestamp(),
    };
    if (params.title && params.title.trim()) {
      payload.title = clampStr(params.title.trim(), MAX_TITLE);
    }
    await updateDoc(doc(db, 'conversations', safeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function renameConversationRecord(id: string, title: string): Promise<void> {
  const safeId = sanitizeId(id, 'conv');
  const clean = clampStr(title.trim(), MAX_TITLE);
  if (!clean) return;
  const path = `conversations/${safeId}`;
  try {
    await updateDoc(doc(db, 'conversations', safeId), {
      title: clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveMessageRecord(
  conversationId: string,
  ownerId: string,
  message: ChatMessage
): Promise<void> {
  const safeConvId = sanitizeId(conversationId, 'conv');
  const safeMsgId = sanitizeId(message.id, 'msg');
  const path = `conversations/${safeConvId}/messages/${safeMsgId}`;

  const docData: Record<string, unknown> = {
    ownerId,
    conversationId: safeConvId,
    role: message.role === 'user' ? 'user' : 'agent',
    text: clampStr(message.text, MAX_TEXT),
    time: clampStr(message.time || '00:00', MAX_TIME_LABEL),
    createdAt: serverTimestamp(),
  };

  if (message.category) {
    docData.category =
      message.category === 'code' || message.category === 'video' ? 'media' : message.category;
  }
  if (typeof message.isError === 'boolean') docData.isError = message.isError;
  if (Array.isArray(message.steps) && message.steps.length > 0) {
    docData.steps = message.steps.slice(0, MAX_STEPS).map((s) => ({
      label: clampStr(s.label, 200),
      target: clampStr(s.target, 32),
      status: clampStr(s.status, 16),
    }));
  }
  if (Array.isArray(message.osActions) && message.osActions.length > 0) {
    // Strip base64 screenshot data URLs so documents stay well under 1 MB
    docData.osActions = message.osActions.slice(0, MAX_OS_ACTIONS).map((a) => {
      const cleaned: Record<string, unknown> = {
        type: clampStr(a.type, 32),
        value: clampStr(a.value, 1000),
        label: clampStr(a.label, 200),
      };
      if (a.status) cleaned.status = clampStr(a.status, 16);
      if (a.result) cleaned.result = clampStr(a.result, 2000);
      return cleaned;
    });
  }
  if (Array.isArray(message.sources) && message.sources.length > 0) {
    docData.sources = message.sources.slice(0, MAX_SOURCES).map((src) => ({
      url: clampStr(src.url, 500),
      title: clampStr(src.title || src.url, 200),
    }));
  }
  if (message.actionLabel) docData.actionLabel = clampStr(message.actionLabel, MAX_ACTION_LABEL);
  if (message.actionView) docData.actionView = clampStr(message.actionView, MAX_ACTION_VIEW);

  try {
    await setDoc(doc(db, 'conversations', safeConvId, 'messages', safeMsgId), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteConversationAndMessages(
  conversationId: string,
  ownerId: string
): Promise<void> {
  const safeConvId = sanitizeId(conversationId, 'conv');
  const colPath = `conversations/${safeConvId}/messages`;
  try {
    // Delete child messages first so parent ownership check stays valid during deletes
    const q = query(
      collection(db, 'conversations', safeConvId, 'messages'),
      where('ownerId', '==', ownerId),
      limit(200)
    );
    const snap = await getDocs(q);
    if (!snap.empty) {
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'conversations', safeConvId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, colPath);
  }
}
