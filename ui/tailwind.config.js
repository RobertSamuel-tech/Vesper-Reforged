/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        base: "#050816",
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      keyframes: {
        slideInRight: {
          "0%": { opacity: "0", transform: "translateX(24px)" },
          "100%": { opacity: "1", transform: "translateX(0)" },
        },
        glowPulse: {
          "0%, 100%": { boxShadow: "0 0 0px rgba(168,85,247,0)" },
          "50%": { boxShadow: "0 0 18px rgba(168,85,247,0.65)" },
        },
        flash: {
          "0%, 100%": { backgroundColor: "rgba(127,29,29,0.4)" },
          "50%": { backgroundColor: "rgba(248,113,113,0.55)" },
        },
        shake: {
          "0%, 100%": { transform: "translateX(0)" },
          "25%": { transform: "translateX(-3px)" },
          "75%": { transform: "translateX(3px)" },
        },
      },
      animation: {
        "slide-in-right": "slideInRight 0.3s ease-out",
        "glow-3s": "glowPulse 3s ease-in-out infinite",
        "flash-slow": "flash 1.4s ease-in-out infinite",
        shake: "shake 0.4s ease-in-out 2",
      },
    },
  },
  plugins: [],
};
