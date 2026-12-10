(function () {
  if (!window.isSecureContext || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js')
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
