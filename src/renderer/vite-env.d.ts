/// <reference types="vite/client" />

import type { MotionWallApi } from "../main/preload";

declare global {
  interface Window {
    motionWall: MotionWallApi;
  }
}
