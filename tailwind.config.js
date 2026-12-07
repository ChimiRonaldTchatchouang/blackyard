/** Couleurs du Black Yard : à remplacer par la charte officielle quand elle sera fournie */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#f5b301', dark: '#c98f00' },
        ink: { DEFAULT: '#0b0b0c', 800: '#151517', 700: '#1e1e21', 600: '#2a2a2e', 500: '#3a3a40' },
        paid: '#16a34a', wait: '#f97316', alert: '#dc2626'
      },
      fontFamily: { sans: ['system-ui', 'Roboto', 'Segoe UI', 'sans-serif'] }
    }
  }
};
