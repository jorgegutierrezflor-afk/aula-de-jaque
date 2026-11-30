(function () {
  "use strict";

  const Chess = window.AulaMotor?.Chess;
  const motor = window.AulaCPU;
  const by = (id) => document.getElementById("cpu-" + id);
  const names = { p: "peón", n: "caballo", b: "alfil", r: "torre", q: "dama", k: "rey" };
  const keyboardMoves = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
  const files = "abcdefgh";
  const ranks = "87654321";
  const hintLimit = 3;
  let stats;
  let game;
  let task;
  let pending;
  let saving = false;
  let board = new Map();
  let focusSquare;
  let boardOrder = [];

  function text(id, value) {
    if (by(id).textContent !== value) by(id).textContent = value;
  }

  function message(value, style = "") {
    text("mensaje", value);
    by("mensaje").className = style ? "feedback " + style : "feedback";
  }

  async function api(path, payload) {
    const headers = { Accept: "application/json" };
    const options = { credentials: "same-origin", cache: "no-store", headers, signal: AbortSignal.timeout(15000) };
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      options.method = "POST";
      options.body = JSON.stringify(payload);
      options.keepalive = true;
    }
    const response = await fetch(path, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "No se pudo abrir el entrenamiento.");
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function showProgress(progress) {
    stats = progress;
    text("nivel-recomendado", progress.nivel + " de 50");
    text("opcion-recomendada", "Nivel recomendado · " + progress.nivel);
    text("total-partidas", String(progress.partidas));
    text("total-victorias", String(progress.victorias));
  }

  function createElement(tag, className, label) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (label !== undefined) element.textContent = label;
    return element;
  }

  function focus(square, moveFocus = false) {
    const button = board.get(square);
    if (!button) return;
    if (focusSquare) board.get(focusSquare).tabIndex = -1;
    focusSquare = square;
    button.tabIndex = 0;
    if (moveFocus) button.focus({ preventScroll: true });
  }

  function createBoard() {
    const host = by("tablero");
    const grid = createElement("div", "board-grid");
    const columns = [...files];
    const rows = [...ranks];
    if (game.color === "b") {
      columns.reverse();
      rows.reverse();
    }
    board = new Map();
    focusSquare = null;
    boardOrder = rows.flatMap((rank) => columns.map((file) => file + rank));
    for (const square of boardOrder) {
      const button = createElement("button", "square");
      button.type = "button";
      button.dataset.cpuCasilla = square;
      button.tabIndex = -1;
      button.classList.toggle("dark", (files.indexOf(square[0]) + Number(square[1])) % 2 === 1);
      board.set(square, button);
      grid.append(button);
    }
    host.replaceChildren(grid);
    for (const [labels, className] of [[rows, "board-ranks"], [columns, "board-files"]]) {
      const edge = createElement("div", className);
      edge.setAttribute("aria-hidden", "true");
      for (const value of labels) edge.append(createElement("span", "", value));
      host.append(edge);
    }
    focus(game.color === "w" ? "e2" : "e7");
  }

  function pieceImage(piece) {
    const image = createElement("img", "pieza-tablero aula-pieza-imagen");
    image.src = window.AulaApariencia?.pieza(piece.type, piece.color) || "../assets/piezas/" + piece.color + piece.type + ".png";
    image.alt = "";
    image.draggable = false;
    image.setAttribute("aria-hidden", "true");
    return image;
  }

  function paint() {
    const { chess, color, selected, promotion, previous, hint, hints, finished, legal } = game;
    const turn = chess.turn();
    const ownTurn = !finished && turn === color;
    const checked = !finished && chess.isCheck();
    const targets = new Map(ownTurn && !promotion ? legal.map((move) => [move.to, Boolean(move.captured)]) : []);

    for (const [square, button] of board) {
      const piece = chess.get(square);
      const inCheck = checked && piece?.type === "k" && piece.color === turn;
      const recommended = [hint?.from, hint?.to].includes(square);
      const label = ["Casilla " + square];
      button.classList.toggle("cpu-elegida", selected === square);
      button.classList.toggle("cpu-pista", recommended);
      button.classList.toggle("ultima-jugada", [previous?.from, previous?.to].includes(square));
      button.classList.toggle("cpu-jaque", inCheck);
      button.setAttribute("aria-disabled", String(!ownTurn || Boolean(promotion)));
      button.setAttribute("aria-pressed", String(selected === square));
      button.replaceChildren();
      if (piece) {
        button.append(pieceImage(piece));
        label.push(names[piece.type] + (piece.color === "w" ? " de las blancas" : " de las negras"));
      }
      if (targets.has(square)) {
        const capture = targets.get(square);
        const marker = createElement("span", capture ? "marca-destino captura" : "marca-destino");
        button.dataset.destino = capture ? "captura" : "movimiento";
        marker.setAttribute("aria-hidden", "true");
        button.append(marker);
        label.push(capture ? "captura posible" : "destino legal");
      } else delete button.dataset.destino;
      if (selected === square) label.push("seleccionada");
      if (recommended) label.push("sugerida por la pista");
      if (inCheck) label.push("en jaque");
      button.setAttribute("aria-label", label.join(", "));
    }
    const left = hintLimit - hints.size;
    text("pistas-restantes", left === 1 ? "Te queda 1 pista." : "Te quedan " + left + " pistas.");
    by("pista").disabled = !ownTurn || Boolean(task) || Boolean(promotion) || left === 0;
    by("pistas").hidden = finished;
    by("coronar").hidden = !promotion;
  }

  function clearSelection() {
    game.selected = "";
    game.legal = [];
    game.promotion = null;
    game.hint = null;
  }

  function cancelSearch() {
    task?.abort();
    task = null;
  }

  async function choose(level, options) {
    const playing = game;
    const controller = new AbortController();
    task = controller;
    paint();
    let candidate;
    try {
      candidate = await motor.choose(Chess, playing.chess.fen(), level, { ...options, signal: controller.signal });
    } catch {
      // La lista legal permite continuar si falla el cálculo.
    }
    if (game !== playing || task !== controller || controller.signal.aborted || playing.finished) return null;
    task = null;
    const moves = playing.chess.moves({ verbose: true });
    return moves.find((move) => candidate && move.from === candidate.from && move.to === candidate.to &&
      move.promotion === candidate.promotion) || moves[0];
  }

  function play(move) {
    if (game.finished) return;
    const { chess, color } = game;
    const previous = chess.move({ from: move.from, to: move.to, promotion: move.promotion });
    game.previous = previous;
    clearSelection();
    if (chess.isCheckmate()) {
      end(chess.turn() === color ? "derrota" : "victoria", "Jaque mate.");
      return;
    }
    if (chess.isDraw()) {
      end("tablas", "La partida termina en empate.");
      return;
    }

    const ownTurn = chess.turn() === color;
    text("turno", ownTurn ? "Tu turno" : "Turno del ordenador");
    const action = previous.color === color ? "Has movido tu " : "El ordenador mueve su ";
    const detail = previous.promotion ? " y corona como " + names[previous.promotion] : "";
    message(action + names[previous.piece] + " de " + previous.from + " a " + previous.to + detail + "." + (chess.isCheck() ? " ¡Jaque!" : ""));
    paint();
    if (!ownTurn) scheduleComputer();
  }

  function scheduleComputer() {
    const playing = game;
    window.setTimeout(async () => {
      if (game !== playing || playing.finished || task || playing.chess.turn() === playing.color) return;
      const move = await choose(playing.level);
      if (move) play(move);
    }, 80);
  }

  function select(square) {
    if (!game || game.finished || game.promotion || game.chess.turn() !== game.color) return;
    cancelSearch();
    const { chess } = game;
    const piece = chess.get(square);
    focus(square);

    if (piece?.color === game.color) {
      game.hint = null;
      game.selected = game.selected === square ? "" : square;
      game.legal = game.selected ? chess.moves({ square, verbose: true }) : [];
      if (!game.selected) message("Elige una de tus piezas.");
      else if (game.legal.length) message("Elige una casilla verde o una captura marcada con un aro.");
      else message("Esta pieza no se puede mover en este turno. Elige otra.", "retry");
      paint();
      return;
    }

    const possible = game.legal.filter((move) => move.to === square);
    if (!possible.length) {
      message(game.selected ? "Esa jugada no está permitida." : "Primero elige una de tus piezas.", "retry");
      paint();
      return;
    }
    if (possible[0].promotion) {
      game.promotion = possible;
      paint();
      by("coronar").querySelector("button").focus();
    } else play(possible[0]);
  }

  function cancelPromotion() {
    if (!game?.promotion) return;
    game.promotion = null;
    message("Elige dónde quieres mover el peón.");
    paint();
    focus(focusSquare, true);
  }

  function showHint(move) {
    const { chess } = game;
    game.hint = move;
    game.selected = move.from;
    game.legal = chess.moves({ square: move.from, verbose: true });
    let reason = "Fíjate en las casillas que controlará desde ahí.";
    if (move.san.endsWith("#")) reason = "Con esa jugada das jaque mate.";
    else if (chess.isCheck()) reason = "Así tu rey sale del jaque.";
    else if (move.promotion) reason = "Tu peón llega al final y puede convertirse en otra pieza.";
    else if (move.captured) reason = "Así capturas una pieza rival.";
    else if (move.isKingsideCastle() || move.isQueensideCastle()) reason = "Con el enroque puedes proteger tu rey.";
    else if (move.san.endsWith("+")) reason = "Desde ahí das jaque al rey rival.";
    else if (["d4", "d5", "e4", "e5"].includes(move.to)) reason = "Así ocupas el centro del tablero.";
    message("Prueba mover tu " + names[move.piece] + " de " + move.from + " a " + move.to + ". " + reason);
    paint();
    focus(move.from, true);
  }

  async function hint() {
    if (!game || game.finished || game.promotion || task || game.chess.turn() !== game.color || game.hints.size >= hintLimit) return;
    const position = game.chess.fen();
    if (game.hints.has(position)) {
      showHint(game.hints.get(position));
      return;
    }
    message("El ordenador está buscando una pista…");
    const move = await choose(40, { random: () => 0.99 });
    if (!move) return;
    game.hints.set(position, move);
    showHint(move);
  }

  async function save() {
    if (!pending || saving) return;
    saving = true;
    by("nueva").disabled = true;
    by("reintentar").hidden = true;
    text("guardado", "Guardando en tu perfil…");
    const before = stats.nivel;
    try {
      showProgress(await api("/api/cpu/resultados", pending));
      pending = null;
      if (stats.nivel > before) text("guardado", "¡Has subido al nivel " + stats.nivel + "!");
      else if (stats.nivel < before) text("guardado", "Ahora puedes practicar en el nivel " + stats.nivel + ".");
      else text("guardado", "Partida guardada en tu perfil.");
    } catch (error) {
      text("guardado", error.status === 401
        ? "Tu sesión ha caducado. Vuelve a entrar para seguir practicando."
        : "Aún no se ha guardado la partida. Puedes volver a intentarlo.");
      if (error.status !== 401) by("reintentar").hidden = false;
    } finally {
      saving = false;
      by("nueva").disabled = false;
    }
  }

  function end(result, explanation) {
    game.finished = true;
    cancelSearch();
    clearSelection();
    const { id, chess, level, color } = game;
    text("turno", { victoria: "¡Has ganado!", derrota: "Gana el ordenador", tablas: "Tablas" }[result]);
    message(explanation, result === "victoria" ? "ok" : "");
    paint();
    by("fin").hidden = false;
    by("reintentar").hidden = true;

    const moves = chess.history({ verbose: true });
    if (moves.length >= 2) {
      pending = {
        id, nivel: level, color, resultado: result,
        jugadas: moves.map((move) => move.from + move.to + (move.promotion || "")).join(" "),
      };
      save();
    } else {
      text("guardado", "Juega al menos dos movimientos para guardar una partida.");
    }
    by("turno").focus({ preventScroll: true });
  }

  function start(event) {
    event.preventDefault();
    const choice = by("nivel").value;
    const level = choice === "recomendado" ? stats.nivel : Number(choice);
    if (!Number.isInteger(level) || level < 1 || level > 50) return;
    const color = by("color").value === "b" ? "b" : "w";
    game = {
      id: crypto.randomUUID(), chess: new Chess(), level, color, hints: new Map(), finished: false,
      selected: "", legal: [], previous: null, hint: null, promotion: null,
    };
    pending = null;
    by("configuracion").hidden = true;
    by("partida").hidden = false;
    by("fin").hidden = true;
    text("detalle", "Nivel " + level + " de 50 · Juegas con " + (color === "w" ? "blancas" : "negras"));
    text("turno", color === "w" ? "Tu turno" : "Turno del ordenador");
    message(color === "w" ? "Elige una de tus piezas para empezar." : "El ordenador abre la partida con blancas.");
    createBoard();
    paint();
    focus(focusSquare, true);
    if (color === "b") scheduleComputer();
  }

  by("configuracion").addEventListener("submit", start);
  by("tablero").addEventListener("click", (event) => {
    const square = event.target.closest("[data-cpu-casilla]")?.dataset.cpuCasilla;
    if (square) select(square);
  });
  by("tablero").addEventListener("focusin", (event) => {
    if (event.target.dataset.cpuCasilla) focus(event.target.dataset.cpuCasilla);
  });
  by("tablero").addEventListener("keydown", (event) => {
    const index = boardOrder.indexOf(event.target.dataset.cpuCasilla);
    if (index < 0) return;
    if (event.key === "Escape" && game.selected && !game.promotion) {
      cancelSearch();
      clearSelection();
      message("Elige una de tus piezas.");
      paint();
      return;
    }
    const movement = keyboardMoves[event.key];
    if (!movement) return;
    event.preventDefault();
    const row = Math.floor(index / 8) + movement[0];
    const column = index % 8 + movement[1];
    if (row >= 0 && row < 8 && column >= 0 && column < 8) focus(boardOrder[row * 8 + column], true);
  });
  by("coronar").addEventListener("click", (event) => {
    const type = event.target.closest("[data-cpu-coronar]")?.dataset.cpuCoronar;
    const move = game.promotion?.find((option) => option.promotion === type);
    if (move) {
      play(move);
      if (!game.finished) focus(move.to, true);
    }
  });
  by("coronar").addEventListener("keydown", (event) => {
    if (event.key === "Escape") cancelPromotion();
  });
  by("cancelar-coronacion").addEventListener("click", cancelPromotion);
  by("pista").addEventListener("click", hint);
  by("rendirse").addEventListener("click", () => {
    if (game && !game.finished && window.confirm("¿Quieres terminar esta partida?")) end("derrota", "Has decidido rendirte.");
  });
  by("reintentar").addEventListener("click", save);
  by("nueva").addEventListener("click", () => {
    if (saving) return;
    if (pending && !window.confirm("La partida todavía no se ha guardado. ¿Quieres empezar otra?")) return;
    game = null;
    pending = null;
    by("partida").hidden = true;
    by("configuracion").hidden = false;
    by("nivel").value = "recomendado";
    by("nivel").focus();
  });
  by("recargar").addEventListener("click", () => location.reload());

  (async () => {
    try {
      if (!Chess || !motor) throw new Error("No se pudo cargar el tablero de ajedrez.");
      showProgress(await api("/api/cpu"));
      for (let level = 1; level <= 50; level++) by("nivel").add(new Option("Nivel " + level, String(level)));
      by("acceso").hidden = true;
      by("area").hidden = false;
      window.AulaPresencia?.iniciar();
      api("/api/perfil").then(({ equipados }) => {
        window.AulaApariencia?.aplicar(equipados);
        if (game) paint();
      }).catch(() => {});
    } catch (error) {
      const access = [401, 403, 409].includes(error.status);
      text("acceso-mensaje", access
        ? "Entra con tu código de alumno y elige un alias para guardar tu entrenamiento."
        : "El entrenamiento no está disponible en este momento.");
      by("entrar").hidden = !access;
      by("recargar").hidden = access;
    }
  })();
})();
