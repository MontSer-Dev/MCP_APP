-- Base de datos solo para pruebas (Parte 3, decisión del responsable: opción B).
-- Roles sin contraseña: en el contenedor entran solo desde la red interna de los contenedores
-- (regla en 03-test-database-hba.sh); en la CI reciben una contraseña efímera.
-- Misma separación que exige el ADR-002: el rol de migraciones es dueño del esquema y el rol de la
-- aplicación solo lee y escribe datos. El rol de identidad es dueño de su esquema y el de la
-- aplicación no puede leerlo (ALIAS-004).
CREATE ROLE test_migrator LOGIN;
CREATE ROLE test_app LOGIN;
CREATE ROLE test_identity LOGIN;

CREATE DATABASE mcp_app_test OWNER test_migrator;
REVOKE ALL ON DATABASE mcp_app_test FROM PUBLIC;
GRANT CONNECT ON DATABASE mcp_app_test TO test_migrator, test_app, test_identity;

\connect mcp_app_test
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA app AUTHORIZATION test_migrator;
GRANT USAGE ON SCHEMA app TO test_app;
ALTER DEFAULT PRIVILEGES FOR ROLE test_migrator IN SCHEMA app
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO test_app;
CREATE SCHEMA identity AUTHORIZATION test_identity;
REVOKE ALL ON SCHEMA identity FROM PUBLIC;
