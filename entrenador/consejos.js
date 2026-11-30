(function () {
  "use strict";

  const nombres = { p: "peón", n: "caballo", b: "alfil", r: "torre", q: "dama", k: "rey" };
  const reglas = {
    peon: "El peón avanza una casilla de frente si está libre. Desde su posición inicial puede avanzar dos si las dos están libres. Para capturar avanza una casilla en diagonal.",
    caballo: "El caballo salta en L. Cuenta dos casillas en una dirección y después una hacia un lado. Puede saltar por encima de otras piezas.",
    alfil: "El alfil se mueve en diagonal mientras tenga el camino libre. Se queda siempre en casillas del mismo color.",
    torre: "La torre recorre filas y columnas en línea recta. Puede avanzar varias casillas si el camino está libre.",
    dama: "La dama puede mover como una torre o como un alfil. Elige una línea recta o una diagonal en cada jugada y revisa que el camino esté libre.",
    rey: "El rey da un paso en cualquier dirección. Tiene que llegar a una casilla segura, que no esté atacada por una pieza rival.",
    captura: "Para capturar, lleva tu pieza a la casilla de una pieza rival y retírala del tablero. Recuerda que el peón captura en diagonal hacia delante.",
    "al-paso": "Si un peón rival avanza dos casillas y queda junto al tuyo, puedes capturarlo en la jugada siguiente. Tu peón va en diagonal a la casilla que el rival acaba de cruzar.",
    jaque: "Hay jaque cuando una pieza rival ataca al rey. Debes ponerlo a salvo al moverlo, al capturar la pieza atacante o, cuando se puede, al tapar el ataque.",
    mate: "Hay jaque mate cuando el rey está atacado y no existe ninguna jugada que lo ponga a salvo. Ahí termina la partida.",
    enroque: "En el enroque, el rey avanza dos casillas hacia una torre y la torre se coloca al otro lado del rey. El camino debe estar libre. El rey y esa torre no pueden haberse movido y el rey no puede estar en jaque, cruzar una casilla atacada ni terminar en una de ellas.",
    coronacion: "Un peón corona al llegar a la última fila. Elige en qué se convierte entre dama, torre, alfil o caballo. La dama suele ser una buena elección.",
    tablas: "Las tablas son un empate. Por ejemplo, se producen por ahogado si al jugador le toca mover, su rey está a salvo y no tiene ninguna jugada legal.",
  };
  const ejercicios = {
    caballo: {
      fen: "6k1/p7/8/8/3N4/8/8/4K3 w - - 0 1",
      objetivo: "Elige el caballo blanco de d4 y prueba un salto en L.",
      cumple: (move) => move.from === "d4",
      logrado: "¡Así se hace la L! El caballo puede saltar por encima de otras piezas.",
    },
    captura: {
      fen: "6k1/8/3p4/8/3R4/8/8/4K3 w - - 0 1",
      objetivo: "Usa la torre blanca de d4 para capturar el peón de d6.",
      cumple: (move) => move.to === "d6" && move.piece === "r",
      logrado: "¡Capturado! Tu torre ocupó la casilla del peón rival.",
    },
    jaque: {
      fen: "6k1/8/8/8/4r3/8/8/4K3 w - - 0 1",
      objetivo: "Una torre negra ataca a tu rey de e1. Encuentra una casilla segura.",
      cumple: (move) => move.piece === "k",
      logrado: "¡Qué bien! Tu rey está a salvo y has salido del jaque.",
    },
    enroque: {
      fen: "4k3/8/8/8/8/8/8/4K2R w K - 0 1",
      objetivo: "Enroca por el lado de la torre de h1. Mueve el rey dos casillas hacia ella.",
      cumple: (move) => move.flags.includes("k"),
      logrado: "¡Enroque hecho! El rey fue a g1 y la torre quedó a su izquierda, en f1.",
    },
    "al-paso": {
      fen: "6k1/8/8/3pP3/8/8/8/4K3 w - d6 0 2",
      objetivo: "El peón negro acaba de ir de d7 a d5. Captúralo al paso con tu peón de e5.",
      cumple: (move) => move.flags.includes("e"),
      logrado: "¡Captura al paso! Tu peón pasó a d6 y retiró al peón negro de d5.",
    },
    coronacion: {
      fen: "7k/P7/8/8/8/8/8/4K3 w - - 0 1",
      objetivo: "Avanza tu peón de a7 hasta la última fila y elige en qué pieza se convierte.",
      cumple: (move) => Boolean(move.promotion),
      logrado: "¡Has coronado! El peón se convirtió en la pieza que elegiste.",
    },
  };
  const valores = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  function describir(move) {
    if (move.flags.includes("k") || move.flags.includes("q")) {
      return "El rey se mueve dos casillas y la torre pasa a su otro lado. Es un enroque.";
    }
    if (move.promotion) return "El peón llegó a la última fila y se convirtió en " + nombres[move.promotion] + ".";
    if (move.flags.includes("e")) return "El peón fue en diagonal y retiró al peón rival de la casilla de al lado.";
    let text = "De " + move.from + " a " + move.to + " con " + nombres[move.piece] + ".";
    if (move.captured) text += " Captura " + nombres[move.captured] + ".";
    if (move.san.endsWith("#")) text += " Es jaque mate.";
    else if (move.san.endsWith("+")) text += " Pone al rey rival en jaque.";
    return text;
  }

  function evaluar(move) {
    if (move.san.endsWith("#")) return 100;
    return 3 * (valores[move.captured] || 0) + (move.promotion ? valores[move.promotion] : 0) +
      (move.san.endsWith("+") ? 2 : 0) + (/^[de][45]$/.test(move.to) ? 2 : 0) +
      (move.flags.includes("k") || move.flags.includes("q") ? 2 : 0) + Number(move.piece === "n");
  }

  function mejor(moves) {
    return moves.reduce((choice, move) => !choice || evaluar(move) > evaluar(choice) ? move : choice, null);
  }

  function respuestaSuave(moves) {
    if (!moves.length) return null;
    const ordered = moves.map((move) => {
      const dama = move.captured === "q" ? -13 : 0;
      const jaque = move.san.endsWith("+") ? -4 : 0;
      return { move, score: evaluar(move) + dama + jaque + Math.random() };
    }).sort((a, b) => b.score - a.score);
    return ordered[Math.floor(Math.random() * Math.min(3, ordered.length))].move;
  }

  function pista(game, { modo, resuelto }) {
    if (resuelto) return { text: "¡Ejercicio resuelto! Puedes elegir el siguiente o repetirlo." };
    if (game.isGameOver()) return { text: "La partida ha terminado. Puedes reiniciar el tablero para volver a probar." };
    if (game.turn() !== "w") return { text: "Espera mi respuesta. Luego vuelves a jugar tú." };
    const options = game.moves({ verbose: true });
    const ejercicio = ejercicios[modo];
    const move = mejor(ejercicio ? options.filter(ejercicio.cumple) : options);
    if (!move) return { text: "Busca una pieza blanca con una casilla libre. Tócala para ver sus destinos en verde." };
    const prefix = game.isCheck() ? "Tu rey está en jaque. " : "";
    return { text: prefix + "Prueba con " + nombres[move.piece] + " de " + move.from + " a " + move.to +
      (move.promotion ? ". Al llegar, elige una pieza para coronar." : "."), from: move.from };
  }

  function consultaCasillas(game, from, to) {
    const pieza = game.get(from);
    if (!pieza) return { text: "La casilla " + from + " está vacía. Elige una casilla donde veas una pieza blanca." };
    if (pieza.color !== game.turn()) return { text: "Ahora les toca jugar a las " + (game.turn() === "w" ? "blancas" : "negras") + ". La pieza de " + from + " es de otro color." };
    const moves = game.moves({ square: from, verbose: true });
    if (to) {
      const move = moves.find((candidate) => candidate.to === to);
      if (move?.promotion) return { text: "Sí, puedes mover el peón a " + to + " y coronar. Luego podrás elegir dama, torre, alfil o caballo.", from };
      if (move) return { text: "Sí, esa jugada es legal. " + describir(move), from };
      const tail = moves.length ? "Mira los otros destinos verdes de esa pieza." : "Esta pieza no tiene destinos disponibles ahora.";
      return { text: "Ahora no puedes mover de " + from + " a " + to + ". " + tail, from };
    }
    const targets = Array.from(new Set(moves.map((move) => move.to)));
    return targets.length
      ? { text: "Puedes usar " + nombres[pieza.type] + " de " + from + " para ir a " + targets.join(", ") + ".", from }
      : { text: "La pieza de " + from + " no tiene movimientos legales ahora. Elige otra pieza o revisa si tu rey está en jaque.", from };
  }

  const patrones = [
    ["al-paso", /al paso|en passant/],
    ["enroque", /enro[cq]/],
    ["coronacion", /coron|promoci|ultima fila|convertir el peon/],
    ["mate", /jaque mate|\bmate\b/],
    ["jaque", /\bjaque\b/],
    ["tablas", /\btablas\b|empate|ahogad/],
    ["captura", /captur|comer (?:una|la|un|el) (?:pieza|peon|torre)/],
    ["caballo", /\bcaball/],
    ["alfil", /\balfil/],
    ["torre", /\btorre/],
    ["dama", /\bdama|\breina/],
    ["rey", /\brey\b/],
    ["peon", /\bpeon/],
  ];

  function responder(question, game, state) {
    const clean = question.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const squares = clean.match(/\b[a-h][1-8]\b/g);
    if (squares?.length) return consultaCasillas(game, squares[0], squares[1]);
    const topic = patrones.find(([, pattern]) => pattern.test(clean))?.[0];
    const start = /practi[cq]|empez|empec|entren|quiero jugar|ejercicio/.test(clean);
    if (start) {
      if (ejercicios[topic]) return { text: "Vamos a probarlo en el tablero.", ejercicio: topic };
      if (/partida|contra ti/.test(clean)) return { text: "Empezamos una partida. Tú llevas las blancas.", ejercicio: "partida" };
    }
    if (/tu ultim|acabas de|por que (?:has|hiciste|moviste)|que moviste/.test(clean) && state.ultima) {
      return { text: "Mi última jugada fue " + describir(state.ultima) };
    }
    if (/mi (?:ultima |anterior )?jugada|que (?:he )?movido|que movi\b/.test(clean) && state.ultimaPropia) {
      return { text: "Tu última jugada fue de " + state.ultimaPropia.from + " a " + state.ultimaPropia.to + ". " + describir(state.ultimaPropia) };
    }
    if (/turno|quien mueve|a quien le toca/.test(clean)) {
      if (state.resuelto || game.isGameOver()) return pista(game, state);
      return { text: game.turn() === "w" ? "Te toca. Tú llevas las blancas." : "Me toca. En cuanto mueva, vuelves a jugar tú." };
    }
    if (topic === "jaque" && /estoy|ahora|hay jaque|salir|escapar/.test(clean)) {
      return game.isCheck()
        ? pista(game, state)
        : { text: "En esta posición el rey que debe jugar está a salvo. " + reglas.jaque };
    }
    if (topic === "enroque" && /ahora|puedo|deja/.test(clean)) {
      const castling = game.moves({ verbose: true }).find((move) => /[kq]/.test(move.flags));
      return castling
        ? { text: "Aquí el enroque es legal. Mueve el rey de " + castling.from + " a " + castling.to + ".", from: castling.from }
        : { text: "En esta posición no hay un enroque legal. " + reglas.enroque };
    }
    if (topic === "mate" && /ahora|puedo|d[ao]r|hay mate/.test(clean)) {
      const mate = game.moves({ verbose: true }).find((move) => move.san.endsWith("#"));
      if (mate) return { text: "Puedes dar mate en una jugada. " + describir(mate), from: mate.from };
      return { text: "No hay un mate en una jugada desde esta posición. " + reglas.mate };
    }
    if (topic) return { text: reglas[topic] };
    if (/pista|ayud|que (?:puedo|se puede|debo|hago|jugari|muevo|mover|juego)|como sigo|no se|recomiend|sugier/.test(clean)) return pista(game, state);
    if (/\bgracias\b/.test(clean)) return { text: "¡De nada! Puedes seguir jugando o preguntar por una regla." };
    if (/\bhola\b/.test(clean)) return { text: "¡Hola! Soy tu entrenador de ajedrez. Pregúntame por una pieza o prueba una jugada en el tablero." };
    return { text: "Puedo ayudarte con movimientos y reglas de ajedrez. Prueba «¿Qué puedo mover?», «¿Cómo se enroca?» o «¿Puedo mover e2 a e4?»." };
  }

  window.AulaConsejos = Object.freeze({ nombres, ejercicios, describir, pista, responder, respuestaSuave });
})();
