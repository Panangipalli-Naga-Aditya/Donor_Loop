import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type {
  ChatMessageItem,
  ChatParticipantMeta,
  ChatThreadItem,
  SafeUser,
} from '../types';
import {
  buildThreadId,
  decryptMessageText,
  encryptMessageText,
  generateConversationKey,
  getKeyFingerprint,
  getOrCreateLocalKeyPair,
  isWebCryptoAvailable,
  unwrapConversationKey,
  wrapConversationKeyForRecipient,
  type WrappedKeyEnvelope,
} from './e2ee';
import { db, handleFirestoreError, OperationType } from './firebase';

function tsToIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function genMsgId(): string {
  const rand = Math.random().toString(36).slice(2, 9).toUpperCase();
  const stamp = Date.now().toString(36).slice(-5).toUpperCase();
  return `CM-${stamp}${rand}`;
}

/**
 * Publishes the authenticated user's ECDH P-256 public key (and /app_keys/admin if admin).
 * Private keys NEVER leave the user's browser device.
 */
export async function syncMyEncryptionKey(user: SafeUser): Promise<void> {
  if (!isWebCryptoAvailable()) return;
  try {
    const { publicJwk } = await getOrCreateLocalKeyPair(user.id);
    await setDoc(doc(db, 'user_keys', user.id), {
      userId: user.id,
      publicJwk,
      updatedAt: serverTimestamp(),
    });
    if (user.role === 'admin') {
      await setDoc(doc(db, 'app_keys', 'admin'), {
        userId: user.id,
        publicJwk,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal if offline or permission temporarily pending
  }
}

async function fetchPublicKey(uid: string): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'user_keys', uid));
    if (!snap.exists()) return null;
    return String(snap.data().publicJwk || '') || null;
  } catch {
    return null;
  }
}

