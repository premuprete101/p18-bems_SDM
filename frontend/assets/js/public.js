document.addEventListener('DOMContentLoaded', () => {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    window.lucide.createIcons();
  }

  // Mobile Menu Drawer
  const menuBtn = document.getElementById('mobile-menu-btn');
  const mobileMenu = document.getElementById('mobile-menu');
  if (menuBtn && mobileMenu) {
    const toggleMenu = (open) => {
      const next = typeof open === 'boolean' ? open : mobileMenu.classList.contains('hidden');
      mobileMenu.classList.toggle('hidden', !next);
      menuBtn.setAttribute('aria-expanded', String(next));
      const openIcon = menuBtn.querySelector('[data-menu-icon="open"]');
      const closeIcon = menuBtn.querySelector('[data-menu-icon="close"]');
      if (openIcon && closeIcon) {
        openIcon.classList.toggle('hidden', next);
        closeIcon.classList.toggle('hidden', !next);
      }
    };

    menuBtn.addEventListener('click', () => toggleMenu());
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !mobileMenu.classList.contains('hidden')) {
        toggleMenu(false);
        menuBtn.focus();
      }
    });
  }

  // Highlight active public navigation link
  const currentPath = window.location.pathname.replace(/\.html$/, '') || '/';
  document.querySelectorAll('[data-nav-link]').forEach((link) => {
    const target = (link.getAttribute('href') || '').replace(/\.html$/, '') || '/';
    const isActive = currentPath === target || (currentPath === '/index' && target === '/');
    if (isActive) {
      link.setAttribute('aria-current', 'page');
      link.classList.add('text-p18-teal', 'dark:text-p18-teal-light', 'font-semibold');
    }
  });

  // Update Login CTA if already signed in
  const existingUser = window.P18_API && window.P18_API.getUser();
  if (existingUser && window.P18_API.getToken()) {
    document.querySelectorAll('[data-auth-cta]').forEach((el) => {
      el.textContent = 'Open Dashboard';
      el.setAttribute('href', '/dashboard');
    });
  }

  // Accessible FAQ Accordion + Live Search
  const faqItems = document.querySelectorAll('[data-faq-item]');
  if (faqItems.length > 0) {
    faqItems.forEach((item) => {
      const btn = item.querySelector('[data-faq-trigger]');
      const panel = item.querySelector('[data-faq-panel]');
      const chevron = item.querySelector('[data-faq-chevron]');
      if (!btn || !panel) return;

      btn.addEventListener('click', () => {
        const expanded = btn.getAttribute('aria-expanded') === 'true';
        btn.setAttribute('aria-expanded', String(!expanded));
        panel.classList.toggle('hidden', expanded);
        if (chevron) chevron.classList.toggle('rotate-180', !expanded);
      });
    });

    const faqSearch = document.getElementById('faq-search');
    const faqEmpty = document.getElementById('faq-empty');
    if (faqSearch) {
      faqSearch.addEventListener('input', () => {
        const q = faqSearch.value.trim().toLowerCase();
        let visibleCount = 0;
        faqItems.forEach((item) => {
          const text = item.textContent.toLowerCase();
          const matches = !q || text.includes(q);
          item.classList.toggle('hidden', !matches);
          if (matches) visibleCount += 1;
        });
        if (faqEmpty) {
          faqEmpty.classList.toggle('hidden', visibleCount > 0);
        }
      });
    }
  }

  // Contact Form Submission
  const contactForm = document.getElementById('p18-contact-form');
  if (contactForm) {
    const statusBox = document.getElementById('contact-form-status');
    const submitBtn = document.getElementById('contact-submit-btn');

    const showStatus = (kind, text) => {
      statusBox.classList.remove('hidden', 'bg-emerald-50', 'text-emerald-800', 'border-emerald-200', 'bg-red-50', 'text-red-800', 'border-red-200', 'dark:bg-emerald-950/50', 'dark:text-emerald-200', 'dark:border-emerald-800', 'dark:bg-red-950/50', 'dark:text-red-200', 'dark:border-red-800');
      if (kind === 'success') {
        statusBox.classList.add('bg-emerald-50', 'text-emerald-800', 'border-emerald-200', 'dark:bg-emerald-950/50', 'dark:text-emerald-200', 'dark:border-emerald-800');
      } else {
        statusBox.classList.add('bg-red-50', 'text-red-800', 'border-red-200', 'dark:bg-red-950/50', 'dark:text-red-200', 'dark:border-red-800');
      }
      statusBox.textContent = text;
    };

    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(contactForm);
      const payload = {
        fullName: String(formData.get('fullName') || '').trim(),
        email: String(formData.get('email') || '').trim(),
        company: String(formData.get('company') || '').trim(),
        subject: String(formData.get('subject') || '').trim(),
        message: String(formData.get('message') || '').trim()
      };

      if (payload.fullName.length < 2) {
        return showStatus('error', 'Please enter your full name (at least 2 characters).');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) {
        return showStatus('error', 'Please enter a valid email address.');
      }
      if (payload.subject.length < 3 || payload.message.length < 10) {
        return showStatus('error', 'Please provide a clear subject and a message of at least 10 characters.');
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Sending Message...';

      try {
        const res = await window.P18_API.apiFetch('/api/public/contact', {
          method: 'POST',
          body: JSON.stringify(payload),
          skipAuthRedirect: true
        });
        showStatus('success', `${res.message} Reference ID: #${res.inquiryId}`);
        contactForm.reset();
      } catch (err) {
        showStatus('error', err.message || 'Unable to send message right now.');
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Send Inquiry';
      }
    });
  }
});
