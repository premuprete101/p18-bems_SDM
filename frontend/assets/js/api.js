(function initP18Api() {
  const cfg = window.P18_CONFIG || {
    API_BASE_URL: '',
    TOKEN_KEY: 'p18_access_token',
    USER_KEY: 'p18_current_user'
  };

  function getToken() {
    return localStorage.getItem(cfg.TOKEN_KEY) || '';
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(cfg.USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setSession(token, user) {
    localStorage.setItem(cfg.TOKEN_KEY, token);
    localStorage.setItem(cfg.USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(cfg.TOKEN_KEY);
    localStorage.removeItem(cfg.USER_KEY);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function apiFetch(path, options = {}) {
    const url = `${cfg.API_BASE_URL}${path}`;
    const headers = {
      ...(options.headers || {})
    };
    if (options.body && !(options.body instanceof FormData) && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers,
        credentials: 'include'
      });
    } catch {
      throw new Error('Unable to reach the P18 server. Check that the backend service is running.');
    }

    const contentType = response.headers.get('content-type') || '';
    if (options.rawResponse) {
      if (!response.ok) {
        const errData = contentType.includes('application/json') ? await response.json() : {};
        throw new Error(errData.error || `Request failed (${response.status})`);
      }
      return response;
    }

    const data = contentType.includes('application/json') ? await response.json() : { message: await response.text() };

    if (!response.ok) {
      if (response.status === 401 && !options.skipAuthRedirect) {
        clearSession();
        if (window.location.pathname.includes('dashboard')) {
          window.location.href = '/login';
        }
      }
      const err = new Error(data.error || `Request failed with status ${response.status}`);
      err.status = response.status;
      throw err;
    }

    return data;
  }

  window.P18_API = {
    apiFetch,
    getToken,
    getUser,
    setSession,
    clearSession,
    escapeHtml
  };
})();
