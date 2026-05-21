import type { Config } from 'tailwindcss';

// Premium dark theme — deep slate background, warm coral accent, soft elevation.
// Deliberately different from every prior project's palette.
const config: Config = {
  content: ['./src/**/*.{ts,tsx,html}', './index.html'],
  theme: {
    extend: {
      colors: {
        ink:     { 950: '#08090c', 900: '#0e0f12', 800: '#15171b', 700: '#1a1c22', 600: '#24262e' },
        line:    '#262830',
        muted:   '#7b8194',
        text:    '#e7e8ec',
        // accent: warm coral / salmon — friendly without being childish.
        coral:   { 300: '#fda4af', 400: '#fb7185', 500: '#f43f5e', 600: '#e11d48', 700: '#be123c' },
        success: '#10b981',
        warn:    '#f59e0b',
        danger:  '#ef4444',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 0 1px rgba(244,63,94,0.4), 0 10px 30px -12px rgba(244,63,94,0.35)',
        soft: '0 2px 6px rgba(0,0,0,0.25), 0 16px 40px -20px rgba(0,0,0,0.45)',
      },
      animation: {
        'fade-in':   'fadeIn 120ms ease-out',
        'pop-in':    'popIn 140ms cubic-bezier(.2,.7,.2,1)',
        'slide-in':  'slideIn 180ms cubic-bezier(.2,.7,.2,1)',
        'pulse-dot': 'pulseDot 1.4s ease-in-out infinite',
      },
      keyframes: {
        fadeIn:   { from: { opacity: '0' }, to: { opacity: '1' } },
        popIn:    { from: { opacity: '0', transform: 'scale(.96)' }, to: { opacity: '1', transform: 'scale(1)' } },
        slideIn:  { from: { transform: 'translateX(100%)' }, to: { transform: 'translateX(0)' } },
        pulseDot: { '0%,100%': { opacity: '0.6' }, '50%': { opacity: '1' } },
      },
    },
  },
  plugins: [],
};
export default config;
