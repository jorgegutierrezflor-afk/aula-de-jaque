import { ranking } from "./clase.mjs";

const courses = [
  { id: "1a", nombre: "1ºA" },
  { id: "1b", nombre: "1ºB" },
  { id: "2", nombre: "2º" },
  { id: "3", nombre: "3º" },
  { id: "4", nombre: "4º" },
  { id: "5", nombre: "5º" },
  { id: "6a", nombre: "6ºA" },
  { id: "6b", nombre: "6ºB" },
];

const grades = {
  primer: "1", primero: "1", segundo: "2", tercer: "3", tercero: "3", cuarto: "4", quinto: "5", sexto: "6",
};

export function cursoEscolar(curso) {
  if (typeof curso !== "string") return null;
  const compact = curso.replace(/[ºª°]/gu, "").normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
    .replace(/\b(?:curso|clase|grupo|de|primaria)\b/gu, "").replace(/[\s._–—-]/gu, "");
  const number = /^([1-6])(?:o|er|ro|do|to)?([ab])?$/u.exec(compact);
  const word = /^(primer(?:o)?|segundo|tercer(?:o)?|cuarto|quinto|sexto)([ab])?$/u.exec(compact);
  const grade = number?.[1] ?? grades[word?.[1]];
  const letter = number?.[2] ?? word?.[2];
  if (!grade) return null;
  if (grade === "1" || grade === "6") return letter ? grade + letter : null;
  return grade;
}

async function schoolDirectory(db, esDocente) {
  const available = new Map(courses.map((course) => [course.id, {
    ...course, perfiles: 0, partidas: 0, puntos: 0, ...(esDocente ? { alumnos: [] } : {}),
  }]));
  const [ranked, matches] = await Promise.all([
    ranking(db),
    db.prepare(`SELECT curso,COUNT(*) AS total FROM partidas
      WHERE estado='terminada' AND resultado IS NOT NULL GROUP BY curso`).all(),
  ]);

  for (const { curso, alias, puntos, partidas, victorias, puzzles, nivel, nivelCpu } of ranked) {
    const entry = available.get(cursoEscolar(curso));
    if (!entry) continue;
    entry.perfiles += 1;
    entry.puntos += puntos;
    if (esDocente) entry.alumnos.push({ alias, puntos, partidas, victorias, puzzles, nivel, nivelCpu });
  }
  for (const { curso, total } of matches.results) {
    const entry = available.get(cursoEscolar(curso));
    if (entry) entry.partidas += total;
  }
  return { esDocente, clases: Array.from(available.values()) };
}

export async function handleColegio(request, db, actor, { json, reject }) {
  if (new URL(request.url).pathname !== "/api/colegio" || request.method !== "GET") return null;
  if (!actor) reject(401, "Entra con tu código para abrir Otras clases.");
  if (actor.rol === "alumno") {
    const active = await db.prepare("SELECT id FROM alumnos WHERE id=? AND activo=1").bind(actor.id).first();
    if (!active) reject(403, "Tu acceso al colegio no está activo.");
  } else if (actor.rol !== "docente") {
    reject(403, "Esta página requiere una sesión del colegio.");
  }
  return json(await schoolDirectory(db, actor.rol === "docente"));
}
