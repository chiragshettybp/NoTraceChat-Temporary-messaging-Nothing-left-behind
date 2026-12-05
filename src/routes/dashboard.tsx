import { createFileRoute, useRouter, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  AlertTriangle, Clock, Copy, QrCode, RefreshCw, Search, Settings2, X, Send, Trash2, ShieldAlert,
  MessageSquare, CheckCircle2, Loader2, WifiOff, Wifi, Paperclip, Sun, Moon, Volume2, VolumeX, ArrowLeft, ChevronRight, KeyRound, Inbox, ShieldCheck, Link2,
} from "lucide-react";
import QRCode from "qrcode";

import { PageShell } from "@/components/landing/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { getSavedReplies, updateSavedReplies, updateWelcomeMessage } from "@/lib/dashboards.functions";
import { MessageSquareText, Plus, Tag, Sparkles, ImagePlus } from "lucide-react";
import { useVisitorSound } from "@/hooks/use-visitor-sound";
import { VisitorArrivals } from "@/lib/visitor-arrivals";
import { supabase } from "@/integrations/supabase/client";
import { AttachmentPreview } from "@/components/chat/AttachmentPreview";
import { MessageBody } from "@/components/chat/MessageBody";
import { MAX_CHAT_FILE_BYTES, type AttachmentDraft, uploadChatFile } from "@/lib/chat-files";
import {
  getHostDashboard, sendHostMessage, updateDashboardSettings, updateCompanyName,
  closeConversation, endDashboard, markConversationRead, getMyDashboardId,
  listHostConversations, listHostMessages, ensureChatFilesBucket,
} from "@/lib/dashboards.functions";
import {
  createTypingSignal,
  isTerminalSendError,
  sendWithRetry,
  type ConnState,
} from "@/lib/chat-transport";

type Convo = {
  id: string;
  anon_number: number;
  status: string;
  unread_host: number;
  last_activity: string;
  created_at: string;
};
type Msg = {
  id: string;
  conversation_id: string;
  sender: "host" | "visitor";
  body: string;
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  attachment_size: number | null;
  created_at: string;
};
type MetaResult = Awaited<ReturnType<typeof getHostDashboard>>;
type Meta = Extract<MetaResult, { dashboardId: string }>;
const HOST_DASHBOARD_KEY = "ntc_host_dashboard_id";

