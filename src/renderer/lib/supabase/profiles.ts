import { supabase, assertSupabaseConfigured } from "./client";
import { requireCurrentUser } from "./auth";
import { cleanRecord } from "./utils";
import type { OnlineProfile, ProfileWriteInput } from "./types";

function toProfileRow(input: ProfileWriteInput) {
  return cleanRecord({
    username: input.username,
    display_name: input.displayName,
    avatar_url: input.avatarUrl,
    ...input.extra
  });
}

export async function getProfile(userId: string): Promise<OnlineProfile | null> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data as OnlineProfile | null;
}

export async function getCurrentProfile(): Promise<OnlineProfile | null> {
  const user = await requireCurrentUser();
  return getProfile(user.id);
}

export async function ensureCurrentProfile(input: ProfileWriteInput = {}): Promise<OnlineProfile> {
  const user = await requireCurrentUser();
  const existing = await getProfile(user.id).catch(() => null);

  if (existing) {
    return existing;
  }

  return upsertProfile({
    username: input.username || user.email?.split("@")[0],
    displayName: input.displayName || user.email?.split("@")[0],
    avatarUrl: input.avatarUrl,
    extra: input.extra
  });
}

export async function upsertProfile(input: ProfileWriteInput): Promise<OnlineProfile> {
  const user = await requireCurrentUser();
  const row = cleanRecord({
    id: user.id,
    ...toProfileRow(input)
  });

  const { data, error } = await supabase
    .from("profiles")
    .upsert(row, { onConflict: "id" })
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data as OnlineProfile;
}

export async function updateProfile(input: ProfileWriteInput): Promise<OnlineProfile> {
  const user = await requireCurrentUser();
  const { data, error } = await supabase
    .from("profiles")
    .update(toProfileRow(input))
    .eq("id", user.id)
    .select("*")
    .single();

  if (error) {
    throw error;
  }

  return data as OnlineProfile;
}
