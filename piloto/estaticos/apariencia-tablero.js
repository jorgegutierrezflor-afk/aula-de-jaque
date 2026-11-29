(function () {
  "use strict";

  const boards = new Set(["madera", "bosque", "oceano", "contraste", "verde-lima", "lila", "rosa", "naranja", "rojo"]);
  const themes = new Map([
    ["piezas-amatista", "avatares/amatista"],
    ["piezas-cobalto", "temas/cobalto"],
    ["piezas-menta", "temas/menta"],
  ]);
  const pieces = "pnbrqk";
  const rootPath = new URL("assets/", document.currentScript?.src || document.baseURI);

  function aplicar(equipados, root = document.documentElement) {
    if (boards.has(equipados?.tablero)) root.dataset.aulaTablero = equipados.tablero;
    else delete root.dataset.aulaTablero;
    if (themes.has(equipados?.piezas)) root.dataset.aulaPiezas = equipados.piezas;
    else delete root.dataset.aulaPiezas;
  }

  function limpiar(root = document.documentElement) {
    aplicar(null, root);
  }

  function pieza(tipo, color, root = document.documentElement) {
    const prefix = themes.get(root.dataset.aulaPiezas);
    if (!prefix) return null;
    if (typeof tipo !== "string" || tipo.length !== 1 || !pieces.includes(tipo) || !["w", "b"].includes(color)) return null;
    return new URL(prefix + "-" + color + tipo + ".webp", rootPath).href;
  }

  window.AulaApariencia = Object.freeze({ aplicar, limpiar, pieza });
})();
