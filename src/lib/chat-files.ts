import { supabase } from "@/integrations/supabase/client";
import { signChatFileUpload } from "@/lib/dashboards.functions";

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

  // Ask the server for a scoped, session-validated signed upload URL. The
  // bucket is private; the anon client cannot upload directly.
  const { path, token } = await signChatFileUpload({
    data: {
      dashboardId,
      chatId: conversationId,
      sender,
      fileName: file.name,
      contentType: file.type || "application/octet-stream",
      size: file.size,
    },
  });

  const { error } = await supabase.storage
    .from(CHAT_FILES_BUCKET)
    .uploadToSignedUrl(path, token, file, {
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
