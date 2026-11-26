-- Parte 12 (S5, S2). Aprobada por el responsable el 2026-11-26. No toca datos existentes ni borra nada.
--
-- 1. Las tareas se amplían con cliente, subcliente, presupuesto, proyecto y bloque. Todas las columnas son opcionales
--    para no tocar las tareas existentes. El dominio exige cliente en las tareas nuevas; la base garantiza la coherencia.
ALTER TABLE app.subclients ADD CONSTRAINT subclients_id_client_key UNIQUE (id, client_id);
ALTER TABLE app.budgets ADD CONSTRAINT budgets_id_client_key UNIQUE (id, client_id);

ALTER TABLE app.tasks
  ADD COLUMN client_id uuid REFERENCES app.clients (id),
  ADD COLUMN subclient_id uuid,
  ADD COLUMN budget_id uuid,
  ADD COLUMN project_id uuid REFERENCES app.projects (id),
  ADD COLUMN block_id uuid REFERENCES app.blocks (id),
  -- Un subcliente solo con su cliente; un presupuesto solo del mismo cliente (prueba 10 del plan).
  ADD CONSTRAINT tasks_subclient_same_client_fkey FOREIGN KEY (subclient_id, client_id) REFERENCES app.subclients (id, client_id),
  ADD CONSTRAINT tasks_budget_same_client_fkey FOREIGN KEY (budget_id, client_id) REFERENCES app.budgets (id, client_id),
  ADD CONSTRAINT tasks_subclient_needs_client CHECK (subclient_id IS NULL OR client_id IS NOT NULL),
  ADD CONSTRAINT tasks_budget_needs_client CHECK (budget_id IS NULL OR client_id IS NOT NULL);

-- 2. Sesiones de trabajo: se guardan los inicios y finales reales en UTC con la hora del servidor; el reparto se calcula.
CREATE TABLE app.work_sessions (
  id uuid PRIMARY KEY,
  task_id uuid NOT NULL REFERENCES app.tasks (id),
  owner_id uuid NOT NULL,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz,
  CONSTRAINT work_sessions_end_after_start CHECK (ended_at IS NULL OR ended_at > started_at)
);

-- Una tarea no puede tener dos sesiones abiertas a la vez (idempotencia de «iniciar»).
CREATE UNIQUE INDEX work_sessions_one_open_per_task
  ON app.work_sessions (task_id) WHERE ended_at IS NULL AND deleted_at IS NULL;
-- Consultas por técnico y por mes.
CREATE INDEX work_sessions_owner_started_idx
  ON app.work_sessions (owner_id, started_at, id) WHERE deleted_at IS NULL;
-- El límite de 2 abiertas por técnico lo aplica el repositorio dentro de una transacción con el cerrojo asesor de la
-- migración 007 (una base no puede expresar «máximo 2» con un índice).

-- 3. Auditoría de cambios: nuevo tipo de recurso.
ALTER TABLE app.audit_changes
  DROP CONSTRAINT audit_changes_resource_type_check,
  ADD CONSTRAINT audit_changes_resource_type_check CHECK (
    resource_type IN (
      'tarea', 'periodo', 'asociacion', 'consulta',
      'cliente', 'subcliente', 'proyecto', 'bloque', 'presupuesto', 'sesion'
    )
  );
