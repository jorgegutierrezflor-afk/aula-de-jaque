import { Chess } from "chess.js";

const allowedMinutes = new Set([5, 10, 30]);
const chatKeys = new Set([
  "hola", "suerte", "bien", "gracias", "revancha", "saludo", "sonrisa", "aplauso", "ajedrez",
  "pulgar", "estrella", "fuego", "trofeo", "medalla", "fiesta", "confeti", "brillo", "idea", "pensar",
  "ojos", "sorpresa", "risa", "guino", "lentes", "corazon", "choque", "fuerza", "mano", "reloj", "diana",
]);
const square = /^[a-h][1-8]$/;
const identifier = /^[a-f0-9]{24}$/;
const waitingDuration = 2 * 60 * 60 * 1000;
const chatDuration = 2 * 60 * 60 * 1000;
const postGameChat = 5 * 60 * 1000;
const hintLimit = 3;
const center = new Set(["d4", "d5", "e4", "e5"]);
const pieceValues = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const captureNames = { p: "un peón", n: "un caballo", b: "un alfil", r: "una torre", q: "la dama" };
const otherSide = (color) => color === "w" ? "b" : "w";
const sideFor = (row, id) => row.blancas_id === id ? "w" : "b";
const bind = (db, sql, ...values) => db.prepare(sql).bind(...values);
const moveKey = (fen) => fen.split(" ", 4).join(" ");
const participantActive = "EXISTS (SELECT 1 FROM alumnos WHERE id=? AND activo=1)";
const opponent = {
  w: { ready: "lista_b", own: "lista_w" },
  b: { ready: "lista_w", own: "lista_b" },
};

const players = `FROM partidas p
  JOIN alumnos blancas ON blancas.id=p.blancas_id
  JOIN alumnos negras ON negras.id=p.negras_id`;
const aliases = `blancas.alias_publico AS alias_w, negras.alias_publico AS alias_b`;
const currentPlayer = "(p.blancas_id=? OR p.negras_id=?)";

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function findMatch(db, id, pupil) {
  return bind(db, `SELECT p.*,${aliases},(SELECT count(*) FROM partida_pistas h
    WHERE h.partida_id=p.id AND h.alumno_id=?) AS pistas_usadas
    ${players} WHERE p.id=? AND ${currentPlayer}`, pupil, id, pupil, pupil).first();
}

function canAccept(row, color, now) {
  return row.estado === "espera" && (row.torneo_id || row.creada_en > now - waitingDuration)
    && !row[opponent[color].own];
}

function summary(row, pupil, now) {
  const color = sideFor(row, pupil);
  return {
    id: row.id,
    estado: row.estado,
    rival: row["alias_" + otherSide(color)],
    color,
    minutos: row.minutos,
    resultado: row.resultado,
    deboAceptar: Boolean(canAccept(row, color, now)),
    ...(row.torneo_id ? { torneoId: row.torneo_id } : {}),
  };
}

function remaining(row, now) {
  const reloj = { w: row.reloj_w, b: row.reloj_b };
  if (row.estado === "jugando" && row.medido_en !== null) {
    reloj[row.turno] = Math.max(0, reloj[row.turno] - Math.max(0, now - row.medido_en));
  }
  return reloj;
}

async function clockExpired(db, row, now) {
  if (row.estado !== "jugando") return false;
  const reloj = remaining(row, now);
  if (reloj[row.turno] > 0) return false;
  const candidate = otherSide(row.turno);
  const chess = new Chess(row.fen);
  const pieces = chess.board().flat();
  const possibleMate = !chess.isInsufficientMaterial() && pieces.some((piece) => piece?.color === candidate && piece.type !== "k");
  const changed = await bind(db, `UPDATE partidas
    SET estado='terminada',resultado=?,motivo='tiempo',reloj_w=?,reloj_b=?,medido_en=NULL,revision=revision+1,actualizada_en=?
    WHERE id=? AND estado='jugando' AND revision=?`, possibleMate ? candidate : "tablas", reloj.w, reloj.b, now, row.id, row.revision).run();
  return Boolean(changed.meta.changes);
}

