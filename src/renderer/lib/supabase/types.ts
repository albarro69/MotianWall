import type { User } from "@supabase/supabase-js";
import type { WallpaperCategory, WallpaperFileType } from "@shared/types";

export type OnlineRecord = Record<string, unknown>;

export interface OnlineProfile extends OnlineRecord {
  id: string;
  username?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface OnlineWallpaper extends OnlineRecord {
  id: string;
  user_id: string;
  title: string;
  category?: WallpaperCategory | string | null;
  description?: string | null;
  file_url?: string | null;
  thumbnail_url?: string | null;
  file_type?: WallpaperFileType | string | null;
  mime_type?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  profiles?: OnlineProfile | null;
}

export interface WallpaperWriteInput {
  title: string;
  category?: WallpaperCategory | string;
  description?: string;
  fileUrl?: string;
  thumbnailUrl?: string;
  fileType?: WallpaperFileType | string;
  mimeType?: string;
  status?: "pending" | "approved" | "rejected" | string;
  metadata?: OnlineRecord;
  extra?: OnlineRecord;
}

export type WallpaperUpdateInput = Partial<WallpaperWriteInput>;

export interface ProfileWriteInput {
  username?: string;
  displayName?: string;
  avatarUrl?: string;
  extra?: OnlineRecord;
}

export type ReportReason = "copyright" | "inappropriate" | "spam" | "broken" | "other" | string;

export interface AuthState {
  user: User | null;
}
