// Aplicar el plan de importación (Parte 11, T8; S3.7, S4, S5 ciclo 4). Recibe un `ImportPlan` (plan.ts) y crea las
// entidades con el servicio de catálogos, en orden de dependencias: clientes; después subclientes y proyectos;
// por último bloques. El orden y la idempotencia los garantiza `planImport` con el catálogo existente
// (`readExistingCatalog` lo lee del puerto `CatalogRepository`).
//
// ACTOR DE IMPORTACIÓN: la importación es un CANAL ADMINISTRATIVO LOCAL, fuera del servidor MCP (no hay ruta ni
// herramienta que la dispare). Corre con las credenciales de base de datos de quien la ejecuta (el rol de la
// aplicación, que solo tiene INSERT, SELECT y UPDATE). Por eso no hay usuario autenticado: se usa un actor de
// sistema fijo con rol `administracion`, que queda en la auditoría de cambios de cada alta.
//
// DUPLICADOS: los avisos de posible duplicado del servicio NO se confirman automáticamente (nunca se pasa
// `confirmDuplicate`): esa fila queda sin crear y se informa. El resultado solo lleva recuentos, hoja, fila y
// un código: NUNCA valores de celda.
import { DomainError } from "../domain/errors.ts";
import { type CatalogRepository } from "../domain/catalog/catalog-repository.ts";
import { createCatalogService, type SaveOutcome } from "../domain/catalog/catalog-service.ts";
import { type CatalogActor } from "../domain/catalog/support.ts";
import { normalizeName } from "../domain/normalize.ts";
import { authorize } from "../security/authorization.ts";
import { type ExistingCatalog, type ImportPlan, type SheetName } from "./plan.ts";

// UUID fijo del actor de sistema de la importación (sin dígitos repetidos; no corresponde a ningún usuario).
export const IMPORT_ACTOR_ID = "5a3e9f21-7c4b-4d68-b1e0-92f6a8c3d750";
export const IMPORT_ACTOR: CatalogActor = { id: IMPORT_ACTOR_ID, role: "administracion" };

export type NotCreatedReason =
  // El servicio avisa de un nombre parecido a otro existente: no se confirma sin una persona.
  | "POSSIBLE_DUPLICATE"
  // El cliente de la fila no existe (o no se creó) en el catálogo.
  | "PARENT_NOT_AVAILABLE"
  // El servicio rechazó la fila (nombre exacto repetido, cliente desactivado, valor no válido).
  | "NOT_ACCEPTED"
  // El proyecto se creó pero no se pudo dejar cerrado: queda abierto.
  | "STATE_NOT_SET";

export interface NotCreated {
  sheet: SheetName;
  row: number;
  reason: NotCreatedReason;
}

export interface ApplyResult {
  created: Record<SheetName, number>;
  notCreated: NotCreated[];
}

// Lo que ya hay en el catálogo, activo o no (un nombre desactivado sigue ocupando su sitio).
export async function readExistingCatalog(repository: CatalogRepository): Promise<ExistingCatalog> {
  const all = { includeInactive: true } as const;
  const clients = await repository.list("cliente", all);
  const nameOf = new Map(clients.map((client) => [client.id, client.name]));
  const subclients = await repository.list("subcliente", all);
  const projects = await repository.list("proyecto", all);
  const blocks = await repository.list("bloque", all);
  return {
    clients: clients.map((client) => client.name),
    // Un subcliente sin su cliente en la lista no puede darse (clave ajena), pero no se inventa un nombre.
    subclients: subclients.flatMap((subclient) => {
      const client = nameOf.get(subclient.clientId);
      return client === undefined ? [] : [{ client, name: subclient.name }];
    }),
    projects: projects.map((project) => project.name),
    blocks: blocks.map((block) => ({ department: block.department, name: block.name })),
  };
}

export async function applyPlan(
  plan: ImportPlan,
  repository: CatalogRepository,
): Promise<ApplyResult> {
  const service = createCatalogService({ authorize, repository });
  const result: ApplyResult = {
    created: { clientes: 0, subclientes: 0, proyectos: 0, bloques: 0 },
    notCreated: [],
  };

  // Ejecuta una alta: cuenta si se guardó, anota por qué no, y deja pasar los fallos inesperados.
  async function attempt(
    sheet: SheetName,
    row: number,
    create: () => Promise<SaveOutcome<{ readonly id: string }>>,
  ): Promise<string | null> {
    try {
      const outcome = await create();
      if (outcome.status === "posible_duplicado") {
        result.notCreated.push({ sheet, row, reason: "POSSIBLE_DUPLICATE" });
        return null;
      }
      result.created[sheet] += 1;
      return outcome.entity.id;
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      result.notCreated.push({ sheet, row, reason: "NOT_ACCEPTED" });
      return null;
    }
  }

  for (const client of plan.create.clients) {
    await attempt("clientes", client.row, () =>
      service.createClient(IMPORT_ACTOR, { name: client.name }),
    );
  }

  // Los clientes que puede nombrar una fila hija: los que ya existían y los recién creados.
  const clientIds = new Map<string, string>();
  for (const client of await repository.list("cliente", { includeInactive: true })) {
    if (!clientIds.has(client.normalizedName)) clientIds.set(client.normalizedName, client.id);
  }

  for (const subclient of plan.create.subclients) {
    const clientId = clientIds.get(normalizeName(subclient.client));
    if (clientId === undefined) {
      result.notCreated.push({
        sheet: "subclientes",
        row: subclient.row,
        reason: "PARENT_NOT_AVAILABLE",
      });
      continue;
    }
    await attempt("subclientes", subclient.row, () =>
      service.createSubclient(IMPORT_ACTOR, {
        clientId,
        name: subclient.name,
      }),
    );
  }

  for (const project of plan.create.projects) {
    let clientId: string | undefined;
    if (project.client !== null) {
      clientId = clientIds.get(normalizeName(project.client));
      if (clientId === undefined) {
        result.notCreated.push({
          sheet: "proyectos",
          row: project.row,
          reason: "PARENT_NOT_AVAILABLE",
        });
        continue;
      }
    }
    const id = await attempt("proyectos", project.row, () =>
      service.createProject(IMPORT_ACTOR, {
        name: project.name,
        ...(clientId === undefined ? {} : { clientId }),
      }),
    );
    if (id !== null && project.state === "cerrado") {
      try {
        await service.editProject(IMPORT_ACTOR, id, { status: "cerrado" });
      } catch (error) {
        if (!(error instanceof DomainError)) throw error;
        result.notCreated.push({ sheet: "proyectos", row: project.row, reason: "STATE_NOT_SET" });
      }
    }
  }

  for (const block of plan.create.blocks) {
    await attempt("bloques", block.row, () =>
      service.createBlock(IMPORT_ACTOR, {
        department: block.department,
        name: block.name,
      }),
    );
  }

  return result;
}
