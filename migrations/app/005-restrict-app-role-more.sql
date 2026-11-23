-- Completa la 004 (Parte 8, PR A; avisos ADV-2 y ADV-3 del verificador independiente). Se ejecuta con el
-- rol de migraciones, dueño del esquema, y no depende del nombre de los roles de cada entorno.
-- - Solo el dueño escribe en la tabla de control de migraciones: si otro rol pudiera, marcaría como aplicada
--   una migración futura (de seguridad incluida) y se la saltaría.
-- - TRUNCATE, que vacía una tabla entera, tampoco es para nadie más que el dueño.
-- - Los privilegios por defecto concedidos a PUBLIC también se limpian (la 004 solo miraba roles con nombre).
DO $$
DECLARE
  concesion record;
BEGIN
  FOR concesion IN
    SELECT DISTINCT grantee, table_name, privilege_type
    FROM information_schema.role_table_grants
    WHERE table_schema = 'app'
      AND grantee <> current_user
      AND (
        privilege_type IN ('DELETE', 'TRUNCATE')
        OR (table_name = 'schema_migrations' AND privilege_type IN ('INSERT', 'UPDATE'))
      )
  LOOP
    IF concesion.grantee = 'PUBLIC' THEN
      EXECUTE format(
        'REVOKE %s ON app.%I FROM PUBLIC',
        concesion.privilege_type,
        concesion.table_name
      );
    ELSE
      EXECUTE format(
        'REVOKE %s ON app.%I FROM %I',
        concesion.privilege_type,
        concesion.table_name,
        concesion.grantee
      );
    END IF;
  END LOOP;

  FOR concesion IN
    SELECT DISTINCT
      CASE WHEN permiso.grantee = 0 THEN 'PUBLIC' ELSE permiso.grantee::regrole::text END AS grantee
    FROM pg_default_acl AS acl
    CROSS JOIN LATERAL aclexplode(acl.defaclacl) AS permiso
    WHERE acl.defaclnamespace = 'app'::regnamespace
      AND acl.defaclrole = current_user::regrole
      AND acl.defaclobjtype = 'r'
      AND permiso.privilege_type IN ('DELETE', 'TRUNCATE')
  LOOP
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA app REVOKE DELETE, TRUNCATE ON TABLES FROM %s',
      current_user,
      concesion.grantee
    );
  END LOOP;
END;
$$;
