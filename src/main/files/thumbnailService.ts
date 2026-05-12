import fs from "node:fs/promises";
import path from "node:path";
import type { WallpaperCategory, WallpaperFileType } from "../../shared/types";
import type { MotionWallPaths } from "../paths";

const categoryColors: Record<WallpaperCategory, { a: string; b: string; c: string }> = {
  anime: { a: "#ff5da2", b: "#6d5dfc", c: "#0f172a" },
  naturaleza: { a: "#3ddc97", b: "#107c78", c: "#071b18" },
  abstracto: { a: "#4cc9f0", b: "#7c3aed", c: "#08111f" },
  minimalista: { a: "#cbd5e1", b: "#64748b", c: "#0b1020" },
  coches: { a: "#f9a8d4", b: "#8b5cf6", c: "#09070f" },
  juegos: { a: "#f8d66d", b: "#ef476f", c: "#141218" },
  series: { a: "#fb923c", b: "#22d3ee", c: "#121826" },
  personalizado: { a: "#a7f3d0", b: "#60a5fa", c: "#0b1220" }
};

export class ThumbnailService {
  constructor(private readonly paths: MotionWallPaths) {}

  async createPlaceholder(id: string, title: string, category: WallpaperCategory, fileType: WallpaperFileType): Promise<string> {
    const colors = categoryColors[category];
    const target = path.join(this.paths.thumbnailsDir, `${id}.svg`);
    const label = this.escapeXml(fileType.toUpperCase());
    const safeTitle = this.escapeXml(title);
    const svg = `<svg width="960" height="540" viewBox="0 0 960 540" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${colors.c}"/>
      <stop offset="0.55" stop-color="${colors.b}"/>
      <stop offset="1" stop-color="${colors.a}"/>
    </linearGradient>
    <radialGradient id="pulse" cx="35%" cy="30%" r="70%">
      <stop offset="0" stop-color="#ffffff" stop-opacity=".34"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="960" height="540" fill="url(#bg)"/>
  <rect width="960" height="540" fill="url(#pulse)"/>
  <g opacity=".32">
    <circle cx="760" cy="110" r="180" fill="#fff"/>
    <circle cx="180" cy="460" r="210" fill="#020617"/>
  </g>
  <g fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="2">
    <path d="M0 390 C180 310 300 480 480 380 S760 250 960 310"/>
    <path d="M0 300 C220 220 320 350 500 280 S760 130 960 190"/>
  </g>
  <text x="48" y="420" fill="#fff" font-family="Segoe UI, Arial, sans-serif" font-size="52" font-weight="700">${safeTitle}</text>
  <text x="50" y="470" fill="#e2e8f0" font-family="Segoe UI, Arial, sans-serif" font-size="26" letter-spacing="3">${label}</text>
</svg>`;

    await fs.writeFile(target, svg, "utf8");
    return target;
  }

  private escapeXml(value: string): string {
    return value
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;");
  }
}
