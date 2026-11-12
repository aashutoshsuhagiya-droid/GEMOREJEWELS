import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cullen: {
          linen: "var(--cullen-linen)", oatmeal: "var(--cullen-oatmeal)", card: "#FFFFFF",
          cream: "var(--cullen-cream)", charcoal: "var(--cullen-charcoal)", muted: "var(--cullen-muted)",
          navy: "var(--cullen-navy)", navyDark: "var(--cullen-navy-dark)", navyHover: "var(--cullen-navy-hover)",
          gold: "var(--cullen-gold)", goldLight: "var(--cullen-gold-light)", border: "var(--cullen-border)",
          borderDark: "var(--cullen-border-dark)", red: "var(--cullen-red)",
        },
        cj: {
          navy: { 50: "var(--cj-navy-50)", 100: "var(--cj-navy-100)", 200: "var(--cj-navy-200)", 400: "var(--cj-navy-400)", 500: "var(--cj-navy-500)", 600: "var(--cj-navy-600)", 900: "var(--cj-navy-900)" },
          warm: "var(--cj-back-marketing)", ink: "var(--cj-neutral-900)", line: "var(--cj-neutral-500)",
        },
        metal: { yellow: "#E6CA65", rose: "#E5A894", white: "#E2E2E2", platinum: "#CDD1D6" },
      },
      fontFamily: { serif: ["var(--display)"], sans: ["var(--sans)"] },
      boxShadow: {
        "cullen-sm": "0 2px 8px rgba(28, 25, 23, 0.04)",
        "cullen-md": "0 6px 20px rgba(28, 25, 23, 0.07)",
        "cullen-lg": "0 16px 40px rgba(28, 25, 23, 0.09)",
        "cullen-button": "0 4px 14px rgba(31, 46, 68, 0.16)",
        "cullen-button-hover": "0 6px 20px rgba(31, 46, 68, 0.24)",
      },
      letterSpacing: { widest: "0.22em", luxury: "0.14em" },
    },
  },
  plugins: [],
} satisfies Config;