import type { Config } from "tailwindcss";
const config: Config = {
  darkMode: ["class"],
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: { extend: {
    colors: { background: "hsl(var(--background))", foreground: "hsl(var(--foreground))", surface: "#121215", border: "rgba(255,255,255,.08)", muted: "#92929b", accent: "#a78bfa" },
    fontFamily: { sans: ["var(--font-syne)", "sans-serif"], mono: ["var(--font-mono)", "monospace"] },
    borderRadius: { xl: "1rem" }
  }},
  plugins: [require("tailwindcss-animate")]
};
export default config;
