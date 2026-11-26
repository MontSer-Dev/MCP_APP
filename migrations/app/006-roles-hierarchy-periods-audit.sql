-- PROPUESTA pendiente de aprobación (Parte 10, T3b; ADR-005; S2, S3, S4). No se aplica hasta que la apruebe
-- el responsable del proyecto. Crea: asociaciones técnico -> responsable con historial, periodos de mes y
-- auditoría de cambios con valor anterior y nuevo. No toca datos existentes ni borra nada.

-- 1. La fuente del rol es el token de Keycloak (ADR-005). La columna app.users.rol no se lee en ningún sitio.
COMMENT ON COLUMN app.users.rol IS 'SIN USO: el rol sale del token de Keycloak (ADR-005). No leer.';

-- 2. Asociaciones técnico -> responsable con historial (S3). Intervalo [valid_from, valid_to): valid_to es
-- exclusivo y NULL significa «vigente». Cada técnico tiene como mucho un responsable en cada fecha, nadie se
-- asocia consigo mismo y un responsable no puede estar a cargo de otro responsable (un solo nivel). La base
-- de datos no conoce los roles (vienen del token), así que el «un solo nivel» se impone así: una persona no
-- puede ser a la vez técnico y responsable de asociaciones que se solapen en fechas.
CREATE TABLE app.team_assignments (
  id uuid PRIMARY KEY,
  tecnico_id uuid NOT NULL REFERENCES app.users (tecnico_id),
  responsable_id uuid NOT NULL REFERENCES app.users (tecnico_id),
  valid_from date NOT NULL,
  valid_to date,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES app.users (tecnico_id),
  CHECK (tecnico_id <> responsable_id),
  CHECK (valid_to IS NULL OR valid_to > valid_from)
);

CREATE INDEX team_assignments_tecnico_idx ON app.team_assignments (tecnico_id, valid_from);
CREATE INDEX team_assignments_responsable_idx ON app.team_assignments (responsable_id, valid_from);

CREATE FUNCTION app.team_assignments_check() RETURNS trigger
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
  LOCK TABLE app.team_assignments IN SHARE ROW EXCLUSIVE MODE;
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

CREATE TRIGGER team_assignments_check
BEFORE INSERT OR UPDATE OR DELETE ON app.team_assignments
FOR EACH ROW EXECUTE FUNCTION app.team_assignments_check();

-- 3. Periodos de mes (D11). Sin fila, el mes está abierto. Cerrar o reabrir actualiza la fila y deja
-- su rastro en app.audit_changes.
CREATE TABLE app.month_periods (
  month date PRIMARY KEY CHECK (month = date_trunc('month', month)::date),
  state text NOT NULL CHECK (state IN ('abierto', 'cerrado')),
  changed_at timestamptz NOT NULL,
  changed_by uuid NOT NULL REFERENCES app.users (tecnico_id)
);

-- 4. Auditoría de cambios con valor anterior y nuevo (S4). Solo inserción, como app.audit_events.
-- `reason` es obligatorio cuando Dirección consulta el detalle por técnico (D2). before y after no pueden
-- contener tokens ni nombres; el plazo de conservación se fija con las obligaciones del RGPD (S7).
CREATE TABLE app.audit_changes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL,
  actor uuid NOT NULL,
  action text NOT NULL CHECK (
    action IN ('corregir', 'borrar', 'cerrar_mes', 'reabrir_mes', 'consultar_detalle', 'cambiar_asociacion')
  ),
  resource_type text NOT NULL CHECK (resource_type IN ('tarea', 'periodo', 'asociacion', 'consulta')),
  resource text CHECK (resource IS NULL OR char_length(resource) <= 64),
  before jsonb,
  after jsonb,
  reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 500),
  correlation uuid,
  CHECK (action <> 'consultar_detalle' OR reason IS NOT NULL)
);

CREATE INDEX audit_changes_actor_idx ON app.audit_changes (actor, occurred_at);
CREATE INDEX audit_changes_resource_idx ON app.audit_changes (resource_type, resource, occurred_at);

CREATE FUNCTION app.audit_changes_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'La auditoría de cambios es de solo inserción';
END;
$$;

CREATE TRIGGER audit_changes_append_only
BEFORE UPDATE OR DELETE ON app.audit_changes
FOR EACH ROW EXECUTE FUNCTION app.audit_changes_append_only();

CREATE TRIGGER audit_changes_no_truncate
BEFORE TRUNCATE ON app.audit_changes
FOR EACH STATEMENT EXECUTE FUNCTION app.audit_changes_append_only();
