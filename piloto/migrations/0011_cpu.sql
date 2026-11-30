CREATE TABLE cpu_progreso (
  alumno_id TEXT PRIMARY KEY REFERENCES alumnos(id) ON DELETE CASCADE,
  nivel INTEGER NOT NULL CHECK(nivel BETWEEN 1 AND 50),
  partidas INTEGER NOT NULL CHECK(partidas >= 0),
  victorias INTEGER NOT NULL CHECK(victorias BETWEEN 0 AND partidas),
  derrotas_seguidas INTEGER NOT NULL CHECK(derrotas_seguidas IN (0, 1))
);

CREATE TABLE cpu_resultados (
  alumno_id TEXT NOT NULL REFERENCES alumnos(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  huella TEXT NOT NULL,
  nivel INTEGER NOT NULL CHECK(nivel BETWEEN 1 AND 50),
  resultado TEXT NOT NULL CHECK(resultado IN ('victoria', 'derrota', 'tablas')),
  PRIMARY KEY(alumno_id, id)
);

CREATE TRIGGER cpu_registrar_resultado AFTER INSERT ON cpu_resultados BEGIN
  INSERT INTO cpu_progreso (alumno_id,nivel,partidas,victorias,derrotas_seguidas)
  VALUES (NEW.alumno_id,
    CASE WHEN NEW.nivel=1 AND NEW.resultado='victoria' THEN 2 ELSE 1 END,
    1, NEW.resultado='victoria', NEW.nivel=1 AND NEW.resultado='derrota')
  ON CONFLICT(alumno_id) DO UPDATE SET
    nivel=CASE
      WHEN NEW.nivel<>cpu_progreso.nivel THEN cpu_progreso.nivel
      WHEN NEW.resultado='victoria' THEN MIN(cpu_progreso.nivel+1, 50)
      WHEN NEW.resultado='derrota' AND cpu_progreso.derrotas_seguidas=1 THEN MAX(cpu_progreso.nivel-1, 1)
      ELSE cpu_progreso.nivel END,
    partidas=cpu_progreso.partidas+1,
    victorias=cpu_progreso.victorias+(NEW.resultado='victoria'),
    derrotas_seguidas=CASE
      WHEN NEW.nivel<>cpu_progreso.nivel THEN cpu_progreso.derrotas_seguidas
      WHEN NEW.resultado='derrota' AND cpu_progreso.derrotas_seguidas=0 THEN 1
      ELSE 0 END;
END;
