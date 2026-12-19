import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import type {
  ChatMessageItem,
  ChatParticipantMeta,
  ChatThreadItem,
  SafeUser,
} from '../../types';
import {
  getOrCreateEncryptedThread,
  getThreadFingerprint,
  sendEncryptedMessage,
  subscribeToThreadMessages,
} from '../../lib/chatService';

interface EncryptedChatModalProps {
  open: boolean;
  user: SafeUser | null;
  peer: ChatParticipantMeta | null;
  subject?: string;
  bloodGroup?: string;
  onClose: () => void;
  onRequireAuth: () => void;
  onOpenFullInbox?: () => void;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function EncryptedChatModal({
  open,
  user,
  peer,
  subject,
  bloodGroup,
  onClose,
  onRequireAuth,
  onOpenFullInbox,
}: EncryptedChatModalProps) {
  const [thread, setThread] = useState<ChatThreadItem | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCiphertext, setShowCiphertext] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !user || !peer) {
      setThread(null);
      setMessages([]);
      setFingerprint(null);
      setError(null);
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    setLoadingThread(true);
    setError(null);

    getOrCreateEncryptedThread(
      user,
      peer,
      subject || `Coordination with ${peer.name}`,
      bloodGroup || peer.bloodGroup || '',
    )
      .then(async (t) => {
        if (cancelled) return;
        setThread(t);
        const fp = await getThreadFingerprint(user, t);
        if (!cancelled) setFingerprint(fp);
        unsubscribe = subscribeToThreadMessages(
          user,
          t,
          (list) => {
            if (!cancelled) setMessages(list);
          },
          (err) => {
            if (!cancelled) setError(err.message);
          },
        );
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to start encrypted chat.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingThread(false);
      });

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [open, user, peer, subject, bloodGroup]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  if (!open || !peer) return null;

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !thread || !draft.trim() || sending) return;
    setSending(true);
    setError(null);
    const text = draft.trim();
    setDraft('');
    try {
      await sendEncryptedMessage(user, thread, text);
    } catch (err) {
      setDraft(text);
      setError(err instanceof Error ? err.message : 'Failed to encrypt and send message.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex h-[600px] max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-[#FF8298]/25 bg-[#160B22] text-[#FFF8F4] shadow-2xl shadow-black/70">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-gradient-to-r from-[#310817] via-[#220B2B] to-[#190D27] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#D7193F]/30 text-xs font-extrabold text-[#FF8298] ring-1 ring-[#FF4D6D]/40">
                {peer.bloodGroup || <Lock className="h-4 w-4" />}
              </span>
              <h2 className="truncate font-display text-lg font-bold text-[#FFF8F4]">
                {peer.name}
              </h2>
              <span className="rounded-md border border-white/15 bg-white/8 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#D8C7F2]">
                {peer.role}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#4ade80]">
              <span className="inline-flex items-center gap-1 font-medium">
                <ShieldCheck className="h-3.5 w-3.5" />
                End-to-End Encrypted · Only you, {peer.name} &amp; Admin
              </span>
              {fingerprint && (
                <span className="inline-flex items-center gap-1 rounded bg-black/30 px-1.5 py-0.5 font-mono text-[10px] text-[#F8E8DC]">
                  <KeyRound className="h-2.5 w-2.5 text-[#FF8298]" />
                  {fingerprint}
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close encrypted chat"
            className="rounded-lg border border-white/12 bg-white/5 p-1.5 text-[#F8E8DC] transition hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {!user ? (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#D7193F]/20 text-[#FF8298] ring-1 ring-[#FF4D6D]/35">
              <Lock className="h-7 w-7" />
            </div>
            <h3 className="font-display text-lg font-bold text-[#FFF8F4]">
              Sign in to start an encrypted chat
            </h3>
            <p className="mt-2 max-w-sm text-sm text-[#D8C7F2]">
              Your browser generates a private ECDH P-256 keypair tied to your account so only you,{' '}
              <span className="font-semibold text-[#FFF8F4]">{peer.name}</span>, and the platform
              administrator can decrypt messages.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequireAuth();
              }}
              className="mt-6 rounded-xl bg-gradient-to-r from-[#D7193F] to-[#FF4D6D] px-6 py-2.5 text-sm font-bold text-white shadow-lg shadow-[#D7193F]/30 transition hover:brightness-110"
            >
              Sign In / Register
            </button>
          </div>
        ) : (
          <>
            {/* Sub-bar */}
            <div className="flex items-center justify-between gap-2 border-b border-white/8 bg-[#12081C] px-4 py-2 text-[11px] text-[#D8C7F2]">
              <span className="truncate">
                {peer.isDemo
                  ? 'Demo contact thread — your messages are encrypted with AES-256-GCM for you & Admin.'
                  : 'AES-256-GCM ciphertext stored in Firestore; private keys never leave your device.'}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowCiphertext((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-white/12 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-[#F8E8DC] hover:bg-white/10"
                >
                  {showCiphertext ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {showCiphertext ? 'Hide cipher' : 'Inspect cipher'}
                </button>
                {onOpenFullInbox && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenFullInbox();
                    }}
                    className="rounded-md border border-[#FF8298]/30 bg-[#D7193F]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FF8298] hover:bg-[#D7193F]/25"
                  >
                    Full Inbox
                  </button>
                )}
              </div>
            </div>

            {/* Messages list */}
            <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
              {loadingThread && (
                <div className="flex h-full items-center justify-center text-sm text-[#D8C7F2]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#FF4D6D]" />
                  Establishing encrypted channel...
                </div>
              )}

              {!loadingThread && messages.length === 0 && (
                <div className="flex h-full flex-col items-center justify-center text-center text-sm text-[#D8C7F2]/85">
                  <Lock className="mb-2 h-7 w-7 text-[#FF8298]/70" />
                  <p className="font-semibold text-[#FFF8F4]">Encrypted thread ready</p>
                  <p className="mt-1 max-w-xs text-xs text-[#D8C7F2]/75">
                    Send a message to coordinate timing, blood centre location, or arrival details.
                  </p>
                </div>
              )}

              {messages.map((m) => {
                const mine = m.senderId === user.id;
                return (
                  <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-md ${
                        mine
                          ? 'rounded-br-sm bg-gradient-to-br from-[#D7193F] to-[#A61433] text-white'
                          : 'rounded-bl-sm border border-white/12 bg-white/8 text-[#FFF8F4]'
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-2 text-[10px] opacity-80">
                        <span className="font-bold">{mine ? 'You' : m.senderName}</span>
                        <span>{formatTime(m.createdAt)}</span>
                      </div>
                      {m.decryptionFailed ? (
                        <p className="italic text-[#F8E8DC]/80">
                          [Encrypted payload — key unavailable on this browser]
                        </p>
                      ) : (
                        <p className="whitespace-pre-wrap break-words leading-relaxed">
                          {m.decryptedText}
                        </p>
                      )}
                      {showCiphertext && (
                        <div className="mt-2 rounded-lg bg-black/35 p-2 font-mono text-[10px] text-[#D8C7F2] break-all">
                          <div>iv: {m.iv}</div>
                          <div>ct: {m.ciphertext.slice(0, 72)}...</div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            {error && (
              <div className="mx-4 mb-2 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-3 py-2 text-xs text-[#F8E8DC]">
                {error}
              </div>
            )}

            {/* Composer */}
            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 border-t border-white/10 bg-[#12081C] p-3"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={1500}
                placeholder={`Write encrypted message to ${peer.name}...`}
                className="flex-1 rounded-xl border border-white/12 bg-white/6 px-3.5 py-2.5 text-sm text-[#FFF8F4] placeholder-[#D8C7F2]/50 focus:border-[#FF4D6D] focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim() || loadingThread}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D7193F] to-[#FF4D6D] px-4 text-sm font-bold text-white shadow-lg shadow-[#D7193F]/30 transition hover:brightness-110 disabled:opacity-45"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                Send
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
