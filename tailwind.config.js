/** Charte Black Yard : noir profond + or, sur une interface claire et sobre.
 *  Remplacer « brand » par la couleur officielle quand elle sera fournie. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#E9A800', soft: '#FFF6DB', ink: '#7A5800' },
        ink: { DEFAULT: '#111113', 2: '#3F3F46', 3: '#71717A', 4: '#A1A1AA' },
        line: '#E8E8EC',
        canvas: '#F5F5F7',
        paid: { DEFAULT: '#16A34A', soft: '#E9F8EF' },
        wait: { DEFAULT: '#EA7A0C', soft: '#FFF1E3' },
        alert: { DEFAULT: '#DC2626', soft: '#FDECEC' }
      },
      fontFamily: { sans: ['"Inter Variable"', 'system-ui', 'Roboto', 'sans-serif'] },
      boxShadow: {
        card: '0 1px 2px rgba(17,17,19,.04), 0 1px 1px rgba(17,17,19,.03)',
        float: '0 10px 30px -10px rgba(17,17,19,.25)',
        sheet: '0 -10px 40px -10px rgba(17,17,19,.25)'
      },
      borderRadius: { xl2: '1.25rem' }
    }
  }
};
