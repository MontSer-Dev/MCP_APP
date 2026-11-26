// Permisos de borrado (Parte 5, C5; V4.3 y decisión D-1). El servidor emite un permiso opaco de 256 bits
// (43 caracteres base64url, el formato del contrato), ligado a usuario y tarea, que caduca a los 2 minutos.
// Presentar un permiso lo gasta siempre, sea válido o no: no se puede reutilizar, ni probar contra otra
// tarea u otro usuario (INT-002). La comprobación y el gasto son síncronos, así que dos usos simultáneos no
// pueden pasar los dos. Como mucho hay un permiso vivo por usuario y tarea: pedir otro anula el anterior
// (avisos R1/R3-permit-store-unbounded-within-ttl). Parte 7, C9 (D-5): queda ligado también a la sesión de
// Keycloak (`sid` del token) que lo pidió; el transporte MCP es sin estado (H5), así que la sesión sale del
// token verificado. Un token sin `sid` solo gasta permisos emitidos sin `sid`. En la Etapa 1 se guardan en
// memoria, como el repositorio local.
import { randomBytes } from "node:crypto";

export const DELETE_PERMIT_TTL_MS = 120_000;

export interface DeletePermit {
  readonly token: string;
  readonly expiresAt: Date;
}

export interface DeletePermits {
  // `session` es obligatorio aunque pueda ser undefined: así ningún llamador olvida pasarlo.
  issue(subject: string, taskId: string, session: string | undefined): DeletePermit;
  consume(subject: string, taskId: string, token: string, session: string | undefined): boolean;
  // Permisos guardados ahora mismo (para comprobar que el almacén no crece sin límite).
  outstanding(): number;
}

interface Emitido {
  readonly subject: string;
  readonly taskId: string;
  readonly session: string | undefined;
  readonly expiresAt: Date;
}

// Clave de usuario y tarea; JSON evita que dos pares distintos den la misma clave.
const claveDe = (subject: string, taskId: string): string => JSON.stringify([subject, taskId]);

export function createDeletePermits(deps: { readonly now?: () => Date } = {}): DeletePermits {
  const now = deps.now ?? (() => new Date());
  const emitidos = new Map<string, Emitido>();
  const vigentePorTarea = new Map<string, string>();

  const olvidar = (token: string): Emitido | undefined => {
    const permiso = emitidos.get(token);
    emitidos.delete(token);
    if (permiso !== undefined) vigentePorTarea.delete(claveDe(permiso.subject, permiso.taskId));
    return permiso;
  };

  // Los permisos caducados no se usan: se descartan al emitir uno nuevo para no acumularlos.
  const descartarCaducados = (): void => {
    const instante = now().getTime();
    for (const [token, permiso] of emitidos) {
      if (permiso.expiresAt.getTime() < instante) olvidar(token);
    }
  };

  return {
    issue(subject, taskId, session) {
      descartarCaducados();
      const anterior = vigentePorTarea.get(claveDe(subject, taskId));
      if (anterior !== undefined) olvidar(anterior);
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(now().getTime() + DELETE_PERMIT_TTL_MS);
      emitidos.set(token, { subject, taskId, session, expiresAt });
      vigentePorTarea.set(claveDe(subject, taskId), token);
      return { token, expiresAt };
    },

    consume(subject, taskId, token, session) {
      const permiso = olvidar(token);
      if (permiso === undefined) return false;
      return (
        permiso.subject === subject &&
        permiso.taskId === taskId &&
        permiso.session === session &&
        now().getTime() <= permiso.expiresAt.getTime()
      );
    },

    outstanding() {
      return emitidos.size;
    },
  };
}

// Parte 11: el borrado de presupuestos usa este mismo almacén, pero el tipo de recurso forma parte de aquello a
// lo que queda ligado el permiso: uno de tarea no sirve para un presupuesto con el mismo identificador, ni al
// revés. Los recursos de tarea van sin prefijo (su identificador es un UUID); los demás llevan «tipo:», que un
// UUID nunca contiene, así que las dos claves no pueden coincidir. Comparte almacén, caducidad (2 minutos),
// un solo uso y ligado a persona y sesión con `borrar_tarea`; solo cambia la clave del recurso.
export function scopedDeletePermits(permits: DeletePermits, kind: string): DeletePermits {
  const recurso = (id: string): string => `${kind}:${id}`;
  return {
    issue: (subject, id, session) => permits.issue(subject, recurso(id), session),
    consume: (subject, id, token, session) => permits.consume(subject, recurso(id), token, session),
    outstanding: () => permits.outstanding(),
  };
}
