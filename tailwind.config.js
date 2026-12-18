/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        oled: "#0B0E14",
        card: "#121722",
        card2: "#1A2130",
        lime: { DEFAULT: "#A3E635", glow: "#BEF264" },
      },
    },
  },
  plugins: [],
}
