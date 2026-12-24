/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        tv: {
          bg: '#131722',
          panel: '#1e222d',
          panelHover: '#262b38',
          elevated: '#252936',
          border: '#2a2e39',
          borderStrong: '#363c4e',
          text: '#d1d4dc',
          muted: '#787b86',
          dim: '#5d606b',
          bull: '#26a69a',
          bullBright: '#2bbd9e',
          bear: '#ef5350',
          bearBright: '#f7525f',
          accent: '#2962ff',
          accentHover: '#1e53e5',
          amber: '#f59e0b',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Trebuchet MS', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
    },
  },
  plugins: [],
};
