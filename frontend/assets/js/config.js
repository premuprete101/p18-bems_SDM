(function initP18Config() {
  const metaTag = document.querySelector('meta[name="p18-api-base"]');
  const metaBase = metaTag ? metaTag.getAttribute('content').trim() : '';
  const windowBase = typeof window.P18_API_BASE === 'string' ? window.P18_API_BASE.trim() : '';
  const resolved = (windowBase || metaBase || '').replace(/\/+$/, '');

  window.P18_CONFIG = {
    API_BASE_URL: resolved,
    TOKEN_KEY: 'p18_access_token',
    USER_KEY: 'p18_current_user',
    THEME_KEY: 'p18_theme'
  };
})();
