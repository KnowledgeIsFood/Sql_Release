/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#f3efe6',
        sheet: '#fbf8f1',
        ink: '#1c1b18',
        mute: '#6e6a60',
        line: '#e4ddd0',
        accent: {
          DEFAULT: '#3d5c51',
          deep: '#2d463d',
          soft: '#e7eee9'
        },
        clay: '#9a6b4f'
      },
      fontFamily: {
        sans: ['Segoe UI', 'PingFang SC', 'Microsoft YaHei UI', 'sans-serif'],
        serif: ['Noto Serif SC', 'Songti SC', 'STSong', 'Georgia', 'serif'],
        mono: ['Cascadia Code', 'Sarasa Mono SC', 'Consolas', 'monospace']
      },
      boxShadow: {
        card: '0 1px 0 rgba(28,27,24,0.06), 0 8px 24px rgba(28,27,24,0.10)'
      }
    }
  },
  plugins: []
}
