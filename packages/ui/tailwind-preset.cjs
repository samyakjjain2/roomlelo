/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#312E81',
          strong: '#1E1B4B',
          soft: '#EEF2FF',
          50: '#EEF2FF',
          100: '#E0E7FF',
          500: '#6366F1',
          600: '#4F46E5',
          700: '#4338CA',
          800: '#3730A3',
          900: '#312E81',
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
