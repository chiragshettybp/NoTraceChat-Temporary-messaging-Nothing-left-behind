import { supabase } from "@/integrations/supabase/client";

export const CHAT_FILES_BUCKET = "chat-files";
export const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024;

export type ChatAttachment = {
  attachment_path: string | null;
  attachment_name: string | null;
  attachment_type: string | null;
  attachment_size: number | null;
};

export type AttachmentDraft = ChatAttachment;

export function hasAttachment(message: Partial<ChatAttachment>): boolean {
  return Boolean(message.attachment_path && message.attachment_name);
}

export function isImageAttachment(type?: string | null): boolean {
  return Boolean(type?.startsWith("image/"));
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "File";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function safeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").slice(0, 90);
  return cleaned || "file";
}

export async function uploadChatFile({
  dashboardId,
  conversationId,
  sender,
  file,
}: {
  dashboardId: string;
  conversationId: string;
  sender: "host" | "visitor";
  file: File;
}): Promise<AttachmentDraft> {
  if (file.size > MAX_CHAT_FILE_BYTES) {
    throw new Error("FILE_TOO_LARGE");
  }

  const path = `${dashboardId}/${conversationId}/${sender}/${Date.now()}-${crypto.randomUUID()}-${safeFileName(file.name)}`;
  const { error } = await supabase.storage.from(CHAT_FILES_BUCKET).upload(path, file, {
    cacheControl: "3600",
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });

  if (error) throw error;

  return {
    attachment_path: path,
    attachment_name: file.name,
    attachment_type: file.type || "application/octet-stream",
    attachment_size: file.size,
  };
}