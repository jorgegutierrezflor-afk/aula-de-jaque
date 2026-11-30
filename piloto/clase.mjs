const PRESENCE_MS = 75_000;
const DURATIONS = new Set([5, 10, 30]);
const NAME = /^[\p{L}\p{N}][\p{L}\p{M}\p{N} .,'’()¿?¡!–-]{0,49}$/u;

const prepare = (db, sql, ...args) => db.prepare(sql).bind(...args);
const first = (db, sql, ...args) => prepare(db, sql, ...args).first();
const rows = async (db, sql, ...args) => (await prepare(db, sql, ...args).all()).results;

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function getClassmate(db, actor, reject) {
  if (actor?.rol !== "alumno") reject(403, "La sala está reservada a tu clase.");
  const pupil = await first(db, `SELECT id,curso,alias_publico AS alias FROM alumnos
    WHERE id=? AND activo=1`, actor.id);
  if (!pupil) reject(403, "Tu acceso a la clase no está activo.");
  if (!pupil.alias) reject(409, "Elige un alias en Mi perfil para entrar en la sala de clase.");
  return pupil;
}

async function recordPresence(db, pupil) {
  const now = Date.now();
  await prepare(db, `INSERT INTO clase_presencia(alumno_id,ultima_en)
    SELECT id,? FROM alumnos WHERE id=? AND activo=1 AND curso=? AND alias_publico IS NOT NULL
    ON CONFLICT(alumno_id) DO UPDATE SET ultima_en=excluded.ultima_en
    WHERE clase_presencia.ultima_en <= ?`, now, pupil.id, pupil.curso, now - 15_000).run();
}

function classmates(db, pupil) {
  return rows(db, `SELECT a.id,a.alias_publico AS alias FROM clase_presencia p JOIN alumnos a ON a.id=p.alumno_id
    WHERE a.curso=? AND a.activo=1 AND a.alias_publico IS NOT NULL AND a.id<>? AND p.ultima_en>?
    ORDER BY a.alias_publico COLLATE NOCASE,a.numero,a.id`, pupil.curso, pupil.id, Date.now() - PRESENCE_MS);
}

export async function ranking(db, course = null, studentId = null) {
  const scope = (column) => course === null ? "" : "AND " + column + "=?";
  const args = course === null ? [] : [course];
  const cpu = await first(db, "SELECT 1 AS disponible FROM sqlite_master WHERE type='table' AND name='cpu_progreso'");
  return rows(db, `WITH resultados AS (
      SELECT blancas_id AS alumno_id, CASE resultado WHEN 'w' THEN 3 WHEN 'tablas' THEN 2 ELSE 1 END AS puntos,
        CASE resultado WHEN 'w' THEN 1 ELSE 0 END AS victoria
      FROM partidas WHERE estado='terminada' AND resultado IS NOT NULL ${scope("curso")} AND (? IS NULL OR blancas_id=?)
      UNION ALL
      SELECT negras_id, CASE resultado WHEN 'b' THEN 3 WHEN 'tablas' THEN 2 ELSE 1 END,
        CASE resultado WHEN 'b' THEN 1 ELSE 0 END
      FROM partidas WHERE estado='terminada' AND resultado IS NOT NULL ${scope("curso")} AND (? IS NULL OR negras_id=?)
    ), partidas_por_alumno AS (
      SELECT alumno_id,COUNT(*) AS partidas,SUM(puntos) AS puntuacion,SUM(victoria) AS victorias
      FROM resultados GROUP BY alumno_id
    ), problemas_por_alumno AS (
      SELECT p.alumno_id,COUNT(*) AS puzzles
      FROM puzzles_resueltos p JOIN alumnos a ON a.id=p.alumno_id WHERE (? IS NULL OR a.id=?) ${scope("a.curso")} GROUP BY p.alumno_id
    )
    SELECT a.curso,a.alias_publico AS alias, a.puntos+COALESCE(r.puntuacion,0)+2*COALESCE(p.puzzles,0)+2*CAST(a.experiencia/50 AS INTEGER) AS puntos,
      COALESCE(r.partidas,0) AS partidas,COALESCE(r.victorias,0) AS victorias,COALESCE(p.puzzles,0) AS puzzles,
      1+CAST(a.experiencia/50 AS INTEGER) AS nivel,${cpu ? "COALESCE(c.nivel,1)" : "1"} AS nivelCpu
    FROM alumnos a LEFT JOIN partidas_por_alumno r ON r.alumno_id=a.id
      LEFT JOIN problemas_por_alumno p ON p.alumno_id=a.id
      ${cpu ? "LEFT JOIN cpu_progreso c ON c.alumno_id=a.id" : ""}
    WHERE a.activo=1 AND a.alias_publico IS NOT NULL ${scope("a.curso")} AND (? IS NULL OR a.id=?)
    ORDER BY puntos DESC,victorias DESC,puzzles DESC,a.alias_publico COLLATE NOCASE,a.numero,a.id`,
  ...args, studentId, studentId, ...args, studentId, studentId, studentId, studentId, ...args, ...args, studentId, studentId);
}

export async function resumenDeClase(db, actor) {
  const installed = await first(db, "SELECT COUNT(*) AS total FROM sqlite_master WHERE type='table' AND name IN ('partidas','puzzles_resueltos')");
  if (installed.total !== 2) return null;
  return (await ranking(db, actor.grupo, actor.id))[0] || null;
}

function publicMatch(match) {
  const blancas = { id: match.blancasId, alias: match.blancasAlias };
  const negras = { id: match.negrasId, alias: match.negrasAlias };
  const ganador = match.resultado === "w" ? blancas.id : match.resultado === "b" ? negras.id : null;
  return { id: match.id, ronda: match.ronda, blancas, negras, estado: match.estado, resultado: match.resultado, ganador };
}

function standings(members, matches) {
  const scores = new Map(members.map(({ id, alias }) => [id, { id, alias, puntos: 0, partidas: 0, victorias: 0 }]));
  for (const match of matches) {
    if (match.estado !== "terminada" || !match.resultado) continue;
    for (const [color, id] of [["w", match.blancasId], ["b", match.negrasId]]) {
      const score = scores.get(id);
      if (!score) continue;
      score.partidas += 1;
      if (match.resultado === color) {
        score.victorias += 1;
        score.puntos += 1;
      } else if (match.resultado === "tablas") score.puntos += 0.5;
    }
  }
  return Array.from(scores.values()).sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias || a.alias.localeCompare(b.alias, "es"));
}

