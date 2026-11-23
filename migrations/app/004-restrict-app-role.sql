-- El rol de la aplicación no borra filas ni purga la auditoría (Parte 8, A4; aviso A2 de la Parte 6; L4).
-- La aplicación solo lee, inserta y actualiza: el borrado de tareas es lógico (UPDATE) y la auditoría es de
-- solo inserción. La purga por retención la hace el dueño del esquema.
-- Se ejecuta con el rol de migraciones, dueño del esquema, y no depende del nombre de los roles de cada
-- entorno: retira DELETE a todo rol que no sea el dueño, en las tablas que ya existen y en los privilegios
-- por defecto de las que se creen después.
DO $$
DECLARE
  concesion record;
BEGIN
  FOR concesion IN
    SELECT DISTINCT grantee, table_name
    FROM information_schema.role_table_grants
    WHERE table_schema = 'app' AND privilege_type = 'DELETE' AND grantee <> current_user
  LOOP
    IF concesion.grantee = 'PUBLIC' THEN
      EXECUTE format('REVOKE DELETE ON app.%I FROM PUBLIC', concesion.table_name);
    ELSE
      EXECUTE format('REVOKE DELETE ON app.%I FROM %I', concesion.table_name, concesion.grantee);
    END IF;
  END LOOP;

  FOR concesion IN
    SELECT DISTINCT grantee::regrole::text AS grantee
    FROM pg_default_acl AS acl
    CROSS JOIN LATERAL aclexplode(acl.defaclacl) AS permiso
    WHERE acl.defaclnamespace = 'app'::regnamespace
      AND acl.defaclrole = current_user::regrole
      AND acl.defaclobjtype = 'r'
      AND permiso.privilege_type = 'DELETE'
      AND permiso.grantee <> 0
  LOOP
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA app REVOKE DELETE ON TABLES FROM %s',
      current_user,
      concesion.grantee
    );
  END LOOP;
END;
$$;

-- PostgreSQL da EXECUTE sobre las funciones a PUBLIC por defecto.
REVOKE EXECUTE ON FUNCTION app.purge_audit_events(timestamptz) FROM PUBLIC;
