import { bindNotificationEvents, clearPasswordRecoveryPending, getAuthRedirectRoute, initAuth, replaceAuthRedirectRoute } from './auth.js';
import { bindAccessEvents } from './access.js?v=page-load-20261021-1';
import { bindAuthEvents, registerAuthRoutes } from './authPages.js?v=page-load-20261021-1';
import { initPuzzleCaptcha, refreshCaptcha } from './captcha.js';
import { renderHomeBookCard } from './components.js?v=security-speed-20260928-1';
import { loadConfig, loadHomeBooks } from './data.js?v=page-load-20261021-1';
import { registerMemberSystemInfoRoutes } from './memberSystemInfo.js?v=page-load-20261021-1';
import { initPwaShell, syncPwaShell } from './pwaShell.js?v=pwa-20260818-2';
import { applyPwaMode, isPwaMobile } from './pwaMode.js';
import { registerPwaServiceWorker } from './pwaServiceWorker.js?v=pwa-20260818-1';
import { route, router, setAfterRouteRender } from './router.js?v=page-load-20261021-1';
import { store } from './store.js';
import { bindUploadHandlers } from './uploads.js';
import { safeMarked } from './utils.js';
import { bindAuthFeedback } from './authFeedback.js?v=page-load-20261021-1';
import { beginPageLoad } from './pageLoad.js';

const routeModulePromises = new Map();

function loadRouteModule(key, importer, initialize) {
  if (!routeModulePromises.has(key)) {
    routeModulePromises.set(key, importer().then(async module => {
      await initialize?.(module);
      return module;
    }).catch(error => {
      routeModulePromises.delete(key);
      throw error;
    }));
  }
  return routeModulePromises.get(key);
}

async function loadRouteModules(path) {
  const cleanPath = String(path || '/').replace(/\?.*$/, '');
  const needsLogin = /^\/(?:admin|member|profile|reading-circle|user)(?:\/|$)/.test(cleanPath);
  if (needsLogin && !store.get('user')) return;

  if (/^\/books(?:\/|$)/.test(cleanPath)) {
    await loadRouteModule('books', () => import('./books.js?v=page-load-20261021-1'));
  }
  if (cleanPath === '/admin' && store.get('user')) {
    await loadRouteModule('admin', () => import('./admin.js?v=page-load-20261021-1'));
  }
  if (/^\/events(?:\/|$)/.test(cleanPath)) {
    await loadRouteModule('events', () => import('./events.js?v=page-load-20261021-1'));
  }
  if (cleanPath === '/new-books') {
    await loadRouteModule('new-books', () => import('./newBooks.js?v=page-load-20261021-1'));
  }
  if (cleanPath === '/latin-america') {
    await loadRouteModule('latin-america', () => import('./latam.js'), module => {
      module.bindLatamEvents();
      route('/latin-america', (...args) => {
        if (isPwaMobile()) {
          return `
            <section class="section pwa-route-notice">
              <div class="container">
                <div class="card">
                  <div class="card-body">
                    <i data-lucide="map" aria-hidden="true"></i>
                    <h2>西语文学专区暂请使用网页版</h2>
                    <p>移动端地图与专题内容正在完善中，当前先保留完整网页版体验。</p>
                    <a class="btn btn-primary" href="/?source=web#/latin-america" target="_blank" rel="noopener">打开网页版专区</a>
                  </div>
                </div>
              </div>
            </section>
          `;
        }
        return module.renderLatamPage(...args);
      });
    });
  }
  if (/^\/member(?:\/|$)/.test(cleanPath)) {
    await loadRouteModule('member-center', () => import('./memberCenter.js?v=page-load-20261021-1'), module => {
      module.registerMemberCenterRoutes();
      module.bindMemberCenterEvents();
    });
  }
  if (/^\/profile(?:\/|$)/.test(cleanPath)) {
    await loadRouteModule('profile', () => import('./profile.js?v=page-load-20261021-1'), module => {
      module.registerProfileRoutes();
      module.bindProfileEvents();
    });
  }
  if (/^\/(?:reading-circle|user)(?:\/|$)/.test(cleanPath) || cleanPath === '/member/friends') {
    await loadRouteModule('reading-posts', () => import('./readingPosts.js?v=page-load-20261021-1'), module => {
      module.registerReadingPostRoutes();
      module.bindReadingPostEvents();
    });
  }
}

async function renderCurrentRoute(load = beginPageLoad(router.currentPath())) {
  const path = router.currentPath();
  try {
    if (!load.isCurrent()) return;
    await loadRouteModules(path);
    if (!load.isCurrent()) return;
    await router.render(load);
  } catch (error) {
    load.fail(error);
  }
}