async function settleMatch(db, row, now) {
  if (row.estado === "espera" && !row.torneo_id && row.creada_en <= now - waitingDuration) {
    await bind(db, `UPDATE partidas SET estado='rechazada',motivo='caducada',revision=revision+1,actualizada_en=?
      WHERE id=? AND estado='espera' AND revision=?`, now, row.id, row.revision).run();
    return true;
  }
  if (row.estado === "jugando" && remaining(row, now)[row.turno] === 0) {
    await clockExpired(db, row, now);
    return true;
  }
  return false;
}

async function view(db, row, pupil, now = Date.now()) {
  const chat = bind(db, `SELECT c.id, a.alias_publico AS alias, c.clave, c.texto FROM partida_chat c
    JOIN alumnos a ON a.id=c.alumno_id WHERE c.partida_id=? AND c.creada_en>?
    ORDER BY c.id DESC LIMIT 16`, row.id, now - chatDuration);
  const color = sideFor(row, pupil);
  const showHint = row.estado === "jugando" && color === row.turno && row.pistas_usadas > 0;
  const [messages, hints] = showHint ? await db.batch([chat, savedHint(db, row, pupil)]) : [await chat.all()];
  return {
    ...summary(row, pupil, now),
    jugadores: { w: { id: row.blancas_id, alias: row.alias_w }, b: { id: row.negras_id, alias: row.alias_b } },
    turno: row.turno,
    fen: row.fen,
    revision: row.revision,
    reloj: remaining(row, now),
    medidoEn: now,
    motivo: row.motivo,
    jaque: new Chess(row.fen).isCheck(),
    pistasRestantes: hintLimit - row.pistas_usadas,
    pistaActual: hintView(hints?.results[0]),
    chat: messages.results.reverse().map(({ texto, ...message }) => texto === null ? message : { ...message, texto }),
  };
}

async function listMatches(db, pupil) {
  const now = Date.now();
  const list = () => bind(db, `SELECT p.id,p.blancas_id,p.negras_id,p.estado,p.resultado,p.minutos,p.creada_en,
    p.reloj_w,p.reloj_b,p.medido_en,p.lista_w,p.lista_b,p.turno,p.revision,p.fen,p.torneo_id,${aliases}
    ${players} WHERE ${currentPlayer} ORDER BY p.actualizada_en DESC LIMIT 40`, pupil, pupil).all();
  const first = await list();
  const settled = await Promise.all(first.results.map((row) => settleMatch(db, row, now)));
  const { results } = settled.some(Boolean) ? await list() : first;
  return results.map((row) => summary(row, pupil, now));
}

async function createInvite(db, actor, body, { reject }) {
  const { rivalId, minutos } = body;
  if (typeof rivalId !== "string" || !identifier.test(rivalId) || rivalId === actor.id || !allowedMinutes.has(minutos)) {
    reject(400, "Elige un compañero y un tiempo de 5, 10 o 30 minutos.");
  }
  const now = Date.now();
  const id = newId();
  const ms = minutos * 60_000;
  const [, insert] = await db.batch([
    bind(db, `UPDATE partidas SET estado='rechazada',motivo='caducada',revision=revision+1,actualizada_en=?
      WHERE estado='espera' AND torneo_id IS NULL AND creada_en<=? AND (blancas_id=? OR negras_id=?)`,
    now, now - waitingDuration, actor.id, actor.id),
    bind(db, `INSERT OR IGNORE INTO partidas (id,curso,blancas_id,negras_id,minutos,reloj_w,reloj_b,lista_w,creada_en,actualizada_en)
      SELECT ?,a.curso,a.id,b.id,?,?,?,1,?,? FROM alumnos a JOIN alumnos b ON a.curso=b.curso
      WHERE a.id=? AND b.id=? AND a.activo=1 AND b.activo=1 AND a.alias_publico IS NOT NULL AND b.alias_publico IS NOT NULL
      AND (SELECT count(*) FROM partidas WHERE blancas_id=a.id AND estado='espera' AND torneo_id IS NULL)<4
      AND (SELECT count(*) FROM partidas WHERE negras_id=b.id AND estado='espera' AND torneo_id IS NULL AND creada_en>?)<12
      AND NOT EXISTS (SELECT 1 FROM partidas WHERE blancas_id=a.id AND creada_en>? AND torneo_id IS NULL)`,
    id, minutos, ms, ms, now, now, actor.id, rivalId, now - waitingDuration, now - 1_500),
  ]);
  if (!insert.meta.changes) reject(409, "No se pudo enviar el reto. Revisa tus retos pendientes e inténtalo de nuevo.");
  return findMatch(db, id, actor.id);
}

