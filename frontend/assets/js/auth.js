document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }

  const form = document.getElementById('p18-login-form');
  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const togglePwdBtn = document.getElementById('toggle-password-btn');
  const submitBtn = document.getElementById('login-submit-btn');
  const errorBox = document.getElementById('login-error-box');

  // If already logged in with valid session, verify and forward to dashboard
  if (window.P18_API.getToken()) {
    window.P18_API
      .apiFetch('/api/auth/me', { skipAuthRedirect: true })
      .then((res) => {
        if (res && res.user) {
          window.location.replace('/dashboard');
        }
      })
      .catch(() => {
        window.P18_API.clearSession();
      });
  }

  if (togglePwdBtn && passwordInput) {
    togglePwdBtn.addEventListener('click', () => {
      const showing = passwordInput.type === 'text';
      passwordInput.type = showing ? 'password' : 'text';
      togglePwdBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      togglePwdBtn.textContent = showing ? 'Show' : 'Hide';
    });
  }

  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.classList.remove('hidden');
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.classList.add('hidden');
  }

  // Demo quick-fill buttons
  document.querySelectorAll('[data-demo-fill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      clearError();
      emailInput.value = btn.getAttribute('data-demo-email') || '';
      passwordInput.value = btn.getAttribute('data-demo-pass') || '';
      emailInput.focus();
    });
  });

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearError();

      const email = emailInput.value.trim();
      const password = passwordInput.value;

      if (!email || !password) {
        return showError('Please enter both your email address and password.');
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';

      try {
        const res = await window.P18_API.apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, business: document.getElementById('login-business').value.trim() }),
          skipAuthRedirect: true
        });
        window.P18_API.setSession(res.token, res.user);
        window.location.href = '/dashboard';
      } catch (err) {
        showError(err.message || 'Sign-in failed. Check your credentials.');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign in';
      }
    });
  }
});
