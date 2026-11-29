CREATE TABLE partidas (
  id TEXT PRIMARY KEY,
  curso TEXT NOT NULL,
  blancas_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  negras_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  minutos INTEGER NOT NULL CHECK(minutos IN (5, 10, 30)),
  estado TEXT NOT NULL DEFAULT 'espera' CHECK(estado IN ('espera', 'jugando', 'terminada', 'rechazada')),
  resultado TEXT CHECK(resultado IN ('w', 'b', 'tablas')),
  motivo TEXT,
  fen TEXT NOT NULL DEFAULT 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  turno TEXT NOT NULL DEFAULT 'w' CHECK(turno IN ('w', 'b')),
  revision INTEGER NOT NULL DEFAULT 0,
  jugadas TEXT NOT NULL DEFAULT '',
  posiciones TEXT NOT NULL DEFAULT '{}',
  reloj_w INTEGER NOT NULL CHECK(reloj_w >= 0),
  reloj_b INTEGER NOT NULL CHECK(reloj_b >= 0),
  medido_en INTEGER,
  lista_w INTEGER NOT NULL DEFAULT 0 CHECK(lista_w IN (0, 1)),
  lista_b INTEGER NOT NULL DEFAULT 0 CHECK(lista_b IN (0, 1)),
  creada_en INTEGER NOT NULL,
  actualizada_en INTEGER NOT NULL,
  torneo_id TEXT,
  CHECK(blancas_id <> negras_id)
);
CREATE INDEX partidas_por_blancas ON partidas(blancas_id, actualizada_en DESC);
CREATE INDEX partidas_por_negras ON partidas(negras_id, actualizada_en DESC);
CREATE INDEX partidas_por_curso ON partidas(curso, estado);
CREATE INDEX partidas_por_torneo ON partidas(torneo_id) WHERE torneo_id IS NOT NULL;
CREATE INDEX partidas_por_vencer ON partidas(medido_en + CASE turno WHEN 'w' THEN reloj_w ELSE reloj_b END)
  WHERE estado='jugando';
CREATE INDEX partidas_por_caducar ON partidas(creada_en) WHERE estado='espera' AND torneo_id IS NULL;
CREATE UNIQUE INDEX partidas_reto_activo
  ON partidas(MIN(blancas_id, negras_id), MAX(blancas_id, negras_id))
  WHERE estado IN ('espera', 'jugando') AND torneo_id IS NULL;

CREATE TABLE partida_chat (
  id INTEGER PRIMARY KEY,
  partida_id TEXT NOT NULL REFERENCES partidas(id) ON DELETE CASCADE,
  alumno_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  clave TEXT NOT NULL CHECK(clave IN ('hola', 'suerte', 'bien', 'gracias', 'revancha', 'saludo', 'sonrisa', 'aplauso', 'ajedrez')),
  creada_en INTEGER NOT NULL
);
CREATE INDEX partida_chat_por_partida ON partida_chat(partida_id, id DESC);
CREATE INDEX partida_chat_por_autor ON partida_chat(partida_id, alumno_id, creada_en DESC);
CREATE INDEX partida_chat_por_caducidad ON partida_chat(creada_en);
