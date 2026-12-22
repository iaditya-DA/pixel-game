(() => {
  const DISMISS_KEY = 'ringRumble_installDismissedAt';
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

  const installBanner = document.getElementById('install-banner');
  const installMessage = document.getElementById('install-message');
  const btnInstall = document.getElementById('btn-install-app');
  const btnInstallDismiss = document.getElementById('btn-install-dismiss');

  const updateBanner = document.getElementById('update-banner');
  const btnUpdateReload = document.getElementById('btn-update-reload');
  const startOverlay = document.getElementById('start-overlay');

  let deferredPrompt = null;
  let waitingWorker = null;

  function isStandaloneInstalled() {
    return (
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  }

  function isDismissedRecently() {
    try {
      const ts = Number(localStorage.getItem(DISMISS_KEY));
      return ts > 0 && Date.now() - ts < SEVEN_DAYS_MS;
    } catch (e) {
      return false;
    }
  }

  function isIOS() {
    return /iPhone|iPad|iPod/i.test(navigator.userAgent) && !window.MSStream;
  }

  function isInMenu() {
    return startOverlay && !startOverlay.classList.contains('hidden');
  }

  function showInstallBanner(iosMode) {
    if (isStandaloneInstalled() || isDismissedRecently()) return;
    if (iosMode) {
      installMessage.textContent = 'Tap Share, then Add to Home Screen';
      btnInstall.classList.add('hidden');
    } else {
      installMessage.textContent = 'Install game';
      btnInstall.classList.remove('hidden');
    }
    installBanner.classList.remove('hidden');
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (isInMenu()) {
      showInstallBanner(false);
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installBanner.classList.add('hidden');
  });

  if (isIOS() && !isStandaloneInstalled() && !isDismissedRecently()) {
    showInstallBanner(true);
  }

  btnInstall.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch (e) {
      // Ignore
    }
    deferredPrompt = null;
    installBanner.classList.add('hidden');
  });

  btnInstallDismiss.addEventListener('click', () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch (e) {
      // Ignore
    }
    installBanner.classList.add('hidden');
  });

  function syncMenuBanners() {
    const inMenu = isInMenu();
    if (!inMenu) {
      updateBanner.classList.add('hidden');
      installBanner.classList.add('hidden');
      return;
    }
    if (waitingWorker) {
      updateBanner.classList.remove('hidden');
    }
    if (deferredPrompt && !isStandaloneInstalled() && !isDismissedRecently()) {
      showInstallBanner(false);
    }
  }

  if (startOverlay) {
    const observer = new MutationObserver(syncMenuBanners);
    observer.observe(startOverlay, { attributes: true, attributeFilter: ['class'] });
  }

  btnUpdateReload.addEventListener('click', () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          if (reg.waiting) {
            waitingWorker = reg.waiting;
            syncMenuBanners();
          }

          reg.addEventListener('updatefound', () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                waitingWorker = newWorker;
                syncMenuBanners();
              }
            });
          });
        })
        .catch((err) => {
          console.warn('[PWA] Service worker registration failed:', err);
        });

      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    });
  }
})();
