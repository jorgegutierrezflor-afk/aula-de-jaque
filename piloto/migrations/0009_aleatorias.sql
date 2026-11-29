CREATE TABLE cola_aleatoria (
  alumno_id TEXT PRIMARY KEY REFERENCES alumnos(id) ON DELETE CASCADE,
  curso TEXT NOT NULL,
  minutos INTEGER NOT NULL CHECK(minutos IN (5, 10, 30)),
  entrada_en INTEGER NOT NULL,
  vence_en INTEGER NOT NULL,
  partida_id TEXT REFERENCES partidas(id) ON DELETE CASCADE
);

CREATE INDEX cola_aleatoria_por_curso ON cola_aleatoria(curso, minutos, entrada_en, alumno_id)
  WHERE partida_id IS NULL;
CREATE INDEX cola_aleatoria_por_vencimiento ON cola_aleatoria(vence_en)
  WHERE partida_id IS NULL;
CREATE INDEX cola_aleatoria_por_partida ON cola_aleatoria(partida_id)
  WHERE partida_id IS NOT NULL;
