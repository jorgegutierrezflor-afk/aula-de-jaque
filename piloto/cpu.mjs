import { Chess } from "chess.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const coordinateMove = /^[a-h][1-8][a-h][1-8][qrbn]?$/;
const outcomes = new Set(["victoria", "derrota", "tablas"]);
const maximumPlies = 1_000;
const encode = new TextEncoder();
const bind = (db, sql, ...args) => db.prepare(sql).bind(...args);

export async function nivelCpu(db, alumnoId) {
  return await bind(db, "SELECT nivel,partidas,victorias FROM cpu_progreso WHERE alumno_id=?", alumnoId).first()
    || { nivel: 1, partidas: 0, victorias: 0 };
}

function normalize({ id, nivel, color, jugadas, resultado }, reject) {
  if (typeof id !== "string" || !uuid.test(id)
    || !Number.isInteger(nivel) || nivel < 1 || nivel > 50 || (color !== "w" && color !== "b")
    || typeof jugadas !== "string" || jugadas.length > maximumPlies * 6 || !outcomes.has(resultado)) {
    reject(400, "No se pudo comprobar el resultado de esta partida.");
  }
  const moves = jugadas.trim().split(/ +/);
  if (!moves[0] || moves.length > maximumPlies || moves.some((move) => !coordinateMove.test(move))) {
    reject(400, "No se pudieron leer las jugadas de esta partida.");
  }
  return { id: id.toLowerCase(), nivel, color, moves, resultado };
}

async function fingerprint({ nivel, color, moves, resultado }) {
  const serialized = JSON.stringify([nivel, color, moves.join(" "), resultado]);
  const digest = await crypto.subtle.digest("SHA-256", encode.encode(serialized));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function applyCoordinate(chess, uci) {
  const origin = uci.slice(0, 2);
  const targetFile = uci.charCodeAt(2) - "a".charCodeAt(0);
  const targetRank = Number(uci[3]);
  const target = 16 * (8 - targetRank) + targetFile;

  // chess.js is pinned to 1.4.0. Use its legal moves from one square and keep its
  // repetition count, without building SAN and display metadata for the replay.
  const move = chess._moves({ square: origin }).find(({ to, promotion }) => to === target && promotion === uci[4]);
  if (!move) return null;
  chess._makeMove(move);
  chess._incPositionCount();
  return move;
}

function verifyResult({ color, moves, resultado }, reject) {
  const chess = new Chess();
  for (let index = 0; index < moves.length; index++) {
    const move = applyCoordinate(chess, moves[index]);
    if (!move) reject(400, "Hay una jugada ilegal en el historial de la partida.");
    if (index < moves.length - 1 && (chess.isThreefoldRepetition() || chess.isDrawByFiftyMoves()
      || (move.captured && chess.isInsufficientMaterial()))) reject(400, "La partida ya había acabado en tablas.");
  }

  const actual = chess.isCheckmate() ? (chess.turn() === color ? "derrota" : "victoria")
    : chess.isDraw() ? "tablas" : null;
  if (actual === resultado || (!actual && resultado === "derrota" && moves.length >= 2)) return;
  reject(400, "El resultado indicado no coincide con las jugadas de la partida.");
}

function receipt(db, alumnoId, id) {
  return bind(db, "SELECT huella FROM cpu_resultados WHERE alumno_id=? AND id=?", alumnoId, id);
}

async function saveResult(db, alumnoId, body, reject) {
  const game = normalize(body, reject);
  const digest = await fingerprint(game);
  let confirmed = await receipt(db, alumnoId, game.id).first();
  if (!confirmed) {
    verifyResult(game, reject);
    const [, saved] = await db.batch([
      bind(db, `INSERT OR IGNORE INTO cpu_resultados (alumno_id,id,huella,nivel,resultado)
        SELECT id,?,?,?,? FROM alumnos WHERE id=? AND activo=1 AND alias_publico IS NOT NULL`,
      game.id, digest, game.nivel, game.resultado, alumnoId),
      receipt(db, alumnoId, game.id),
    ]);
    confirmed = saved.results[0];
  }
  if (!confirmed) reject(401, "Vuelve a entrar con tu código para guardar la partida.");
  if (confirmed.huella !== digest) reject(409, "Ya se guardó otro resultado para esta partida.");
  return nivelCpu(db, alumnoId);
}

export async function handleCpu(request, db, actor, { json, reject, bodyOf }) {
  if (actor.rol !== "alumno") reject(403, "Entra con tu código de alumno para usar este apartado.");
  if (!actor.alias) reject(409, "Elige un alias en Mi perfil para guardar tus partidas.");
  const { pathname } = new URL(request.url);
  if (pathname === "/api/cpu" && request.method === "GET") return json(await nivelCpu(db, actor.id));
  if (pathname === "/api/cpu/resultados" && request.method === "POST") {
    return json(await saveResult(db, actor.id, await bodyOf(request), reject));
  }
  return null;
}
