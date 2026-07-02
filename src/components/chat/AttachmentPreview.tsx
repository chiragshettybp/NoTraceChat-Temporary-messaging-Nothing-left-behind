import { Download, FileText, Image as ImageIcon, Loader2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";

import { formatBytes, hasAttachment, isImageAttachment, type ChatAttachment } from "@/lib/chat-files";
import { signChatFileDownload } from "@/lib/dashboards.functions";
import { cn } from "@/lib/utils";

export function AttachmentPreview({
  message,
  mine,
  dashboardId,
}: {
  message: Partial<ChatAttachment>;
  mine?: boolean;
  dashboardId: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const signDownload = useServerFn(signChatFileDownload);

  useEffect(() => {
    if (!message.attachment_path) {
      setUrl(null);
      return;
    }

    let alive = true;
    setLoading(true);
    signDownload({ data: { dashboardId, path: message.attachment_path } })
      .then(({ signedUrl }) => {
        if (alive) setUrl(signedUrl ?? null);
      })
      .catch(() => {
        if (alive) setUrl(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [message.attachment_path, dashboardId, signDownload]);

  if (!hasAttachment(message)) return null;

  const image = isImageAttachment(message.attachment_type);
  const name = message.attachment_name ?? "Attachment";

  return (
    <div className="mt-2 overflow-hidden rounded-xl border border-white/10 bg-black/10">
      {image && url && (
        <a href={url} target="_blank" rel="noreferrer" className="block">
          <img src={url} alt={name} className="max-h-56 w-full object-cover" loading="lazy" />
        </a>
      )}
      <a
        href={url ?? undefined}
        target="_blank"
        rel="noreferrer"
        download={name}
        className={cn(
          "flex items-center gap-2 px-3 py-2 text-xs transition-colors",
          mine ? "text-primary-foreground/85 hover:text-primary-foreground" : "text-foreground/85 hover:text-foreground",
          !url && "pointer-events-none opacity-70",
        )}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
        ) : image ? (
          <ImageIcon className="h-4 w-4 shrink-0" />
        ) : (
          <FileText className="h-4 w-4 shrink-0" />
        )}
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className="shrink-0 opacity-70">{formatBytes(message.attachment_size)}</span>
        <Download className="h-3.5 w-3.5 shrink-0" />
      </a>
    </div>
  );
}