// Realtime inserts can arrive out of order; sort by (created_at, id) so
// millisecond collisions resolve deterministically.
function sortMsgs(list: Msg[]): Msg[] {
  return [...list].sort((a, b) => {
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}
function upsertMsg(prev: Msg[], m: Msg): Msg[] {
  if (prev.some((x) => x.id === m.id)) {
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

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — NoTraceChat" },
      { name: "description", content: "Manage your NoTraceChat conversations, visitor theme, and temporary dashboard settings." },
      { property: "og:title", content: "Dashboard — NoTraceChat" },
      { property: "og:description", content: "Manage your NoTraceChat conversations, visitor theme, and temporary dashboard settings." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const router = useRouter();
  const getMyId = useServerFn(getMyDashboardId);
  const getMeta = useServerFn(getHostDashboard);
  const listConvos = useServerFn(listHostConversations);
  const listMsgs = useServerFn(listHostMessages);
  const ensureFiles = useServerFn(ensureChatFilesBucket);

  const [dashboardId, setDashboardId] = useState<string | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Convo[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [rtStatus, setRtStatus] = useState<ConnState>("connecting");
  const [workspace, setWorkspace] = useState<"inbox" | "session">("inbox");
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());
  const [visitorOnline, setVisitorOnline] = useState(false);
  const [visitorTyping, setVisitorTyping] = useState(false);
  const chatChannelRef = useRef<RealtimeChannel | null>(null);
  const visitorTypingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const arrivalsRef = useRef(new VisitorArrivals());
  const sound = useVisitorSound();
  const playVisitorSound = sound.play;

  const observeArrival = useCallback((id: string) => {
    if (arrivalsRef.current.arrival(id)) playVisitorSound();
  }, [playVisitorSound]);

  const applyIncomingMessage = useCallback((m: Msg) => {
    if (!m?.id || !m.conversation_id) return;
    const isNewMessage = !seenMessageIdsRef.current.has(m.id);
    seenMessageIdsRef.current.add(m.id);
    if (isNewMessage && m.sender === "visitor") playVisitorSound();
    setMessages((prev) => upsertMsg(prev, m));
    setFailedIds((s) => {
      if (!s.has(m.id)) return s;
      const n = new Set(s);
      n.delete(m.id);
      return n;
    });
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === m.conversation_id);
      if (!exists) return prev;
      return prev
        .map((c) => {
          if (c.id !== m.conversation_id) return c;
          return {
            ...c,
            last_activity: m.created_at,
            unread_host: m.sender === "visitor" && isNewMessage ? c.unread_host + 1 : c.unread_host,
          };
        })
        .sort((a, b) => (a.last_activity < b.last_activity ? 1 : -1));
    });
  }, [playVisitorSound]);

  const handleSessionError = useCallback((e: unknown) => {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "UNAUTHORIZED") router.navigate({ to: "/unlock" });
    else if (msg === "EXPIRED") router.navigate({ to: "/expired" });
  }, [router]);

  const refreshConversations = useCallback(async () => {
    if (!dashboardId) return;
    try {
      const r = await listConvos({ data: { dashboardId } });
      const next = (r.conversations as Convo[]) ?? [];
      const arrivals = arrivalsRef.current.snapshot(next.map((c) => c.id));
      for (let i = 0; i < arrivals; i++) playVisitorSound();
      setConversations(next);
    } catch (e) {
      handleSessionError(e);
    }
  }, [dashboardId, listConvos, handleSessionError, playVisitorSound]);

  const refreshSelectedMessages = useCallback(async (conversationId = selectedId) => {
    if (!dashboardId || !conversationId) return;
    try {
      const r = await listMsgs({ data: { dashboardId, conversationId } });
      const next = sortMsgs((r.messages as Msg[]) ?? []);
      next.forEach((m) => seenMessageIdsRef.current.add(m.id));
      setMessages((prev) => mergeServerMessages(prev, next));
    } catch (e) {
      handleSessionError(e);
    }
  }, [dashboardId, listMsgs, selectedId, handleSessionError]);


  // Resolve dashboardId from the httpOnly session cookie — never from the URL.
  useEffect(() => {
    let alive = true;
    const localDashboardId = window.localStorage.getItem(HOST_DASHBOARD_KEY);
    if (localDashboardId) {
      setDashboardId(localDashboardId);
      return () => { alive = false; };
    }
    getMyId()
      .then((r) => { if (alive) setDashboardId(r.dashboardId); })
      .catch(() => router.navigate({ to: "/unlock" }));
    return () => { alive = false; };
  }, [getMyId, router]);

  // Load metadata (session-gated)
  useEffect(() => {
    if (!dashboardId) return;
    let alive = true;
    getMeta({ data: { dashboardId } })
      .then((m) => {
        if (!alive) return;
        if ("error" in m) {
          try { window.localStorage.removeItem(HOST_DASHBOARD_KEY); } catch { /* noop */ }
          if (m.error === "UNAUTHORIZED") router.navigate({ to: "/unlock" });
          else router.navigate({ to: "/expired" });
          return;
        }
        setMeta(m);
      })
      .catch((e) => {
        const msg = e instanceof Error ? e.message : "";
        if (msg === "UNAUTHORIZED") router.navigate({ to: "/unlock" });
        else if (msg === "EXPIRED") router.navigate({ to: "/expired" });
        else setError("Unable to load dashboard.");
      });
    return () => {
      alive = false;
    };
  }, [dashboardId, getMeta, router]);

  // Initial conversations fetch (session-gated server fn — no direct DB read from browser)
  useEffect(() => {
    if (!meta || !dashboardId) return;
    let alive = true;
    refreshConversations()
      .catch(() => {});
    return () => { alive = false; };
  }, [meta, dashboardId, refreshConversations]);

  // Durable fallback: keep the host dashboard synced even if a websocket event
  // is dropped by the browser, proxy, or realtime service. This is intentionally
  // light and only backfills the active dashboard state.
  useEffect(() => {
    if (!meta || !dashboardId) return;
    const tick = window.setInterval(() => {
      refreshConversations().catch(() => {});
      refreshSelectedMessages().catch(() => {});
    }, 2500);
    return () => window.clearInterval(tick);
  }, [meta, dashboardId, refreshConversations, refreshSelectedMessages]);

  // Realtime: broadcast channel keyed by dashboard capability token.
  // No DB SELECT surface — server publishes events after each write.
  useEffect(() => {
    if (!meta || !dashboardId) return;
    const channel = supabase
      .channel(`dash:${dashboardId}`)
      .on("broadcast", { event: "msg" }, ({ payload }) => applyIncomingMessage(payload as Msg))
      .on("broadcast", { event: "convo-new" }, ({ payload }) => {
        const c = payload as Convo;
        observeArrival(c.id);
        setConversations((prev) => (prev.some((x) => x.id === c.id) ? prev : [c, ...prev]));
      })
      .on("broadcast", { event: "convo-update" }, ({ payload }) => {
        const p = payload as Partial<Convo> & { id: string };
        setConversations((prev) =>
          prev
            .map((c) => (c.id === p.id ? { ...c, ...p } : c))
            .sort((a, b) => (a.last_activity < b.last_activity ? 1 : -1)),
        );
      })
      .on("broadcast", { event: "convo-deleted" }, ({ payload }) => {
        const id = (payload as { id: string }).id;
        setSelectedId((sel) => (sel === id ? null : sel));
        setConversations((prev) => prev.filter((c) => c.id !== id));
      })
      .on("broadcast", { event: "dashboard-ended" }, () => {
        router.navigate({ to: "/expired" });
      })
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "conversations", filter: `dashboard_id=eq.${dashboardId}` },
        ({ new: row }) => {
          const c = row as Convo;
          observeArrival(c.id);
          setConversations((prev) => (prev.some((x) => x.id === c.id) ? prev : [c, ...prev]));
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversations", filter: `dashboard_id=eq.${dashboardId}` },
        ({ new: row }) => {
          const p = row as Convo;
          setConversations((prev) =>
            prev
              .map((c) => (c.id === p.id ? { ...c, ...p } : c))
              .sort((a, b) => (a.last_activity < b.last_activity ? 1 : -1)),
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "conversations", filter: `dashboard_id=eq.${dashboardId}` },
        ({ old: row }) => {
          const id = (row as Partial<Convo>).id;
          if (!id) return;
          setSelectedId((sel) => (sel === id ? null : sel));
          setConversations((prev) => prev.filter((c) => c.id !== id));
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `dashboard_id=eq.${dashboardId}` },
        ({ new: row }) => applyIncomingMessage(row as Msg),
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "dashboards", filter: `dashboard_id=eq.${dashboardId}` },
        ({ new: row }) => {
          const next = row as { status?: string; expires_at?: string };
          if (next.expires_at) setMeta((current) => current ? { ...current, expiresAt: next.expires_at! } : current);
          if (next.status && next.status !== "active") router.navigate({ to: "/expired" });
        },
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "dashboards", filter: `dashboard_id=eq.${dashboardId}` },
        () => router.navigate({ to: "/expired" }),
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setRtStatus((prev) => {
            if (prev !== "online" && dashboardId) {
              // Backfill anything missed while disconnected.
              refreshConversations().catch(() => {});
            }
            return "online";
          });
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setRtStatus(typeof navigator !== "undefined" && !navigator.onLine ? "offline" : "reconnecting");
        } else if (status === "CLOSED") {
          setRtStatus((c) => (c === "offline" ? c : "reconnecting"));
        }
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [meta, dashboardId, router, refreshConversations, applyIncomingMessage, observeArrival]);

  // navigator online/offline
  useEffect(() => {
    const on = () => setRtStatus((c) => (c === "offline" ? "reconnecting" : c));
    const off = () => setRtStatus("offline");
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  // Per-selected chat channel: presence + typing + read receipt echo.
  useEffect(() => {
    if (!selectedId) {
      setVisitorOnline(false);
      setVisitorTyping(false);
      chatChannelRef.current = null;
      return;
    }
    const channel = supabase.channel(`chat:${selectedId}`, {
      config: { presence: { key: "host" } },
    });
    chatChannelRef.current = channel;

    const applyPresence = () => {
      const state = channel.presenceState() as Record<string, Array<{ role?: string }>>;
      const anyVisitor = Object.values(state).flat().some((p) => p?.role === "visitor");
      setVisitorOnline(anyVisitor);
    };

    channel
      .on("broadcast", { event: "msg" }, ({ payload }) => applyIncomingMessage(payload as Msg))
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const p = payload as { role?: string; state?: "start" | "stop" };
        if (p?.role !== "visitor") return;
        if (p.state === "stop") {
          setVisitorTyping(false);
          if (visitorTypingTimer.current) clearTimeout(visitorTypingTimer.current);
          return;
        }
        setVisitorTyping(true);
        if (visitorTypingTimer.current) clearTimeout(visitorTypingTimer.current);
        visitorTypingTimer.current = setTimeout(() => setVisitorTyping(false), 4000);
      })
      .on("presence", { event: "sync" }, applyPresence)
      .on("presence", { event: "join" }, applyPresence)
      .on("presence", { event: "leave" }, applyPresence)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void channel.track({ role: "host", at: Date.now() });
      });

    return () => {
      if (visitorTypingTimer.current) clearTimeout(visitorTypingTimer.current);
      chatChannelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [selectedId, applyIncomingMessage]);

  // Load messages when selection changes (session-gated server fn)
  useEffect(() => {
    if (!selectedId || !dashboardId) {
      setMessages([]);
      return;
    }
    let alive = true;
    refreshSelectedMessages(selectedId)
      .then(() => { if (!alive) return; })
      .catch(() => {});
    return () => { alive = false; };
  }, [selectedId, dashboardId, refreshSelectedMessages]);

  // Optimistic send + retry (host side)
  const sendMsgFn = useServerFn(sendHostMessage);
  const attemptHostSend = useCallback(
    async (conversationId: string, clientId: string, text: string, attachment?: AttachmentDraft | null) => {
      if (!dashboardId) return;
      try {
        await sendWithRetry(sendMsgFn, {
          data: { dashboardId, conversationId, body: text, clientId, attachment },
        });
        setFailedIds((s) => {
          if (!s.has(clientId)) return s;
          const n = new Set(s);
          n.delete(clientId);
          return n;
        });
      } catch (e) {
        setFailedIds((s) => new Set(s).add(clientId));
        if (isTerminalSendError(e) && (e as Error).message === "DASHBOARD_EXPIRED") {
          router.navigate({ to: "/expired" });
        }
      }
    },
    [dashboardId, router, sendMsgFn],
  );

  const doHostSend = useCallback(
    async (conversationId: string, text: string, file?: File | null) => {
      if (!dashboardId) return;
      const clientId = crypto.randomUUID();
      let attachment: AttachmentDraft | null = null;
      if (file) {
        await ensureFiles();
        attachment = await uploadChatFile({ dashboardId, conversationId, sender: "host", file });
      }
      const optimistic: Msg = {
        id: clientId,
        conversation_id: conversationId,
        sender: "host",
        body: text,
        attachment_path: attachment?.attachment_path ?? null,
        attachment_name: attachment?.attachment_name ?? null,
        attachment_type: attachment?.attachment_type ?? null,
        attachment_size: attachment?.attachment_size ?? null,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => upsertMsg(prev, optimistic));
      await attemptHostSend(conversationId, clientId, text, attachment);
    },
    [attemptHostSend, dashboardId, ensureFiles],
  );

  const retryHostMessage = useCallback(
    (m: Msg) => {
      setFailedIds((s) => {
        if (!s.has(m.id)) return s;
        const n = new Set(s);
        n.delete(m.id);
        return n;
      });
      void attemptHostSend(m.conversation_id, m.id, m.body, attachmentFromMsg(m));
    },
    [attemptHostSend],
  );

  const sendHostTyping = useCallback((state: "start" | "stop") => {
    chatChannelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: { role: "host", state },
    });
  }, []);

  if (error) {
    return (
      <PageShell>
        <div className="mx-auto max-w-md p-8">
          <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
        </div>
      </PageShell>
    );
  }
  if (!meta || !dashboardId) {
    return (
      <PageShell>
        <div className="host-workspace mx-auto max-w-[1440px] p-4 sm:p-6" role="status" aria-label="Loading dashboard">
          <Skeleton className="mb-4 h-8 w-48" />
          <div className="mb-6 grid grid-cols-3 gap-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
          <div className="grid gap-4 md:grid-cols-[280px_1fr]"><Skeleton className="h-[60dvh]" /><Skeleton className="hidden h-[60dvh] md:block" /></div>
        </div>
      </PageShell>
    );
  }

  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const totalUnread = conversations.reduce((n, c) => n + (c.unread_host || 0), 0);

  return (
    <PageShell>
      <div className="host-workspace mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-[1440px] flex-col px-4 sm:px-6 lg:px-8">
        <header className="shrink-0 pt-5 sm:pt-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="mb-1 flex items-center gap-2 ios-caption-1 text-muted-foreground"><ShieldCheck className="h-3.5 w-3.5" /> Private workspace</div>
              <h1 className="truncate ios-title-2 sm:ios-title-1">{meta.companyName || "Your dashboard"}</h1>
            </div>
            <div className="flex items-center gap-1">
              {sound.enabled && <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Test sound" title="Test sound" onClick={sound.play}><Volume2 /></Button>}
              <Button variant="outline" className="h-11 px-3" aria-label={sound.enabled ? "Mute sound" : "Enable Sound"} title={sound.enabled ? "Mute sound" : "Enable sound"} onClick={sound.enabled ? sound.mute : sound.enable} aria-pressed={sound.enabled}>
                {sound.enabled ? <VolumeX /> : <Volume2 />}<span className="hidden sm:inline">{sound.enabled ? "Mute" : "Enable sound"}</span>
              </Button>
              <Button asChild variant="secondary" className="hidden h-11 sm:inline-flex"><Link to="/create"><Plus /> New session</Link></Button>
            </div>
          </div>
          {sound.error && <p role="alert" className="mt-2 ios-caption-1 text-destructive">{sound.error}</p>}
          <div className="mt-5 grid grid-cols-[1fr_1fr_auto] items-center gap-2 border-y border-border/60 py-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:gap-6 sm:py-4">
            <div><p className="ios-caption-1 text-muted-foreground">Active chats</p><p className="mt-1 ios-title-3 tabular-nums">{conversations.filter(c => c.status !== "closed").length}</p></div>
            <div><p className="ios-caption-1 text-muted-foreground">Unread</p><p className="mt-1 ios-title-3 tabular-nums">{totalUnread}</p></div>
            <div className="hidden sm:block"><p className="ios-caption-1 text-muted-foreground">Access</p><p className="mt-1 flex items-center gap-2 ios-footnote"><KeyRound className="h-4 w-4 text-muted-foreground" /> PIN protected</p></div>
            <div><p className="ios-caption-1 text-muted-foreground">Session expires in</p><Countdown expiresAt={meta.expiresAt} onExpire={() => router.navigate({ to: "/expired" })} /></div>
          </div>
          <div className="flex items-center justify-between border-b border-border/60 py-2">
            <div className="flex gap-1" role="tablist" aria-label="Dashboard views">
              <Button role="tab" aria-selected={workspace === "inbox"} variant={workspace === "inbox" ? "secondary" : "ghost"} className="h-11 px-3" onClick={() => setWorkspace("inbox")}><Inbox /> Inbox</Button>
              <Button role="tab" aria-selected={workspace === "session"} variant={workspace === "session" ? "secondary" : "ghost"} className="h-11 px-3" onClick={() => setWorkspace("session")}><Settings2 /> Session</Button>
            </div>
            <span className="flex items-center gap-1.5 ios-caption-1 text-muted-foreground"><span className={cn("h-1.5 w-1.5 rounded-full", rtStatus === "online" ? "tint-green" : rtStatus === "offline" ? "tint-red" : "tint-orange")} />{rtStatus === "online" ? "Live" : rtStatus === "offline" ? "Offline" : "Connecting"}</span>
          </div>
        </header>
        {workspace === "session" ? (
          <section className="min-h-0 flex-1 overflow-y-auto py-5 sm:py-6" aria-label="Session settings">
            <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12">
              <div className="min-w-0 space-y-6">
                <div><h2 className="ios-headline">Session & access</h2><CompanyNameField meta={meta} setMeta={setMeta} dashboardId={dashboardId} /><DashboardIdField dashboardId={dashboardId} /><div className="mt-4 flex items-center gap-2 ios-footnote text-muted-foreground"><KeyRound className="h-4 w-4" /> Your PIN stays private and is never displayed.</div></div>
                <div className="border-t border-border/60 pt-5"><h2 className="ios-headline">Invite visitors</h2><ShareBlock code={meta.publicChatCode} /></div>
                <SettingsAndEnd meta={meta} setMeta={setMeta} dashboardId={dashboardId} router={router} />
                <Button asChild variant="outline" className="h-11"><Link to="/create"><Plus /> Create new session</Link></Button>
              </div>
              <div className="min-w-0 space-y-6">
                <div><h2 className="mb-4 ios-headline">Visitor experience</h2><WelcomeMessageField dashboardId={dashboardId} /></div>
                <div className="border-t border-border/60 pt-5"><h2 className="mb-4 ios-headline">Saved replies</h2><SavedReplies dashboardId={dashboardId} onPick={() => setWorkspace("inbox")} manage /></div>
              </div>
            </div>
          </section>
        ) : (
          <div className="flex min-h-0 flex-1 py-4 sm:py-5">
            <aside className={cn("min-h-0 w-full shrink-0 md:w-72 md:border-r md:border-border/60 md:pr-4", selected && "hidden md:block")} aria-label="Conversations">
              <SidebarInner conversations={conversations} selectedId={selectedId} onSelect={setSelectedId} />
            </aside>
            <section className={cn("min-h-0 min-w-0 flex-1 md:pl-5", !selected && "hidden md:block")} aria-label="Conversation">
              {selected ? <ConversationPanel key={selected.id} dashboardId={dashboardId} convo={selected} messages={messages.filter(m => m.conversation_id === selected.id)} failedIds={failedIds} visitorOnline={visitorOnline} visitorTyping={visitorTyping} onSend={(text, file) => doHostSend(selected.id, text, file)} onRetry={retryHostMessage} onTyping={sendHostTyping} onBack={() => setSelectedId(null)} onManageReplies={() => setWorkspace("session")} rtStatus={rtStatus} onClosed={() => { setSelectedId(null); setConversations(prev => prev.filter(c => c.id !== selected.id)); }} /> : <EmptyCenter count={conversations.length} publicChatCode={meta.publicChatCode} onShare={() => setWorkspace("session")} />}
            </section>
          </div>
        )}
      </div>
    </PageShell>
  );
}

