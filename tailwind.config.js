/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        oled: "#060708",
        card: "#101216",
        card2: "#171A20",
        line: "rgba(255,255,255,0.08)",
        lime: { DEFAULT: "#A3E635", glow: "#D9F99D", deep: "#65A30D" },
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Inter", "sans-serif"],
      },
      boxShadow: {
        card: "0 10px 30px -12px rgba(0,0,0,0.8), inset 0 1px 0 0 rgba(255,255,255,0.04)",
        glow: "0 0 24px -6px rgba(163,230,53,0.45)",
      },
      animation: {
        "fade-up": "fadeUp 0.35s cubic-bezier(0.22,1,0.36,1) both",
        "pop": "pop 0.25s cubic-bezier(0.34,1.56,0.64,1) both",
      },
      keyframes: {
        fadeUp: { from: { opacity: "0", transform: "translateY(8px)" }, to: { opacity: "1", transform: "translateY(0)" } },
        pop: { from: { opacity: "0", transform: "scale(0.94)" }, to: { opacity: "1", transform: "scale(1)" } },
      },
    },
  },
  plugins: [],
}
