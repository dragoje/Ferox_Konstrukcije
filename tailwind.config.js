/** @type {import('tailwindcss').Config} */

// Siva i crvena se čitaju iz promenljivih (app/globals.css): ceo sajt ima obične Tailwind boje, a .kalkulator boje iz logotipa
const STEPENI = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]
const izPromenljivih = (ime) => Object.fromEntries(STEPENI.map((s) => [s, `rgb(var(--${ime}-${s}) / <alpha-value>)`]))

module.exports = {
  content: [
    './pages/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    './app/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        'custom-red': '#9F5255',
        'custom-gray': '#F0F0F0',
        gray: izPromenljivih('gray'),
        slate: izPromenljivih('slate'),
        red: izPromenljivih('red'),
        beton: '#d9d9d5',
      },
    },
  },
  plugins: [],
}

