/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html"
  ],
  theme: {
    extend: {
      colors: {
        'neon-blue': '#00ccff',
        'neon-green': '#00ff88',
        'neon-orange': '#ffaa00',
        'neon-red': '#ff4444',
      },
      boxShadow: {
        'neon': '0 0 20px rgba(0, 204, 255, 0.5)',
        'neon-green': '0 0 20px rgba(0, 255, 136, 0.5)',
        'neon-orange': '0 0 20px rgba(255, 170, 0, 0.5)',
        'neon-red': '0 0 20px rgba(255, 68, 68, 0.5)',
      }
    },
  },
  plugins: [],
}