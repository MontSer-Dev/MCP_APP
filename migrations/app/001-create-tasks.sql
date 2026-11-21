-- Tabla de tareas (Parte 3), según el modelo de datos de docs/arquitectura.md. Las reglas del dominio
-- se repiten aquí como restricciones: si algún día una escritura se saltara el dominio, la base de datos
-- la rechazaría igual (defensa en profundidad).
CREATE TABLE app.tasks (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  description text CHECK (description IS NULL OR char_length(description) <= 1000),
  priority text NOT NULL CHECK (priority IN ('baja', 'media', 'alta')),
  status text NOT NULL CHECK (status IN ('pendiente', 'completada')),
  due_date date,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  deleted_at timestamptz
);

-- Las consultas siempre filtran por propietario y por tareas activas, en orden de creación (POL-005).
CREATE INDEX tasks_owner_active_idx ON app.tasks (owner_id, created_at, id) WHERE deleted_at IS NULL;
