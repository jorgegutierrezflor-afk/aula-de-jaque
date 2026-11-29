CREATE TABLE partida_chat_v2 (
  id INTEGER PRIMARY KEY,
  partida_id TEXT NOT NULL REFERENCES partidas(id) ON DELETE CASCADE,
  alumno_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  clave TEXT NOT NULL,
  texto TEXT,
  creada_en INTEGER NOT NULL,
  CHECK(
    (clave='texto' AND texto IS NOT NULL AND length(texto) BETWEEN 1 AND 140)
    OR (texto IS NULL AND clave IN (
      'hola', 'suerte', 'bien', 'gracias', 'revancha', 'saludo', 'sonrisa', 'aplauso', 'ajedrez',
      'pulgar', 'estrella', 'fuego', 'trofeo', 'medalla', 'fiesta', 'confeti', 'brillo', 'idea', 'pensar',
      'ojos', 'sorpresa', 'risa', 'guino', 'lentes', 'corazon', 'choque', 'fuerza', 'mano', 'reloj', 'diana'
    ))
  )
);
INSERT INTO partida_chat_v2 (id,partida_id,alumno_id,clave,creada_en)
  SELECT id,partida_id,alumno_id,clave,creada_en FROM partida_chat;
DROP TABLE partida_chat;
ALTER TABLE partida_chat_v2 RENAME TO partida_chat;
CREATE INDEX partida_chat_por_partida ON partida_chat(partida_id, id DESC);
CREATE INDEX partida_chat_por_autor ON partida_chat(partida_id, alumno_id, creada_en DESC);
CREATE INDEX partida_chat_por_caducidad ON partida_chat(creada_en);

CREATE TABLE partida_pistas (
  partida_id TEXT NOT NULL REFERENCES partidas(id) ON DELETE CASCADE,
  alumno_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  posicion TEXT NOT NULL,
  origen TEXT NOT NULL,
  destino TEXT NOT NULL,
  promocion TEXT CHECK(promocion IN ('q', 'r', 'b', 'n')),
  comentario TEXT NOT NULL,
  PRIMARY KEY(partida_id, alumno_id, posicion)
);
