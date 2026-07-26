/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#0B1220",
        "ink-soft": "#131B2E",
        "ink-line": "#243252",
        "ink-glow": "#1e2e50",
        parchment: "#F3ECD9",
        "parchment-warm": "#EDE2C8",
        "parchment-line": "#DDD2B0",
        gold: "#C9A227",
        "gold-deep": "#8C6E14",
        "gold-light": "#E8C048",
        starlight: "#7C9CBF",
        "starlight-dim": "#4a6a8a",
        "ink-text": "#E8E6DE",
        success: "#22c55e",
        danger: "#ef4444",
      },
      fontFamily: {
        display: ["Fraunces", "serif"],
        body: ["Inter", "sans-serif"],
        mono: ["IBM Plex Mono", "monospace"],
      },
      keyframes: {
        "bar-grow": {
          from: { width: "0%" },
          to: { width: "var(--target-width)" },
        },
      },
      animation: {
        "bar-grow": "bar-grow 800ms cubic-bezier(.34,1.56,.64,1) forwards",
      },
      boxShadow: {
        "glow-gold": "0 0 20px rgba(201,162,39,.25), 0 0 0 1px rgba(201,162,39,.4)",
        "glow-starlight": "0 0 20px rgba(124,156,191,.2)",
      },
    },
  },
  plugins: [],
};
