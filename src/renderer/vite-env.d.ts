/// <reference types="vite/client" />

import type { MotionWallApi } from "../main/preload";

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_MOTIONWALL_UPLOAD_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare global {
  interface Window {
    motionWall: MotionWallApi;
  }
}