// ---------------------------------------------------------------------------

function SidebarInner({ conversations, selectedId, onSelect }: { conversations: Convo[]; selectedId: string | null; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const filtered = useMemo(() => conversations.filter(c => String(c.anon_number).includes(query.trim()) && (filter === "all" || c.unread_host > 0)), [conversations, query, filter]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="mb-3 flex items-center justify-between"><h2 className="ios-headline">Conversations</h2><span className="ios-caption-1 tabular-nums text-muted-foreground">{conversations.length}</span></div>
      <div className="relative mb-3"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search conversations…" aria-label="Search conversations" className="h-11 pl-9" /></div>
      <div className="mb-3 flex gap-1" role="group" aria-label="Conversation filter">{(["all", "unread"] as const).map(f => <Button key={f} variant={filter === f ? "secondary" : "ghost"} className="h-11 flex-1 capitalize" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</Button>)}</div>
      <ScrollArea className="min-h-0 flex-1">
        {filtered.length === 0 ? <div className="py-12 text-center"><Inbox className="mx-auto mb-4 h-7 w-7 text-muted-foreground" /><p className="ios-subhead font-medium">{query ? "No matching conversations" : filter === "unread" ? "You're all caught up" : "Your inbox is ready"}</p><p className="mt-2 ios-footnote text-muted-foreground">{query ? "Try another visitor number." : filter === "unread" ? "No unread conversations." : "New visitor conversations will appear here."}</p></div> : <div className="space-y-1">{filtered.map(c => <Button key={c.id} variant="ghost" onClick={() => onSelect(c.id)} aria-pressed={selectedId === c.id} className={cn("h-auto min-h-20 w-full justify-start gap-3 whitespace-normal rounded-lg px-3 py-3 text-left", selectedId === c.id && "bg-secondary")}>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-muted"><MessageSquare className="h-4 w-4 text-muted-foreground" /></div>
          <div className="min-w-0 flex-1"><div className="flex items-center justify-between gap-2"><span className="truncate ios-footnote font-semibold">Anonymous #{c.anon_number}</span>{c.unread_host > 0 && <Badge className="h-5 min-w-5 justify-center px-1.5">{c.unread_host}</Badge>}</div><div className="mt-1 flex items-center justify-between gap-2 ios-caption-1 text-muted-foreground"><span className="capitalize">{c.status}</span><time>{new Date(c.last_activity).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div></div><ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground md:hidden" />
        </Button>)}</div>}
      </ScrollArea>
    </div>
  );
}

// ---------------------------------------------------------------------------

function CompanyNameField({
  meta, setMeta, dashboardId,
}: { meta: Meta; setMeta: (m: Meta) => void; dashboardId: string }) {
  const save = useServerFn(updateCompanyName);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(meta.companyName ?? "");
  const [saving, setSaving] = useState(false);

  useEffect(() => { setValue(meta.companyName ?? ""); }, [meta.companyName]);

  const commit = useCallback(async () => {
    const trimmed = value.trim().slice(0, 80);
    if ((meta.companyName ?? "") === trimmed) { setEditing(false); return; }
    setSaving(true);
    try {
      const res = await save({ data: { dashboardId, companyName: trimmed || null } });
      setMeta({ ...meta, companyName: res.companyName });
      setEditing(false);
    } catch {
      /* keep editing on error */
    } finally {
      setSaving(false);
    }
  }, [dashboardId, meta, save, setMeta, value]);

  return (
    <div className="mt-3">
      <Label className="ios-caption-1 text-muted-foreground">Company name</Label>
      {editing ? (
        <div className="mt-1 flex items-center gap-1.5">
          <Input
            autoFocus
            value={value}
            maxLength={80}
            placeholder="e.g. Acme Inc."
            onChange={(e) => setValue(e.target.value.slice(0, 80))}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); void commit(); }
              else if (e.key === "Escape") { setValue(meta.companyName ?? ""); setEditing(false); }
            }}
            aria-label="Company name"
            className="h-11 text-sm"
          />
          <Button size="sm" variant="ghost" className="h-11 px-3" onClick={commit} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
          </Button>
        </div>
      ) : (
        <Button
          variant="ghost"
          type="button"
          aria-label="Edit company name"
          onClick={() => setEditing(true)}
          className="mt-1 h-11 w-full justify-between px-2 text-left text-sm text-foreground"
        >
          <span className={cn("truncate", !meta.companyName && "text-muted-foreground")}>
            {meta.companyName || "Set company name"}
          </span>
          <span className="ml-2 text-[10px] uppercase tracking-wider text-muted-foreground">Edit</span>
        </Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------


function Countdown({ expiresAt, onExpire }: { expiresAt: string; onExpire: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const remaining = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 1000));
  useEffect(() => {
    if (remaining === 0) onExpire();
  }, [remaining, onExpire]);
  const h = Math.floor(remaining / 3600);
  const m = Math.floor((remaining % 3600) / 60);
  const s = remaining % 60;
  const label = h > 0 ? `${h}h ${m}m ${s.toString().padStart(2, "0")}s` : `${m}:${s.toString().padStart(2, "0")}`;
  return (
    <div className="mt-1 flex items-center gap-2">
      <Clock className="hidden h-4 w-4 text-muted-foreground sm:block" />
      <span className="ios-footnote font-semibold tabular-nums text-foreground">{label}</span>
      
    </div>
  );
}

