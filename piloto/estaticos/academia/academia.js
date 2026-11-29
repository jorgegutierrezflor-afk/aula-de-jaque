(async function () {
  "use strict";

  const academy = window.AulaAcademia;
  const byId = (name) => document.getElementById(`academia-${name}`);
  const overview = byId("portada");
  const lessonView = byId("leccion");
  if (!academy || !overview || !lessonView) return;
  const guide = byId("guia");
  const piecePath = document.getElementById("aprende").dataset.piezas || "assets/piezas/";

  const practice = byId("practica");
  const result = byId("resultado");
  const nextButton = byId("siguiente");
  const starterIds = ["tablero", "coordenadas", "piezas"];
  const ids = Object.keys(academy.lessons);
  const units = [
    { title: "Movimientos de las piezas", color: "blue", lessons: ["peon", "torre", "alfil", "caballo", "dama", "rey"] },
    { title: "Reglas de juego", color: "orange", lessons: ["capturas", "jaque", "mate", "movimientos-especiales"] },
    { title: "Estrategia y partida", color: "green", lessons: ["estrategias", "primeras-partidas"] },
  ];
  const symbols = {
    peon: "♟", torre: "♜", alfil: "♝", caballo: "♞", dama: "♛", rey: "♚",
    capturas: "×", jaque: "♔", mate: "♚", "movimientos-especiales": "↔", estrategias: "✦", "primeras-partidas": "⚑",
  };
  const pieceImages = {
    "♙": "wp", "♖": "wr", "♗": "wb", "♘": "wn", "♕": "wq", "♔": "wk",
    "♟": "bp", "♜": "br", "♝": "bb", "♞": "bn", "♛": "bq", "♚": "bk",
  };
  const pieceMovement = {
    peon: "Avanza de frente y captura en diagonal.",
    torre: "Va en línea recta por una fila o columna.",
    alfil: "Va en diagonal por casillas del mismo color.",
    caballo: "Salta en forma de L.",
    dama: "Va en línea recta o en diagonal.",
    rey: "Da un paso a una casilla segura en cualquier dirección.",
  };
  const arrows = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
  const progress = { completed: new Set(), resumes: new Map() };
  let lesson;
  let step = 0;
  let passed = false;

  async function academyRequest(path = "", body) {
    const options = { cache: "no-store", credentials: "same-origin" };
    if (body) {
      options.method = "POST";
      options.headers = { "Content-Type": "application/json" };
      options.body = JSON.stringify(body);
    }
    const response = await fetch(`/api/academia${path}`, options);
    if ([401, 403, 409].includes(response.status)) {
      location.replace("../#perfil");
      return null;
    }
    if (!response.ok) throw new Error("No se pudo conectar con la Academia.");
    return response.json();
  }

  function addText(parent, tag, className, text) {
    const item = document.createElement(tag);
    item.className = className;
    item.textContent = text;
    parent.append(item);
    return item;
  }

  function addPiece(parent, symbol, className) {
    const [side, kind] = pieceImages[symbol];
    const piece = document.createElement("img");
    piece.className = `${className} aula-pieza-imagen`;
    piece.dataset.lado = side;
    piece.dataset.pieza = kind;
    piece.alt = "";
    piece.width = 96;
    piece.height = 96;
    piece.draggable = false;
    piece.addEventListener("error", () => {
      const fallback = document.createElement("span");
      fallback.className = `${className} chess academia-pieza-reserva`;
      fallback.setAttribute("aria-hidden", "true");
      fallback.textContent = symbol;
      piece.replaceWith(fallback);
    }, { once: true });
    piece.src = `${piecePath}${side}${kind}.png`;
    parent.append(piece);
  }

  function makeLessonCard(id, color) {
    const entry = academy.lessons[id];
    const card = document.createElement("a");
    card.className = `module-card module-${color} academia-tarjeta`;
    card.href = `#aprende?leccion=${id}`;
    card.dataset.leccion = id;
    const icon = addText(card, "span", "module-icon", "");
    icon.setAttribute("aria-hidden", "true");
    if (pieceImages[symbols[id]]) addPiece(icon, symbols[id], "academia-icono-pieza");
    else icon.textContent = symbols[id];
    addText(card, "span", "module-status", "Por hacer").setAttribute("data-estado-leccion", "");
    addText(card, "span", "module-name", `${ids.indexOf(id) + 1}. ${entry.title}`);
    addText(card, "span", "module-description", entry.summary);
    const action = addText(card, "span", "module-action", "Abrir lección ");
    addText(action, "span", "", "→").setAttribute("aria-hidden", "true");
    return card;
  }

  function renderUnits() {
    const target = byId("unidades-nuevas");
    if (!target) return;
    for (const [index, { title, color, lessons }] of units.entries()) {
      const available = lessons.filter((id) => Object.hasOwn(academy.lessons, id));
      if (!available.length) continue;
      const section = document.createElement("section");
      section.className = "academia-bloque";
      const heading = addText(section, "h2", "", title);
      heading.id = `academia-unidad-${index + 2}`;
      section.setAttribute("aria-labelledby", heading.id);
      const grid = document.createElement("div");
      grid.className = "academia-grid";
      for (const id of available) grid.append(makeLessonCard(id, color));
      section.append(grid);
      target.append(section);
    }
  }

  function storeProgress(saved) {
    if (!Array.isArray(saved?.completed) || !saved.resumes || typeof saved.resumes !== "object") {
      throw new Error("No se pudo leer el avance.");
    }
    for (const id of ids) {
      if (saved.completed.includes(id)) {
        progress.completed.add(id);
        progress.resumes.delete(id);
      }
      const index = saved.resumes?.[id];
      if (!progress.completed.has(id) && Number.isInteger(index) &&
          index > 0 && index < academy.lessons[id].activities.length) {
        progress.resumes.set(id, Math.max(index, progress.resumes.get(id) ?? 0));
      }
    }
  }

  function refreshProgress() {
    const count = progress.completed.size;
    const meter = byId("progreso");
    meter.max = ids.length;
    meter.value = count;
    byId("progreso-texto").textContent = `${count} de ${ids.length} lecciones completadas`;
    const award = byId("insignia");
    if (award) award.hidden = !starterIds.every((id) => progress.completed.has(id));
    const routeAward = byId("insignia-itinerario");
    if (routeAward) routeAward.hidden = count < ids.length || ids.length <= starterIds.length;
    for (const card of overview.querySelectorAll("[data-leccion]")) {
      const status = card.querySelector("[data-estado-leccion]");
      const id = card.dataset.leccion;
      if (!status) continue;
      const tag = progress.completed.has(id) ? "completada" : progress.resumes.has(id) ? "en-curso" : "disponible";
      const label = { completada: "Completada", "en-curso": "En curso", disponible: "Por hacer" };
      status.textContent = label[tag];
      status.dataset.estado = tag;
    }
  }

  function showMessage(region, message, tone = "") {
    region.textContent = message;
    region.classList.remove("ok", "retry");
    if (tone) region.classList.add(tone);
  }

  function addLabels(board, labels, className) {
    const group = document.createElement("div");
    group.className = className;
    group.setAttribute("aria-hidden", "true");
    for (const label of labels) {
      const item = document.createElement("span");
      item.textContent = label;
      group.append(item);
    }
    board.append(group);
  }

  function makeBoard(host, settings, interactive = true) {
    const frame = document.createElement("div");
    frame.className = "board-frame academia-tablero";
    frame.setAttribute("role", "group");
    frame.setAttribute("aria-label", "Tablero de ajedrez");
    const grid = document.createElement("div");
    grid.className = "board-grid";
    const files = [...academy.files];
    const buttons = [];
    const occupied = [];
    const marked = [];

    for (const [row, rank] of academy.ranks.entries()) {
      for (const [column, file] of files.entries()) {
        const value = file + rank;
        const dark = (row + column) % 2 === 1;
        const highlighted = settings.highlight?.includes(value);
        const piece = settings.pieces?.[value];
        const parts = [value, `casilla ${dark ? "oscura" : "clara"}`];
        const square = document.createElement(interactive ? "button" : "div");
        square.className = "square";
        square.classList.toggle("dark", dark);
        square.classList.toggle("academia-pista-casilla", Boolean(highlighted));
        if (highlighted) {
          parts.push("marcada");
          marked.push(value);
        }
        if (piece) {
          parts.push(piece.description);
          occupied.push(`${value}, ${piece.description}`);
          square.classList.add("academia-casilla-con-pieza");
          addPiece(square, piece.symbol, "academia-pieza-tablero");
        }
        if (interactive) {
          const label = parts.join(", ");
          square.type = "button";
          square.dataset.academiaCasilla = value;
          square.tabIndex = buttons.length ? -1 : 0;
          square.setAttribute("aria-label", label);
          buttons.push({ node: square, value, label });
        } else {
          square.classList.add("academia-casilla-estatica");
        }
        grid.append(square);
      }
    }

    function setFocus(target) {
      for (const { node } of buttons) node.tabIndex = node === target ? 0 : -1;
    }

    grid.addEventListener("focusin", (event) => {
      if (event.target.matches("[data-academia-casilla]")) setFocus(event.target);
    });
    grid.addEventListener("keydown", (event) => {
      const direction = arrows[event.key];
      const index = buttons.findIndex(({ node }) => node === event.target);
      if (!direction || index < 0) return;
      event.preventDefault();
      const row = Math.floor(index / files.length) + direction[0];
      const column = index % files.length + direction[1];
      if (row >= 0 && row < academy.ranks.length && column >= 0 && column < files.length) {
        buttons[row * files.length + column].node.focus();
      }
    });
    frame.append(grid);
    if (settings.labels) {
      addLabels(frame, academy.ranks, "board-ranks");
      addLabels(frame, files, "board-files");
    } else {
      frame.classList.add("academia-tablero-sin-ejes");
    }
    if (!interactive) {
      frame.classList.add("academia-tablero-estatico");
      grid.setAttribute("aria-hidden", "true");
      const description = occupied.length ? occupied.map((entry) => `${entry}.`) : ["Tablero vacío."];
      if (marked.length) description.push(`Casillas marcadas ${marked.join(", ")}.`);
      addText(frame, "p", "sr-only", description.join(" "));
    }
    host.append(frame);
    return buttons;
  }

  function makeChoices(host, activity) {
    if (activity.board) makeBoard(host, activity.board, false);
    if (activity.symbol) {
      const illustration = addText(host, "span", "academia-pieza", "");
      illustration.setAttribute("aria-hidden", "true");
      addPiece(illustration, activity.symbol, "academia-pieza-ilustracion");
    }
    if (activity.description) addText(host, "p", "academia-pieza-clave", activity.description);
    const choices = document.createElement("div");
    choices.className = "academia-opciones";

    const buttons = activity.options.map(({ id, label }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button secondary academia-opcion";
      button.dataset.academiaOpcion = id;
      button.textContent = label;
      choices.append(button);
      return { node: button, value: id, label };
    });
    host.append(choices);
    return buttons;
  }

  function markAnswer(entry, state, board) {
    const { node, label } = entry;
    node.classList.toggle("correct", state === "correct");
    node.classList.toggle("incorrect", state === "incorrect");
    node.querySelector(".academia-marca")?.remove();
    if (!state) {
      node.setAttribute("aria-label", label);
      return;
    }
    const mark = document.createElement("span");
    mark.className = board ? "board-mark academia-marca" : "academia-marca";
    mark.textContent = state === "correct" ? "✓" : "×";
    mark.setAttribute("aria-hidden", "true");
    node.append(mark);
    const note = state === "correct" ? "correcta" : "vuelve a intentarlo";
    node.setAttribute("aria-label", `${label}, ${note}`);
  }

  function renderActivity(activity, host, message, onSuccess, verify) {
    host.replaceChildren();
    showMessage(message, "");
    const board = activity.kind === "board";
    const entries = board ? makeBoard(host, activity.board) : makeChoices(host, activity);
    let solved = false;
    let pending = false;

    for (const entry of entries) {
      entry.node.addEventListener("click", async () => {
        if (solved || pending) return;
        if (!academy.isCorrect(activity, entry.value)) {
          markAnswer(entry, "incorrect", board);
          showMessage(message, activity.retry, "retry");
          return;
        }

        if (verify) {
          pending = true;
          showMessage(message, "Comprobando tu respuesta…");
          try {
            const checked = await verify(entry.value);
            if (!host.contains(entry.node) || lessonView.hidden || checked === null) return;
            if (checked.desactualizado) {
              renderLesson(lesson.id, true);
              showMessage(byId("estado"), "Hemos recuperado tu avance más reciente.");
              return;
            }
            if (!checked.correcta) {
              markAnswer(entry, "incorrect", board);
              showMessage(message, activity.retry, "retry");
              return;
            }
          } catch {
            if (host.contains(entry.node) && !lessonView.hidden) {
              showMessage(message, "No se pudo guardar. Comprueba la conexión y vuelve a tocar tu respuesta.", "retry");
            }
            return;
          } finally {
            pending = false;
          }
        }

        solved = true;
        for (const option of entries) {
          markAnswer(option, option === entry ? "correct" : "", board);
          option.node.setAttribute("aria-disabled", "true");
        }
        showMessage(message, activity.success, "ok");
        onSuccess?.();
      });
    }
  }

  function renderQuestion(focus = false) {
    const leccionId = lesson.id;
    const paso = step;
    const total = lesson.activities.length;
    const activity = lesson.activities[step];
    passed = false;
    practice.hidden = false;
    result.hidden = true;
    nextButton.hidden = true;
    byId("ronda").textContent = `Actividad ${step + 1} de ${total}`;
    const question = byId("pregunta");
    question.textContent = activity.prompt;
    question.tabIndex = -1;
    const verify = progress.completed.has(leccionId) ? null : async (respuesta) => {
      const checked = await academyRequest("/respuestas", { leccionId, paso, respuesta });
      if (checked) {
        storeProgress(checked.progreso);
        refreshProgress();
      }
      return checked;
    };
    renderActivity(activity, byId("respuestas"), byId("mensaje"), () => {
      passed = true;
      nextButton.textContent = step + 1 === total ? "Ver resultado" : "Siguiente actividad";
      nextButton.hidden = false;
      nextButton.focus();
    }, verify);
    if (focus) question.focus();
  }

  function renderResult(focus = false) {
    practice.hidden = true;
    result.hidden = false;
    let summary = "Has completado esta lección. Puedes practicar de nuevo o elegir otra lección.";
    if (progress.completed.size === ids.length && ids.length > starterIds.length) {
      summary = `Has completado las ${ids.length} lecciones y conseguido la insignia Itinerario completado. Puedes volver a practicar cuando quieras.`;
    } else if (starterIds.includes(lesson.id) && starterIds.every((id) => progress.completed.has(id))) {
      summary = "Has completado las tres primeras lecciones y conseguido la insignia Primeros pasos. Sigue descubriendo el ajedrez.";
    }
    byId("resultado-texto").textContent = summary;
    const link = byId("proxima");
    const id = ids[ids.indexOf(lesson.id) + 1];
    link.href = id ? `#aprende?leccion=${id}` : "#aprende";
    link.textContent = id ? "Siguiente lección" : "Volver a la academia";
    if (focus) byId("resultado-titulo").focus();
  }

  function renderLesson(id, focus) {
    lesson = academy.lessons[id];
    overview.hidden = true;
    lessonView.hidden = false;
    byId("titulo").textContent = lesson.title;
    byId("intro").textContent = lesson.summary;
    const reading = byId("explicacion");
    reading.replaceChildren();
    addText(reading, "h2", "", pieceMovement[id] ? "Cómo se mueve" : "Antes de practicar");
    const steps = document.createElement("ol");
    for (const text of lesson.explanation) addText(steps, "li", "", text);
    reading.append(steps);
    if (id === "piezas") {
      const glossary = document.createElement("ul");
      glossary.className = "academia-glosario";
      for (const { id: pieceId, symbol, label } of academy.pieces) {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = `#aprende?leccion=${pieceId}`;
        addPiece(link, symbol, "academia-icono-pieza");
        link.append(document.createTextNode(label));
        item.append(link);
        glossary.append(item);
      }
      reading.append(glossary);
    }
    byId("ejemplo-consigna").textContent = lesson.example.prompt;
    renderActivity(lesson.example, byId("ejemplo-cuerpo"), byId("ejemplo-mensaje"));
    step = progress.resumes.get(id) ?? 0;
    if (progress.completed.has(id) && !progress.resumes.has(id)) renderResult();
    else renderQuestion();
    if (focus) byId("titulo").focus();
  }

  function renderGuide() {
    const board = byId("guia-tablero");
    if (board.hasChildNodes()) return;
    makeBoard(board, academy.tableroInicial, false);
    const list = byId("guia-piezas");
    for (const { id, symbol, label } of academy.pieces) {
      const item = document.createElement("li");
      addPiece(item, symbol, "academia-icono-pieza");
      const movement = document.createElement("div");
      const link = addText(movement, "a", "", label);
      link.href = `#aprende?leccion=${id}`;
      addText(movement, "p", "", pieceMovement[id]);
      item.append(movement);
      list.append(item);
    }
  }

  function navigate(focus = false) {
    const [route, search] = location.hash.slice(1).split("?", 2);
    if (route && route !== "aprende") return;
    showMessage(byId("estado"), "");
    const query = new URLSearchParams(search);
    const showGuide = Boolean(guide && query.has("guia"));
    if (guide) guide.hidden = !showGuide;
    if (showGuide) {
      lesson = null;
      overview.hidden = true;
      lessonView.hidden = true;
      renderGuide();
      if (focus) guide.querySelector("h1").focus();
      return;
    }
    const selected = query.get("leccion");
    if (ids.includes(selected)) {
      renderLesson(selected, focus);
      return;
    }
    lesson = null;
    overview.hidden = false;
    lessonView.hidden = true;
    if (focus) overview.querySelector("h1")?.focus();
  }

  nextButton.addEventListener("click", () => {
    if (!lesson || !passed) return;
    if (step + 1 === lesson.activities.length) renderResult(true);
    else {
      step += 1;
      renderQuestion(true);
    }
  });
  byId("repetir").addEventListener("click", () => {
    if (!lesson) return;
    step = 0;
    renderQuestion(true);
  });

  const retryLoad = byId("recargar");
  retryLoad.addEventListener("click", () => location.reload());
  showMessage(byId("estado"), "Cargando tu avance…");
  try {
    const saved = await academyRequest();
    if (!saved) return;
    window.AulaPresencia?.iniciar();
    storeProgress(saved);
    renderUnits();
    refreshProgress();
    byId("estado").textContent = "";
    document.getElementById("aprende").hidden = false;
    window.addEventListener("hashchange", () => navigate(true));
    navigate();
    if (window.AulaApariencia) {
      fetch("/api/perfil", { cache: "no-store", credentials: "same-origin" })
        .then((response) => response.ok ? response.json() : null)
        .then((data) => window.AulaApariencia.aplicar(data?.equipados))
        .catch(() => {});
    }
  } catch {
    showMessage(byId("estado"), "No se pudo cargar la Academia. Comprueba la conexión y vuelve a intentarlo.", "retry");
    retryLoad.hidden = false;
  }
})();
