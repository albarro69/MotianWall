import { requireCurrentUser } from "./auth";
import { assertSupabaseConfigured, supabase } from "./client";
import { ensureCurrentProfile } from "./profiles";
import { cleanRecord } from "./utils";
import type { OnlineWallpaper, WallpaperUpdateInput, WallpaperWriteInput } from "./types";

function toWallpaperRow(input: WallpaperWriteInput | WallpaperUpdateInput) {
  return cleanRecord({
    title: input.title?.trim(),
    category: input.category,
    description: input.description,
    file_url: input.fileUrl,
    thumbnail_url: input.thumbnailUrl,
    file_type: input.fileType,
    mime_type: input.mimeType,
    status: input.status,
    metadata: input.metadata,
    ...input.extra
  });
}

export async function getApprovedWallpapers(): Promise<OnlineWallpaper[]> {
  assertSupabaseConfigured();

  const withProfiles = await supabase
    .from("wallpapers")
    .select("*, profiles(*)")
    .order("created_at", { ascending: false });

  if (!withProfiles.error) {
    return (withProfiles.data ?? []) as OnlineWallpaper[];
  }

  const fallback = await supabase
    .from("wallpapers")
    .select("*")
    .order("created_at", { ascending: false });

  if (fallback.error) {
    throw fallback.error;
  }

  return (fallback.data ?? []) as OnlineWallpaper[];
}

export async function createWallpaper(input: WallpaperWriteInput): Promise<OnlineWallpaper> {
  const user = await requireCurrentUser();
  await ensureCurrentProfile();
  const row = cleanRecord({
    user_id: user.id,
    ...toWallpaperRow(input)
  });

  const { data, error } = await supabase
    .from("wallpapers")
    .insert(row)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data as OnlineWallpaper;
}

export async function updateWallpaper(id: string, input: WallpaperUpdateInput): Promise<OnlineWallpaper> {
  await requireCurrentUser();

  const { data, error } = await supabase
    .from("wallpapers")
    .update(toWallpaperRow(input))
    .eq("id", id)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data as OnlineWallpaper;
}
