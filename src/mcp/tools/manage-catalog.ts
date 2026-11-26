// Herramienta gestionar_catalogo (Parte 11, T7; S2, S3 prueba 5), SOLO para la App: una operación discriminada
// (crear, editar, desactivar o reactivar) sobre cliente, subcliente, proyecto o bloque. El modelo no la ve en
// su lista porque el host respeta visibility ["app"] (H2); eso es una promesa del host, no un control: el
// servidor aplica la misma validación y la misma autorización a quien llame (docs/arquitectura.md).
// Cualquier rol conocido puede; un rol nulo, no. El permiso lo decide el servicio con la función de
// autorización. Un posible duplicado es un RESULTADO normal (`posible_duplicado`), no un error, y no crea nada.
import type { z } from "zod";
import type { SaveOutcome } from "../../domain/catalog/catalog-service.ts";
import type { CatalogEntityMap, CatalogKind } from "../../domain/catalog/entities.ts";
import { gestionarCatalogoEntrada, gestionarCatalogoSalida } from "../contracts.ts";
import { audited } from "../audited-tool.ts";
import { toolError, ToolFailure } from "../tool-errors.ts";
import { claimToolName } from "../tool-registry.ts";
import { SCOPE_WRITE, type CurrentActor, type TaskServer } from "../tool-scopes.ts";
import { AVISO_DE_DATOS_CATALOGO, describeCatalogEntity } from "../untrusted-text.ts";
import {
  type EntidadPublica,
  toPublicBlock,
  toPublicClient,
  toPublicProject,
  toPublicSubclient,
} from "./catalog-projection.ts";
import type { CatalogToolDeps } from "./deps.ts";

type Entrada = z.infer<typeof gestionarCatalogoEntrada>;
type Salida = z.infer<typeof gestionarCatalogoSalida>;
type Actor = Awaited<ReturnType<CurrentActor>>;
type Servicio = CatalogToolDeps["catalogService"];

// El esquema ya exige estos campos para cada combinación (superRefine); esto es la comprobación de tipos y
// una segunda defensa: un campo que falte llega como entrada no válida, nunca como un valor inventado.
function requerido<T>(valor: T | null | undefined): T {
  if (valor === undefined || valor === null) {
    throw new ToolFailure("entrada_invalida", "La operación no es válida.");
  }
  return valor;
}

// Reúne el resultado de un servicio en la salida pública: guardado o posible duplicado con los parecidos.
function salidaDe<T>(resultado: SaveOutcome<T>, publico: (entidad: T) => EntidadPublica): Salida {
  if (resultado.status === "guardado") {
    return { status: "guardado", entidad: publico(resultado.entity) };
  }
  return { status: "posible_duplicado", parecidos: resultado.similar.map(publico) };
}

const guardado = (entidad: EntidadPublica): Salida => ({ status: "guardado", entidad });

// `confirmar_duplicado` solo vale como `true` estricto (el esquema ya lo exige booleano): lo manda la
// interfaz de confianza al confirmar el aviso y el servidor lo aplica igual para quien llame.
const confirmacion = (args: Entrada): { confirmDuplicate?: boolean } =>
  args.confirmar_duplicado === undefined ? {} : { confirmDuplicate: args.confirmar_duplicado };

function crear(servicio: Servicio, actor: Actor, args: Entrada): Promise<Salida> {
  const nombre = requerido(args.nombre);
  switch (args.entidad) {
    case "cliente":
      return servicio
        .createClient(actor, { name: nombre, ...confirmacion(args) })
        .then((r) => salidaDe(r, toPublicClient));
    case "subcliente":
      return servicio
        .createSubclient(actor, {
          clientId: requerido(args.cliente_id),
          name: nombre,
          ...confirmacion(args),
        })
        .then((r) => salidaDe(r, toPublicSubclient));
    case "proyecto":
      return servicio
        .createProject(actor, {
          name: nombre,
          ...(args.cliente_id === undefined || args.cliente_id === null
            ? {}
            : { clientId: args.cliente_id }),
          ...confirmacion(args),
        })
        .then((r) => salidaDe(r, toPublicProject));
    case "bloque":
      return servicio
        .createBlock(actor, {
          department: requerido(args.departamento),
          name: nombre,
          ...confirmacion(args),
        })
        .then((r) => salidaDe(r, toPublicBlock));
  }
}