async function tournamentViews(db, pupil, id = null) {
  const scope = [pupil.curso, id, id];
  const result = await db.batch([
    prepare(db, `SELECT t.id,t.nombre,t.minutos,t.creador_id AS creadorId,a.alias_publico AS creadorAlias,t.inicio_id AS inicio
      FROM torneos t LEFT JOIN alumnos a ON a.id=t.creador_id AND a.activo=1 AND a.curso=t.curso
      WHERE t.curso=? AND (? IS NULL OR t.id=?) AND (t.inicio_id IS NOT NULL OR a.alias_publico IS NOT NULL)
      ORDER BY (t.inicio_id IS NULL) DESC,t.creado_en DESC,t.id`, ...scope),
    prepare(db, `SELECT i.torneo_id AS torneoId,a.id,a.alias_publico AS alias
      FROM torneo_inscritos i JOIN torneos t ON t.id=i.torneo_id JOIN alumnos a ON a.id=i.alumno_id
      WHERE t.curso=? AND (? IS NULL OR t.id=?) AND a.curso=t.curso AND a.activo=1 AND a.alias_publico IS NOT NULL
      ORDER BY i.inscrito_en,a.numero,a.id`, ...scope),
    prepare(db, `SELECT f.torneo_id AS torneoId,f.ronda,p.id,p.estado,p.resultado,p.blancas_id AS blancasId,p.negras_id AS negrasId,
        b.alias_publico AS blancasAlias,n.alias_publico AS negrasAlias
      FROM torneo_partidas f JOIN torneos t ON t.id=f.torneo_id JOIN partidas p ON p.id=f.partida_id
      LEFT JOIN alumnos b ON b.id=p.blancas_id AND b.activo=1 AND b.curso=t.curso
      LEFT JOIN alumnos n ON n.id=p.negras_id AND n.activo=1 AND n.curso=t.curso
      WHERE t.curso=? AND (? IS NULL OR t.id=?) ORDER BY f.ronda,p.id`, ...scope),
  ]);
  const [events, registrations, matches] = result.map((entry) => entry.results);
  return events.map((event) => {
    const people = registrations.filter((entry) => entry.torneoId === event.id).map(({ id, alias }) => ({ id, alias }));
    const fixtures = matches.filter((match) => match.torneoId === event.id);
    const pending = fixtures.some(({ estado }) => estado === "espera" || estado === "jugando");
    const estado = !event.inicio ? "abierto" : pending ? "en-curso" : "finalizado";
    return {
      id: event.id, nombre: event.nombre, minutos: event.minutos, estado,
      creador: event.creadorId === pupil.id,
      organizador: event.creadorAlias ? { id: event.creadorId, alias: event.creadorAlias } : null,
      inscrito: people.some((person) => person.id === pupil.id),
      participantes: people,
      partidas: fixtures.filter((match) => match.blancasAlias && match.negrasAlias).map(publicMatch),
      clasificacion: standings(people, fixtures),
    };
  });
}