async function fetchAdminPublicKey(): Promise<{ userId: string; publicJwk: string } | null> {
  try {
    const snap = await getDoc(doc(db, 'app_keys', 'admin'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return d.publicJwk ? { userId: String(d.userId || 'admin'), publicJwk: String(d.publicJwk) } : null;
  } catch {
    return null;
  }
}

function mapThread(data: Record<string, unknown>, id: string): ChatThreadItem {
  return {
    id,
    participantIds: Array.isArray(data.participantIds)
      ? data.participantIds.map(String)
      : [],
    participantMeta: (data.participantMeta as Record<string, ChatParticipantMeta>) || {},
    wrappedKeys: (data.wrappedKeys as Record<string, WrappedKeyEnvelope>) || {},
    subject: String(data.subject || 'Direct Coordination'),
    bloodGroup: String(data.bloodGroup || ''),
    messageCount: Number(data.messageCount || 0),
    lastSenderId: String(data.lastSenderId || ''),
    lastMessageAt: tsToIso(data.lastMessageAt),
    createdAt: tsToIso(data.createdAt),
    updatedAt: tsToIso(data.updatedAt),
  };
}

/**
 * Finds or creates a two-participant end-to-end encrypted chat thread in Firestore.
 * Wraps the thread's AES-256-GCM key for: sender, recipient (if key published), and administrator.
 */
export async function getOrCreateEncryptedThread(
  currentUser: SafeUser,
  peer: ChatParticipantMeta,
  subject: string,
  bloodGroup = '',
): Promise<ChatThreadItem> {
  const threadId = buildThreadId(currentUser.id, peer.uid);
  const threadRef = doc(db, 'chats', threadId);

  try {
    const existing = await getDoc(threadRef);
    if (existing.exists()) {
      const mapped = mapThread(existing.data() as Record<string, unknown>, existing.id);
      // If admin key was published after thread creation, opportunistically add admin key wrap
      await maybeWrapForAdmin(currentUser, mapped);
      return mapped;
    }

    const { publicJwk: myPubJwk } = await getOrCreateLocalKeyPair(currentUser.id);
    const cek = await generateConversationKey();
    const wrappedKeys: Record<string, WrappedKeyEnvelope> = {};

    // Wrap for sender
    wrappedKeys[currentUser.id] = await wrapConversationKeyForRecipient(cek, myPubJwk);

    // Wrap for peer if they have published an ECDH public key
    const peerPubJwk = peer.isDemo ? null : await fetchPublicKey(peer.uid);
    if (peerPubJwk && peer.uid !== currentUser.id) {
      wrappedKeys[peer.uid] = await wrapConversationKeyForRecipient(cek, peerPubJwk);
    }

    // Wrap for administrator so admin can also view E2EE threads
    const adminKey = await fetchAdminPublicKey();
    if (adminKey && adminKey.userId !== currentUser.id) {
      wrappedKeys['__admin__'] = await wrapConversationKeyForRecipient(cek, adminKey.publicJwk);
    }

    const participantMeta: Record<string, ChatParticipantMeta> = {
      [currentUser.id]: {
        uid: currentUser.id,
        name: currentUser.fullName.slice(0, 80),
        role: currentUser.role,
      },
      [peer.uid]: {
        uid: peer.uid,
        name: peer.name.slice(0, 80),
        role: peer.role,
        ...(peer.bloodGroup ? { bloodGroup: peer.bloodGroup } : {}),
        ...(peer.refId ? { refId: peer.refId } : {}),
        ...(peer.isDemo ? { isDemo: true } : {}),
      },
    };

    const payload = {
      id: threadId,
      participantIds: [currentUser.id, peer.uid].sort(),
      participantMeta,
      wrappedKeys,
      subject: subject.trim().slice(0, 150) || 'Blood Coordination Chat',
      bloodGroup: bloodGroup.slice(0, 6),
      messageCount: 0,
      lastSenderId: currentUser.id,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(threadRef, payload);
    const createdSnap = await getDoc(threadRef);
    return mapThread(createdSnap.data() as Record<string, unknown>, threadId);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${threadId}`);
  }
}

async function maybeWrapForAdmin(currentUser: SafeUser, thread: ChatThreadItem): Promise<void> {
  if (thread.wrappedKeys['__admin__']) return;
  try {
    const adminKey = await fetchAdminPublicKey();
    if (!adminKey) return;
    const cek = await resolveThreadKey(currentUser, thread);
    if (!cek) return;
    const adminWrapped = await wrapConversationKeyForRecipient(cek, adminKey.publicJwk);
    await updateDoc(doc(db, 'chats', thread.id), {
      wrappedKeys: {
        ...thread.wrappedKeys,
        __admin__: adminWrapped,
      },
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

/**
 * Unwraps the AES-256-GCM conversation key for the current signed-in user or administrator.
 */
export async function resolveThreadKey(
  currentUser: SafeUser,
  thread: ChatThreadItem,
): Promise<CryptoKey | null> {
  if (!isWebCryptoAvailable()) return null;
  const { privateKey } = await getOrCreateLocalKeyPair(currentUser.id);
  const envelope =
    thread.wrappedKeys[currentUser.id] ||
    (currentUser.role === 'admin' ? thread.wrappedKeys['__admin__'] : undefined);
  if (!envelope) return null;
  try {
    return await unwrapConversationKey(envelope, privateKey);
  } catch {
    return null;
  }
}

export async function getThreadFingerprint(
  currentUser: SafeUser,
  thread: ChatThreadItem,
): Promise<string | null> {
  const cek = await resolveThreadKey(currentUser, thread);
  if (!cek) return null;
  return getKeyFingerprint(cek);
}

/**
 * Encrypts plaintext with AES-256-GCM and stores ONLY ciphertext + IV in Firestore.
 */
export async function sendEncryptedMessage(
  currentUser: SafeUser,
  thread: ChatThreadItem,
  plaintext: string,
): Promise<void> {
  const trimmed = plaintext.trim();
  if (!trimmed) return;

  const cek = await resolveThreadKey(currentUser, thread);
  if (!cek) {
    throw new Error(
      'Unable to unlock this thread’s encryption key on this device. Start a new thread if you switched browsers.',
    );
  }

  const { ciphertext, iv } = await encryptMessageText(trimmed.slice(0, 1500), cek);
  const msgId = genMsgId();
  const batch = writeBatch(db);
  batch.set(doc(db, 'chats', thread.id, 'messages', msgId), {
    id: msgId,
    senderId: currentUser.id,
    senderName: currentUser.fullName.slice(0, 90),
    senderRole: currentUser.role,
    ciphertext,
    iv,
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'chats', thread.id), {
    lastSenderId: currentUser.id,
    lastMessageAt: serverTimestamp(),
    messageCount: Number(thread.messageCount || 0) + 1,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `chats/${thread.id}/messages/${msgId}`);
  }
}

/**
 * Real-time subscription to encrypted threads visible to the signed-in user.
 * Administrators automatically see ALL encrypted threads across the platform.
 */
export function subscribeToVisibleThreads(
  currentUser: SafeUser,
  onThreads: (threads: ChatThreadItem[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q =
    currentUser.role === 'admin'
      ? query(collection(db, 'chats'), orderBy('lastMessageAt', 'desc'), limit(60))
      : query(
          collection(db, 'chats'),
          where('participantIds', 'array-contains', currentUser.id),
          limit(60),
        );

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapThread(d.data() as Record<string, unknown>, d.id))
        .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
      onThreads(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

/**
 * Real-time subscription to encrypted messages inside a single thread, decrypted client-side.
 */
export function subscribeToThreadMessages(
  currentUser: SafeUser,
  thread: ChatThreadItem,
  onMessages: (messages: ChatMessageItem[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'chats', thread.id, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(100),
  );

  let active = true;
  return onSnapshot(
    q,
    (snap) => {
      void (async () => {
        const cek = await resolveThreadKey(currentUser, thread);
        const mapped: ChatMessageItem[] = [];
        for (const d of snap.docs) {
          const raw = d.data();
          const ciphertext = String(raw.ciphertext || '');
          const iv = String(raw.iv || '');
          let decryptedText: string | undefined;
          let decryptionFailed = false;
          if (cek && ciphertext && iv) {
            try {
              decryptedText = await decryptMessageText(ciphertext, iv, cek);
            } catch {
              decryptionFailed = true;
            }
          } else {
            decryptionFailed = true;
          }
          mapped.push({
            id: d.id,
            senderId: String(raw.senderId || ''),
            senderName: String(raw.senderName || 'Member'),
            senderRole: String(raw.senderRole || 'donor'),
            ciphertext,
            iv,
            decryptedText,
            decryptionFailed,
            createdAt: tsToIso(raw.createdAt),
          });
        }
        if (active) onMessages(mapped);
      })();
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function listEncryptedThreadsOnce(currentUser: SafeUser): Promise<ChatThreadItem[]> {
  try {
    const q =
      currentUser.role === 'admin'
        ? query(collection(db, 'chats'), orderBy('lastMessageAt', 'desc'), limit(60))
        : query(
            collection(db, 'chats'),
            where('participantIds', 'array-contains', currentUser.id),
            limit(60),
          );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapThread(d.data() as Record<string, unknown>, d.id))
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'chats');
  }
}
