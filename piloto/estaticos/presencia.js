(function () {
  "use strict";

  let interval = null;
  let enCurso = false;

  async function anunciar() {
    if (document.hidden || enCurso || interval === null) return;
    enCurso = true;
    try {
      const response = await fetch("/api/clase/presencia", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json" }, body: "{}",
      });
      if (response.status === 401 || response.status === 403) window.AulaPresencia.detener();
    } catch {
      // El próximo latido permite recuperar la presencia tras una desconexión breve.
    } finally {
      enCurso = false;
    }
  }

  window.AulaPresencia = {
    iniciar() {
      if (interval !== null) return;
      interval = window.setInterval(anunciar, 33_000);
      anunciar();
    },
    detener() {
      window.clearInterval(interval);
      interval = null;
    },
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) anunciar(); });
})();