async function tournamentView(db, pupil, id, reject) {
  const [torneo] = await tournamentViews(db, pupil, id);
  if (!torneo) reject(404, "No encontramos ese torneo en tu clase.");
  return { torneo };
}

async function createTournament(db, pupil, body, reject) {
  const nombre = typeof body.nombre === "string" ? body.nombre.normalize("NFC").trim().replace(/ +/g, " ") : "";
  if (!NAME.test(nombre)) reject(400, "Escribe un nombre de hasta 50 letras, números o signos sencillos.");
  if (!DURATIONS.has(body.minutos)) reject(400, "Elige partidas de 5, 10 o 30 minutos.");
  const id = newId();
  const now = Date.now();
  const [created] = await db.batch([
    prepare(db, `INSERT INTO torneos(id,curso,nombre,minutos,creador_id,creado_en)
      SELECT ?,curso,?,?,id,? FROM alumnos WHERE id=? AND curso=? AND activo=1 AND alias_publico IS NOT NULL`,
    id, nombre, body.minutos, now, pupil.id, pupil.curso),
    prepare(db, `INSERT INTO torneo_inscritos(torneo_id,alumno_id,inscrito_en)
      SELECT id,creador_id,? FROM torneos WHERE id=?`, now, id),
  ]);
  if (!created.meta.changes) reject(403, "Tu acceso a la clase no está activo.");
  return tournamentView(db, pupil, id, reject);
}

async function joinTournament(db, pupil, id, reject) {
  const current = await tournamentView(db, pupil, id, reject);
  if (current.torneo.inscrito) return current;
  if (current.torneo.estado !== "abierto") reject(409, "El torneo ya ha empezado.");
  const change = await prepare(db, `INSERT OR IGNORE INTO torneo_inscritos(torneo_id,alumno_id,inscrito_en)
    SELECT t.id,a.id,? FROM torneos t JOIN alumnos a ON a.id=? JOIN alumnos c ON c.id=t.creador_id
    WHERE t.id=? AND t.curso=? AND t.inicio_id IS NULL AND a.curso=t.curso AND a.activo=1
      AND a.alias_publico IS NOT NULL AND c.curso=t.curso AND c.activo=1 AND c.alias_publico IS NOT NULL
      AND (SELECT COUNT(*) FROM torneo_inscritos i WHERE i.torneo_id=t.id)<8`,
  Date.now(), pupil.id, id, pupil.curso).run();
  const latest = await tournamentView(db, pupil, id, reject);
  if (!change.meta.changes && !latest.torneo.inscrito) {
    reject(409, latest.torneo.estado === "abierto" ? "El torneo ya tiene ocho plazas ocupadas." : "El torneo ya ha empezado.");
  }
  return latest;
}

async function leaveTournament(db, pupil, id, reject) {
  const { torneo } = await tournamentView(db, pupil, id, reject);
  if (torneo.estado !== "abierto") reject(409, "El torneo ya ha empezado.");
  const change = await prepare(db, `DELETE FROM torneo_inscritos WHERE torneo_id=? AND alumno_id=?
    AND EXISTS (SELECT 1 FROM torneos t WHERE t.id=? AND t.curso=? AND t.inicio_id IS NULL)`, id, pupil.id, id, pupil.curso).run();
  const latest = await tournamentView(db, pupil, id, reject);
  if (!change.meta.changes && latest.torneo.inscrito) reject(409, "El torneo ya ha empezado.");
  return latest;
}

function roundRobin(players) {
  const wheel = players.map((_id, index) => index);
  if (wheel.length % 2 === 1) wheel.push(null);
  const fixtures = [];
  // Rotate everyone except the first player. Each pair appears exactly once.
  for (let round = 1; round < wheel.length; round += 1) {
    for (let index = 0; index < wheel.length / 2; index += 1) {
      const firstPosition = wheel[index];
      const secondPosition = wheel[wheel.length - index - 1];
      if (firstPosition === null || secondPosition === null) continue;
      const distance = (secondPosition - firstPosition + players.length) % players.length;
      const firstWhite = distance * 2 < players.length || (distance * 2 === players.length && firstPosition < secondPosition);
      const [white, black] = firstWhite ? [firstPosition, secondPosition] : [secondPosition, firstPosition];
      fixtures.push({ id: newId(), ronda: round, blancas: players[white], negras: players[black] });
    }
    wheel.splice(1, 0, wheel.pop());
  }
  return fixtures;
}

