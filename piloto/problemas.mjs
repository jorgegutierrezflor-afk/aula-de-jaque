import { Chess } from "chess.js";

export const catalogoProblemas = [
  {
    id: "dama-sin-defensa", nombre: "La dama sin defensa", nivel: "Inicial",
    fen: "k7/8/8/3q4/8/8/3R4/6K1 w - - 0 1",
    consigna: "Captura la dama negra con tu torre.", pista: "Sigue la columna de la torre. ¿Qué pieza encuentras al subir?",
    objetivo: "captura", soluciones: ["d2d5"], explicacion: "La torre se mueve por la columna d y captura la dama en d5.",
  },
  {
    id: "alfil-al-rescate", nombre: "El alfil al rescate", nivel: "Inicial",
    fen: "k7/8/8/6r1/8/8/8/2B3K1 w - - 0 1",
    consigna: "Tu rey está en jaque. Captura la pieza que lo amenaza.", pista: "El alfil viaja en diagonal. Traza su camino desde c1.",
    objetivo: "captura", soluciones: ["c1g5"], explicacion: "El alfil llega a g5 y captura la torre que daba jaque por la columna g.",
  },
  {
    id: "mate-de-torre", nombre: "El mate de la última fila", nivel: "Intermedio",
    fen: "6k1/5ppp/8/8/8/8/5PPP/4R1K1 w - - 0 1",
    consigna: "Da jaque mate con la torre en una jugada.", pista: "Los peones negros limitan el movimiento de su propio rey. ¿Hasta dónde puede subir tu torre?",
    objetivo: "mate", explicacion: "La torre ataca al rey por la última fila. Sus peones impiden que escape hacia abajo.",
  },
  {
    id: "mate-de-dama", nombre: "La dama y el rey hacen equipo", nivel: "Intermedio",
    fen: "7k/8/5K2/6Q1/8/8/8/8 w - - 0 1",
    consigna: "Da jaque mate con la dama en una jugada.", pista: "Busca una casilla desde la que la dama dé jaque y quede protegida por tu rey.",
    objetivo: "mate", explicacion: "La dama da jaque desde g7. El rey blanco la protege y el rey negro se queda sin salidas.",
  },
  {
    id: "mate-de-caballo", nombre: "El salto decisivo", nivel: "Intermedio",
    fen: "6rk/6pp/8/4N3/8/8/8/K7 w - - 0 1",
    consigna: "Da jaque mate con el caballo en una jugada.", pista: "La torre y los peones negros rodean a su rey. Busca una L desde e5 que termine en una casilla desde la que ataques h8.",
    objetivo: "mate", explicacion: "Desde f7, el caballo ataca h8. Las piezas negras cierran todas las salidas del rey.",
  },
  {
    id: "coronacion-y-mate", nombre: "Corona y da mate", nivel: "Avanzado",
    fen: "7k/1P4pp/4K3/8/8/8/8/8 w - - 0 1",
    consigna: "Corona tu peón y da jaque mate en esa misma jugada.", pista: "Elige una pieza que pueda atacar toda la última fila.",
    objetivo: "mate", explicacion: "Una dama o una torre recién coronada ataca al rey por la última fila y le corta las salidas.",
  },
  {
    id: "mate-en-dos", nombre: "Prepara el mate en dos jugadas", nivel: "Avanzado",
    fen: "7k/8/8/5K2/8/Q7/8/8 w - - 0 1",
    consigna: "Mueve una pieza para preparar un jaque mate en tu siguiente turno.", pista: "Acerca tu rey a la esquina para limitar las salidas del rey negro.",
    objetivo: "mate-dos", soluciones: ["f5g6"], explicacion: "El rey blanco deja una sola salida al rey negro. Después, la dama remata desde a8.",
  },
];

function readMove(input) {
  const data = input || {};
  const square = (value) => typeof value === "string" && /^[a-h][1-8]$/.test(value);
  if (!square(data.origen) || !square(data.destino) ||
      (data.promocion !== undefined && !["q", "r", "b", "n"].includes(data.promocion))) return null;
  const move = { from: data.origen, to: data.destino };
  if (data.promocion) move.promotion = data.promocion;
  return move;
}

