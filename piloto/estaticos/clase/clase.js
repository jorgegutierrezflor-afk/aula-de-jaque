(function () {
  "use strict";

  const Chess = window.AulaMotor.Chess;
  const by = (name) => document.getElementById("clase-" + name);
  const piezas = { p: "peón", n: "caballo", b: "alfil", r: "torre", q: "dama", k: "rey" };
  const colores = { w: "Blancas", b: "Negras" };
  const mensajes = {
    hola: "¡Hola!", suerte: "¡Suerte!", bien: "¡Buena jugada!", gracias: "¡Gracias!",
    revancha: "¿Otra partida?", saludo: "👋", sonrisa: "😊", aplauso: "👏", ajedrez: "♟️",
  };
  const tabs = ["retos", "torneos", "clasificacion"];
  const fixtureStates = {
    espera: "Por jugar", jugando: "En juego", terminada: "Terminada", rechazada: "Cancelada",
  };
  const tournamentStates = { abierto: "Inscripciones abiertas", "en-curso": "En juego", finalizado: "Terminado" };
  const tablero = by("tablero");
  const promocion = by("promocion");
  const pool = new Map();
  let me;
  let idPartida = "";
  let snapshot = null;
  let received = 0;
  let boardKey = "";
  let selected = "";
  let options = [];
  let engine = null;
  let loading = false;
  let working = false;
  let errors = 0;
  let cycle = 0;
  let pollTimer;

  function node(tag, text = "", className = "") {
    const item = document.createElement(tag);
    item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function button(text, action, kind = "secondary") {
    const item = node("button", text, "button " + kind);
    item.type = "button";
    item.addEventListener("click", action);
    return item;
  }

  function status(text = "", retry = false) {
    by("estado").textContent = text;
    by("estado").classList.toggle("retry", retry);
  }

  async function api(method, path, payload) {
    const headers = { Accept: "application/json" };
    const params = { method, credentials: "same-origin", cache: "no-store", headers, signal: AbortSignal.timeout(9_000) };
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      params.body = JSON.stringify(payload);
    }
    const response = await fetch(path, params);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(data.error || "Ahora mismo no podemos conectar. Vuelve a intentarlo.");
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function login() {
    window.AulaPresencia.detener();
    location.replace("../?ir=" + (location.hash === "#torneos" ? "torneos" : "clase") + "#perfil");
  }

  function linkMatch(text, id) {
    const a = node("a", text, "button secondary");
    a.href = "#partida=" + encodeURIComponent(id);
    return a;
  }

  function stable(container, data, build) {
    const key = JSON.stringify(data);
    if (pool.get(container) === key) return;
    pool.set(container, key);
    const open = new Set([...container.querySelectorAll("details[open]")].map((item) => item.dataset.expansion));
    container.replaceChildren(...build());
    for (const item of container.querySelectorAll("details")) item.open = open.has(item.dataset.expansion);
  }

  function renderPeers(peers) {
    const target = by("companeros");
    stable(target, peers, () => peers.length ? peers.map(({ id, alias }) => {
      const row = node("li");
      row.append(node("strong", alias), button("Retar", () => {
        mutate(async () => {
          const { partida } = await api("POST", "/api/partidas", { rivalId: id, minutos: Number(by("reto-tiempo").value) });
          location.hash = "partida=" + encodeURIComponent(partida.id);
        });
      }));
      row.lastChild.setAttribute("aria-label", "Retar a " + alias);
      return row;
    }) : [node("li", "Cuando entre alguien de tu clase, aparecerá aquí.")]);
  }

  function renderRequests(matches) {
    stable(by("retos-lista"), matches, () => matches.length ? matches.map((game) => {
      const row = node("li");
      const head = node("div");
      const label = game.deboAceptar ? "Tienes una invitación" : fixtureStates[game.estado];
      head.append(node("strong", game.rival || "Compañero"), node("span", label + " · " + game.minutos + " min por jugador"));
      row.append(head, linkMatch(game.deboAceptar ? "Ver invitación" : "Abrir partida", game.id));
      return row;
    }) : [node("li", "Tus invitaciones y partidas aparecerán aquí.")]);
  }

  function table(headers, data, label) {
    const result = node("table", "", "clase-tabla");
    result.setAttribute("aria-label", label);
    const header = result.createTHead().insertRow();
    for (const name of headers) {
      const cell = node("th", name);
      cell.scope = "col";
      header.append(cell);
    }
    const body = result.createTBody();
    for (const values of data) {
      const row = body.insertRow();
      for (const value of values) row.insertCell().textContent = String(value ?? "—");
    }
    return result;
  }

  function renderRanking(list) {
    stable(by("ranking-tabla"), list, () => list.length ? [table(
      ["Puesto", "Alias", "Puntos", "Partidas", "Victorias", "Problemas", "Nivel"],
      list.map((player, index) => [index + 1, player.alias, player.puntos, player.partidas, player.victorias, player.puzzles, player.nivel]),
      "Clasificación de la clase",
    )] : [node("p", "La clasificación se irá completando a medida que juguéis.")]);
  }

  function torneoAccion(torneo, accion) {
    return mutate(async () => {
      await api("POST", "/api/torneos/" + encodeURIComponent(torneo.id) + "/" + accion, {});
    });
  }

  function fixtureList(tournament) {
    const fixtures = tournament.partidas || [];
    const wrapper = node("ol", "", "clase-lista");
    if (fixtures.length === 0) wrapper.append(node("li", "Los emparejamientos aparecerán al iniciar el torneo."));
    for (const game of fixtures) {
      const row = node("li");
      const fixture = node("div");
      fixture.append(
        node("strong", (game.blancas?.alias || "Blancas") + " – " + (game.negras?.alias || "Negras")),
        node("span", "Ronda " + game.ronda + " · " + (fixtureStates[game.estado] || game.estado)),
      );
      row.append(fixture);
      if ([game.blancas?.id, game.negras?.id].includes(me.id)) row.append(linkMatch("Abrir partida", game.id));
      wrapper.append(row);
    }
    return wrapper;
  }

  function renderTournaments(list) {
    stable(by("torneos-lista"), list, () => list.length ? list.map((tournament) => {
      const card = node("section", "", "clase-torneo");
      card.append(node("h3", tournament.nombre));
      const participants = tournament.participantes || [];
      card.append(node("p", [tournamentStates[tournament.estado], tournament.minutos + " min por jugador", participants.length + "/8 jugadores"].filter(Boolean).join(" · ")));
      if (participants.length) card.append(node("p", participants.map(({ alias }) => alias).join(" · ")));
      if (tournament.estado === "abierto") {
        const actions = node("div", "", "clase-acciones");
        if (!tournament.inscrito && participants.length < 8) actions.append(button("Unirme", () => torneoAccion(tournament, "unirse"), "primary"));
        if (tournament.inscrito && !tournament.creador) actions.append(button("Salir", () => torneoAccion(tournament, "salir")));
        if (tournament.creador && participants.length > 1) actions.append(button("Iniciar torneo", () => torneoAccion(tournament, "iniciar"), "primary"));
        if (actions.childElementCount) card.append(actions);
      } else {
        const fixtures = node("details");
        fixtures.dataset.expansion = tournament.id;
        fixtures.append(node("summary", "Emparejamientos y resultados"), fixtureList(tournament));
        card.append(fixtures);
        if (tournament.clasificacion?.length) {
          const wrapper = node("div", "", "clase-tabla-envoltorio");
          wrapper.append(table(["Alias", "Puntos", "Partidas"], tournament.clasificacion.map((entry) => [entry.alias, entry.puntos, entry.partidas]), "Clasificación del torneo"));
          card.append(wrapper);
        }
      }
      return card;
    }) : [node("p", "Todavía no hay torneos. Puedes crear el primero.")]);
  }

  function piezaImagen(tipo, color) {
    const image = node("img", "", "pieza-tablero aula-pieza-imagen");
    image.src = "../assets/piezas/" + color + tipo + ".png";
    image.alt = "";
    image.setAttribute("aria-hidden", "true");
    image.dataset.pieza = tipo;
    image.dataset.lado = color;
    image.draggable = false;
    return image;
  }

  function drawBoard() {
    if (!snapshot || !engine) return;
    const squares = new Map(engine.board().flat().filter(Boolean).map((piece) => [piece.square, piece]));
    const legal = new Map(options.map((move) => [move.to, move]));
    const mine = snapshot.estado === "jugando" && snapshot.turno === snapshot.color;
    const files = snapshot.color === "b" ? "hgfedcba" : "abcdefgh";
    const ranks = snapshot.color === "b" ? "12345678" : "87654321";
    const focused = tablero.contains(document.activeElement) ? document.activeElement.dataset.square : "";
    const items = [];
    for (const [row, rank] of Array.from(ranks).entries()) {
      for (const [col, file] of Array.from(files).entries()) {
        const square = file + rank;
        const piece = squares.get(square);
        const move = legal.get(square);
        const names = [square, piece ? piezas[piece.type] + " de " + colores[piece.color].toLowerCase() : "vacía"];
        if (move) names.push(move.captured ? "captura posible" : "movimiento posible");
        const tile = node("button", "", "clase-casilla");
        tile.type = "button";
        tile.disabled = !mine;
        tile.dataset.square = square;
        tile.classList.toggle("oscura", (row + col) % 2 === 1);
        tile.classList.toggle("elegida", square === selected);
        tile.setAttribute("aria-label", names.join(", "));
        tile.setAttribute("aria-pressed", String(square === selected));
        if (piece) tile.append(piezaImagen(piece.type, piece.color));
        if (move) {
          const dot = node("span", "", "marca-destino" + (move.captured ? " captura" : ""));
          dot.setAttribute("aria-hidden", "true");
          tile.append(dot);
        }
        if (col === 0 || row === 7) {
          const coord = node("span", col === 0 && row === 7 ? square : col === 0 ? rank : file, "clase-coordenada");
          coord.setAttribute("aria-hidden", "true");
          tile.append(coord);
        }
        items.push(tile);
      }
    }
    tablero.replaceChildren(...items);
    if (focused) tablero.querySelector('[data-square="' + focused + '"]')?.focus({ preventScroll: true });
  }

  function sendMove(move) {
    const id = idPartida;
    const revision = snapshot.revision;
    if (promocion.open) promocion.close();
    return mutate(async () => {
      const { partida } = await api("POST", "/api/partidas/" + id + "/jugadas", {
        origen: move.from, destino: move.to, promocion: move.promotion, revision,
      });
      if (idPartida === id) renderMatch(partida);
    });
  }

  tablero.addEventListener("click", (event) => {
    const square = event.target.closest("[data-square]")?.dataset.square;
    if (!square || working || snapshot?.estado !== "jugando" || snapshot.turno !== snapshot.color) return;
    const moves = options.filter((move) => move.to === square);
    if (moves.length > 1 && moves.every((move) => move.promotion)) {
      by("promocion-piezas").replaceChildren(...moves.map((move) => {
        const choice = button(piezas[move.promotion], () => sendMove(move));
        choice.prepend(piezaImagen(move.promotion, snapshot.color));
        return choice;
      }));
      promocion.showModal();
      return;
    }
    if (moves.length) {
      sendMove(moves[0]);
      return;
    }
    selected = selected !== square && engine.get(square)?.color === snapshot.color ? square : "";
    options = selected ? engine.moves({ square: selected, verbose: true }) : [];
    drawBoard();
  });
  tablero.addEventListener("keydown", (event) => {
    const { key, target } = event;
    if (!target.dataset.square || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key)) return;
    event.preventDefault();
    const index = [...tablero.children].indexOf(target);
    const row = Math.floor(index / 8);
    const column = index % 8;
    const moveRow = key === "ArrowUp" ? Math.max(0, row - 1) : key === "ArrowDown" ? Math.min(7, row + 1) : row;
    const moveColumn = key === "ArrowLeft" ? Math.max(0, column - 1) : key === "ArrowRight" ? Math.min(7, column + 1) : column;
    tablero.children[moveRow * 8 + moveColumn]?.focus();
  });
  by("promocion-cancelar").addEventListener("click", () => promocion.close());

  function renderChat(game) {
    const currentMessages = game.chat || [];
    const timeline = by("mensajes");
    stable(timeline, currentMessages, () => currentMessages.length ? currentMessages.map(({ alias, clave }) => {
      const row = node("li");
      row.append(node("strong", (alias || "Compañero") + " "), document.createTextNode(mensajes[clave] || ""));
      return row;
    }) : [node("li", "Saluda antes de empezar.")]);
    timeline.scrollTop = timeline.scrollHeight;
    for (const control of by("chat-opciones").querySelectorAll("button")) control.disabled = game.estado !== "jugando";
  }

  function renderClock() {
    if (!snapshot?.reloj) return;
    const other = snapshot.color === "w" ? "b" : "w";
    for (const [side, place] of [[snapshot.color, "yo"], [other, "rival"]]) {
      const elapsed = snapshot.estado === "jugando" && snapshot.turno === side ? performance.now() - received : 0;
      const seconds = Math.max(0, Math.ceil((snapshot.reloj[side] - elapsed) / 1000));
      const time = by("reloj-" + place);
      time.textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
      time.classList.toggle("agotandose", seconds < 25);
      by("jugador-" + place).classList.toggle("activo", snapshot.estado === "jugando" && snapshot.turno === side);
    }
  }

  function matchStatus(game) {
    if (game.estado === "espera") return game.deboAceptar ? "Tu partida está lista para aceptar." : "Esperando a tu compañero…";
    if (game.estado === "rechazada") return "El reto se ha cancelado.";
    if (game.estado === "jugando") {
      const base = game.turno === game.color ? "Es tu turno" : "Turno de tu compañero";
      return base + (game.jaque ? " · Jaque" : "");
    }
    const detail = {
      "jaque-mate": "Jaque mate", tiempo: "Tiempo agotado", rendicion: "Rendición", ahogado: "Rey ahogado",
      repeticion: "Triple repetición", "material-insuficiente": "Material insuficiente",
      "cincuenta-jugadas": "Regla de las 50 jugadas",
    }[game.motivo];
    const result = game.resultado === "tablas" ? "Tablas" : game.resultado === game.color ? "¡Has ganado!" : "Tu compañero ha ganado";
    return detail ? detail + " · " + result : result;
  }

  function matchAction(action, payload = {}) {
    const id = idPartida;
    return mutate(async () => {
      const { partida } = await api("POST", "/api/partidas/" + id + "/" + action, payload);
      if (idPartida === id && partida) renderMatch(partida);
    });
  }

  function renderMatch(game) {
    if (!game) return;
    snapshot = game;
    received = performance.now();
    const title = by("partida-titulo");
    title.textContent = game.torneoId ? "Partida del torneo" : "Partida amistosa";
    by("partida-tiempo").textContent = game.minutos + " minutos por jugador";
    const instruction = matchStatus(game);
    if (by("turno").textContent !== instruction) by("turno").textContent = instruction;
    stable(by("partida-acciones"), [game.estado, game.deboAceptar, game.torneoId], () => {
      if (game.estado === "espera") {
        const controls = [];
        if (game.deboAceptar) controls.push(button("Aceptar partida", () => matchAction("aceptar"), "primary"));
        if (!game.torneoId) controls.push(button(game.deboAceptar ? "Rechazar reto" : "Cancelar reto", () => matchAction("rechazar")));
        return controls;
      }
      return game.estado === "jugando" ? [button("Rendirme", () => {
        if (window.confirm("¿Quieres dar por terminada esta partida?")) matchAction("rendirse");
      })] : [];
    });
    const other = game.color === "w" ? "b" : "w";
    by("yo").textContent = game.jugadores?.[game.color]?.alias || me.alias;
    by("rival").textContent = game.jugadores?.[other]?.alias || "Compañero";
    by("color-yo").textContent = "Tus piezas · " + colores[game.color];
    by("color-rival").textContent = "Sus piezas · " + colores[other];
    by("partida-juego").hidden = game.estado === "rechazada" || !game.fen;
    const key = [game.fen, game.estado, game.turno, game.color, game.revision].join("|");
    if (key !== boardKey && game.fen) {
      if (promocion.open) promocion.close();
      boardKey = key;
      engine = new Chess(game.fen);
      selected = "";
      options = [];
      drawBoard();
    }
    renderClock();
    renderChat(game);
  }

  function schedule() {
    clearTimeout(pollTimer);
    if (document.hidden || !me) return;
    const active = idPartida && snapshot?.estado === "jugando";
    const resting = idPartida && ["terminada", "rechazada"].includes(snapshot?.estado);
    if (resting) return;
    const delay = active ? (snapshot?.turno === snapshot.color ? 7000 : 4400) : idPartida ? 6500 : 12000;
    pollTimer = window.setTimeout(refresh, errors ? Math.max(delay, Math.min(30000, errors * 6000)) : delay);
  }

  async function refresh() {
    if (!me || document.hidden || working || loading) { schedule(); return; }
    const current = cycle;
    const id = idPartida;
    loading = true;
    try {
      if (id) {
        const data = await api("GET", "/api/partidas/" + id);
        if (current === cycle) renderMatch(data.partida);
      } else {
        const [salon, games] = await Promise.all([api("GET", "/api/clase"), api("GET", "/api/partidas")]);
        if (current !== cycle) return;
        by("en-linea").textContent = String(salon.enLinea ?? 0);
        renderPeers(salon.companeros || salon["compañeros"] || []);
        renderRequests(games.partidas || []);
        renderTournaments(salon.torneos || []);
        renderRanking(salon.ranking || []);
      }
      if (current === cycle && errors) status();
      errors = 0;
    } catch (error) {
      if (current !== cycle) return;
      if ([401, 403].includes(error.status)) { login(); return; }
      if (error.status === 404 && id) { location.hash = "retos"; return; }
      errors += 1;
      status(error.status ? error.message : "Reconectando. Tus partidas se guardan.", true);
    } finally {
      loading = false;
      if (current !== cycle && !working) setTimeout(refresh, 0);
      else schedule();
    }
  }

  async function mutate(action) {
    if (working) return;
    cycle += 1;
    working = true;
    clearTimeout(pollTimer);
    try {
      status();
      await action();
    } catch (error) {
      if ([401, 403].includes(error.status)) { login(); return; }
      status(error.status ? error.message : "Se perdió la conexión. Volvemos a comprobar la partida.", true);
    } finally {
      working = false;
      refresh();
    }
  }

  function route() {
    cycle += 1;
    const hash = location.hash.slice(1);
    const match = /^partida=([0-9a-f-]{16,40})$/i.exec(hash);
    const next = match?.[1] || "";
    if (idPartida !== next) {
      idPartida = next;
      snapshot = null;
      engine = null;
      boardKey = "";
      if (promocion.open) promocion.close();
      by("partida-juego").hidden = true;
      by("partida-acciones").replaceChildren();
      pool.delete(by("partida-acciones"));
      by("turno").textContent = "Cargando partida…";
    }
    by("sala").hidden = Boolean(idPartida);
    by("partida").hidden = !idPartida;
    const tab = tabs.includes(hash) ? hash : "retos";
    for (const name of tabs) {
      by(name).hidden = name !== tab;
      const currentLink = document.querySelector('.clase-pestanas a[href="#' + name + '"]');
      if (name === tab) currentLink.setAttribute("aria-current", "page");
      else currentLink.removeAttribute("aria-current");
    }
    refresh();
  }

  by("crear-torneo").addEventListener("submit", (event) => {
    event.preventDefault();
    mutate(async () => {
      await api("POST", "/api/torneos", { nombre: by("torneo-nombre").value, minutos: Number(by("torneo-tiempo").value) });
      by("torneo-nombre").value = "";
    });
  });

  for (const [clave, label] of Object.entries(mensajes)) {
    const choice = node("button", label);
    choice.type = "button";
    choice.setAttribute("aria-label", { saludo: "Enviar saludo", sonrisa: "Enviar sonrisa", aplauso: "Enviar aplauso", ajedrez: "Enviar pieza de ajedrez" }[clave] || label);
    choice.addEventListener("click", () => matchAction("chat", { clave }));
    by("chat-opciones").append(choice);
  }
  window.addEventListener("hashchange", () => { if (me) route(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) clearTimeout(pollTimer); else refresh(); });
  window.setInterval(() => { if (!document.hidden) renderClock(); }, 300);

  api("GET", "/api/sesion").then(async ({ perfil }) => {
    if (perfil?.rol === "docente") { location.replace("../#gestion-docente"); return; }
    if (perfil?.rol !== "alumno" || !perfil.alias) { login(); return; }
    me = perfil;
    by("grupo").textContent = perfil.grupo;
    status();
    window.AulaPresencia.iniciar();
    api("GET", "/api/perfil").then((result) => window.AulaApariencia?.aplicar(result.equipados)).catch(() => {});
    route();
  }).catch((error) => {
    status(error.status ? error.message : "Ahora mismo no se puede abrir tu clase.", true);
    by("recargar").hidden = false;
  });
})();
