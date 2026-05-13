import { getCurrentUser, requireCurrentUser } from "./auth";
import { supabase } from "./client";

export async function getBlockedUserIds(): Promise<string[]> {
  const user = await getCurrentUser();

  if (!user) {
    return [];
  }

  const { data, error } = await supabase
    .from("blocked_users")
    .select("blocked_id")
    .eq("blocker_id", user.id);

  if (error) {
    throw error;
  }

  return (data ?? []).map((item) => String(item.blocked_id));
}

export async function blockUser(blockedUserId: string) {
  const user = await requireCurrentUser();

  if (user.id === blockedUserId) {
    throw new Error("No puedes bloquear tu propio usuario.");
  }

  const { data, error } = await supabase
    .from("blocked_users")
    .upsert(
      { blocker_id: user.id, blocked_id: blockedUserId },
      { onConflict: "blocker_id,blocked_id" }
    )
    .select("*")
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export async function unblockUser(blockedUserId: string) {
  const user = await requireCurrentUser();
  const { error } = await supabase
    .from("blocked_users")
    .delete()
    .eq("blocker_id", user.id)
    .eq("blocked_id", blockedUserId);

  if (error) {
    throw error;
  }
}
