/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#0D9488',
          strong: '#0F766E',
          soft: '#CCFBF1',
          50: '#F0FDFA',
          100: '#CCFBF1',
          500: '#14B8A6',
          600: '#0D9488',
          700: '#0F766E',
          800: '#115E59',
        },
        accent: {
          DEFAULT: '#F59E0B',
          soft: '#FEF3C7',
          600: '#D97706',
        },
        canvas: 'var(--rr-canvas)',
        surface: 'var(--rr-surface)',
        ink: {
          DEFAULT: 'var(--rr-ink)',
          muted: 'var(--rr-ink-muted)',
        },
        border: 'var(--rr-border)',
      },
      fontFamily: {
        display: ['var(--font-plus-jakarta)', 'system-ui', 'sans-serif'],
        sans: ['var(--font-inter)', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '16px',
        sheet: '24px',
      },
    },
  },
};
