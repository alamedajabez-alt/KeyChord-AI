/** @type {import('tailwindcss').Config} */

// One brand colour for the whole app. Change it here and every page (including the landing page) follows.
const BRAND = "#1ed760";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: BRAND, soft: "#49e77f", ink: "#061108" }, // ink = text colour on a brand-coloured button
        accent: BRAND, // legacy name still used by a few components
        bg: "#090b0a",
        surface: "#0d110e", // sidebar
        muted: "#121714", // card background
        fg: "#f4f4f5",
        mutedfg: "#8e9991",
        line: "#222a25",
        danger: "#ff8a80",
        // landing page surfaces; its accent is the brand colour too
        kc: { bg: "#101214", surface: "#181C20", raised: "#252B30", lime: BRAND, text: "#F5F5F2", dim: "#92999E", line: "#2C333A" },
      },
      fontFamily: {
        sans: ['"DM Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"DM Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
        grotesk: ['"Space Grotesk"', "ui-sans-serif", "system-ui", "sans-serif"],
        dmsans: ['"DM Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        dmmono: ['"DM Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderRadius: { none: "0", sm: "6px", DEFAULT: "8px", md: "10px", lg: "12px", xl: "16px", "2xl": "20px", "3xl": "28px", full: "9999px" },
    },
  },
  plugins: [],
};
