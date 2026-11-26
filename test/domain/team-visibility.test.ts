// Conjunto visible (Parte 10, S2 y S5): a partir del ámbito que decide la función de autorización y de las
// asociaciones del responsable se calculan las ventanas {propietario, desde, hasta} que el repositorio aplica
// dentro de la consulta. Datos sintéticos.
import { describe, expect, it } from "vitest";
import { visibleWindows, type TeamAssignment } from "../../src/domain/team.ts";

const RESPONSABLE = "aaaa0000-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TECNICO_1 = "aaaa1111-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const TECNICO_2 = "aaaa2222-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const ADMIN = "aaaa3333-bbbb-4ccc-8ddd-eeeeeeeeeeee";

function asociacion(cambios: Partial<TeamAssignment>): TeamAssignment {
  return {
    id: "bbbb0000-bbbb-4ccc-8ddd-eeeeeeeeeeee",
    technicianId: TECNICO_1,
    managerId: RESPONSABLE,
    validFrom: "2026-01-01",
    validTo: null,
    createdBy: ADMIN,
    ...cambios,
  };
}

describe("visibleWindows", () => {
  it("técnico (propio): una sola ventana con su id y sin límites", () => {
    expect(
      visibleWindows({ role: "tecnico", scope: "propio", ownerId: TECNICO_1, assignments: [] }),
    ).toEqual({ kind: "windows", windows: [{ ownerId: TECNICO_1, from: null, to: null }] });
  });

  it("propio ignora las asociaciones que se le pasen", () => {
    const visible = visibleWindows({
      role: "tecnico",
      scope: "propio",
      ownerId: TECNICO_1,
      assignments: [asociacion({ managerId: TECNICO_1, technicianId: TECNICO_2 })],
    });

    expect(visible).toEqual({
      kind: "windows",
      windows: [{ ownerId: TECNICO_1, from: null, to: null }],
    });
  });

  it("responsable (equipo): la propia sin límites y una ventana por asociación, limitada a sus fechas", () => {
    const visible = visibleWindows({
      role: "responsable",
      scope: "equipo",
      ownerId: RESPONSABLE,
      assignments: [
        asociacion({ technicianId: TECNICO_1, validFrom: "2026-01-01", validTo: "2026-06-01" }),
        asociacion({ technicianId: TECNICO_2, validFrom: "2026-03-15", validTo: null }),
      ],
    });

    expect(visible).toEqual({
      kind: "windows",
      windows: [
        { ownerId: RESPONSABLE, from: null, to: null },
        {
          ownerId: TECNICO_1,
          from: new Date("2026-01-01T00:00:00.000Z"),
          to: new Date("2026-06-01T00:00:00.000Z"),
        },
        { ownerId: TECNICO_2, from: new Date("2026-03-15T00:00:00.000Z"), to: null },
      ],
    });
  });

  it("responsable sin técnicos: solo lo suyo", () => {
    expect(
      visibleWindows({
        role: "responsable",
        scope: "equipo",
        ownerId: RESPONSABLE,
        assignments: [],
      }),
    ).toEqual({ kind: "windows", windows: [{ ownerId: RESPONSABLE, from: null, to: null }] });
  });

  it("equipo ignora asociaciones de otro responsable", () => {
    const visible = visibleWindows({
      role: "responsable",
      scope: "equipo",
      ownerId: RESPONSABLE,
      assignments: [asociacion({ managerId: ADMIN })],
    });

    expect(visible).toEqual({
      kind: "windows",
      windows: [{ ownerId: RESPONSABLE, from: null, to: null }],
    });
  });

  it("Administración (todos): marca explícita de sin restricción de propietario", () => {
    expect(
      visibleWindows({ role: "administracion", scope: "todos", ownerId: ADMIN, assignments: [] }),
    ).toEqual({ kind: "all" });
  });

  it("si el rol no encaja con el ámbito, se deniega: ventanas vacías", () => {
    const sinNada = { kind: "windows", windows: [] };

    expect(
      visibleWindows({ role: "tecnico", scope: "todos", ownerId: TECNICO_1, assignments: [] }),
    ).toEqual(sinNada);
    expect(
      visibleWindows({ role: "tecnico", scope: "equipo", ownerId: TECNICO_1, assignments: [] }),
    ).toEqual(sinNada);
    expect(
      visibleWindows({
        role: "responsable",
        scope: "todos",
        ownerId: RESPONSABLE,
        assignments: [],
      }),
    ).toEqual(sinNada);
  });

  it("los ámbitos que no dan acceso a tareas por propietario devuelven ventanas vacías", () => {
    for (const scope of ["resumen", "detalle_con_motivo", "sin_propietario"] as const) {
      expect(visibleWindows({ role: "direccion", scope, ownerId: ADMIN, assignments: [] })).toEqual(
        { kind: "windows", windows: [] },
      );
    }
  });
});
