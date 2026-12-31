export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: { extend: {
    fontFamily: { sans: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'] },
    colors: { nav: { DEFAULT: '#101b30', hover: '#1b2a47' }, brand: { 50: '#eef2ff', 100: '#e0e7ff', 500: '#5163d6', 600: '#3f4fbf', 700: '#34419d' } },
  } },
  plugins: [],
};
