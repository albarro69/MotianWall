import type { Config } from "tailwindcss";

export default {
  content: [
    "./index.html",
    "./src/renderer/**/*.{ts,tsx}"
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "Segoe UI",
          "system-ui",
          "sans-serif"
        ]
      },
      boxShadow: {
        glow: "0 24px 80px rgba(31, 111, 235, 0.18)"
      }
    }
  },
  plugins: []
} satisfies Config;
