(function () {
  "use strict";

  const byId = (id) => document.getElementById(`problemas-${id}`);
  const board = byId("tablero");
  const list = byId("lista");
  const feedback = byId("mensaje");
  const promotion = byId("coronar");
  const Chess = window.AulaMotor?.Chess;
  const names = { p: "peón", n: "caballo", b: "alfil", r: "torre", q: "dama", k: "rey" };
  const directions = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
  const buttons = new Map();
  let problems = [];
  let state;

  async function request(path, body) {
    const response = await fetch(path, body ? {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    } : { credentials: "same-origin" });
    const result = await response.json();
    if (!response.ok) {
      const error = new Error(result.error || "No se pudo abrir la sección de problemas.");
      error.status = response.status;
      throw error;
    }
    return result;
  }

  function parse(fen) {
    const [rows, turn] = fen.split(" ");
    const pieces = new Map();
    for (const [index, cells] of rows.split("/").entries()) {
      let file = 0;
      for (const column of cells) {
        const empty = Number(column);
        if (empty) file += empty;
        else {
          const type = column.toLowerCase();
          pieces.set("abcdefgh"[file] + (8 - index), { type, color: column === type ? "b" : "w" });
          file += 1;
        }
      }
    }
    return { pieces, turn };
  }

  function labels(values, className) {
    const wrapper = document.createElement("div");
    wrapper.className = className;
    wrapper.setAttribute("aria-hidden", "true");
    for (const value of values) {
      const span = document.createElement("span");
      span.textContent = value;
      wrapper.append(span);
    }
    return wrapper;
  }

  function drawBoard() {
    const files = [..."abcdefgh"];
    const ranks = [8, 7, 6, 5, 4, 3, 2, 1];
    if (state.color === "b") { files.reverse(); ranks.reverse(); }
    const grid = document.createElement("div");
    grid.className = "board-grid";
    buttons.clear();
    for (const [row, rank] of ranks.entries()) {
      for (const [column, file] of files.entries()) {
        const square = file + rank;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "square";
        button.classList.toggle("dark", (row + column) % 2 === 1);
        button.dataset.casilla = square;
        grid.append(button);
        buttons.set(square, button);
      }
    }
    board.replaceChildren(grid, labels(ranks, "board-ranks"), labels(files, "board-files"));
    state.focus = files[0] + ranks[0];
    paint();
  }

  function paint() {
    const { pieces } = parse(state.fen);
    const boardLocked = Boolean(state.solved || state.busy || state.promote);
    const moves = Chess && state.selected && !boardLocked
      ? new Chess(state.fen).moves({ square: state.selected, verbose: true }) : [];
    state.legalDestinations = new Set(moves.map((move) => move.to));
    for (const [square, button] of buttons) {
      const piece = pieces.get(square);
      const selected = square === state.selected;
      const correct = square === state.target;
      const legal = state.legalDestinations.has(square);
      const description = [square];
      button.classList.toggle("origin", selected);
      button.classList.toggle("correct", correct);
      if (legal) button.dataset.destino = "movimiento";
      else delete button.dataset.destino;
      button.tabIndex = square === state.focus ? 0 : -1;
      button.setAttribute("aria-disabled", String(boardLocked));
      button.replaceChildren();
      if (piece) {
        const image = document.createElement("img");
        const { type, color } = piece;
        image.className = "problemas-pieza aula-pieza-imagen";
        image.alt = "";
        image.draggable = false;
        image.dataset.pieza = type;
        image.dataset.lado = color;
        image.src = window.AulaApariencia?.pieza?.(type, color) || `../assets/piezas/${color}${type}.png`;
        button.append(image);
        const feminine = ["r", "q"].includes(type);
        description.push(`${names[type]} ${color === "w" ? (feminine ? "blanca" : "blanco") : (feminine ? "negra" : "negro")}`);
      }
      if (selected) description.push("seleccionada");
      if (legal) description.push("destino legal");
      if (correct) description.push("destino correcto");
      button.setAttribute("aria-label", description.join(", "));
    }
  }

  function focusSquare(square) {
    buttons.get(state.focus).tabIndex = -1;
    state.focus = square;
    const button = buttons.get(square);
    button.tabIndex = 0;
    button.focus();
  }

  function announce(text, style = "") {
    feedback.textContent = text;
    feedback.className = style ? `feedback ${style}` : "feedback";
  }

  function progress() {
    const count = problems.filter((problem) => problem.resuelto).length;
    byId("avance").textContent = `${count} de ${problems.length} problemas resueltos`;
    for (const option of list.options) {
      const problem = problems.find(({ id }) => id === option.value);
      option.textContent = `${problem.resuelto ? "✓ " : ""}${problem.nivel} · ${problem.nombre}`;
    }
  }

  function changeHint(text) {
    byId("pista").textContent = text;
    byId("pista").hidden = true;
    byId("ver-pista").textContent = "Ver pista";
    byId("ver-pista").setAttribute("aria-expanded", "false");
  }

  function start(id, focus = false) {
    const problem = problems.find((item) => item.id === id);
    if (!problem) return;
    state = { problem, fen: problem.fen, color: parse(problem.fen).turn };
    list.value = id;
    byId("titulo").textContent = problem.nombre;
    byId("nivel").textContent = problem.nivel;
    byId("consigna").textContent = problem.consigna;
    byId("turno").textContent = state.color === "w" ? "Mueven las blancas" : "Mueven las negras";
    byId("siguiente").hidden = true;
    promotion.hidden = true;
    changeHint(problem.pista);
    announce(problem.resuelto ? "Ya resolviste este problema. Puedes volver a practicarlo." : "");
    drawBoard();
    if (focus) byId("titulo").focus();
  }

  function block(text, needsAlias = false) {
    byId("area").hidden = true;
    byId("acceso").hidden = false;
    byId("acceso-mensaje").textContent = text;
    const link = byId("entrar");
    link.href = needsAlias ? "../#perfil" : "../#inicio";
    link.textContent = needsAlias ? "Elegir mi alias" : "Volver al acceso";
    link.hidden = false;
  }

  async function submit(move) {
    const active = state;
    active.busy = true;
    list.disabled = true;
    byId("repetir").disabled = true;
    paint();
    announce("Comprobando tu jugada…");
    try {
      const input = active.first ? { ...move, primera: active.first } : move;
      const result = await request(`/api/problemas/${active.problem.id}/resolver`, input);
      if (state !== active) return;
      if (result.continuar) {
        active.first = move;
        active.fen = result.fen;
        active.selected = null;
        byId("consigna").textContent = result.titulo;
        changeHint(result.pista);
        announce(result.mensaje, "ok");
      } else if (result.correcto) {
        active.problem.resuelto = true;
        active.solved = true;
        active.target = move.destino;
        active.fen = result.fen;
        active.selected = null;
        byId("turno").textContent = "Problema resuelto";
        progress();
        const coins = result.monedas > 0 ? ` Has ganado ${result.monedas} Monedas de Jaque.` : "";
        announce(`¡Bien hecho! ${result.mensaje}${coins}`, "ok");
        const next = byId("siguiente");
        next.hidden = !problems.some((entry) => !entry.resuelto);
        if (next.hidden) byId("repetir").focus();
        else next.focus();
      } else {
        announce(result.mensaje, "retry");
      }
    } catch (error) {
      if (state !== active) return;
      if (error.status === 401 || error.status === 403) block("Vuelve a entrar con tu código para guardar tus respuestas.");
      else announce(error.message || "Comprueba la conexión y vuelve a intentarlo.", "retry");
    } finally {
      if (state === active) {
        active.busy = false;
        list.disabled = false;
        byId("repetir").disabled = false;
        paint();
      }
    }
  }

  function choose(square) {
    if (state.busy || state.solved || state.promote) return;
    state.focus = square;
    const { pieces, turn } = parse(state.fen);
    if (pieces.get(square)?.color === turn) {
      state.selected = state.selected === square ? null : square;
      announce(state.selected ? `Pieza seleccionada en ${square}. Elige su destino.` : "Elige una pieza.");
      paint();
      return;
    }
    if (!state.selected) {
      announce("Elige primero una de tus piezas.", "retry");
      paint();
      return;
    }
    if (Chess && !state.legalDestinations.has(square)) {
      announce("Esa jugada no está permitida en esta posición.", "retry");
      paint();
      return;
    }
    const move = { origen: state.selected, destino: square };
    if (pieces.get(move.origen)?.type === "p" && square[1] === (turn === "w" ? "8" : "1")) {
      state.promote = move;
      promotion.hidden = false;
      promotion.querySelector("[data-coronar]").focus();
      paint();
    } else submit(move);
  }

  function closePromotion() {
    state.promote = null;
    promotion.hidden = true;
    paint();
    focusSquare(state.focus);
  }

  board.addEventListener("click", (event) => {
    const cell = event.target.closest("[data-casilla]");
    if (cell) choose(cell.dataset.casilla);
  });
  board.addEventListener("keydown", (event) => {
    const cell = event.target.closest("[data-casilla]");
    const direction = directions[event.key];
    if (!cell || !direction) return;
    event.preventDefault();
    const squares = [...buttons.keys()];
    const index = squares.indexOf(cell.dataset.casilla);
    const row = Math.floor(index / 8) + direction[0];
    const column = index % 8 + direction[1];
    if (row >= 0 && row < 8 && column >= 0 && column < 8) focusSquare(squares[row * 8 + column]);
  });
  promotion.addEventListener("click", (event) => {
    const choice = event.target.closest("[data-coronar]");
    if (!choice || !state.promote) return;
    const move = { ...state.promote, promocion: choice.dataset.coronar };
    closePromotion();
    submit(move);
  });
  promotion.addEventListener("keydown", (event) => { if (event.key === "Escape") closePromotion(); });
  byId("cancelar").addEventListener("click", closePromotion);
  byId("ver-pista").addEventListener("click", (event) => {
    const hint = byId("pista");
    hint.hidden = !hint.hidden;
    event.currentTarget.textContent = hint.hidden ? "Ver pista" : "Ocultar pista";
    event.currentTarget.setAttribute("aria-expanded", String(!hint.hidden));
  });
  byId("repetir").addEventListener("click", () => start(state.problem.id, true));
  byId("siguiente").addEventListener("click", () => {
    const next = problems.find((problem) => !problem.resuelto);
    if (next) start(next.id, true);
  });
  list.addEventListener("change", () => start(list.value, true));

  (async () => {
    try {
      const [{ problemas }, { equipados }] = await Promise.all([request("/api/problemas"), request("/api/perfil")]);
      problems = problemas;
      window.AulaPresencia?.iniciar();
      window.AulaApariencia?.aplicar?.(equipados);
      for (const { id } of problems) list.add(new Option("", id));
      progress();
      byId("acceso").hidden = true;
      byId("area").hidden = false;
      start((problems.find(({ resuelto }) => !resuelto) || problems[0]).id);
    } catch (error) {
      if (error.status === 409) block(error.message, true);
      else block(error.status === 401 || error.status === 403 ? "Entra con tu código de alumno para resolver problemas." : "Los problemas no están disponibles en este momento.");
    }
  })();
})();
