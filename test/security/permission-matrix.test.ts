// Matriz de permisos de la Parte 10 (S2, S4): una prueba por cada combinación de rol, acción y propietario
// del dato (propio, de su equipo, ajeno). La función `authorize` es el único sitio donde se decide
// (CLAUDE.md): si no permite expresamente, se deniega. Cada celda es el ámbito que devuelve la función
// o `null` si deniega.
import { describe, expect, it } from "vitest";
import {
  type Action,
  type Relation,
  type Role,
  type Scope,
} from "../../src/domain/authorization.ts";
import { authorize } from "../../src/security/authorization.ts";

type Cell = Scope | null;
interface Row {
  readonly action: Action;
  readonly role: Role;
  readonly propio: Cell;
  readonly equipo: Cell;
  readonly ajeno: Cell;
}

const row = (action: Action, role: Role, propio: Cell, equipo: Cell, ajeno: Cell): Row => ({
  action,
  role,
  propio,
  equipo,
  ajeno,
});

// Una acción de escritura sobre tareas u horas solo la hace el propio técnico (D8).
const writeRows = (action: Action): Row[] => [
  row(action, "tecnico", "propio", null, null),
  row(action, "responsable", null, null, null),
  row(action, "administracion", null, null, null),
  row(action, "direccion", null, null, null),
];

// Acciones sin propietario (catálogo, presupuestos, meses, usuarios): la relación no cambia el resultado.
const sameForAll = (action: Action, role: Role, cell: Cell): Row =>
  row(action, role, cell, cell, cell);

const MATRIX: readonly Row[] = [
  // Ver tareas y horas (D2, D8): cada rol ve su ámbito; Dirección solo resúmenes.
  row("ver", "tecnico", "propio", null, null),
  row("ver", "responsable", "propio", "equipo", null),
  row("ver", "administracion", "todos", "todos", "todos"),
  row("ver", "direccion", "resumen", "resumen", "resumen"),
  // Informes: el de su equipo o el global. Decisión de la persona responsable (cierre de la Parte 13, que sustituye
  // a «pedir su informe» del técnico en el plan V5): los técnicos no pueden pedir el informe en absoluto.
  row("informe", "tecnico", null, null, null),
  row("informe", "responsable", "propio", "equipo", null),
  row("informe", "administracion", "todos", "todos", "todos"),
  row("informe", "direccion", "resumen", "resumen", "resumen"),
  // Resumen de tareas (cierre de la Parte 13, decisión de la persona responsable): recuento por estado y por
  // cliente, sin técnicos (D2). Solo Dirección y Administración; la relación no cambia el resultado.
  sameForAll("resumen_tareas", "tecnico", null),
  sameForAll("resumen_tareas", "responsable", null),
  sameForAll("resumen_tareas", "administracion", "resumen"),
  sameForAll("resumen_tareas", "direccion", "resumen"),
  // Escritura de tareas y horas: solo el técnico sobre lo suyo (D8).
  ...writeRows("crear"),
  ...writeRows("corregir"),
  ...writeRows("borrar"),
  ...writeRows("cronometro"),
  // Catálogos (D9, D12): cualquier rol.
  sameForAll("catalogo", "tecnico", "sin_propietario"),
  sameForAll("catalogo", "responsable", "sin_propietario"),
  sameForAll("catalogo", "administracion", "sin_propietario"),
  sameForAll("catalogo", "direccion", "sin_propietario"),
  // Presupuestos (Parte 11, decisión del responsable L2): todos los roles ven la lista básica para poder
  // elegirlos (el técnico elige presupuesto al crear una tarea, Parte 12); solo Administración los gestiona.
  sameForAll("presupuesto_ver", "tecnico", "sin_propietario"),
  sameForAll("presupuesto_ver", "responsable", "sin_propietario"),
  sameForAll("presupuesto_ver", "administracion", "sin_propietario"),
  sameForAll("presupuesto_ver", "direccion", "sin_propietario"),
  sameForAll("presupuesto_gestionar", "tecnico", null),
  sameForAll("presupuesto_gestionar", "responsable", null),
  sameForAll("presupuesto_gestionar", "administracion", "sin_propietario"),
  sameForAll("presupuesto_gestionar", "direccion", null),
  // Cierre y reapertura de mes (D11) y gestión de usuarios, roles y asociaciones (D15): solo Administración.
  sameForAll("cerrar_mes", "tecnico", null),
  sameForAll("cerrar_mes", "responsable", null),
  sameForAll("cerrar_mes", "administracion", "sin_propietario"),
  sameForAll("cerrar_mes", "direccion", null),
  sameForAll("reabrir_mes", "tecnico", null),
  sameForAll("reabrir_mes", "responsable", null),
  sameForAll("reabrir_mes", "administracion", "sin_propietario"),
  sameForAll("reabrir_mes", "direccion", null),
  sameForAll("gestionar_usuarios", "tecnico", null),
  sameForAll("gestionar_usuarios", "responsable", null),
  sameForAll("gestionar_usuarios", "administracion", "sin_propietario"),
  sameForAll("gestionar_usuarios", "direccion", null),
];

const RELATIONS: readonly Relation[] = ["propio", "equipo", "ajeno"];

