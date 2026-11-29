const SEARCH_TTL = 75_000;
const RENEW_EVERY = 15_000;
const DURATIONS = new Set([5, 10, 30]);
const idle = { buscando: false, minutos: null, partidaId: null };

const prepare = (db, sql, ...values) => db.prepare(sql).bind(...values);

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function getPupil(db, actor, reject) {
  if (actor?.rol !== "alumno") reject(403, "La partida aleatoria está reservada al alumnado.");
  const pupil = await prepare(db, `SELECT id,curso,alias_publico AS alias FROM alumnos WHERE id=? AND activo=1`, actor.id).first();
  if (!pupil) reject(403, "Tu acceso a la clase no está activo.");
  if (!pupil.alias) reject(409, "Elige un alias en Mi perfil para buscar una partida.");
  return pupil;
}

function currentQuery(db, pupil, now) {
  return prepare(db, `SELECT c.minutos,c.partida_id AS partidaId,c.vence_en AS venceEn FROM cola_aleatoria c
    LEFT JOIN partidas p ON p.id=c.partida_id
    WHERE c.alumno_id=? AND c.curso=?
      AND ((c.partida_id IS NULL AND c.vence_en>?) OR p.estado IN ('espera','jugando'))`, pupil.id, pupil.curso, now);
}

function view(row) {
  return row ? { buscando: row.partidaId === null, minutos: row.minutos, partidaId: row.partidaId } : idle;
}

function clearOutdated(db, pupil) {
  return prepare(db, `DELETE FROM cola_aleatoria WHERE alumno_id=? AND (
      curso<>? OR (partida_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM partidas WHERE id=cola_aleatoria.partida_id AND estado IN ('espera','jugando')
      ))
    )`, pupil.id, pupil.curso);
}

function saveSearch(db, pupil, minutes, now) {
  return prepare(db, `INSERT INTO cola_aleatoria(alumno_id,curso,minutos,entrada_en,vence_en)
    SELECT id,curso,?,?,? FROM alumnos WHERE id=? AND curso=? AND activo=1 AND alias_publico IS NOT NULL
    ON CONFLICT(alumno_id) DO UPDATE SET
      entrada_en=CASE WHEN cola_aleatoria.minutos=excluded.minutos AND cola_aleatoria.curso=excluded.curso
        THEN cola_aleatoria.entrada_en ELSE excluded.entrada_en END,
      curso=excluded.curso,minutos=excluded.minutos,vence_en=excluded.vence_en
    WHERE cola_aleatoria.partida_id IS NULL`, minutes, now, now + SEARCH_TTL, pupil.id, pupil.curso);
}

function renewSearch(db, pupil, now) {
  return prepare(db, `UPDATE cola_aleatoria SET vence_en=? WHERE alumno_id=? AND curso=? AND partida_id IS NULL
    AND vence_en>? AND vence_en<=?`, now + SEARCH_TTL, pupil.id, pupil.curso, now, now + SEARCH_TTL - RENEW_EVERY);
}

function pairing(db, pupil, now) {
  const matchId = newId();
  const ownWhite = crypto.getRandomValues(new Uint8Array(1))[0] & 1;
  return [
    prepare(db, `INSERT INTO partidas(id,curso,blancas_id,negras_id,minutos,reloj_w,reloj_b,creada_en,actualizada_en)
      SELECT ?,propia.curso,CASE WHEN ? THEN propia.alumno_id ELSE otra.alumno_id END,
        CASE WHEN ? THEN otra.alumno_id ELSE propia.alumno_id END,propia.minutos,propia.minutos*60000,propia.minutos*60000,?,?
      FROM cola_aleatoria propia JOIN cola_aleatoria otra
        ON otra.alumno_id<>propia.alumno_id AND otra.curso=propia.curso AND otra.minutos=propia.minutos
      JOIN alumnos yo ON yo.id=propia.alumno_id AND yo.curso=propia.curso AND yo.activo=1 AND yo.alias_publico IS NOT NULL
      JOIN alumnos rival ON rival.id=otra.alumno_id AND rival.curso=otra.curso AND rival.activo=1 AND rival.alias_publico IS NOT NULL
      WHERE propia.alumno_id=? AND propia.curso=? AND propia.partida_id IS NULL AND propia.vence_en>?
        AND otra.partida_id IS NULL AND otra.vence_en>?
        AND NOT EXISTS (SELECT 1 FROM partidas p WHERE p.torneo_id IS NULL AND p.estado IN ('espera','jugando')
          AND MIN(p.blancas_id,p.negras_id)=MIN(propia.alumno_id,otra.alumno_id)
          AND MAX(p.blancas_id,p.negras_id)=MAX(propia.alumno_id,otra.alumno_id))
      ORDER BY otra.entrada_en,otra.alumno_id LIMIT 1`,
    matchId, ownWhite, ownWhite, now, now, pupil.id, pupil.curso, now, now),
    prepare(db, `UPDATE cola_aleatoria SET partida_id=? WHERE partida_id IS NULL AND alumno_id IN (
      SELECT blancas_id FROM partidas WHERE id=? UNION ALL SELECT negras_id FROM partidas WHERE id=?
    )`, matchId, matchId, matchId),
  ];
}

async function findMatch(db, pupil, minutes) {
  const now = Date.now();
  // In the same transaction, claim both places as soon as the waiting room exists.
  const result = await db.batch([
    prepare(db, "DELETE FROM cola_aleatoria WHERE partida_id IS NULL AND vence_en<=?", now),
    clearOutdated(db, pupil), saveSearch(db, pupil, minutes, now), ...pairing(db, pupil, now), currentQuery(db, pupil, now),
  ]);
  return view(result.at(-1).results[0]);
}

async function status(db, pupil) {
  const now = Date.now();
  const current = await currentQuery(db, pupil, now).first();
  if (current?.partidaId === null && current.venceEn <= now + SEARCH_TTL - RENEW_EVERY) {
    await renewSearch(db, pupil, now).run();
  }
  return view(current);
}

async function cancel(db, pupil) {
  const now = Date.now();
  const [, result] = await db.batch([
    prepare(db, `DELETE FROM cola_aleatoria WHERE alumno_id=? AND partida_id IS NULL`, pupil.id),
    currentQuery(db, pupil, now),
  ]);
  return view(result.results[0]);
}

export async function handleAleatoria(request, db, actor, { json, reject, bodyOf }) {
  const path = new URL(request.url).pathname;
  const method = request.method;
  const isStatus = path === "/api/aleatoria" && method === "GET";
  const isCancel = path === "/api/aleatoria" && method === "DELETE";
  const isSearch = path === "/api/aleatoria/buscar" && method === "POST";
  if (!isStatus && !isCancel && !isSearch) return null;

  const pupil = await getPupil(db, actor, reject);
  if (isStatus) return json(await status(db, pupil));
  if (isCancel) return json(await cancel(db, pupil));
  const { minutos } = await bodyOf(request);
  if (!DURATIONS.has(minutos)) reject(400, "Elige 5, 10 o 30 minutos por jugador.");
  return json(await findMatch(db, pupil, minutos));
}