// ---------------------------------------------------------------------------

function ShareBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");

  const link = typeof window !== "undefined" ? `${window.location.origin}/c/${code}` : `/c/${code}`;

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* noop */ }
  }, [link]);

  useEffect(() => {
    if (!qrOpen) return;
    QRCode.toDataURL(link, { width: 512, margin: 1, color: { dark: "#000000", light: "#ffffff" } })
      .then(setQrDataUrl).catch(() => setQrDataUrl(""));
  }, [qrOpen, link]);

  return (
    <div className="mt-3 space-y-2">
      <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-card/40 px-2 py-1.5">
        <code className="flex-1 truncate font-mono text-xs text-foreground">{link}</code>
        <Button variant="ghost" size="icon" aria-label="Copy chat link" title="Copy chat link" onClick={copy} className="h-11 w-11 shrink-0 text-muted-foreground">
          {copied ? <CheckCircle2 className="h-4 w-4 text-foreground" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
      <Sheet open={qrOpen} onOpenChange={setQrOpen}>
        <SheetTrigger asChild>
          <Button size="sm" variant="outline" className="h-11 w-full">
            <QrCode className="mr-2 h-4 w-4" /> QR Code
          </Button>
        </SheetTrigger>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader><SheetTitle>Public chat QR</SheetTitle></SheetHeader>
          <div className="mt-6 flex flex-col items-center gap-4">
            {qrDataUrl ? (
              <img src={qrDataUrl} alt="Public chat QR code" className="h-64 w-64 rounded-xl bg-primary p-3" />
            ) : (
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            )}
            <code className="break-all text-center font-mono text-xs text-muted-foreground">{link}</code>
            {qrDataUrl && (
              <a href={qrDataUrl} download={`ntc-${code}.png`}>
                <Button size="sm" variant="outline">Download PNG</Button>
              </a>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

// ---------------------------------------------------------------------------

function SettingsAndEnd({
  meta, setMeta, dashboardId, router,
}: { meta: Meta; setMeta: (m: Meta) => void; dashboardId: string; router: ReturnType<typeof useRouter> }) {
  const [open, setOpen] = useState(true);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [pin, setPin] = useState("");
  const [endErr, setEndErr] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const save = useServerFn(updateDashboardSettings);
  const end = useServerFn(endDashboard);

  const toggle = async (key: string, value: boolean) => {
    if (savingSettings) return;
    const prev = meta.settings;
    setSavingSettings(true);
    setSettingsError(null);
    setMeta({ ...meta, settings: { ...prev, [key]: value } });
    try {
      const res = await save({ data: { dashboardId, settings: { [key]: value } } });
      setMeta({ ...meta, settings: res.settings });
    } catch {
      setMeta({ ...meta, settings: prev });
      setSettingsError("Could not save your changes. Please try again.");
    } finally {
      setSavingSettings(false);
    }
  };

  const doEnd = async () => {
    if (!/^\d{8}$/.test(pin)) return;
    setEnding(true);
    setEndErr(null);
    try {
      await end({ data: { dashboardId, pin } });
      router.navigate({ to: "/expired" });
    } catch (e) {
      setEndErr(e instanceof Error ? e.message : "Failed to end dashboard");
      setEnding(false);
    }
  };

  return (
    <div className="border-t border-border/60">
      <div className="space-y-2 px-4 pt-3 pb-1">
        <div className="flex items-center justify-between gap-2">
          <Label id="dashboard-theme-label" className="text-xs text-muted-foreground">Visitor chat theme</Label>
          {savingSettings && <Loader2 aria-label="Saving settings" className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
        </div>
        <div role="group" aria-labelledby="dashboard-theme-label" className="grid grid-cols-2 gap-2">
          <Button
            variant={meta.settings["lightTheme"] ? "outline" : "default"}
            aria-pressed={!meta.settings["lightTheme"]}
            disabled={savingSettings}
            className="min-h-11 gap-2"
            onClick={() => toggle("lightTheme", false)}
          >
            <Moon className="h-4 w-4" /> Dark
          </Button>
          <Button
            variant={meta.settings["lightTheme"] ? "default" : "outline"}
            aria-pressed={Boolean(meta.settings["lightTheme"])}
            disabled={savingSettings}
            className="min-h-11 gap-2"
            onClick={() => toggle("lightTheme", true)}
          >
            <Sun className="h-4 w-4" /> Light
          </Button>
        </div>
        {settingsError && <p role="alert" className="text-xs text-destructive">{settingsError}</p>}
      </div>
      <Button
        variant="ghost"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="min-h-11 w-full justify-start gap-2 px-4 text-sm text-muted-foreground"
      >
        <Settings2 className="h-4 w-4" /> Settings & danger zone
      </Button>
      {open && (
        <div className="space-y-4 px-4 pb-4">
          {["realtime", "typing", "notifications", "files"].map((k) => (
            <div key={k} className="flex items-center justify-between">
              <Label htmlFor={`s-${k}`} className="text-xs capitalize text-muted-foreground">{k}</Label>
              <Switch
                id={`s-${k}`}
                checked={Boolean(meta.settings[k])}
                disabled={savingSettings}
                onCheckedChange={(v) => toggle(k, v)}
              />
            </div>
          ))}
          <Separator />
          {!confirmEnd ? (
            <Button variant="destructive" size="sm" className="h-11 w-full" onClick={() => setConfirmEnd(true)}>
              <ShieldAlert className="mr-2 h-4 w-4" /> End dashboard
            </Button>
          ) : (
            <div className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
              <p className="text-xs text-muted-foreground">
                This deletes the dashboard and every conversation. Enter your PIN to confirm.
              </p>
              <InputOTP maxLength={8} value={pin} onChange={(v) => setPin(v.replace(/\D/g, "").slice(0, 8))}>
                <InputOTPGroup className="w-full justify-between gap-1.5">
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
                    <InputOTPSlot key={i} index={i} className="h-10 flex-1" />
                  ))}
                </InputOTPGroup>
              </InputOTP>
              {endErr && <p className="text-xs text-destructive">{endErr}</p>}
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" className="flex-1" onClick={() => { setConfirmEnd(false); setPin(""); setEndErr(null); }} disabled={ending}>
                  Cancel
                </Button>
                <Button size="sm" variant="destructive" className="flex-1" onClick={doEnd} disabled={pin.length !== 8 || ending}>
                  {ending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Confirm"}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function ConversationPanel({
  dashboardId, convo, messages, failedIds, visitorOnline, visitorTyping,
  onSend, onRetry, onTyping, onClosed, onBack, onManageReplies, rtStatus,
}: {
  dashboardId: string;
  convo: Convo;
  messages: Msg[];
  failedIds: Set<string>;
  visitorOnline: boolean;
  visitorTyping: boolean;
  onSend: (text: string, file?: File | null) => Promise<void>;
  onRetry: (m: Msg) => void;
  onTyping: (state: "start" | "stop") => void;
  onClosed: () => void;
  onBack: () => void;
  onManageReplies: () => void;
  rtStatus: ConnState;
}) {
  const markRead = useServerFn(markConversationRead);
  const close = useServerFn(closeConversation);
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);

  const typing = useMemo(() => createTypingSignal(onTyping), [onTyping]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages.length, visitorTyping]);

  useEffect(() => {
    if (convo.unread_host > 0) markRead({ data: { dashboardId, conversationId: convo.id } }).catch(() => {});
  }, [convo.id, convo.unread_host, dashboardId, markRead]);

  async function doSend() {
    const trimmed = body.trim();
    if ((!trimmed && !file) || sending) return;
    typing.stop();
    setSending(true);
    const pendingFile = file;
    try {
      await onSend(trimmed, pendingFile);
      setBody("");
      setFile(null);
      setFileError(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      console.error("host send failed", e);
      setFileError("File upload failed. Please try again.");
    } finally {
      setSending(false);
    }
  }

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

  async function doClose() {
    // Optimistically remove from list & clear selection immediately so the UI
    // reflects the closure even if realtime is delayed or the server call fails.
    onClosed();
    try {
      await close({ data: { dashboardId, conversationId: convo.id } });
    } catch (e) {
      console.error("close conversation failed", e);
    }
  }

  return (
    <div
      className="relative flex h-full min-h-0 flex-col"
      onDragEnter={(e) => { if (!e.dataTransfer.types.includes("Files")) return; e.preventDefault(); dragDepth.current++; setDragging(true); }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDragLeave={() => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (dragDepth.current === 0) setDragging(false); }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault(); dragDepth.current = 0; setDragging(false);
        onFilePick(e.dataTransfer.files[0] ?? null);
        inputRef.current?.focus();
      }}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-20 flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-primary bg-background/80 backdrop-blur-sm">
          <ImagePlus className="h-8 w-8 text-primary" />
          <p className="text-sm font-medium">Drop image or file to attach</p>
          <p className="text-xs text-muted-foreground">Up to 10 MB</p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-3 sm:gap-3">
        <Button variant="ghost" size="icon" className="h-11 w-11 md:hidden" aria-label="Back to conversations" onClick={onBack}><ArrowLeft /></Button><div className="hidden h-10 w-10 items-center justify-center rounded-lg border border-border/60 bg-muted sm:flex"><MessageSquare className="h-4 w-4 text-muted-foreground" /></div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">Anonymous #{convo.anon_number}</div>
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span
              className={cn(
                "inline-block h-1.5 w-1.5 rounded-full",
                visitorOnline ? "tint-green" : "bg-muted-foreground/40",
              )}
              aria-hidden
            />
            <span>{visitorOnline ? "Visitor online" : "Visitor away"}</span>
            <span className="hidden opacity-60 lg:inline">· Started {new Date(convo.created_at).toLocaleString()}</span>
          </div>
        </div>
        {!confirmClose ? (
          <Button size="sm" variant="ghost" onClick={() => setConfirmClose(true)}>
            <X className="mr-1 h-4 w-4" /> Close
          </Button>
        ) : (
          <div className="flex items-center gap-1">
            <Button size="sm" variant="ghost" onClick={() => setConfirmClose(false)}>Cancel</Button>
            <Button size="sm" variant="destructive" onClick={doClose}>
              <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
            </Button>
          </div>
        )}
      </div>

      <details className="shrink-0 border-b border-border/60 py-2"><summary className="cursor-pointer ios-caption-1 text-muted-foreground">Conversation details</summary><div className="py-3"><DetailsPanel convo={convo} messageCount={messages.length} rtStatus={rtStatus} /></div></details>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto py-5 sm:px-2">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            No messages yet — say hello.
          </div>
        ) : (
          <div className="space-y-2">
            {messages.map((m) => {
              const mine = m.sender === "host";
              const failed = failedIds.has(m.id);
              return (
                <div key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div className="flex min-w-0 max-w-[75%] flex-col items-end gap-1">
                    <div className={cn(
                      "chat-bubble min-w-0 max-w-full rounded-2xl px-3.5 py-2 text-sm",
                      mine ? "rounded-br-sm" : "rounded-bl-sm",
                    )}>
                      {m.body && <MessageBody body={m.body} />}
                      <AttachmentPreview message={m} mine={mine} dashboardId={dashboardId} />
                      <div className="chat-bubble-meta mt-1 text-[10px]">
                        {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </div>
                    </div>
                    {mine && failed && (
                      <Button
                        variant="ghost"
                        type="button"
                        onClick={() => onRetry(m)}
                        className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive hover:bg-destructive/20"
                      >
                        <AlertTriangle className="h-3 w-3" /> Failed — tap to retry <RefreshCw className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        {visitorTyping && (
          <div className="mt-2 flex items-center gap-1.5 pl-1 text-xs text-muted-foreground">
            <span className="inline-flex gap-1">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.2s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60 [animation-delay:-0.1s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60" />
            </span>
            <span>Visitor is typing…</span>
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-border/60 pt-3 pb-1">
        {file && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-border/60 bg-card/40 px-3 py-2 text-xs">
            <Paperclip className="h-3.5 w-3.5 text-primary" />
            <span className="min-w-0 flex-1 truncate">{file.name}</span>
            <Button variant="ghost" size="icon" aria-label="Remove attachment" className="h-11 w-11 text-muted-foreground" type="button" onClick={() => onFilePick(null)}>
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
        {fileError && <p className="mb-2 text-xs text-destructive">{fileError}</p>}
        <SavedReplies dashboardId={dashboardId} onManage={onManageReplies} onPick={(t) => { setBody(t); requestAnimationFrame(() => inputRef.current?.focus()); }} />
        <div className="flex items-end gap-2">
          <input
            ref={fileRef}
            type="file"
            className="hidden"
            onChange={(e) => onFilePick(e.target.files?.[0] ?? null)}
          />
          <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="Attach file" title="Attach file" onClick={() => fileRef.current?.click()}>
            <Paperclip className="h-4 w-4" />
          </Button>
          <Textarea
            ref={inputRef}
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              if (e.target.value.trim()) typing.bump();
              else typing.stop();
            }}
            onBlur={() => typing.stop()}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void doSend();
              }
            }}
            placeholder="Type something..."
            rows={1}
            className="max-h-40 min-h-[44px] resize-none"
            disabled={sending}
          />
          <Button aria-label="Send message" title="Send message" onClick={() => void doSend()} disabled={(!body.trim() && !file) || sending} size="icon" className="h-11 w-11 shrink-0">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function EmptyCenter({ count, publicChatCode, onShare }: { count: number; publicChatCode: string; onShare: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
      <div className="mb-2 flex h-16 w-16 items-center justify-center rounded-2xl border border-border/60 bg-muted/40"><Inbox className="h-7 w-7 text-muted-foreground" /></div>
      <h2 className="text-lg font-semibold">
        {count === 0 ? "Waiting for your first chat" : "Select a conversation"}
      </h2>
      <p className="max-w-sm text-sm text-muted-foreground">
        Share your public code <span className="font-mono text-foreground">{publicChatCode}</span> — incoming
        conversations appear here in real time.
      </p>
      <Button variant="outline" className="mt-3 h-11" onClick={onShare}><Link2 /> Share chat link</Button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function DetailsPanel({
  convo, messageCount, rtStatus,
}: { convo: Convo; messageCount: number; rtStatus: string }) {
  return (
    <div className="flex h-full flex-col gap-4 text-sm">
      <div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Details</p>
        <h3 className="mt-1 text-base font-semibold">Anonymous #{convo.anon_number}</h3>
      </div>
      <Separator />
      <Row label="Chat ID" value={<code className="font-mono text-[11px]">{convo.id.slice(0, 8)}…</code>} />
      <Row label="Started" value={new Date(convo.created_at).toLocaleString()} />
      <Row label="Last activity" value={new Date(convo.last_activity).toLocaleTimeString()} />
      <Row label="Messages" value={messageCount} />
      <Row label="Status" value={<Badge variant="secondary">{convo.status}</Badge>} />
      <Row label="Connection" value={<span className="flex items-center gap-1.5">{rtStatus === "online" ? <Wifi className="h-3.5 w-3.5 text-foreground" /> : <WifiOff className="h-3.5 w-3.5 text-destructive" />}{rtStatus}</span>} />
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right text-foreground">{value}</span>
    </div>
  );
}

function DashboardIdField({ dashboardId }: { dashboardId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-4 rounded-lg border border-border/60 bg-muted/30 p-3">
      <div className="ios-caption-1 font-medium text-muted-foreground">Dashboard ID</div>
      <div className="mt-1 flex items-center gap-2">
        <code className="min-w-0 flex-1 break-all font-mono text-sm font-semibold text-foreground">{dashboardId}</code>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 shrink-0"
          aria-label="Copy Dashboard ID"
          onClick={async () => {
            try { await navigator.clipboard.writeText(dashboardId); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ }
          }}
        >
          {copied ? <CheckCircle2 className="h-4 w-4 text-foreground" /> : <Copy className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

type SavedReply = { tag: string; text: string };

function SavedReplies({ dashboardId, onPick, manage = false, onManage }: { dashboardId: string; onPick: (text: string) => void; manage?: boolean; onManage?: () => void }) {
  const load = useServerFn(getSavedReplies);
  const save = useServerFn(updateSavedReplies);
  const [replies, setReplies] = useState<SavedReply[] | null>(null);
  const [tag, setTag] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    load({ data: { dashboardId } }).then((r) => setReplies(r.replies)).catch(() => { setReplies([]); setErr("Could not load saved replies."); });
  }, [load, dashboardId]);

  const persist = async (next: SavedReply[]) => {
    const prev = replies;
    setReplies(next); setBusy(true); setErr(null);
    try { await save({ data: { dashboardId, replies: next } }); return true; }
    catch { setReplies(prev); setErr("Could not save. Please try again."); return false; }
    finally { setBusy(false); }
  };

  if (!manage) return <div className="mb-2 flex items-center gap-1.5"><div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none]">{replies?.map((r, i) => <Button key={`${i}-${r.tag}`} variant="secondary" className="h-11 shrink-0 rounded-lg px-3 ios-caption-1" title={r.text} onClick={() => onPick(r.text)}><Tag />{r.tag}</Button>)}</div><Button variant="ghost" className="h-11 shrink-0 px-2" aria-label="Manage saved replies" title="Manage saved replies" onClick={onManage}><MessageSquareText /><span className="hidden sm:inline">Saved replies</span></Button></div>;
  return (
    <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">Saved replies</span>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          </div>
          <div className="max-h-60 space-y-1.5 overflow-y-auto">
            {replies?.length === 0 && <p className="text-xs text-muted-foreground">No saved replies yet. Add one below.</p>}
            {replies?.map((r, i) => (
              <div key={`${i}-${r.tag}`} className="flex items-start gap-1 rounded-lg border border-border/60 bg-card/40 p-2">
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"><Tag className="h-3 w-3" />{r.tag}</span>
                  <p className="mt-1 break-words text-xs text-muted-foreground">{r.text}</p>
                </div>
                <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Delete saved reply" disabled={busy} onClick={() => void persist(replies.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
          {err && <p className="mt-2 text-xs text-destructive">{err}</p>}
          <form
            className="mt-3 space-y-2"
            onSubmit={async (e) => {
              e.preventDefault();
              const tg = tag.trim(); const t = text.trim();
              if (!tg || !t || !replies || replies.length >= 50) return;
              if (await persist([...replies, { tag: tg, text: t }])) { setTag(""); setText(""); }
            }}
          >
            <Label htmlFor="reply-tag">Tag</Label><Input id="reply-tag" value={tag} onChange={(e) => setTag(e.target.value.slice(0, 40))} placeholder="Tag (e.g. Pricing)" className="h-10 text-sm" />
            <Label htmlFor="reply-content">Reply content</Label><Textarea id="reply-content" value={text} onChange={(e) => setText(e.target.value.slice(0, 1000))} placeholder="Reply message…" rows={2} className="min-h-[88px] resize-none text-base sm:text-sm" />
            <Button type="submit" size="sm" className="min-h-10 w-full gap-1" disabled={!tag.trim() || !text.trim() || busy || !replies}>
              <Plus className="h-4 w-4" /> Add saved reply
            </Button>
          </form>
    </div>
  );
}

function WelcomeMessageField({ dashboardId }: { dashboardId: string }) {
  const load = useServerFn(getSavedReplies);
  const save = useServerFn(updateWelcomeMessage);
  const [value, setValue] = useState("");
  const [saved, setSaved] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  useEffect(() => {
    load({ data: { dashboardId } }).then((r) => { setValue(r.welcome); setSaved(r.welcome); setLoaded(true); }).catch(() => { setState("error"); });
  }, [load, dashboardId]);
  const dirty = value.trim() !== saved.trim();
  return (
    <div className="space-y-3">
      <Label htmlFor="welcome-msg" className="flex items-center gap-1.5 text-xs text-muted-foreground"><Sparkles className="h-3.5 w-3.5" /> Opening message</Label>
      <Textarea id="welcome-msg" disabled={!loaded} value={value} onChange={(e) => { setValue(e.target.value.slice(0, 1000)); setState("idle"); }} placeholder="Hi! Thanks for reaching out — how can we help?" rows={2} className="min-h-[88px] resize-none text-base sm:text-sm" />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">
          {state === "error" ? <span className="text-destructive">Could not save.</span> : state === "saved" ? "Saved" : "Sent automatically when a visitor starts a chat."}
        </span>
        <Button size="sm" variant="outline" className="h-11 shrink-0" disabled={!dirty || state === "saving"} onClick={async () => {
          setState("saving");
          try { const r = await save({ data: { dashboardId, welcome: value } }); setSaved(r.welcome); setState("saved"); }
          catch { setState("error"); }
        }}>
          {state === "saving" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Save"}
        </Button>
      </div>
    </div>
  );
}