async function answerInvite(db, row, pupil, action, now, reject) {
  const color = sideFor(row, pupil);
  const { ready, own } = opponent[color];
  if (action === "aceptar") {
    if (!canAccept(row, color, now)) {
      if (row[own] && (row.estado === "espera" || row.estado === "jugando")) return;
      reject(409, "Este reto ya no se puede aceptar.");
    }
    const changed = await bind(db, `UPDATE partidas SET ${own}=1,
      estado=CASE WHEN ${ready}=1 THEN 'jugando' ELSE 'espera' END,
      medido_en=CASE WHEN ${ready}=1 THEN ? ELSE NULL END,revision=revision+1,actualizada_en=?
      WHERE id=? AND estado='espera' AND ${own}=0 AND (torneo_id IS NOT NULL OR creada_en>?) AND ${participantActive}
      AND (${ready}=0 OR NOT EXISTS (SELECT 1 FROM partidas en_curso
        WHERE en_curso.estado='jugando'
          AND en_curso.medido_en+CASE en_curso.turno WHEN 'w' THEN en_curso.reloj_w ELSE en_curso.reloj_b END>?
          AND (en_curso.blancas_id IN (partidas.blancas_id,partidas.negras_id)
            OR en_curso.negras_id IN (partidas.blancas_id,partidas.negras_id))))`,
    now, now, row.id, now - waitingDuration, pupil, now).run();
    if (!changed.meta.changes) reject(409, "Este reto ya no está disponible o alguien tiene otra partida en juego.");
    return;
  }
  const changed = await bind(db, `UPDATE partidas SET estado='rechazada',motivo='rechazo',revision=revision+1,actualizada_en=?
    WHERE id=? AND estado='espera' AND ${participantActive}`, now, row.id, pupil).run();
  if (!changed.meta.changes && row.estado !== "rechazada") reject(409, "Este reto ya no se puede rechazar.");
}

function decideOutcome(chess, count) {
  if (chess.isCheckmate()) return { resultado: otherSide(chess.turn()), motivo: "jaque-mate" };
  if (chess.isStalemate()) return { resultado: "tablas", motivo: "ahogado" };
  if (chess.isInsufficientMaterial()) return { resultado: "tablas", motivo: "material-insuficiente" };
  if (count >= 3) return { resultado: "tablas", motivo: "repeticion" };
  if (chess.isDrawByFiftyMoves()) return { resultado: "tablas", motivo: "cincuenta-jugadas" };
  return { resultado: null, motivo: null };
}

async function playMove(db, row, pupil, body, now, reject) {
  if (row.estado !== "jugando" || row.revision !== body.revision) reject(409, "La posición cambió. Actualiza el tablero.");
  if (sideFor(row, pupil) !== row.turno) reject(409, "Es el turno de tu compañero.");
  const { origen, destino, promocion } = body;
  if (typeof origen !== "string" || !square.test(origen) || typeof destino !== "string" || !square.test(destino)
    || (promocion !== undefined && !["q", "r", "b", "n"].includes(promocion))) reject(400, "Elige una jugada válida.");
  const reloj = remaining(row, now);
  if (reloj[row.turno] === 0) reject(409, "Se agotó el tiempo de este turno.");
  const chess = new Chess(row.fen);
  let move;
  try {
    move = chess.move({ from: origen, to: destino, promotion: promocion });
  } catch {
    reject(400, "Esa jugada no es válida.");
  }
  if (promocion && !move.promotion) reject(400, "Esa pieza no puede promocionar.");
  const fen = chess.fen();
  const key = moveKey(fen);
  // A pawn move or capture resets the half-move count and makes earlier positions unreachable.
  const posiciones = fen.split(" ")[4] === "0" ? {} : JSON.parse(row.posiciones);
  if (!Object.keys(posiciones).length && fen.split(" ")[4] !== "0") posiciones[moveKey(row.fen)] = 1;
  posiciones[key] = (posiciones[key] || 0) + 1;
  const { resultado, motivo } = decideOutcome(chess, posiciones[key]);
  const jugadas = row.jugadas + (row.jugadas ? " " : "") + origen + destino + (move.promotion || "");
  const changed = await bind(db, `UPDATE partidas SET fen=?,turno=?,posiciones=?,jugadas=?,reloj_w=?,reloj_b=?,
    medido_en=?,estado=?,resultado=?,motivo=?,revision=revision+1,actualizada_en=?
    WHERE id=? AND estado='jugando' AND revision=? AND ${participantActive}`,
  fen, chess.turn(), JSON.stringify(posiciones), jugadas, reloj.w, reloj.b, resultado ? null : now,
  resultado ? "terminada" : "jugando", resultado, motivo, now, row.id, row.revision, pupil).run();
  if (!changed.meta.changes) reject(409, "La posición cambió. Actualiza el tablero.");
}

