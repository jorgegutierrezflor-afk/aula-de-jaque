(function () {
  "use strict";

  const boards = new Set(["madera", "bosque", "oceano", "contraste"]);
  const pieces = "pnbrqk";
  const rootPath = new URL("assets/avatares/", document.currentScript?.src || document.baseURI);

  function aplicar(equipados, root = document.documentElement) {
    if (boards.has(equipados?.tablero)) root.dataset.aulaTablero = equipados.tablero;
    else delete root.dataset.aulaTablero;
    if (equipados?.piezas === "piezas-amatista") root.dataset.aulaPiezas = equipados.piezas;
    else delete root.dataset.aulaPiezas;
  }

  function limpiar(root = document.documentElement) {
    aplicar(null, root);
  }

  function pieza(tipo, color, root = document.documentElement) {
    if (root.dataset.aulaPiezas !== "piezas-amatista") return null;
    if (typeof tipo !== "string" || tipo.length !== 1 || !pieces.includes(tipo) || !["w", "b"].includes(color)) return null;
    return new URL("amatista-" + color + tipo + ".webp", rootPath).href;
  }

  window.AulaApariencia = Object.freeze({ aplicar, limpiar, pieza });
})();
