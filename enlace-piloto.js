(function () {
  "use strict";

  const setting = window.AULA_JAQUE_PORTAL;
  if (location.protocol !== "https:" || typeof setting !== "string" || !setting.trim()) return;
  let portal;
  try {
    portal = new URL(setting.trim());
    if (portal.protocol !== "https:" || portal.username || portal.password || portal.search || portal.hash) return;
  } catch {
    return;
  }

  const visitas = {
    clase: "clase/#retos", aleatorias: "clase/#aleatorias", torneos: "clase/#torneos", problemas: "problemas/",
    cpu: "cpu/", otrasClases: "otras-clases/",
  };
  for (const link of document.querySelectorAll("[data-piloto-destino]")) {
    const destino = link.dataset.pilotoDestino;
    const target = Object.hasOwn(visitas, destino) ? new URL(visitas[destino], portal) : new URL(portal);
    if (!Object.hasOwn(visitas, destino)) target.hash = destino;
    link.href = target.href;
    link.hidden = false;
  }
  for (const section of document.querySelectorAll("[data-piloto-pendiente]")) section.hidden = true;
  for (const section of document.querySelectorAll("[data-piloto-activo]")) section.hidden = false;
  for (const tile of document.querySelectorAll("[data-piloto-tarjeta]")) {
    tile.dataset.availability = "disponible";
    tile.querySelector(".module-status").textContent = "Con tu código";
    const actions = {
      perfil: "Abrir mi perfil", tienda: "Abrir la tienda", clase: "Ver mi clase",
      aleatorias: "Buscar partida", torneos: "Abrir torneos",
    };
    const action = actions[tile.dataset.pilotoTarjeta];
    if (action) tile.querySelector(".module-action").textContent = action + " →";
  }
})();