function tryMove(game, move) {
  if (!move) return null;
  try {
    const played = game.move(move);
    if (move.promotion && move.promotion !== played.promotion) return null;
    return played;
  } catch {
    return null;
  }
}

export function evaluarProblema(problem, input) {
  const move = readMove(input);
  const incorrect = { correcto: false, legal: true, mensaje: "La jugada es legal. Prueba otra que cumpla el objetivo." };
  const illegal = { correcto: false, legal: false, mensaje: "Esa jugada no está permitida en esta posición." };
  const game = new Chess(problem.fen);
  if (problem.objetivo === "mate-dos") {
    const first = tryMove(game, input?.primera ? readMove(input.primera) : move);
    if (!first) return illegal;
    if (!problem.soluciones.includes(first.lan)) return incorrect;
    const defense = game.moves({ verbose: true })[0];
    game.move(defense);
    if (!input?.primera) {
      return {
        correcto: false, legal: true, continuar: true, fen: game.fen(),
        titulo: "Da jaque mate ahora", pista: "La dama puede subir por la columna a y atacar toda la última fila.",
        mensaje: `Buena jugada. El rey rival responde moviéndose a ${defense.to}. Encuentra el mate.`,
      };
    }
  }
  const played = tryMove(game, move);
  if (!played) return illegal;
  const solved = problem.objetivo === "captura" ? problem.soluciones.includes(played.lan) : game.isCheckmate();
  if (!solved) return incorrect;
  return { correcto: true, legal: true, fen: game.fen(), mensaje: problem.explicacion };
}

const route = /^\/api\/problemas\/([a-z0-9-]{1,50})\/resolver$/;

export async function handleProblemas(request, db, actor, { json, reject, bodyOf }) {
  const path = new URL(request.url).pathname;
  if (actor?.rol !== "alumno") reject(403, "Entra con tu código de alumno para resolver problemas.");
  if (!actor.alias) reject(409, "Elige un alias en Mi perfil para resolver problemas.");

  if (path === "/api/problemas" && request.method === "GET") {
    const query = await db.prepare("SELECT puzzle_id FROM puzzles_resueltos WHERE alumno_id=?").bind(actor.id).all();
    const solved = new Set(query.results.map(({ puzzle_id }) => puzzle_id));
    const problemas = catalogoProblemas.map(({ id, nombre, nivel, fen, consigna, pista }) =>
      ({ id, nombre, nivel, fen, consigna, pista, resuelto: solved.has(id) }));
    return json({ problemas });
  }

  const match = route.exec(path);
  const problem = match && catalogoProblemas.find(({ id }) => id === match[1]);
  if (!problem || request.method !== "POST") reject(404, "Ese problema no está disponible.");
  const input = await bodyOf(request);
  if (!readMove(input)) reject(400, "Elige una casilla de origen y otra de destino.");
  const evaluation = evaluarProblema(problem, input);
  if (!evaluation.correcto) return json(evaluation);

  const [completion, reward] = await db.batch([
    db.prepare(`INSERT OR IGNORE INTO puzzles_resueltos (alumno_id,puzzle_id,resuelto_en)
      SELECT id,?,? FROM alumnos WHERE id=? AND activo=1`).bind(problem.id, Date.now(), actor.id),
    db.prepare(`INSERT OR IGNORE INTO recompensas (alumno_id,actividad_id,monedas,experiencia)
      SELECT p.alumno_id,?,r.monedas,10 FROM puzzles_resueltos p
      JOIN alumnos a ON a.id=p.alumno_id AND a.activo=1 JOIN reglas r ON r.tipo='reto'
      WHERE p.alumno_id=? AND p.puzzle_id=? RETURNING monedas`).bind(`problema:${problem.id}`, actor.id, problem.id),
  ]);
  return json({ ...evaluation, nuevo: completion.meta.changes > 0, monedas: reward.results[0]?.monedas ?? 0 });
}