function editar(servicio: Servicio, actor: Actor, args: Entrada): Promise<Salida> {
  const id = requerido(args.id);
  const nombre = args.nombre === undefined ? {} : { name: args.nombre };
  switch (args.entidad) {
    case "cliente":
      return servicio
        .editClient(actor, id, { ...nombre, ...confirmacion(args) })
        .then((r) => salidaDe(r, toPublicClient));
    case "subcliente":
      return servicio
        .editSubclient(actor, id, { ...nombre, ...confirmacion(args) })
        .then((r) => salidaDe(r, toPublicSubclient));
    case "proyecto":
      return servicio
        .editProject(actor, id, {
          ...nombre,
          ...(args.cliente_id === undefined ? {} : { clientId: args.cliente_id }),
          ...(args.estado === undefined ? {} : { status: args.estado }),
          ...confirmacion(args),
        })
        .then((r) => salidaDe(r, toPublicProject));
    case "bloque":
      return servicio
        .editBlock(actor, id, {
          ...nombre,
          ...(args.departamento === undefined ? {} : { department: args.departamento }),
          ...confirmacion(args),
        })
        .then((r) => salidaDe(r, toPublicBlock));
  }
}

async function cambiarActividad(
  servicio: Servicio,
  actor: Actor,
  args: Entrada,
  activo: boolean,
): Promise<Salida> {
  const id = requerido(args.id);
  const cambiar = <K extends CatalogKind>(kind: K): Promise<CatalogEntityMap[K]> =>
    activo ? servicio.reactivate(actor, kind, id) : servicio.deactivate(actor, kind, id);
  switch (args.entidad) {
    case "cliente":
      return guardado(toPublicClient(await cambiar("cliente")));
    case "subcliente":
      return guardado(toPublicSubclient(await cambiar("subcliente")));
    case "proyecto":
      return guardado(toPublicProject(await cambiar("proyecto")));
    case "bloque":
      return guardado(toPublicBlock(await cambiar("bloque")));
  }
}

function ejecutar(servicio: Servicio, actor: Actor, args: Entrada): Promise<Salida> {
  switch (args.operacion) {
    case "crear":
      return crear(servicio, actor, args);
    case "editar":
      return editar(servicio, actor, args);
    case "desactivar":
      return cambiarActividad(servicio, actor, args, false);
    case "reactivar":
      return cambiarActividad(servicio, actor, args, true);
  }
}

function texto(salida: Salida): string {
  if (salida.status === "guardado") {
    return `Guardado: ${describeCatalogEntity(salida.entidad)}\n${AVISO_DE_DATOS_CATALOGO}`;
  }
  return [
    "No se ha guardado nada: hay elementos con un nombre parecido. Confirma desde la App si es otro distinto.",
    AVISO_DE_DATOS_CATALOGO,
    ...salida.parecidos.map((p) => `- ${describeCatalogEntity(p)}`),
  ].join("\n");
}

// Crear es crear; editar, desactivar y reactivar son cambios (acciones de auditoría existentes, S4).
const accionDe = (args: Entrada): "crear" | "editar" =>
  args.operacion === "crear" ? "crear" : "editar";

export function registerManageCatalog(server: TaskServer, deps: CatalogToolDeps) {
  claimToolName(server, "gestionar_catalogo");
  return server.tool(
    {
      name: "gestionar_catalogo",
      securitySchemes: [{ type: "oauth2", scopes: [SCOPE_WRITE] }],
      description:
        "Crea, edita, desactiva o reactiva clientes, subclientes, proyectos y bloques. " +
        "Avisa de posibles duplicados; nada con horas se borra, se desactiva.",
      inputSchema: gestionarCatalogoEntrada,
      outputSchema: gestionarCatalogoSalida,
      visibility: "app",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    audited(deps, accionDe, "gestionar_catalogo", async (args: Entrada, ctx) => {
      try {
        const actor = await deps.currentActor(ctx);
        const salida = gestionarCatalogoSalida.parse(
          await ejecutar(deps.catalogService, actor, args),
        );
        return {
          content: [{ type: "text", text: texto(salida) }],
          structuredContent: salida,
        };
      } catch (error) {
        return toolError(error);
      }
    }),
  );
}