async function resign(db, row, pupil, now, reject) {
  if (row.estado !== "jugando") reject(409, "Esta partida ya no está en juego.");
  const reloj = remaining(row, now);
  if (reloj[row.turno] === 0) reject(409, "Se agotó el tiempo de este turno.");
  const changed = await bind(db, `UPDATE partidas SET estado='terminada',resultado=?,motivo='rendicion',
    reloj_w=?,reloj_b=?,medido_en=NULL,revision=revision+1,actualizada_en=?
    WHERE id=? AND estado='jugando' AND revision=? AND ${participantActive}`,
  otherSide(sideFor(row, pupil)), reloj.w, reloj.b, now, row.id, row.revision, pupil).run();
  if (!changed.meta.changes) reject(409, "La posición cambió. Actualiza el tablero.");
}

function chatContent({ clave, texto }, reject) {
  if (texto === undefined && chatKeys.has(clave)) return { clave, texto: null };
  if (clave !== undefined || typeof texto !== "string") reject(400, "Escribe un mensaje o elige una reacción.");
  const message = texto.trim().normalize("NFC");
  if (!message || [...message].length > 140 || /[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(message)) {
    reject(400, "Escribe un mensaje de una línea y de hasta 140 caracteres.");
  }
  const guard = message.normalize("NFKC").replace(/\p{Cf}/gu, "").replace(/[\u3002\uff61]/g, ".");
  const protocol = /\b(?:https?|ftp|mailto|javascript)\s*:|\/{2}|\bwww\s*\./iu;
  const domain = /[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.[\p{L}]{2,24}(?![\p{L}\p{N}])/iu;
  const phone = /(?:\p{Nd}[\p{Zs}()./\-]*){7}/u;
  if (guard.includes("@") || protocol.test(guard) || domain.test(guard) || phone.test(guard)) {
    reject(400, "Evita escribir enlaces, correos o números de teléfono.");
  }
  return { clave: "texto", texto: message };
}

async function sendChat(db, row, pupil, body, now, reject) {
  const { clave, texto } = chatContent(body, reject);
  if (row.estado !== "jugando" && !(row.estado === "terminada" && row.actualizada_en > now - postGameChat)) {
    reject(409, "Puedes enviar mensajes durante la partida y al acabar.");
  }
  const [message] = await db.batch([
    bind(db, `INSERT INTO partida_chat (partida_id,alumno_id,clave,texto,creada_en)
      SELECT id,?,?,?,? FROM partidas WHERE id=? AND (estado='jugando' OR (estado='terminada' AND actualizada_en>?))
      AND (blancas_id=? OR negras_id=?) AND ${participantActive}
      AND NOT EXISTS (SELECT 1 FROM partida_chat WHERE partida_id=? AND alumno_id=? AND creada_en>?)`,
    pupil, clave, texto, now, row.id, now - postGameChat, pupil, pupil, pupil, row.id, pupil, now - 2_000),
    bind(db, `DELETE FROM partida_chat WHERE partida_id=? AND (creada_en<=?
      OR id NOT IN (SELECT id FROM partida_chat WHERE partida_id=? ORDER BY id DESC LIMIT 24))`, row.id, now - chatDuration, row.id),
  ]);
  if (!message.meta.changes) reject(429, "Espera un momento antes de enviar otro mensaje.");
}

function savedHint(db, row, pupil) {
  return bind(db, `SELECT origen,destino,promocion,comentario FROM partida_pistas
    WHERE partida_id=? AND alumno_id=? AND posicion=?`, row.id, pupil, moveKey(row.fen));
}

function hintView(row) {
  if (!row) return null;
  const { promocion, ...hint } = row;
  return promocion ? { ...hint, promocion } : hint;
}

function hintScore(chess, san) {
  if (san.endsWith("#")) return 1_000;
  if (san.startsWith("O-O")) return 45;
  const target = san.match(/([a-h][1-8])(?:=[QRBN])?[+]?$/u)?.[1];
  if (!target) return 0;
  const piece = /[NBRQK]/u.test(san[0]) ? san[0].toLowerCase() : "p";
  const captured = san.includes("x") ? chess.get(target)?.type || "p" : null;
  const promote = san.match(/=([QRBN])/u)?.[1].toLowerCase();
  const own = chess.turn();
  let score = captured ? (pieceValues[captured] || 0) * 16 : 0;
  if (promote) score += pieceValues[promote] * 12;
  if (san.endsWith("+")) score += 25;
  if (center.has(target)) score += 13;
  if (piece === "n" || piece === "b") score += 3;
  if (chess.isAttacked(target, otherSide(own))) score -= pieceValues[promote || piece] * 13;
  return score;
}

function advise(fen) {
  const chess = new Chess(fen);
  const inCheck = chess.isCheck();
  let chosen;
  let strongest = -Infinity;
  for (const san of chess.moves()) {
    const score = hintScore(chess, san);
    if (score > strongest) {
      strongest = score;
      chosen = san;
    }
  }
  if (!chosen) return null;
  const move = chess.move(chosen);
  const { from: origen, to: destino, promotion: promocion } = move;
  let comentario;
  if (move.san.endsWith("#")) comentario = "Es jaque mate. El rey rival no tiene una jugada para escapar.";
  else if (inCheck) comentario = "Tu rey está en jaque. Con esta jugada sales del jaque.";
  else if (promocion) comentario = "Tu peón llega al final del tablero y se convierte en una pieza más fuerte.";
  else if (move.san.startsWith("O-O")) comentario = "Con el enroque acercas el rey a una esquina y pones en juego la torre.";
  else if (move.captured) comentario = `Puedes capturar ${captureNames[move.captured]} en ${destino}. Mira si tu rival puede recuperar la pieza.`;
  else if (move.san.endsWith("+")) comentario = "Das jaque y obligas a tu rival a defender su rey.";
  else if (center.has(destino)) comentario = `Mueve a ${destino} para ocupar el centro y tener más opciones de juego.`;
  else comentario = `Prueba a mover a ${destino}. Piensa también en qué puede jugar tu rival después.`;
  return { origen, destino, promocion: promocion || null, comentario };
}

async function giveHint(db, row, pupil, { revision }, reject) {
  if (!Number.isSafeInteger(revision) || revision < 0) reject(400, "Actualiza el tablero antes de pedir una pista.");
  if (row.estado !== "jugando" || row.revision !== revision) reject(409, "La posición cambió. Actualiza el tablero.");
  if (sideFor(row, pupil) !== row.turno) reject(409, "Puedes pedir una pista durante tu turno.");
  if (row.pistas_usadas > 0 && await savedHint(db, row, pupil).first()) return;
  if (row.pistas_usadas >= hintLimit) reject(409, "Ya usaste tus tres pistas en esta partida.");
  const hint = advise(row.fen);
  if (!hint) reject(409, "Esta posición no tiene jugadas disponibles.");

  const resultado = await bind(db, `INSERT OR IGNORE INTO partida_pistas
    (partida_id,alumno_id,posicion,origen,destino,promocion,comentario)
    SELECT id,?,?,?,?,?,? FROM partidas
    WHERE id=? AND estado='jugando' AND revision=? AND turno=?
    AND (CASE turno WHEN 'w' THEN blancas_id ELSE negras_id END)=?
    AND medido_en+CASE turno WHEN 'w' THEN reloj_w ELSE reloj_b END>?
    AND ${participantActive} AND (SELECT count(*) FROM partida_pistas WHERE partida_id=? AND alumno_id=?)<?`,
  pupil, moveKey(row.fen), hint.origen, hint.destino, hint.promocion, hint.comentario, row.id, revision,
  row.turno, pupil, Date.now(), pupil, row.id, pupil, hintLimit).run();

  if (!resultado.meta.changes && !await savedHint(db, row, pupil).first()) {
    reject(409, "La posición cambió. Actualiza el tablero antes de pedir otra pista.");
  }
}

export async function handlePartidas(request, db, actor, helpers) {
  const { json, reject, bodyOf } = helpers;
  const path = new URL(request.url).pathname;
  const method = request.method;
  if (actor.rol !== "alumno") reject(403, "Entra con tu código de alumno para jugar.");
  if (!actor.alias) reject(409, "Elige tu alias en Mi perfil antes de jugar.");
  if (path === "/api/partidas" && method === "GET") return json({ partidas: await listMatches(db, actor.id) });
  if (path === "/api/partidas" && method === "POST") {
    const row = await createInvite(db, actor, await bodyOf(request), helpers);
    if (!row) reject(404, "Este reto ya no está disponible.");
    return json({ partida: await view(db, row, actor.id) }, 201);
  }
  const route = path.match(/^\/api\/partidas\/([a-f0-9]{24})(?:\/(aceptar|rechazar|rendirse|jugadas|chat|pista))?$/);
  if (!route || (route[2] ? method !== "POST" : method !== "GET")) reject(404, "Esta partida no está disponible.");
  const [, id, action] = route;
  let row = await findMatch(db, id, actor.id);
  if (!row) reject(404, "Esta partida no está disponible.");
  if (await settleMatch(db, row, Date.now())) {
    row = await findMatch(db, id, actor.id);
    if (!row) reject(404, "Esta partida no está disponible.");
  }
  const data = action === "jugadas" || action === "chat" || action === "pista" ? await bodyOf(request) : null;
  const now = Date.now();
  if (action && row.estado === "jugando" && remaining(row, now)[row.turno] === 0) {
    await clockExpired(db, row, now);
    row = await findMatch(db, id, actor.id);
    if (!row) reject(404, "Esta partida no está disponible.");
  }
  if (action === "aceptar" || action === "rechazar") await answerInvite(db, row, actor.id, action, now, reject);
  if (action === "jugadas") await playMove(db, row, actor.id, data, now, reject);
  if (action === "rendirse") await resign(db, row, actor.id, now, reject);
  if (action === "chat") await sendChat(db, row, actor.id, data, now, reject);
  if (action === "pista") await giveHint(db, row, actor.id, data, reject);
  if (action) row = await findMatch(db, id, actor.id);
  if (!row) reject(404, "Esta partida no está disponible.");
  const partida = await view(db, row, actor.id);
  if (action === "pista") {
    if (!partida.pistaActual || partida.revision !== data.revision) reject(409, "La posición cambió. Actualiza el tablero.");
    return json({ partida, pista: partida.pistaActual });
  }
  return json({ partida });
}

export async function mantenimientoPartidas(db) {
  const ready = await bind(db, "SELECT 1 FROM sqlite_master WHERE type='table' AND name='partida_chat'").first();
  if (!ready) return;
  const now = Date.now();
  const [,, due] = await db.batch([
    bind(db, "DELETE FROM partida_chat WHERE creada_en<=?", now - chatDuration),
    bind(db, `UPDATE partidas SET estado='rechazada',motivo='caducada',revision=revision+1,actualizada_en=?
      WHERE estado='espera' AND torneo_id IS NULL AND creada_en<=?`, now, now - waitingDuration),
    bind(db, `SELECT id,estado,turno,revision,reloj_w,reloj_b,medido_en,fen FROM partidas
      WHERE estado='jugando' AND medido_en+CASE turno WHEN 'w' THEN reloj_w ELSE reloj_b END<=?
      ORDER BY (medido_en+CASE turno WHEN 'w' THEN reloj_w ELSE reloj_b END) ASC LIMIT 40`, now),
  ]);
  await Promise.all(due.results.map((row) => clockExpired(db, row, now)));
}
