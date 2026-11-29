UPDATE reglas
SET monedas = MIN(monedas, CASE tipo
  WHEN 'leccion' THEN 3
  WHEN 'minijuego' THEN 4
  WHEN 'partida' THEN 5
  WHEN 'victoria' THEN 7
  WHEN 'reto' THEN 6
  WHEN 'etapa' THEN 15
END)
WHERE tipo IN ('leccion', 'minijuego', 'partida', 'victoria', 'reto', 'etapa');

CREATE TRIGGER recompensar_partida_completa AFTER UPDATE OF estado ON partidas
WHEN OLD.estado = 'jugando' AND NEW.estado = 'terminada'
  AND NEW.resultado IN ('w', 'b', 'tablas')
  AND length(NEW.jugadas) - length(replace(NEW.jugadas, ' ', '')) >= 7
BEGIN
  INSERT OR IGNORE INTO recompensas (alumno_id, actividad_id, monedas, experiencia)
  SELECT alumno.id, 'partida:' || NEW.id, regla.monedas, 0
  FROM (
    SELECT NEW.blancas_id AS alumno_id, 'w' AS lado
    UNION ALL
    SELECT NEW.negras_id, 'b'
  ) AS participante
  JOIN alumnos AS alumno ON alumno.id = participante.alumno_id AND alumno.activo = 1
  JOIN reglas AS regla ON regla.tipo = CASE WHEN NEW.resultado = participante.lado THEN 'victoria' ELSE 'partida' END;
END;
