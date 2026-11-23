-- Auditoría de las escrituras (Parte 6, C9; AM-05 repudio; refuerzos V3 y V4). Una fila por llamada a una
-- herramienta de escritura: quién (identificador interno, nunca un nombre), qué acción y herramienta, sobre
-- qué tarea, con qué resultado y cuándo, más la referencia de correlación si hubo un error interno. Nunca el
-- título, la descripción, los argumentos ni tokens: no hay columnas para ellos.
CREATE TABLE app.audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL,
  subject uuid,
  action text NOT NULL CHECK (action IN ('crear', 'completar', 'editar', 'borrar')),
  tool text NOT NULL CHECK (tool ~ '^[a-z_]{1,64}$'),
  resource uuid,
  result text NOT NULL CHECK (result IN ('correcto', 'denegado', 'rechazado', 'error')),
  code text CHECK (code IS NULL OR code ~ '^[a-z_]{1,64}$'),
  correlation uuid
);

CREATE INDEX audit_events_subject_idx ON app.audit_events (subject, occurred_at);
CREATE INDEX audit_events_occurred_at_idx ON app.audit_events (occurred_at);

-- Solo inserción: nadie modifica ni borra filas, ni la aplicación ni el dueño del esquema. La única
-- excepción es la purga por fecha de corte (controles de retención del refuerzo V4; el plazo lo fija la
-- política de retención en la Parte 10). Límite conocido: un rol que pueda ejecutar SQL arbitrario puede
-- imitar la purga o quitar el trigger; la separación de privilegios del rol de la aplicación en producción
-- llega con la Parte 8.
CREATE FUNCTION app.audit_events_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.audit_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'La auditoría es de solo inserción';
END;
$$;

CREATE TRIGGER audit_events_append_only
BEFORE UPDATE OR DELETE ON app.audit_events
FOR EACH ROW EXECUTE FUNCTION app.audit_events_append_only();

CREATE TRIGGER audit_events_no_truncate
BEFORE TRUNCATE ON app.audit_events
FOR EACH STATEMENT EXECUTE FUNCTION app.audit_events_append_only();

-- Purga de las entradas anteriores a la fecha de corte, que debe estar en el pasado. Devuelve cuántas
-- filas ha borrado.
CREATE FUNCTION app.purge_audit_events(cutoff timestamptz) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
  borradas bigint;
BEGIN
  IF cutoff > now() THEN
    RAISE EXCEPTION 'La fecha de corte de la purga debe estar en el pasado';
  END IF;
  PERFORM set_config('app.audit_purge', 'on', true);
  DELETE FROM app.audit_events WHERE occurred_at < cutoff;
  GET DIAGNOSTICS borradas = ROW_COUNT;
  PERFORM set_config('app.audit_purge', 'off', true);
  RETURN borradas;
END;
$$;