applyPwaMode();
registerPwaServiceWorker();

    // ===========================================
    // EVENT BINDING (delegation for dynamic content)
    // ===========================================
    function bindGlobalEvents() {
      // Hamburger
      const hamburger = document.getElementById('hamburger-btn');
      const navLinks = document.getElementById('nav-links');
      if (hamburger && navLinks) {
        hamburger.onclick = () => navLinks.classList.toggle('open');
        navLinks.querySelectorAll('a').forEach(a => { a.onclick = () => navLinks.classList.remove('open'); });
      }
    }

    setAfterRouteRender((path) => {
      initPuzzleCaptcha();
      globalThis.lucide?.createIcons();
      if (document.getElementById('latam-leaflet-map')) {
        setTimeout(() => {
          loadRouteModule('latin-america', () => import('./latam.js'))
            .then(module => module.initLatamMap())
            .catch(error => console.warn('Map module failed to load:', error));
        }, 50);
      }
      router.updateNav(path);
      bindGlobalEvents();
      syncPwaShell(path);
    });

    window.addEventListener('hashchange', () => {
      if (router.currentPath().replace(/\?.*$/, '') !== '/reset-password') {
        clearPasswordRecoveryPending();
      }
      renderCurrentRoute();
    });
    window.addEventListener('password-recovery-started', () => {
      replaceAuthRedirectRoute('/reset-password');
      renderCurrentRoute();
    });
    async function startApp() {
      initPwaShell();
      bindGlobalEvents();
      const pendingAuthRedirect = getAuthRedirectRoute();
      const initialPath = router.currentPath().replace(/\?.*$/, '');
      let load = beginPageLoad(router.currentPath());
      const renderWithoutWaitingForAuth = (['/', '/login', '/register', '/new-books'].includes(initialPath) || /^\/events(?:\/|$)/.test(initialPath)) && !pendingAuthRedirect;
      const authPromise = init();
      if (!renderWithoutWaitingForAuth) await authPromise;
      if (!load.isCurrent()) return;
      const authRedirect = pendingAuthRedirect || getAuthRedirectRoute();
      if (authRedirect) {
        replaceAuthRedirectRoute(authRedirect);
        load = beginPageLoad(router.currentPath());
      }
      const initialUser = store.get('user');
      const initialAdmin = store.get('isAdmin');
      await renderCurrentRoute(load);
      if (renderWithoutWaitingForAuth) {
        authPromise.then(() => {
          router.updateNav(router.currentPath());
          if (initialPath === '/new-books' && router.currentPath() === initialPath &&
              (initialUser !== store.get('user') || initialAdmin !== store.get('isAdmin'))) {
            renderCurrentRoute();
          }
          if (router.currentPath().replace(/\?.*$/, '') === initialPath && store.get('user')) {
            document.getElementById('home-register-cta')?.remove();
          }
        }).catch(() => {});
      }
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', startApp, { once: true });
    } else {
      startApp();
    }

    // Click delegation for internal links + captcha refresh
    document.addEventListener('click', (e) => {
      const reloadButton = e.target.closest('[data-action="page-reload"]');
      if (reloadButton) {
        if (reloadButton.disabled) return;
        reloadButton.disabled = true;
        reloadButton.textContent = '正在重新加载…';
        location.reload();
        return;
      }
      const link = e.target.closest('a[href^="#/"]');
      if (link) {
        e.preventDefault();
        const path = link.getAttribute('href').slice(1);
        router.navigate(path);
      }
      // Captcha refresh button
      if (e.target.closest('[data-action="captcha-refresh"]')) {
        refreshCaptcha();
      }
    });

    registerAuthRoutes();
    registerMemberSystemInfoRoutes();

    // ===========================================
    // ROUTE: HOME
    // ===========================================
    route('/', async () => {
      const [config, latestBooks] = await Promise.all([
        loadConfig(),
        loadHomeBooks()
      ]);

      const rulesHtml = safeMarked(config.group_rules || '群规加载中...');

      // Intro: preserve user's line breaks, strip markdown per line
      const introLines = config.reading_plan_intro
        ? config.reading_plan_intro
            .split(/\n\r?/)
            .map(line => line.replace(/[#*>\-\[\]()\`_~]/g, '').trim())
            .filter(line => line)
            .join('<br>')
        : '用阅读抵御孤独，遇见同频的书友。<br>有深度、有温度的线上共读社群。';

      const bookCardsHtml = latestBooks.length > 0
        ? `<div class="current-book-section" style="display:flex;gap:1cm;justify-content:center;flex-wrap:wrap;">${latestBooks.map(renderHomeBookCard).join('')}</div>`
        : '';

      return `
        <div data-pwa-page="home">
        <section class="hero">
          <div class="container">
            <h1>以读攻独</h1>
            <div class="hero-divider"></div>
            <p class="lead">${introLines}</p>
          </div>
        </section>
        ${bookCardsHtml}
        <section class="section">
          <div class="container">
            <h2 style="margin-bottom:var(--space-3);">📋 群规</h2>
            <div class="card"><div class="card-body md-content" style="max-width:none;">${rulesHtml}</div></div>
            <a href="#/member-system" class="home-member-system-link">
              <span><i data-lucide="badge-help"></i> 会员积分、票券与徽章系统说明</span>
              <i data-lucide="chevron-right"></i>
            </a>
          </div>
        </section>
        <section class="section" style="background:var(--color-bg-alt);">
          <div class="container" style="text-align:center;">
            <h2 style="margin-bottom:var(--space-2);">加入我们</h2>
            <p style="color:var(--color-text-2);margin-bottom:var(--space-3);">注册账号即可发布书友圈，记录你的阅读旅程。</p>
            ${store.get('user') ? '' : '<a id="home-register-cta" href="#/register" class="btn btn-primary btn-lg">立即注册</a>'}
          </div>
        </section>
        </div>
      `;
    });

    // ===========================================
    // INIT
    // ===========================================
    async function init() {
      try {
        bindAuthFeedback();
        bindAuthEvents();
        bindUploadHandlers();
        bindNotificationEvents();
        bindAccessEvents();
        await initAuth();
      } catch (err) {
        console.error('Init error:', err);
      }
    }

    // Auth is initialized before protected routes render; the public landing page can render while it resolves.
