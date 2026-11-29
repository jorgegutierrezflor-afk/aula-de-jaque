CREATE TABLE puzzles_resueltos (
  alumno_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  puzzle_id TEXT NOT NULL,
  resuelto_en INTEGER NOT NULL,
  PRIMARY KEY (alumno_id, puzzle_id)
);
