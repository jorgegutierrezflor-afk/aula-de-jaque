(function () {
  "use strict";

  const Chess = window.AulaMotor.Chess;
  const coach = window.AulaConsejos;
  const by = (id) => document.getElementById("entrenador-" + id);
  const board = by("tablero");
  const conversation = by("mensajes");
  const mode = by("modo");
  const promotion = by("coronacion");
  const squares = [..."87654321"].flatMap((rank) => [..."abcdefgh"].map((file) => file + rank));
  const directions = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
  const nextExercise = Object.keys(coach.ejercicios);
  const glyphs = { k: "♔", q: "♕", r: "♖", b: "♗", n: "♘", p: "♙" };
  const glyphsBlack = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };

  let game;
  let selected = "";
  let targets = [];
  let lastMove = null;
  let lastPracticeMove = null;
  let lastReply = null;
  let solved = false;
  let replyTimer;
  let keySquare = "e2";

  function textNode(tag, text, className = "") {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
  }

  function announce(text) {
    by("estado").textContent = text;
  }

  function say(who, text) {
    const row = document.createElement("li");
    if (who === "Tú") row.className = "entrenador-usuario";
    row.append(textNode("strong", who), document.createTextNode(text));
    conversation.append(row);
    if (conversation.childElementCount > 40) conversation.firstElementChild.remove();
    conversation.scrollTop = conversation.scrollHeight;
  }

  function pieceImage(type, color) {
    const image = document.createElement("img");
    image.src = "../assets/piezas/" + color + type + ".png";
    image.alt = "";
    image.width = 96;
    image.height = 96;
    image.draggable = false;
    image.addEventListener("error", () => {
      const piece = textNode("span", (color === "w" ? glyphs : glyphsBlack)[type], "chess piece");
      piece.setAttribute("aria-hidden", "true");
      image.replaceWith(piece);
    }, { once: true });
    return image;
  }

  function canPlay() {
    return !solved && game.turn() === "w" && !game.isGameOver();
  }

  function drawBoard() {
    const moves = new Map(targets.map((move) => [move.to, move]));
    const focused = board.contains(document.activeElement);
    const playable = canPlay();
    const cells = squares.map((square, index) => {
      const piece = game.get(square);
      const move = moves.get(square);
      const name = piece ? (piece.color === "w" ? "blancas, " : "negras, ") + coach.nombres[piece.type] : "vacía";
      const cell = document.createElement("button");
      cell.className = "square";
      cell.classList.toggle("dark", (Math.floor(index / 8) + index % 8) % 2 === 1);
      cell.classList.toggle("elegida", square === selected);
      cell.classList.toggle("anterior", square === lastMove?.from || square === lastMove?.to);
      cell.type = "button";
      cell.tabIndex = square === keySquare ? 0 : -1;
      cell.dataset.casilla = square;
      cell.setAttribute("aria-label", square + ", " + name + (move ? move.captured ? ", captura posible" : ", movimiento posible" : ""));
      cell.setAttribute("aria-pressed", String(square === selected));
      cell.setAttribute("aria-disabled", String(!playable));
      if (piece) cell.append(pieceImage(piece.type, piece.color));
      if (move) {
        cell.dataset.destino = move.captured ? "captura" : "movimiento";
        cell.classList.add("destino");
        const marker = document.createElement("span");
        marker.className = "entrenador-marca" + (move.captured ? " captura" : "");
        marker.setAttribute("aria-hidden", "true");
        cell.append(marker);
      }
      return cell;
    });
    board.replaceChildren(...cells);
    if (focused) board.querySelector('[tabindex="0"]').focus({ preventScroll: true });
  }

  function clearSelection() {
    selected = "";
    targets = [];
  }

  function selectSquare(square, showHelp = true) {
    if (!canPlay() || game.get(square)?.color !== "w") return;
    selected = square;
    keySquare = square;
    targets = game.moves({ square, verbose: true });
    drawBoard();
    if (showHelp) {
      announce(targets.length ? "Toca una de las casillas verdes." : "Esa pieza no puede moverse ahora. Elige otra pieza blanca.");
    }
  }

  function resultMessage() {
    if (game.isCheckmate()) return game.turn() === "b" ? "¡Jaque mate! Has ganado." : "Jaque mate. El entrenador ha ganado.";
    if (game.isStalemate()) return "Tablas por ahogado.";
    if (game.isDraw()) return "La partida ha terminado en tablas.";
    return "";
  }

  function autoReply() {
    const candidate = coach.respuestaSuave(game.moves({ verbose: true }));
    if (!candidate || game.isGameOver()) return;
    lastReply = game.move({ from: candidate.from, to: candidate.to, promotion: candidate.promotion });
    lastMove = lastReply;
    drawBoard();
    say("Entrenador", "Mi jugada. " + coach.describir(lastReply));
    const ending = resultMessage();
    if (ending) {
      announce(ending);
      say("Entrenador", ending + " Puedes reiniciar para practicar otra partida.");
      return;
    }
    announce(game.isCheck() ? "Tu rey está en jaque. Ponlo a salvo." : "Te toca. Elige una pieza blanca.");
  }

  function play(candidate) {
    const exercise = coach.ejercicios[mode.value];
    if (exercise && !exercise.cumple(candidate)) {
      announce("Esa jugada es legal. Prueba la que pide el ejercicio.");
      return;
    }
    if (!canPlay()) return;
    const move = game.move({ from: candidate.from, to: candidate.to, promotion: candidate.promotion });
    lastPracticeMove = move;
    lastMove = move;
    keySquare = move.to;
    clearSelection();
    if (exercise) {
      solved = true;
      drawBoard();
      announce("Ejercicio resuelto");
      say("Entrenador", exercise.logrado);
      by("siguiente").hidden = false;
      return;
    }
    drawBoard();
    say("Entrenador", "Tu jugada. " + coach.describir(move));
    const ending = resultMessage();
    if (ending) {
      announce(ending);
      say("Entrenador", ending + " Puedes reiniciar para practicar otra partida.");
      return;
    }
    announce("Ahora juega el entrenador…");
    replyTimer = window.setTimeout(autoReply, 575);
  }

  function choosePromotion(options) {
    const choices = by("coronacion-piezas");
    choices.replaceChildren(...options.map((move) => {
      const name = coach.nombres[move.promotion];
      const button = textNode("button", name[0].toUpperCase() + name.slice(1), "button secondary");
      button.type = "button";
      button.dataset.pieza = move.promotion;
      button.prepend(pieceImage(move.promotion, "w"));
      button.addEventListener("click", () => {
        promotion.close();
        play(move);
      });
      return button;
    }));
    promotion.showModal();
  }

  function begin(which, tell = true) {
    window.clearTimeout(replyTimer);
    if (promotion.open) promotion.close();
    mode.value = which;
    const exercise = coach.ejercicios[which];
    game = exercise ? new Chess(exercise.fen) : new Chess();
    solved = false;
    lastMove = null;
    lastPracticeMove = null;
    lastReply = null;
    keySquare = game.moves({ verbose: true })[0].from;
    by("siguiente").hidden = true;
    const objective = exercise?.objetivo || "Tú juegas con las blancas. Toca una pieza y elige uno de sus destinos verdes.";
    by("objetivo").textContent = objective;
    announce("Te toca.");
    clearSelection();
    drawBoard();
    if (tell) say("Entrenador", objective);
  }

  function respond(question) {
    const prompt = question.trim();
    if (!prompt) return;
    say("Tú", prompt);
    const answer = coach.responder(prompt, game,
      { modo: mode.value, resuelto: solved, ultima: lastReply, ultimaPropia: lastPracticeMove });
    say("Entrenador", answer.text);
    if (answer.ejercicio) begin(answer.ejercicio);
    if (answer.from) selectSquare(answer.from, false);
  }

  board.addEventListener("click", (event) => {
    const square = event.target.closest("[data-casilla]")?.dataset.casilla;
    if (!square || !canPlay()) return;
    const matching = targets.filter((move) => move.to === square);
    if (matching.length > 1) {
      choosePromotion(matching);
    } else if (matching.length === 1) {
      play(matching[0]);
    } else if (game.get(square)?.color === "w") {
      selectSquare(square);
    } else if (selected) {
      announce("Prueba una casilla marcada en verde o elige otra pieza.");
    } else {
      announce("Elige primero una pieza blanca.");
    }
  });

  board.addEventListener("focusin", (event) => {
    if (!event.target.dataset.casilla || event.target.dataset.casilla === keySquare) return;
    board.querySelector('[tabindex="0"]')?.setAttribute("tabindex", "-1");
    keySquare = event.target.dataset.casilla;
    event.target.tabIndex = 0;
  });

  board.addEventListener("keydown", (event) => {
    const direction = directions[event.key];
    const index = squares.indexOf(event.target.dataset.casilla);
    if (!direction || index < 0) return;
    event.preventDefault();
    const next = index + direction;
    if (!squares[next] || (Math.abs(direction) === 1 && Math.floor(next / 8) !== Math.floor(index / 8))) return;
    board.querySelector('[data-casilla="' + squares[next] + '"]').focus({ preventScroll: true });
  });

  by("form").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = by("pregunta");
    respond(input.value);
    input.value = "";
    input.focus();
  });
  by("sugerencias").addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (button) respond(button.textContent);
  });
  by("pista").addEventListener("click", () => respond("¿Me das una pista?"));
  mode.addEventListener("change", () => begin(mode.value));
  by("reiniciar").addEventListener("click", () => begin(mode.value));
  by("siguiente").addEventListener("click", () => begin(nextExercise[(nextExercise.indexOf(mode.value) + 1) % nextExercise.length]));
  by("coronacion-cancelar").addEventListener("click", () => promotion.close());

  begin("partida", false);
  say("Entrenador", "¡Hola! Toca una pieza blanca para empezar. Si necesitas ayuda, puedo explicarte una regla o darte una pista.");
})();
