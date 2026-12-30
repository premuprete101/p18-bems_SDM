/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './frontend/**/*.html',
    './frontend/assets/js/**/*.js'
  ],
  theme: {
    extend: {
      colors: {
        p18: {
          navy: '#0F2942',
          'navy-deep': '#091A2B',
          'navy-soft': '#163A5C',
          teal: '#0D9488',
          'teal-light': '#14B8A6',
          'teal-soft': '#CCFBF1',
          bg: '#F8FAFC',
          card: '#FFFFFF',
          charcoal: '#1E293B',
          muted: '#64748B',
          success: '#16A34A',
          'success-soft': '#DCFCE7',
          border: '#E2E8F0'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace']
      },
      boxShadow: {
        'soft': '0 2px 10px -2px rgba(15, 41, 66, 0.06), 0 1px 3px 0 rgba(15, 41, 66, 0.04)',
        'card': '0 8px 24px -6px rgba(15, 41, 66, 0.08), 0 2px 6px -2px rgba(15, 41, 66, 0.04)'
      }
    }
  },
  plugins: []
};
