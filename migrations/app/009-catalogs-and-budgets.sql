-- Parte 11, T5 (S5, S9). Aprobada por el responsable el 2026-11-26, con el borrado lógico de los presupuestos.
--
-- Crea los catálogos (clientes, subclientes, proyectos, bloques) y los presupuestos, y amplía la auditoría de cambios
-- con las acciones y los recursos de catálogo. No toca datos existentes ni borra nada. Encaja con los puertos de
-- src/domain/catalog/catalog-repository.ts y con las claves de src/domain/catalog/keys.ts:
--   - exactKey (no puede repetirse): nombre exacto del cliente y del proyecto (globales), del subcliente dentro de su
--     cliente y del bloque dentro de su departamento -> restricciones UNIQUE.
--   - normalizedKey (solo «parecido»): la forma normalizada NO es única; el aviso de duplicado lo decide el servicio.
--   - número de presupuesto: único por su forma normalizada (entre los no borrados).
-- Los permisos del rol de la aplicación salen de los privilegios por defecto del esquema (SELECT, INSERT, UPDATE);
-- DELETE y TRUNCATE siguen revocados (migraciones 004 y 005).

-- 1. Clientes.
CREATE TABLE app.clients (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  -- La forma normalizada puede ser más larga que el nombre (NFKD expande algunas ligaduras): cota generosa.
  normalized_name text NOT NULL CHECK (char_length(normalized_name) BETWEEN 1 AND 2400),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT clients_name_key UNIQUE (name)
);

CREATE INDEX clients_normalized_name_idx ON app.clients (normalized_name, id);

-- 2. Subclientes: pertenecen a un cliente, y ese cliente no cambia nunca.
CREATE TABLE app.subclients (
  id uuid PRIMARY KEY,
  client_id uuid NOT NULL REFERENCES app.clients (id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  normalized_name text NOT NULL CHECK (char_length(normalized_name) BETWEEN 1 AND 2400),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT subclients_client_name_key UNIQUE (client_id, name)
);

CREATE INDEX subclients_client_idx ON app.subclients (client_id, normalized_name, id);

CREATE FUNCTION app.subclients_client_is_permanent() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.client_id IS DISTINCT FROM OLD.client_id THEN
    RAISE EXCEPTION 'El cliente de un subcliente no se puede cambiar';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER subclients_client_is_permanent
BEFORE UPDATE ON app.subclients
FOR EACH ROW EXECUTE FUNCTION app.subclients_client_is_permanent();

-- 3. Proyectos: abiertos o cerrados, con cliente opcional. UNIQUE (id, client_id) permite que un presupuesto
-- vinculado a un proyecto apunte a la pareja y la base garantice que ambos son del mismo cliente.
CREATE TABLE app.projects (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  normalized_name text NOT NULL CHECK (char_length(normalized_name) BETWEEN 1 AND 2400),
  client_id uuid REFERENCES app.clients (id),
  status text NOT NULL CHECK (status IN ('abierto', 'cerrado')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT projects_name_key UNIQUE (name),
  CONSTRAINT projects_id_client_key UNIQUE (id, client_id)
);

CREATE INDEX projects_client_idx ON app.projects (client_id, normalized_name, id);
CREATE INDEX projects_normalized_name_idx ON app.projects (normalized_name, id);

-- 4. Bloques: departamento + nombre.
CREATE TABLE app.blocks (
  id uuid PRIMARY KEY,
  department text NOT NULL CHECK (char_length(department) BETWEEN 1 AND 80),
  normalized_department text NOT NULL CHECK (char_length(normalized_department) BETWEEN 1 AND 1600),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  normalized_name text NOT NULL CHECK (char_length(normalized_name) BETWEEN 1 AND 2400),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT blocks_department_name_key UNIQUE (department, name)
);

CREATE INDEX blocks_normalized_idx ON app.blocks (normalized_department, normalized_name, id);

-- 5. Presupuestos: número único (forma normalizada), cliente obligatorio, proyecto opcional del mismo cliente.
-- DECISIÓN PARA EL RESPONSABLE: «borrar» un presupuesto (D10) es un BORRADO LÓGICO (deleted_at), igual que las
-- tareas. El rol de la aplicación no tiene DELETE en ninguna tabla (migraciones 004 y 005) y concedérselo aquí
-- debilitaría esa defensa; además un borrado lógico conserva el historial para la auditoría y para las horas de
-- la Parte 12. El número de un presupuesto borrado se puede volver a usar (índice único parcial).
CREATE TABLE app.budgets (
  id uuid PRIMARY KEY,
  number text NOT NULL CHECK (char_length(number) BETWEEN 1 AND 40),
  normalized_number text NOT NULL CHECK (char_length(normalized_number) BETWEEN 1 AND 800),
  client_id uuid NOT NULL REFERENCES app.clients (id),
  project_id uuid,
  status text NOT NULL CHECK (status IN ('abierto', 'cerrado')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  -- Con project_id nulo no se comprueba; con proyecto, el proyecto debe existir CON ese mismo cliente (un
  -- proyecto sin cliente no se puede vincular, como en el dominio).
  CONSTRAINT budgets_project_same_client_fkey
    FOREIGN KEY (project_id, client_id) REFERENCES app.projects (id, client_id)
);

CREATE UNIQUE INDEX budgets_normalized_number_key ON app.budgets (normalized_number) WHERE deleted_at IS NULL;
CREATE INDEX budgets_client_idx ON app.budgets (client_id, normalized_number, id) WHERE deleted_at IS NULL;
CREATE INDEX budgets_project_idx ON app.budgets (project_id) WHERE deleted_at IS NULL;

-- 6. Auditoría de cambios: las acciones y los recursos de catálogo que ya están en src/domain/audit-changes.ts.
-- Los nombres de las restricciones son los que PostgreSQL puso a los CHECK de la migración 006; si alguno no
-- coincidiera, la migración falla entera y no cambia nada (corre en una transacción).
ALTER TABLE app.audit_changes
  DROP CONSTRAINT audit_changes_action_check,
  ADD CONSTRAINT audit_changes_action_check CHECK (
    action IN (
      'corregir', 'borrar', 'cerrar_mes', 'reabrir_mes', 'consultar_detalle', 'cambiar_asociacion',
      'crear', 'editar', 'desactivar', 'reactivar'
    )
  );

ALTER TABLE app.audit_changes
  DROP CONSTRAINT audit_changes_resource_type_check,
  ADD CONSTRAINT audit_changes_resource_type_check CHECK (
    resource_type IN (
      'tarea', 'periodo', 'asociacion', 'consulta',
      'cliente', 'subcliente', 'proyecto', 'bloque', 'presupuesto'
    )
  );
