-- Usuarios (Parte 3). En las Etapas 1 a 3 solo se usa tecnico_id, el identificador interno resuelto desde
-- el emisor y el subject del token. El resto de columnas se reserva para la Etapa 4 (aclaración V5:
-- «el esquema de PostgreSQL reserva desde ahora esos campos para no migrar después»); su lógica llega en
-- la Parte 10.
CREATE TABLE app.users (
  tecnico_id uuid PRIMARY KEY,
  alias text UNIQUE CHECK (alias ~ '^TEC-[0-9]{4,}$'),
  nombre_visible text UNIQUE,
  rol text CHECK (rol IN ('tecnico', 'responsable', 'administracion', 'direccion')),
  activo boolean NOT NULL DEFAULT true,
  fecha_baja date,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ALIAS-001: el alias es fijo e irrepetible. Una vez asignado no cambia, y las filas no se borran (la baja
-- es activo = false), así que un alias dado de baja nunca puede volver a asignarse. Lo garantiza la base de
-- datos para cualquier rol, no solo el código.
CREATE FUNCTION app.users_alias_is_permanent() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Los usuarios no se borran: se dan de baja';
  END IF;
  IF OLD.alias IS NOT NULL AND NEW.alias IS DISTINCT FROM OLD.alias THEN
    RAISE EXCEPTION 'El alias de un usuario no se puede cambiar';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_alias_is_permanent
  BEFORE UPDATE OR DELETE ON app.users
  FOR EACH ROW EXECUTE FUNCTION app.users_alias_is_permanent();
