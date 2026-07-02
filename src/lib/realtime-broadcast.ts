import type { SupabaseClient } from "@supabase/supabase-js";

export async function broadcastOnce(
  supabase: SupabaseClient,
  topic: string,
  event: string,
  payload: unknown,
): Promise<void> {
  const channel = supabase.channel(topic);

  try {
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, 1200);
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          window.clearTimeout(timeout);
          resolve();
        }
      });
    });

    await channel.send({ type: "broadcast", event, payload });
  } catch {
    // Best-effort realtime only. Polling/backfill keeps the UI correct.
  } finally {
    void supabase.removeChannel(channel);
  }
}