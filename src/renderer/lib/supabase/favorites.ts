import { getCurrentUser, requireCurrentUser } from "./auth";
import { supabase } from "./client";

export async function getFavoriteWallpaperIds(): Promise<string[]> {
  const user = await getCurrentUser();

  if (!user) {
    return [];
  }

  const { data, error } = await supabase
    .from("favorites")
    .select("wallpaper_id")
    .eq("user_id", user.id);

  if (error) {
    throw error;
  }

  return (data ?? []).map((item) => String(item.wallpaper_id));
}

export async function addFavorite(wallpaperId: string) {
  const user = await requireCurrentUser();
  const { data, error } = await supabase
    .from("favorites")
    .upsert(
      { user_id: user.id, wallpaper_id: wallpaperId },
      { onConflict: "user_id,wallpaper_id" }
    )
    .select("*")
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export async function removeFavorite(wallpaperId: string) {
  const user = await requireCurrentUser();
  const { error } = await supabase
    .from("favorites")
    .delete()
    .eq("user_id", user.id)
    .eq("wallpaper_id", wallpaperId);

  if (error) {
    throw error;
  }
}
