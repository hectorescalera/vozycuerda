(function () {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;

  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js')
      .then((registration) => {
        registration.update();
        if (registration.waiting) registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      })
      .catch((error) => {
        const message = `No se pudo preparar la app para uso sin conexión: ${error.message}`;
        if (window.OfflineSync) {
          window.OfflineSync.showMessage(message, 'error');
        } else {
          console.error(message, error);
        }
      });
  });
})();
