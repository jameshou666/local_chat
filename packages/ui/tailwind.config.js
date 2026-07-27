/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        'sci-bg': '#0a0a14',
        'sci-bg2': '#12121e',
        'sci-bg3': '#1a1a2e',
        'sci-accent': '#00d4ff',
        'sci-accent2': '#7c3aed',
        'sci-text': '#e8e8f0',
        'sci-text2': '#8888aa',
        'sci-border': '#2a2a3e',
      },
      fontFamily: {
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      animation: {
        'pulse-glow': 'pulse-glow 2s infinite',
        'fade-in': 'fade-in 0.3s ease-out',
        'slide-in-right': 'slide-in-right 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
        'slide-in-left': 'slide-in-left 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
      },
      keyframes: {
        'pulse-glow': {
          '0%, 100%': { boxShadow: '0 0 5px #7c3aed40' },
          '50%': { boxShadow: '0 0 20px #7c3aed80' },
        },
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          from: { opacity: '0', transform: 'translateX(40px) scale(0.96)' },
          to: { opacity: '1', transform: 'translateX(0) scale(1)' },
        },
        'slide-in-left': {
          from: { opacity: '0', transform: 'translateX(-20px) translateY(8px)' },
          to: { opacity: '1', transform: 'translateX(0) translateY(0)' },
        },
      },
    },
  },
  plugins: [],
};
