/** @type {import('tailwindcss').Config} */
export default {
  content: ['./public/index.html', './public/login.html', './public/setup.html', './public/enroll.html', './public/404.html', './public/src/js/**/*.js'],
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: '#D71600',
          dark: '#B31200',
          deep: '#8F0E00',
          soft: '#FCEAE7',
        },
        ink: {
          DEFAULT: '#1A1A1A',
          soft: '#5C5C5C',
          muted: '#6F6F6F',
        },
        line: '#E5E5E5',
        surface: '#F7F7F7',
      },
      fontFamily: {
        sans: ['Inter', 'Helvetica Neue', 'Helvetica', 'Arial', 'sans-serif'],
      },
      borderRadius: {
        jj: '8px',
        'jj-lg': '16px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(26, 26, 26, 0.04)',
      },
    },
  },
  plugins: [],
};
