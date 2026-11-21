-- Correspondencias de identidad (Parte 3, Anexo V4.2): (emisor, subject) → tecnico_id. Viven en el esquema
-- identity, que es del rol del servicio de identidad; el rol de la aplicación no puede leerlas ni
-- escribirlas (D6, ALIAS-004). Nunca se guardan tokens (D5).
CREATE TABLE identity.identities (
  issuer text NOT NULL,
  subject text NOT NULL,
  tecnico_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (issuer, subject)
);
