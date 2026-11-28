// Política de autorización de las Etapas 1 a 3 (CLAUDE.md): «cada usuario solo accede a sus propias
// tareas». Deniega por defecto: solo permite las acciones que conoce y siempre limitadas al propio sujeto.
// La identidad (el sujeto) sale del contexto autenticado del servidor, nunca de argumentos (AM-02).
import {
  type AccessDecision,
  type AccessRequest,
  type Action,
  type Relation,
  ROLES,
  type Role,
  type Scope,
  type TaskAction,
  type TaskAuthorizer,
} from "../domain/authorization.ts";

const KNOWN_ACTIONS: ReadonlySet<TaskAction> = new Set([
  "listar",
  "leer",
  "crear",
  "editar",
  "completar",
  "borrar",
]);

export const ownerOnlyPolicy: TaskAuthorizer = {
  authorize(subject, action) {
    if (subject === "" || !KNOWN_ACTIONS.has(action)) return { allowed: false };
    return { allowed: true, ownerId: subject };
  },
};

// ---- Política de cuatro roles (Parte 10, S2; ADR-005) ----
// Única función que decide qué puede hacer cada rol sobre qué dato. Devuelve el ámbito sobre el que puede
// actuar o deniega. Todo lo que no permite expresamente, se deniega.

const KNOWN_ROLES: ReadonlySet<string> = new Set(ROLES);
const KNOWN_RELATIONS: ReadonlySet<string> = new Set<Relation>(["propio", "equipo", "ajeno"]);

// Escritura de tareas y horas: solo el propio técnico (D8), y solo con el mes abierto (D11).
const WRITE_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  "crear",
  "corregir",
  "borrar",
  "cronometro",
]);

// Ver tareas y horas, y pedir informes, comparten ámbito por rol. Dirección solo recibe resúmenes (D2).
function readScope(role: Role, relation: Relation): Scope | null {
  switch (role) {
    case "tecnico":
      return relation === "propio" ? "propio" : null;
    case "responsable":
      if (relation === "propio") return "propio";
      return relation === "equipo" ? "equipo" : null;
    case "administracion":
      return "todos";
    case "direccion":
      return "resumen";
    default:
      return null;
  }
}

const onlyRoles = (role: Role, allowed: readonly Role[]): Scope | null =>
  allowed.includes(role) ? "sin_propietario" : null;

function scopeFor(role: Role, action: Action, relation: Relation): Scope | null {
  if (WRITE_ACTIONS.has(action))
    return role === "tecnico" && relation === "propio" ? "propio" : null;
  switch (action) {
    case "ver":
      return readScope(role, relation);
    case "informe":
      // Decisión de la persona responsable (cierre de la Parte 13, sustituye a «pedir su informe» del técnico del
      // plan V5): los técnicos no pueden pedir el informe en absoluto. Su ámbito sigue siendo el de las demás lecturas.
      return role === "tecnico" ? null : readScope(role, relation);
    case "resumen_tareas":
      // Recuento de tareas por estado y por cliente, sin técnicos (D2): solo Dirección y Administración, y siempre
      // como resumen, aunque Administración pueda ver más en otras acciones.
      return role === "direccion" || role === "administracion" ? "resumen" : null;
    case "ver_detalle":
      return role === "direccion" ? "detalle_con_motivo" : null;
    case "catalogo":
      return "sin_propietario";
    case "presupuesto_ver":
      // Parte 11 (decisión L2): la lista básica de presupuestos la ve cualquier rol conocido, para poder elegir
      // uno al crear una tarea; modificarlos sigue siendo solo de Administración (`presupuesto_gestionar`).
      return "sin_propietario";
    case "presupuesto_gestionar":
    case "cerrar_mes":
    case "reabrir_mes":
    case "gestionar_usuarios":
      return onlyRoles(role, ["administracion"]);
    default:
      return null;
  }
}

export function authorize(request: AccessRequest): AccessDecision {
  const { role, action, relation } = request;
  if (role === null || !KNOWN_ROLES.has(role) || !KNOWN_RELATIONS.has(relation)) {
    return { allowed: false };
  }
  if (WRITE_ACTIONS.has(action) && request.monthOpen !== true) return { allowed: false };
  if (action === "ver_detalle" && (request.reason ?? "").trim() === "") return { allowed: false };
  const scope = scopeFor(role, action, relation);
  return scope === null ? { allowed: false } : { allowed: true, scope };
}
