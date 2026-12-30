const fs = require('fs');
const path = require('path');

const apiUrl = (process.env.BACKEND_API_URL || '').trim().replace(/\/+$/, '');
const configPath = path.resolve(__dirname, '..', 'frontend', 'assets', 'js', 'config.js');

if (!apiUrl) {
  console.log('BACKEND_API_URL not set; keeping same-origin API base configuration.');
  process.exit(0);
}

const content = `(function initP18Config() {
  const metaTag = document.querySelector('meta[name="p18-api-base"]');
  const metaBase = metaTag ? metaTag.getAttribute('content').trim() : '';
  const windowBase = typeof window.P18_API_BASE === 'string' ? window.P18_API_BASE.trim() : '';
  const injectedBase = ${JSON.stringify(apiUrl)};
  const resolved = (windowBase || metaBase || injectedBase || '').replace(/\\/+$/, '');

  window.P18_CONFIG = {
    API_BASE_URL: resolved,
    TOKEN_KEY: 'p18_access_token',
    USER_KEY: 'p18_current_user',
    THEME_KEY: 'p18_theme'
  };
})();
`;

fs.writeFileSync(configPath, content, 'utf8');
console.log(`Injected BACKEND_API_URL into frontend config: ${apiUrl}`);
