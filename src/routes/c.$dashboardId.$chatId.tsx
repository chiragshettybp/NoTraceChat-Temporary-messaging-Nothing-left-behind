import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { AlertTriangle, Loader2, Lock, Paperclip, RefreshCw, Send, WifiOff, X } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { AttachmentPreview } from "@/components/chat/AttachmentPreview";
import { MAX_CHAT_FILE_BYTES, type AttachmentDraft, uploadChatFile } from "@/lib/chat-files";
import { ensureChatFilesBucket } from "@/lib/dashboards.functions";
import {
  createTypingSignal,
  isTerminalSendError,
  type ConnState,
} from "@/lib/chat-transport";
import { broadcastOnce } from "@/lib/realtime-broadcast";

export const Route = createFileRoute("/c/$dashboardId/$chatId")({
  head: () => ({
    meta: [
      { title: "Anonymous Chat — NoTraceChat" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: VisitorChatPage,
});

type Msg = {
  id: string;
  conversation_id?: string;
  sender: string;
  body: string;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  attachment_size: number | null;
  created_at: string;
};

// Realtime inserts can arrive out of order; sort by (created_at, id) so
// millisecond collisions resolve deterministically across host + visitor.
function sortMsgs(list: Msg[]): Msg[] {
  return [...list].sort((a, b) => {
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
function upsertMsg(prev: Msg[], m: Msg): Msg[] {
  if (prev.some((x) => x.id === m.id)) {
    // Replace optimistic placeholder with server row (keeps server created_at).
    return sortMsgs(prev.map((x) => (x.id === m.id ? m : x)));
  }
  return sortMsgs([...prev, m]);
}

function mergeServerMessages(prev: Msg[], serverMsgs: Msg[]): Msg[] {
  const serverIds = new Set(serverMsgs.map((m) => m.id));
  return sortMsgs([...prev.filter((m) => !serverIds.has(m.id)), ...serverMsgs]);
}

function attachmentFromMsg(m: Msg): AttachmentDraft | null {
  if (!m.attachment_path || !m.attachment_name) return null;
  return {
    attachment_path: m.attachment_path,
    attachment_name: m.attachment_name,
    attachment_type: m.attachment_type,
    attachment_size: m.attachment_size,
  };
}
type Phase =
  | "connecting"
  | "waiting"
  | "active"
  | "reconnecting"
  | "offline"
  | "closed"
  | "expired"
  | "unauthorized";

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function VisitorChatPage() {
  const { dashboardId, chatId } = Route.useParams();
  const ensureFiles = useServerFn(ensureChatFilesBucket);

  const [phase, setPhase] = useState<Phase>("connecting");
  const [messages, setMessages] = useState<Msg[]>([]);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());
  const [anonNumber, setAnonNumber] = useState<number | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [conn, setConn] = useState<ConnState>(
    typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "connecting",
  );
  const [hostOnline, setHostOnline] = useState(false);
  const [hostTyping, setHostTyping] = useState(false);
  const [readAt, setReadAt] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const hostTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef<Phase>("connecting");

  const lastSeenVisitorId = useMemo(
    () => lastSeenVisitorIdOf(messages, readAt),
    [messages, readAt],
  );

  const applyIncomingMessage = useCallback((m: Msg) => {
    if (!m?.id) return;
    setMessages((prev) => upsertMsg(prev, { ...m, conversation_id: m.conversation_id ?? chatId }));
    setFailedIds((s) => {
      if (!s.has(m.id)) return s;
      const n = new Set(s);
      n.delete(m.id);
      return n;
    });
    if (m.sender === "host") setPhase("active");
  }, [chatId]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Initial load (also called on reconnect to backfill)
  const refresh = useCallback(async () => {
    try {
      const { data: dashboard, error: dErr } = await supabase
        .from("dashboards")
        .select("dashboard_id, expires_at, status")
        .eq("dashboard_id", dashboardId)
        .maybeSingle();
      if (dErr) throw dErr;
      if (!dashboard) {
        setPhase("expired");
        return;
      }
      if (dashboard.status !== "active" || new Date(dashboard.expires_at) <= new Date()) {
        setPhase("expired");
        return;
      }
      const { data: conversation, error: cErr } = await supabase
        .from("conversations")
        .select("id, anon_number, status")
        .eq("id", chatId)
        .eq("dashboard_id", dashboardId)
        .maybeSingle();
      if (cErr) throw cErr;
      if (!conversation) {
        setPhase("closed");
        return;
      }
      const { data: rows } = await supabase
        .from("messages")
        .select("id, conversation_id, sender, body, attachment_path, attachment_name, attachment_type, attachment_size, created_at")
        .eq("conversation_id", chatId)
        .order("created_at", { ascending: true })
        .limit(500);
      const serverMsgs: Msg[] = (rows ?? []).map((r) => ({
        id: r.id,
        conversation_id: r.conversation_id,
        sender: r.sender,
        body: r.body,
        attachment_path: r.attachment_path,
        attachment_name: r.attachment_name,
        attachment_type: r.attachment_type,
        attachment_size: r.attachment_size,
        created_at: r.created_at,
      }));
      setMessages((prev) => mergeServerMessages(prev, serverMsgs));
      setAnonNumber(conversation.anon_number);
      setExpiresAt(dashboard.expires_at);
      if (conversation.status !== "active") {
        setPhase("closed");
        return;
      }
      setPhase(serverMsgs.some((m) => m.sender === "host") ? "active" : "waiting");
    } catch (e) {
      console.error("refresh chat failed", e);
      setPhase("reconnecting");
    }
  }, [chatId, dashboardId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Durable fallback: Supabase broadcasts and postgres_changes are realtime,
  // but some browsers/networks can miss websocket events. A light backfill keeps
  // host replies, files, and expiration state visible without a page refresh.
  useEffect(() => {
    const tick = window.setInterval(() => {
      if (phaseRef.current !== "closed" && phaseRef.current !== "expired" && phaseRef.current !== "unauthorized") {
        void refresh();
      }
    }, 2500);
    return () => window.clearInterval(tick);
  }, [refresh]);

  // navigator online/offline → conn state
  useEffect(() => {
    const on = () => setConn((c) => (c === "offline" ? "reconnecting" : c));
    const off = () => setConn("offline");
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Realtime: broadcast + presence + typing + read receipts on chat:<uuid>
  useEffect(() => {
    if (phaseRef.current === "unauthorized" || phaseRef.current === "expired") return;
    const channel = supabase.channel(`chat:${chatId}`, {
      config: { presence: { key: "visitor" } },
    });
    channelRef.current = channel;

    const applyPresence = () => {
      const state = channel.presenceState() as Record<string, Array<{ role?: string }>>;
      const someoneHost = Object.values(state)
        .flat()
        .some((p) => p?.role === "host");
      setHostOnline(someoneHost);
    };

    channel
      .on("broadcast", { event: "msg" }, ({ payload }) => {
        applyIncomingMessage(payload as Msg);
      })
      .on("broadcast", { event: "convo-closed" }, () => setPhase("closed"))
      .on("broadcast", { event: "dashboard-ended" }, () => setPhase("expired"))
      .on("broadcast", { event: "read" }, ({ payload }) => {
        const at = (payload as { at?: string })?.at;
        if (at) setReadAt((cur) => (!cur || cur < at ? at : cur));
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const p = payload as { role?: string; state?: "start" | "stop" };
        if (p?.role !== "host") return;
        if (p.state === "stop") {
          setHostTyping(false);
          if (hostTypingTimer.current) clearTimeout(hostTypingTimer.current);
          return;
        }
        setHostTyping(true);
        if (hostTypingTimer.current) clearTimeout(hostTypingTimer.current);
        hostTypingTimer.current = setTimeout(() => setHostTyping(false), 4000);
      })
      .on("presence", { event: "sync" }, applyPresence)
      .on("presence", { event: "join" }, applyPresence)
      .on("presence", { event: "leave" }, applyPresence)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${chatId}` },
        ({ new: row }) => applyIncomingMessage(row as Msg),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversations", filter: `id=eq.${chatId}` },
        ({ new: row }) => {
          const next = row as { status?: string };
          if (next.status && next.status !== "active") setPhase("closed");
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "conversations", filter: `id=eq.${chatId}` },
        () => setPhase("closed"),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "dashboards", filter: `dashboard_id=eq.${dashboardId}` },
        ({ new: row }) => {
          const next = row as { status?: string; expires_at?: string };
          if (next.expires_at) setExpiresAt(next.expires_at);
          if (next.status && next.status !== "active") setPhase("expired");
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "dashboards", filter: `dashboard_id=eq.${dashboardId}` },
        () => setPhase("expired"),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void channel.track({ role: "visitor", at: Date.now() });
          setConn((prev) => {
            if (prev !== "online") void refresh(); // backfill anything missed
            return "online";
          });
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setConn(navigator.onLine ? "reconnecting" : "offline");
        } else if (status === "CLOSED") {
          setConn((c) => (c === "offline" ? c : "reconnecting"));
        }
      });

    return () => {
      if (hostTypingTimer.current) clearTimeout(hostTypingTimer.current);
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [chatId, dashboardId, refresh, applyIncomingMessage]);

  // Outgoing typing signal
  const typing = useMemo(
    () =>
      createTypingSignal((state) => {
        channelRef.current?.send({
          type: "broadcast",
          event: "typing",
          payload: { role: "visitor", state },
        });
      }),
    [],
  );

  // Countdown / expiration watcher
  useEffect(() => {
    if (!expiresAt) return;
    const t = setInterval(() => {
      if (new Date(expiresAt) <= new Date()) setPhase("expired");
    }, 1000);
    return () => clearInterval(t);
  }, [expiresAt]);

  // Auto-scroll on new messages
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, hostTyping]);

  const attemptSend = useCallback(
    async (clientId: string, text: string, attachment?: AttachmentDraft | null) => {
      try {
        const { data: inserted, error } = await supabase
          .from("messages")
          .upsert(
            {
              id: clientId,
              conversation_id: chatId,
              dashboard_id: dashboardId,
              sender: "visitor",
              body: text,
              attachment_path: attachment?.attachment_path ?? null,
              attachment_name: attachment?.attachment_name ?? null,
              attachment_type: attachment?.attachment_type ?? null,
              attachment_size: attachment?.attachment_size ?? null,
            },
            { onConflict: "id", ignoreDuplicates: true },
          )
          .select("id, conversation_id, sender, body, attachment_path, attachment_name, attachment_type, attachment_size, created_at")
          .maybeSingle();
        if (error) throw error;
        // Bump conversation activity (best effort)
        const now = new Date().toISOString();
        await supabase
          .from("conversations")
          .update({ last_activity: now })
          .eq("id", chatId);
        // Broadcast to host channel so realtime UIs update immediately
        const payload: Msg = inserted ?? {
          id: clientId,
          conversation_id: chatId,
          sender: "visitor",
          body: text,
          attachment_path: attachment?.attachment_path ?? null,
          attachment_name: attachment?.attachment_name ?? null,
          attachment_type: attachment?.attachment_type ?? null,
          attachment_size: attachment?.attachment_size ?? null,
          created_at: now,
        };
        setMessages((prev) => upsertMsg(prev, payload));
        channelRef.current?.send({
          type: "broadcast",
          event: "msg",
          payload,
        });
        await broadcastOnce(supabase, `dash:${dashboardId}`, "msg", payload);
        await broadcastOnce(supabase, `dash:${dashboardId}`, "convo-update", {
          id: chatId,
          last_activity: now,
        });
        setFailedIds((s) => {
          if (!s.has(clientId)) return s;
          const n = new Set(s);
          n.delete(clientId);
          return n;
        });
      } catch (e) {
        console.error("send message failed", e);
        setFailedIds((s) => new Set(s).add(clientId));
        if (isTerminalSendError(e)) {
          const msg = e instanceof Error ? e.message : "";
          if (msg === "CONVERSATION_CLOSED") setPhase("closed");
          else if (msg === "DASHBOARD_EXPIRED") setPhase("expired");
          else if (msg === "UNAUTHORIZED") setPhase("unauthorized");
        }
      }
    },
    [chatId, dashboardId],
  );

  function onFilePick(next: File | null) {
    setFileError(null);
    if (!next) {
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    if (next.size > MAX_CHAT_FILE_BYTES) {
      setFile(null);
      setFileError("File is too large. Maximum size is 10 MB.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setFile(next);
  }

  async function handleSend() {
    const text = body.trim();
    if ((!text && !file) || sending || phase === "closed" || phase === "expired") return;
    setSending(true);
    typing.stop();
    const clientId = crypto.randomUUID();
    let attachment: AttachmentDraft | null = null;
    try {
      if (file) {
        await ensureFiles();
        attachment = await uploadChatFile({ dashboardId, conversationId: chatId, sender: "visitor", file });
      }
    } catch (e) {
      console.error("file upload failed", e);
      setFileError("File upload failed. Please try again.");
      setSending(false);
      return;
    }
    const optimistic: Msg = {
      id: clientId,
      conversation_id: chatId,
      sender: "visitor",
      body: text,
      attachment_path: attachment?.attachment_path ?? null,
      attachment_name: attachment?.attachment_name ?? null,
      attachment_type: attachment?.attachment_type ?? null,
      attachment_size: attachment?.attachment_size ?? null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => upsertMsg(prev, optimistic));
    setBody("");
    setFile(null);
    setFileError(null);
    if (fileRef.current) fileRef.current.value = "";
    await attemptSend(clientId, text, attachment);
    setSending(false);
  }

  const retryMessage = useCallback(
    (m: Msg) => {
      setFailedIds((s) => {
        if (!s.has(m.id)) return s;
        const n = new Set(s);
        n.delete(m.id);
        return n;
      });
      void attemptSend(m.id, m.body, attachmentFromMsg(m));
    },
    [attemptSend],
  );

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  }

  // Terminal states
  if (phase === "unauthorized") {
    return (
      <TerminalCard
        title="This chat isn't available"
        desc="Your session doesn't grant access to this conversation. Open the chat link again to start a new one."
      />
    );
  }
  if (phase === "expired") {
    return (
      <TerminalCard
        title="Dashboard expired"
        desc="The temporary messaging session has ended and active chat data has been removed."
      />
    );
  }
  if (phase === "closed") {
    return (
      <TerminalCard
        title="Conversation closed"
        desc="This temporary conversation has been permanently removed. Messages are no longer available."
      />
    );
  }

  const statusBadge =
    conn === "offline"
      ? { label: "Offline", tone: "warn" as const }
      : conn === "reconnecting" || phase === "reconnecting"
        ? { label: "Reconnecting", tone: "warn" as const }
        : phase === "connecting" || conn === "connecting"
          ? { label: "Connecting", tone: "muted" as const }
          : phase === "waiting"
            ? { label: "Waiting for host", tone: "muted" as const }
            : { label: "Live", tone: "ok" as const };

  return (
    <main className="fixed inset-0 z-50 flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground">
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/50 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="ds-tile tint-indigo shrink-0">
                <Lock className="h-3.5 w-3.5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">Anonymous Conversation</div>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span
                    className={`inline-block h-1.5 w-1.5 rounded-full ${
                      hostOnline ? "bg-emerald-400" : "bg-muted-foreground/40"
                    }`}
                    aria-hidden
                  />
                  <span>{hostOnline ? "Host online" : "Host away"}</span>
                  {anonNumber && <span className="opacity-60">· Visitor #{anonNumber}</span>}
                </div>
              </div>
            </div>
            <Badge
              variant="outline"
              className={
                statusBadge.tone === "ok"
                  ? "border-emerald-400/40 text-emerald-300"
                  : statusBadge.tone === "warn"
                    ? "border-amber-400/40 text-amber-300"
                    : "border-border/60 text-muted-foreground"
              }
            >
              {statusBadge.label}
            </Badge>
          </div>

          {/* Offline banner */}
          {conn === "offline" && (
            <Alert className="rounded-none border-x-0 border-t-0 border-border/50 bg-amber-500/5">
              <WifiOff className="h-4 w-4" />
              <AlertDescription>You're offline. Trying to reconnect…</AlertDescription>
            </Alert>
          )}

          {/* Messages */}
          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-4">
            {phase === "connecting" && messages.length === 0 && (
              <EmptyState icon={<Loader2 className="h-4 w-4 animate-spin" />} title="Connecting…" />
            )}
            {phase !== "connecting" && messages.length === 0 && (
              <EmptyState
                icon={<Loader2 className="h-4 w-4 animate-spin" />}
                title="Waiting for host"
                desc="Send a message — the host will see it instantly."
              />
            )}
            <ol className="space-y-2">
              {messages.map((m) => (
                <MessageRow
                  key={m.id}
                  m={m}
                  seen={
                    m.sender === "visitor" &&
                    !!readAt &&
                    m.created_at <= readAt &&
                    m.id === lastSeenVisitorId
                  }
                  failed={failedIds.has(m.id)}
                  onRetry={() => retryMessage(m)}
                />
              ))}
            </ol>
            {hostTyping && (
              <div className="mt-2 flex items-center gap-1.5 pl-1 text-xs text-muted-foreground">
                <span className="inline-flex gap-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60" />
                </span>
                <span>Host is typing…</span>
              </div>
            )}
          </div>

          {/* Composer */}
          <div className="shrink-0 border-t border-border/50 p-3 sm:p-4">
            {file && (
              <div className="mb-2 flex items-center gap-2 rounded-lg border border-border/60 bg-card/40 px-3 py-2 text-xs">
                <Paperclip className="h-3.5 w-3.5 text-primary" />
                <span className="min-w-0 flex-1 truncate">{file.name}</span>
                <button type="button" onClick={() => onFilePick(null)} className="text-muted-foreground hover:text-foreground">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {fileError && <p className="mb-2 text-xs text-destructive">{fileError}</p>}
            <div className="flex items-end gap-2">
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                onChange={(e) => onFilePick(e.target.files?.[0] ?? null)}
              />
              <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" onClick={() => fileRef.current?.click()} disabled={sending}>
                <Paperclip className="h-4 w-4" />
              </Button>
              <Textarea
                value={body}
                onChange={(e) => {
                  setBody(e.target.value);
                  if (e.target.value.trim()) typing.bump();
                  else typing.stop();
                }}
                onBlur={() => typing.stop()}
                onKeyDown={onKeyDown}
                placeholder="Type a message… (Enter to send, Shift+Enter for new line)"
                rows={1}
                maxLength={4000}
                className="max-h-40 min-h-[44px] resize-none"
                disabled={sending}
              />
              <Button
                onClick={handleSend}
                disabled={(!body.trim() && !file) || sending}
                size="icon"
                className="h-11 w-11 shrink-0"
                aria-label="Send message"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </Button>
            </div>
          </div>
    </main>
  );
}

function lastSeenVisitorIdOf(messages: Msg[], readAt: string | null): string | null {
  if (!readAt) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.sender === "visitor" && m.created_at <= readAt) return m.id;
  }
  return null;
}

function MessageRow({
  m,
  seen,
  failed,
  onRetry,
}: {
  m: Msg;
  seen: boolean;
  failed: boolean;
  onRetry: () => void;
}) {
  const mine = m.sender === "visitor";
  return (
    <li className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className="flex max-w-[80%] flex-col items-end gap-1">
        <div
          className={`rounded-2xl px-3 py-2 text-sm shadow-sm ${
            mine
              ? "bg-primary text-primary-foreground rounded-br-sm"
              : "border border-border/50 bg-card/50 rounded-bl-sm"
          }`}
        >
          {m.body && <div className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</div>}
          <AttachmentPreview message={m} mine={mine} />
          <div
            className={`mt-1 text-[10px] ${
              mine ? "text-primary-foreground/70" : "text-muted-foreground"
            }`}
          >
            {fmtTime(m.created_at)}
          </div>
        </div>
        {mine && failed && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive hover:bg-destructive/20"
          >
            <AlertTriangle className="h-3 w-3" />
            Failed — tap to retry
            <RefreshCw className="h-3 w-3" />
          </button>
        )}
        {mine && !failed && seen && (
          <span className="text-[10px] text-muted-foreground">Seen</span>
        )}
      </div>
    </li>
  );
}

function EmptyState({ icon, title, desc }: { icon: React.ReactNode; title: string; desc?: string }) {
  return (
    <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
      <div className="ds-tile tint-indigo">{icon}</div>
      <div className="text-sm font-medium text-foreground/90">{title}</div>
      {desc && <div className="max-w-xs text-xs">{desc}</div>}
    </div>
  );
}

function TerminalCard({ title, desc }: { title: string; desc: string }) {
  return (
    <main className="fixed inset-0 z-50 flex h-dvh w-screen items-center justify-center bg-background px-4 text-foreground">
      <section className="w-full max-w-md space-y-4 text-center">
        <div>
          <h1 className="text-lg font-medium">{title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{desc}</p>
        </div>
        <Button asChild className="w-full">
          <Link to="/">Return Home</Link>
        </Button>
      </section>
    </main>
  );
}
