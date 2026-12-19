import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  MessageSquareLock,
  Send,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type {
  BloodRequestItem,
  ChatMessageItem,
  ChatParticipantMeta,
  ChatThreadItem,
  PageRoute,
  PublicDonor,
  SafeUser,
} from '../types';
import {
  getOrCreateEncryptedThread,
  getThreadFingerprint,
  sendEncryptedMessage,
  subscribeToThreadMessages,
  subscribeToVisibleThreads,
} from '../lib/chatService';

interface MessagesPageProps {
  user: SafeUser | null;
  donors: PublicDonor[];
  requests: BloodRequestItem[];
  onNavigate: (page: PageRoute, opts?: { authTab?: 'login' | 'register' | 'admin' }) => void;
}

function getOtherParticipant(thread: ChatThreadItem, myId: string): ChatParticipantMeta {
  const otherId = thread.participantIds.find((id) => id !== myId) || myId;
  return (
    thread.participantMeta[otherId] || {
      uid: otherId,
      name: 'Member',
      role: 'donor',
    }
  );
}

function formatShortTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function MessagesPage({ user, donors, requests, onNavigate }: MessagesPageProps) {
  const [threads, setThreads] = useState<ChatThreadItem[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showCipher, setShowCipher] = useState(false);
  const [showDirectoryPicker, setShowDirectoryPicker] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user) {
      setThreads([]);
      setActiveThreadId(null);
      return;
    }
    const unsub = subscribeToVisibleThreads(
      user,
      (list) => {
        setThreads(list);
        setActiveThreadId((prev) => prev || list[0]?.id || null);
      },
      (err) => setError(err.message),
    );
    return () => unsub();
  }, [user]);

  const activeThread = threads.find((t) => t.id === activeThreadId) || null;

  useEffect(() => {
    if (!user || !activeThread) {
      setMessages([]);
      setFingerprint(null);
      return;
    }
    let cancelled = false;
    void getThreadFingerprint(user, activeThread).then((fp) => {
      if (!cancelled) setFingerprint(fp);
    });
    const unsub = subscribeToThreadMessages(
      user,
      activeThread,
      (list) => {
        if (!cancelled) setMessages(list);
      },
      (err) => {
        if (!cancelled) setError(err.message);
      },
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [user, activeThread?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const startChatWith = async (peer: ChatParticipantMeta, subject: string, bloodGroup = '') => {
    if (!user) return;
    setError(null);
    setShowDirectoryPicker(false);
    try {
      const t = await getOrCreateEncryptedThread(user, peer, subject, bloodGroup);
      setActiveThreadId(t.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start encrypted chat.');
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !activeThread || !draft.trim() || sending) return;
    const text = draft.trim();
    setDraft('');
    setSending(true);
    setError(null);
    try {
      await sendEncryptedMessage(user, activeThread, text);
    } catch (err) {
      setDraft(text);
      setError(err instanceof Error ? err.message : 'Unable to send encrypted message.');
    } finally {
      setSending(false);
    }
  };

  if (!user) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center bg-[#12071A] px-4 py-16 text-[#FFF8F4]">
        <div className="max-w-md rounded-3xl border border-white/12 bg-[#1B0D29] p-10 text-center shadow-2xl">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#D7193F]/20 text-[#FF8298] ring-1 ring-[#FF4D6D]/35">
            <MessageSquareLock className="h-8 w-8" />
          </div>
          <h1 className="font-[Outfit] text-2xl font-extrabold text-[#FFF8F4]">
            End-to-End Encrypted Chats
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#D8C7F2]">
            Sign in to chat privately with any donor or requestor. Every message is encrypted in
            your browser with ECDH P-256 + AES-256-GCM so only the two participants and the
            platform administrator can read it.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('auth', { authTab: 'login' })}
            className="dl-btn-primary mt-7 inline-flex cursor-pointer items-center gap-2 rounded-xl px-6 py-3 text-sm font-bold text-white"
          >
            Sign In / Create Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#12071A] pb-16 text-[#FFF8F4]">
      <section className="border-b border-white/10 bg-gradient-to-r from-[#310817] via-[#1C0C28] to-[#12071A] py-8">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-[#4ade80]">
              <ShieldCheck className="h-3.5 w-3.5" />
              ECDH P-256 · AES-256-GCM Verified
            </p>
            <h1 className="mt-1.5 font-[Outfit] text-3xl font-extrabold text-[#FFF8F4]">
              Encrypted Coordination Inbox
            </h1>
            <p className="mt-1 text-xs text-[#D8C7F2]/85 sm:text-sm">
              {user.role === 'admin'
                ? 'Administrator view — displaying encrypted threads across DonorLoop participants.'
                : 'Private messages readable strictly by you, the other participant, and the Administrator.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDirectoryPicker((v) => !v)}
            className="dl-btn-primary inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold text-white"
          >
            <UserPlus className="h-4 w-4" />
            New Encrypted Chat
          </button>
        </div>
      </section>

      <div className="mx-auto mt-6 max-w-7xl px-4 sm:px-6 lg:px-8">
        {showDirectoryPicker && (
          <div className="mb-6 rounded-2xl border border-[#FF8298]/25 bg-[#1B0D29] p-5">
            <h2 className="mb-3 font-[Outfit] text-sm font-bold text-[#FFF8F4]">
              Start a private encrypted conversation with any donor or requestor
            </h2>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#FF8298]">
                  Donors ({donors.length})
                </p>
                <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto pr-1">
                  {donors.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() =>
                        void startChatWith(
                          {
                            uid: d.ownerId || d.id,
                            name: d.displayName,
                            role: 'donor',
                            bloodGroup: d.bloodGroup,
                            refId: d.id,
                            isDemo: d.isDemo,
                          },
                          `Donor coordination (${d.bloodGroup})`,
                          d.bloodGroup,
                        )
                      }
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-left text-xs transition hover:border-[#FF4D6D] hover:bg-white/10"
                    >
                      <span className="font-semibold text-[#FFF8F4]">
                        {d.displayName}{' '}
                        <span className="text-[#D8C7F2]/75">· {d.city}</span>
                      </span>
                      <span className="rounded bg-[#D7193F] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                        {d.bloodGroup}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#D8C7F2]">
                  Requestors ({requests.length})
                </p>
                <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto pr-1">
                  {requests.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        void startChatWith(
                          {
                            uid: r.requesterId || r.id,
                            name: r.requesterName,
                            role: 'requester',
                            bloodGroup: r.bloodGroup,
                            refId: r.id,
                            isDemo: r.isDemo,
                          },
                          `Request ${r.id} (${r.hospitalName})`,
                          r.bloodGroup,
                        )
                      }
                      className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-left text-xs transition hover:border-[#D8C7F2] hover:bg-white/10"
                    >
                      <span className="truncate font-semibold text-[#FFF8F4]">
                        {r.requesterName}{' '}
                        <span className="text-[#D8C7F2]/75">· {r.hospitalCity}</span>
                      </span>
                      <span className="ml-2 rounded bg-[#D8C7F2]/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#F8E8DC]">
                        {r.bloodGroup}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid h-[620px] overflow-hidden rounded-3xl border border-white/12 bg-[#160B22] shadow-2xl lg:grid-cols-12">
          {/* Threads Sidebar */}
          <div className="flex flex-col border-b border-white/10 lg:col-span-4 lg:border-b-0 lg:border-r">
            <div className="border-b border-white/10 px-4 py-3 text-xs font-bold uppercase tracking-wider text-[#D8C7F2]">
              Encrypted Threads ({threads.length})
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              {threads.length === 0 && (
                <div className="flex h-full flex-col items-center justify-center p-6 text-center text-xs text-[#D8C7F2]/70">
                  <Lock className="mb-2 h-6 w-6 text-[#FF8298]/60" />
                  No encrypted threads yet. Click &ldquo;New Encrypted Chat&rdquo; or chat from any
                  donor/request card.
                </div>
              )}
              {threads.map((t) => {
                const other = getOtherParticipant(t, user.id);
                const selected = t.id === activeThreadId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveThreadId(t.id)}
                    className={`mb-1.5 w-full cursor-pointer rounded-xl border p-3 text-left transition ${
                      selected
                        ? 'border-[#FF4D6D] bg-[#D7193F]/20'
                        : 'border-transparent bg-white/[0.03] hover:bg-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-bold text-[#FFF8F4]">
                        {user.role === 'admin' && !t.participantIds.includes(user.id)
                          ? Object.values(t.participantMeta)
                              .map((p) => p.name)
                              .join(' ↔ ')
                          : other.name}
                      </span>
                      {(t.bloodGroup || other.bloodGroup) && (
                        <span className="rounded bg-[#D7193F]/75 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                          {t.bloodGroup || other.bloodGroup}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-[11px] text-[#D8C7F2]/75">{t.subject}</p>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#D8C7F2]/55">
                      <span className="inline-flex items-center gap-1 text-[#4ade80]">
                        <Lock className="h-2.5 w-2.5" />
                        {t.messageCount} encrypted msg
                      </span>
                      <span>{formatShortTime(t.lastMessageAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Conversation */}
          <div className="flex flex-col lg:col-span-8">
            {activeThread ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#1B0E2A] px-5 py-3.5">
                  <div>
                    <div className="text-sm font-bold text-[#FFF8F4]">
                      {Object.values(activeThread.participantMeta)
                        .map((p) => `${p.name} (${p.role})`)
                        .join(' ↔ ')}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#4ade80]">
                      <span className="inline-flex items-center gap-1">
                        <ShieldCheck className="h-3 w-3" />
                        End-to-End Encrypted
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
                    onClick={() => setShowCipher((v) => !v)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/6 px-3 py-1.5 text-[11px] font-semibold text-[#F8E8DC] hover:bg-white/12"
                  >
                    {showCipher ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    {showCipher ? 'Hide ciphertext' : 'Inspect ciphertext'}
                  </button>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
                  {messages.map((m) => {
                    const mine = m.senderId === user.id;
                    return (
                      <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-md ${
                            mine
                              ? 'rounded-br-sm bg-gradient-to-br from-[#D7193F] to-[#A61433] text-white'
                              : 'rounded-bl-sm border border-white/12 bg-white/8 text-[#FFF8F4]'
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-2 text-[10px] opacity-80">
                            <span className="font-bold">{mine ? 'You' : m.senderName}</span>
                            <span>{formatShortTime(m.createdAt)}</span>
                          </div>
                          {m.decryptionFailed ? (
                            <p className="italic text-[#F8E8DC]/80">
                              [Encrypted payload — key unavailable on this browser]
                            </p>
                          ) : (
                            <p className="whitespace-pre-wrap break-words">{m.decryptedText}</p>
                          )}
                          {showCipher && (
                            <div className="mt-2 rounded bg-black/35 p-2 font-mono text-[10px] text-[#D8C7F2] break-all">
                              <div>iv: {m.iv}</div>
                              <div>ct: {m.ciphertext.slice(0, 80)}...</div>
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

                <form
                  onSubmit={handleSend}
                  className="flex items-center gap-2 border-t border-white/10 bg-[#12081C] p-3"
                >
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={1500}
                    placeholder="Type an encrypted message..."
                    className="flex-1 rounded-xl border border-white/12 bg-white/6 px-3.5 py-2.5 text-sm text-[#FFF8F4] placeholder-[#D8C7F2]/50 focus:border-[#FF4D6D] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#D7193F] to-[#FF4D6D] px-4 text-sm font-bold text-white shadow-lg shadow-[#D7193F]/30 hover:brightness-110 disabled:opacity-45"
                  >
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                    Send
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
                <MessageSquareLock className="mb-3 h-10 w-10 text-[#FF8298]/60" />
                <p className="font-[Outfit] text-lg font-bold text-[#FFF8F4]">
                  Select or start an encrypted conversation
                </p>
                <p className="mt-1 max-w-sm text-xs text-[#D8C7F2]/75">
                  Messages are encrypted client-side before leaving your device. Neither third
                  parties nor outsiders can view the plaintext.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
