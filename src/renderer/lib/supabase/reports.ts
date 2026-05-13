import { requireCurrentUser } from "./auth";
import { supabase } from "./client";
import { cleanRecord } from "./utils";
import type { ReportReason } from "./types";

export async function reportWallpaper(wallpaperId: string, reason: ReportReason, details?: string) {
  const user = await requireCurrentUser();
  const { data, error } = await supabase
    .from("reports")
    .insert(cleanRecord({
      reporter_id: user.id,
      wallpaper_id: wallpaperId,
      reason,
      details
    }))
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data;
}
