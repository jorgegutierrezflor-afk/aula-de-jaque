CREATE TABLE clase_presencia (
  alumno_id TEXT PRIMARY KEY REFERENCES alumnos(id) ON DELETE CASCADE,
  ultima_en INTEGER NOT NULL
);

CREATE TABLE torneos (
  id TEXT PRIMARY KEY,
  curso TEXT NOT NULL,
  nombre TEXT NOT NULL CHECK(length(nombre) BETWEEN 1 AND 50),
  minutos INTEGER NOT NULL CHECK(minutos IN (5, 10, 30)),
  creador_id TEXT REFERENCES alumnos(id) ON DELETE SET NULL,
  creado_en INTEGER NOT NULL,
  inicio_id TEXT UNIQUE
);
CREATE INDEX torneos_por_curso ON torneos(curso, creado_en DESC);

CREATE TABLE torneo_inscritos (
  torneo_id TEXT NOT NULL REFERENCES torneos(id) ON DELETE CASCADE,
  alumno_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  inscrito_en INTEGER NOT NULL,
  PRIMARY KEY(torneo_id, alumno_id)
);
CREATE INDEX inscripciones_por_alumno ON torneo_inscritos(alumno_id);

CREATE TABLE torneo_partidas (
  torneo_id TEXT NOT NULL REFERENCES torneos(id) ON DELETE CASCADE,
  partida_id TEXT NOT NULL REFERENCES partidas(id) ON DELETE CASCADE,
  ronda INTEGER NOT NULL CHECK(ronda BETWEEN 1 AND 7),
  PRIMARY KEY(torneo_id, partida_id),
  UNIQUE(partida_id)
);
