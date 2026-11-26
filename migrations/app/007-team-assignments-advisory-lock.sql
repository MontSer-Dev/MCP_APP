-- Parte 10, aviso A2 del verificador independiente (reproducido: PostgreSQL responde 40P01, deadlock).
-- La función de la migración 006 serializaba las altas con LOCK TABLE ... SHARE ROW EXCLUSIVE dentro de un
-- trigger por fila. Cada alta ya tiene ROW EXCLUSIVE sobre la tabla, que choca con ese modo: dos altas a la vez
-- se esperaban entre sí y PostgreSQL cancelaba una. Se sustituye por un bloqueo asesor de transacción, que no
-- choca con los bloqueos de fila: las altas se ponen en cola de una en una y cada una ve lo que confirmó la
-- anterior (READ COMMITTED toma una instantánea nueva por consulta). Es la misma función que la de la 006
-- con una sola línea cambiada; las reglas no cambian.
CREATE OR REPLACE FUNCTION app.team_assignments_check() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'El historial de asociaciones no se borra';
  END IF;
  IF TG_OP = 'UPDATE' AND (
    NEW.id IS DISTINCT FROM OLD.id
    OR NEW.tecnico_id IS DISTINCT FROM OLD.tecnico_id
    OR NEW.responsable_id IS DISTINCT FROM OLD.responsable_id
    OR NEW.valid_from IS DISTINCT FROM OLD.valid_from
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR OLD.valid_to IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Una asociación solo puede cerrarse (fijar valid_to una vez)';
  END IF;
  -- Dos cambios simultáneos no pueden saltarse las comprobaciones de abajo: se serializan las escrituras.
  PERFORM pg_advisory_xact_lock(hashtext('app.team_assignments'));
  IF EXISTS (
    SELECT 1 FROM app.team_assignments AS a
    WHERE a.tecnico_id = NEW.tecnico_id AND a.id <> NEW.id
      AND daterange(a.valid_from, a.valid_to, '[)') && daterange(NEW.valid_from, NEW.valid_to, '[)')
  ) THEN
    RAISE EXCEPTION 'El técnico ya tiene un responsable en esas fechas';
  END IF;
  IF EXISTS (
    SELECT 1 FROM app.team_assignments AS a
    WHERE a.id <> NEW.id
      AND (a.tecnico_id = NEW.responsable_id OR a.responsable_id = NEW.tecnico_id)
      AND daterange(a.valid_from, a.valid_to, '[)') && daterange(NEW.valid_from, NEW.valid_to, '[)')
  ) THEN
    RAISE EXCEPTION 'Un responsable no puede estar a cargo de otro responsable';
  END IF;
  RETURN NEW;
END;
$$;