// Las acciones de escritura exigen el mes abierto: en la matriz se prueban con el mes abierto.
const decide = (role: Role, action: Action, relation: Relation) =>
  authorize({ role, action, relation, monthOpen: true });

describe("matriz de permisos (rol x acción x propietario)", () => {
  for (const { action, role, ...cells } of MATRIX) {
    for (const relation of RELATIONS) {
      const expected = cells[relation];
      it(`${role} · ${action} · dato ${relation}: ${expected ?? "deniega"}`, () => {
        expect(decide(role, action, relation)).toEqual(
          expected === null ? { allowed: false } : { allowed: true, scope: expected },
        );
      });
    }
  }

  it("cubre cada rol y cada acción con las tres relaciones", () => {
    const roles = new Set(MATRIX.map((r) => r.role));
    const actions = new Set(MATRIX.map((r) => r.action));

    expect(roles.size).toBe(4);
    // Las 14 acciones del tipo Action, menos `ver_detalle`, que se prueba aparte (necesita motivo).
    expect(actions.size).toBe(13);
    expect(MATRIX).toHaveLength(roles.size * actions.size);
  });
});

describe("detalle por técnico de Dirección (D2)", () => {
  it("Dirección con motivo recibe el detalle con alias", () => {
    expect(
      authorize({
        role: "direccion",
        action: "ver_detalle",
        relation: "ajeno",
        reason: "Revisión de costes",
      }),
    ).toEqual({ allowed: true, scope: "detalle_con_motivo" });
  });

  it.each([undefined, "", "   "])(
    "Dirección sin motivo útil (%j) no recibe el detalle",
    (reason) => {
      expect(
        authorize({ role: "direccion", action: "ver_detalle", relation: "ajeno", reason }),
      ).toEqual({
        allowed: false,
      });
    },
  );

  it.each(["tecnico", "responsable", "administracion"] as const)(
    "%s no usa la vía del detalle con motivo de Dirección",
    (role) => {
      expect(
        authorize({ role, action: "ver_detalle", relation: "ajeno", reason: "Cualquier motivo" }),
      ).toEqual({ allowed: false });
    },
  );
});

describe("cierre de mes (D11)", () => {
  const WRITES = ["crear", "corregir", "borrar", "cronometro"] as const;

  it.each(WRITES)(
    "con el mes cerrado nadie modifica: %s del técnico sobre lo suyo se deniega",
    (action) => {
      expect(authorize({ role: "tecnico", action, relation: "propio", monthOpen: false })).toEqual({
        allowed: false,
      });
    },
  );

  it.each(WRITES)("si no se sabe si el mes está abierto, %s se deniega", (action) => {
    expect(authorize({ role: "tecnico", action, relation: "propio" })).toEqual({ allowed: false });
  });

  it("el mes cerrado no impide ver", () => {
    expect(
      authorize({ role: "tecnico", action: "ver", relation: "propio", monthOpen: false }),
    ).toEqual({ allowed: true, scope: "propio" });
  });

  it("el mes cerrado no impide el informe a quien puede pedirlo (responsable, administración, dirección)", () => {
    for (const role of ["responsable", "administracion", "direccion"] as const) {
      expect(
        authorize({ role, action: "informe", relation: "propio", monthOpen: false }).allowed,
      ).toBe(true);
    }
  });

  it("el técnico no puede pedir el informe, esté el mes abierto o cerrado", () => {
    for (const monthOpen of [true, false, undefined]) {
      expect(
        authorize({
          role: "tecnico",
          action: "informe",
          relation: "propio",
          ...(monthOpen === undefined ? {} : { monthOpen }),
        }),
      ).toEqual({ allowed: false });
    }
  });
});

describe("denegar por defecto", () => {
  it("deniega un rol desconocido", () => {
    expect(
      authorize({ role: "superusuario" as unknown as Role, action: "ver", relation: "propio" }),
    ).toEqual({ allowed: false });
  });

  // Un token sin rol, o con más de uno, llega como `null` (roleFromClaims): ninguna acción se permite, ni la
  // de ver lo propio ni el catálogo, aunque el mes esté abierto.
  it.each([
    "ver",
    "ver_detalle",
    "informe",
    "resumen_tareas",
    "crear",
    "corregir",
    "borrar",
    "cronometro",
    "catalogo",
    "presupuesto_ver",
    "presupuesto_gestionar",
    "cerrar_mes",
    "reabrir_mes",
    "gestionar_usuarios",
  ] as const)("deniega «%s» a quien no tiene rol (null)", (action) => {
    expect(
      authorize({
        role: null,
        action,
        relation: "propio",
        monthOpen: true,
        reason: "motivo de prueba",
      }),
    ).toEqual({ allowed: false });
  });

  it("deniega una acción desconocida", () => {
    expect(
      authorize({
        role: "administracion",
        action: "exportar_todo" as unknown as Action,
        relation: "propio",
      }),
    ).toEqual({ allowed: false });
  });

  it("deniega una relación desconocida", () => {
    expect(
      authorize({
        role: "administracion",
        action: "ver",
        relation: "cualquiera" as unknown as Relation,
      }),
    ).toEqual({ allowed: false });
  });
});
