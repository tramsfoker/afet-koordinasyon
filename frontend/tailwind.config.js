/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        nilufer: {
          primary: '#00979D',
          dark: '#007A7F',
          light: '#4DB8BD',
          bg: '#F5F5F5',
          surface: '#FFFFFF',
          text: '#2D2D2D',
          error: '#D32F2F',
          success: '#388E3C',
          warning: '#FF9800',
        },
      },
    },
  },
  plugins: [],
}
