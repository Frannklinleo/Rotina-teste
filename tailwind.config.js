/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          900: '#0E1116',
          800: '#14171C',
          700: '#12151A',
        },
        accent: {
          mecanica: '#D97B29',
          mecanicaDark: '#C2622B',
          eletrica: '#3B82F6',
          eletricaDark: '#2563EB',
          startup: '#2DD4BF',
          startupDark: '#14B8A6',
        },
        success: '#16A34A',
        danger: '#DC2626',
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      minHeight: {
        touch: '44px',
      },
      minWidth: {
        touch: '44px',
      },
      // v16-glass — desfoque do vidro (mesmos valores de GLASS).
      backdropBlur: {
        vidro: '18px',
        vidroForte: '24px',
      },
    },
  },
  plugins: [],
};