async function startTournament(db, pupil, id, reject) {
  const { torneo } = await tournamentView(db, pupil, id, reject);
  if (!torneo.creador) reject(403, "Solo puede empezar el torneo quien lo creó.");
  if (torneo.estado !== "abierto") reject(409, "El torneo ya ha empezado.");
  const players = torneo.participantes.map((person) => person.id);
  if (players.length < 2) reject(409, "Hacen falta al menos dos participantes con acceso activo.");
  const fixtures = JSON.stringify(roundRobin(players));
  const start = newId();
  const now = Date.now();
  const clock = torneo.minutos * 60_000;
  const [updated] = await db.batch([
    prepare(db, `UPDATE torneos SET inicio_id=? WHERE id=? AND curso=? AND creador_id=? AND inicio_id IS NULL
      AND EXISTS (SELECT 1 FROM alumnos c WHERE c.id=torneos.creador_id AND c.curso=torneos.curso AND c.activo=1 AND c.alias_publico IS NOT NULL)
      AND (SELECT COUNT(*) FROM torneo_inscritos i JOIN alumnos a ON a.id=i.alumno_id WHERE i.torneo_id=torneos.id
        AND a.activo=1 AND a.curso=torneos.curso AND a.alias_publico IS NOT NULL)=?
      AND NOT EXISTS (SELECT 1 FROM torneo_inscritos i JOIN alumnos a ON a.id=i.alumno_id WHERE i.torneo_id=torneos.id
        AND a.activo=1 AND a.curso=torneos.curso AND a.alias_publico IS NOT NULL AND i.alumno_id NOT IN (SELECT value FROM json_each(?)))`,
    start, id, pupil.curso, pupil.id, players.length, JSON.stringify(players)),
    prepare(db, `INSERT INTO partidas(id,curso,blancas_id,negras_id,minutos,reloj_w,reloj_b,creada_en,actualizada_en,torneo_id)
      SELECT json_extract(j.value,'$.id'),t.curso,json_extract(j.value,'$.blancas'),json_extract(j.value,'$.negras'),t.minutos,?,?,?, ?,t.id
      FROM torneos t CROSS JOIN json_each(?) j WHERE t.id=? AND t.inicio_id=?`, clock, clock, now, now, fixtures, id, start),
    prepare(db, `INSERT INTO torneo_partidas(torneo_id,partida_id,ronda)
      SELECT t.id,json_extract(j.value,'$.id'),json_extract(j.value,'$.ronda') FROM torneos t CROSS JOIN json_each(?) j
      WHERE t.id=? AND t.inicio_id=?`, fixtures, id, start),
  ]);
  if (!updated.meta.changes) reject(409, "El torneo o las inscripciones han cambiado. Vuelve a abrirlo.");
  return tournamentView(db, pupil, id, reject);
}

export async function handleClase(request, db, actor, { json, reject, bodyOf }) {
  const { pathname } = new URL(request.url);
  const method = request.method;
  const tournament = pathname.match(/^\/api\/torneos\/([a-f0-9]{24})(?:\/(unirse|salir|iniciar))?$/);
  const pupil = await getClassmate(db, actor, reject);
  if (pathname === "/api/clase/presencia" && method === "POST") {
    await recordPresence(db, pupil);
    return json({ ok: true });
  }
  if (pathname === "/api/clase" && method === "GET") {
    const [companions, places, tournaments] = await Promise.all([
      classmates(db, pupil), ranking(db, pupil.curso), tournamentViews(db, pupil),
    ]);
    return json({ enLinea: companions.length, compañeros: companions, ranking: places, torneos: tournaments });
  }
  if (pathname === "/api/torneos" && method === "POST") {
    return json(await createTournament(db, pupil, await bodyOf(request), reject), 201);
  }
  if (tournament && method === "GET" && !tournament[2]) return json(await tournamentView(db, pupil, tournament[1], reject));
  if (tournament && method === "POST") {
    const [, id, action] = tournament;
    if (action === "unirse") return json(await joinTournament(db, pupil, id, reject));
    if (action === "salir") return json(await leaveTournament(db, pupil, id, reject));
    if (action === "iniciar") return json(await startTournament(db, pupil, id, reject));
  }
  return null;
}
