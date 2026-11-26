-- Parte 10, aviso A5 (decisión L24: se mantienen los valores anterior y nuevo, texto libre incluido, y se
-- añade una purga por fecha). Igual que la de app.audit_events (migraciones 003 y 004): borra las entradas
-- anteriores a una fecha de corte que debe estar en el pasado y devuelve cuántas ha borrado. NO fija ningún
-- plazo de conservación: la fecha de corte la elige quien la ejecute, y el plazo lo decide la persona
-- responsable con el DPO o el asesor legal (docs/privacidad/rgpd-parte-10.md, O-6).
--
-- El trigger sigue impidiendo UPDATE, TRUNCATE y cualquier DELETE a mano: solo deja borrar mientras la purga
-- tiene activada la marca de la transacción. La función solo la puede ejecutar el dueño del esquema; el rol
-- de la aplicación no tiene DELETE (migraciones 004 y 005) ni EXECUTE (REVOKE de abajo).
CREATE OR REPLACE FUNCTION app.audit_changes_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.audit_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'La auditoría de cambios es de solo inserción';
END;
$$;

CREATE FUNCTION app.purge_audit_changes(cutoff timestamptz) RETURNS bigint
LANGUAGE plpgsql AS $$
DECLARE
  borradas bigint;
BEGIN
  IF cutoff > now() THEN
    RAISE EXCEPTION 'La fecha de corte de la purga debe estar en el pasado';
  END IF;
  PERFORM set_config('app.audit_purge', 'on', true);
  DELETE FROM app.audit_changes WHERE occurred_at < cutoff;
  GET DIAGNOSTICS borradas = ROW_COUNT;
  PERFORM set_config('app.audit_purge', 'off', true);
  RETURN borradas;
END;
$$;

-- PostgreSQL da EXECUTE sobre las funciones a PUBLIC por defecto.
REVOKE EXECUTE ON FUNCTION app.purge_audit_changes(timestamptz) FROM PUBLIC;
