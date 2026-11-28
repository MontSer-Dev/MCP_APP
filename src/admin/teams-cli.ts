// Comando `equipos` (cierre de la Parte 13; D15): asociar técnicos con su responsable y cerrar asociaciones. Es un
// canal administrativo local, FUERA del servidor MCP: no hay herramienta ni widget para esto (D15: «solo
// Administración, desde una interfaz administrativa fuera del chat»). Lógica del comando, SIN conexión propia: recibe
// los puertos por inyección (las pruebas usan los de memoria; la composición real con PostgreSQL está en main.ts).
//
// USO:
//   equipos asignar --responsable <sub> --tecnico <sub> [--tecnico <sub> ...] --desde AAAA-MM-DD
//   equipos cerrar  --responsable <sub> --tecnico <sub> --hasta AAAA-MM-DD
// `<sub>` es el identificador del usuario en Keycloak (el `sub` del token). El comando lo traduce al identificador
// interno (dándolo de alta si la persona nunca ha entrado), registra a cada persona en `app.users` (los técnicos
// reciben su alias TEC-0001…) y usa las reglas de equipos de siempre: un técnico tiene un solo responsable por fecha,
// nadie se asocia consigo mismo y el historial no se borra ni se reescribe. Repetir «asignar» no duplica nada.
//
// CÓDIGOS DE SALIDA (`EXIT_CODES`): 0 correcto; 2 error de uso; 4 una regla de equipos no se cumple; 6 fallo interno.
// Nunca se imprimen identificadores internos ni `sub`: solo alias, fechas y mensajes llanos.
import { parseArgs } from "node:util";
import type { IdentityResolver } from "../auth/identity-resolver.ts";
import { TeamRuleError, type TeamRepository, type TeamRuleCode } from "../domain/team.ts";
import type { UserRegistry } from "../domain/user-registry.ts";

export const EXIT_CODES = { ok: 0, usage: 2, rule: 4, failed: 6 } as const;

// Quien figura como autor de cada asociación: no hay persona que inicie sesión en este comando, así que se usa un
// usuario de sistema fijo, registrado en `app.users` (created_by exige una fila).
export const SYSTEM_USER_ID = "00000000-0000-4000-8000-0000000000a1";

export interface TeamsCliDeps {
  readonly identity: IdentityResolver;
  readonly issuer: string;
  readonly registry: UserRegistry;
  readonly teams: TeamRepository;
  readonly today: () => string;
  readonly newId: () => string;
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

const USAGE = [
  "Uso:",
  "  equipos asignar --responsable <sub> --tecnico <sub> [--tecnico <sub> ...] --desde AAAA-MM-DD",
  "  equipos cerrar  --responsable <sub> --tecnico <sub> --hasta AAAA-MM-DD",
  "  <sub> es el identificador del usuario en Keycloak. Repetir «asignar» no duplica nada.",
].join("\n");

const RULE_MESSAGES: Record<TeamRuleCode, string> = {
  "self-assignment": "El responsable y el técnico son la misma persona.",
  "technician-has-manager":
    "El técnico ya tiene otro responsable en esas fechas. Ciérrala antes con «cerrar».",
  "manager-is-technician": "El responsable figura como técnico de otro responsable en esas fechas.",
  "invalid-period": "La fecha de cierre debe ser posterior al inicio de la asociación.",
  "already-closed": "La asociación ya estaba cerrada.",
  "not-found": "No se encontró la asociación.",
};

class UsageError extends Error {}

const SUBJECT = /^[\x21-\x7E]{1,255}$/u;
const DATE = /^\d{4}-\d{2}-\d{2}$/u;

function subject(value: string | undefined, option: string): string {
  if (value === undefined || !SUBJECT.test(value))
    throw new UsageError(`Falta ${option} o no es válido.`);
  return value;
}

function date(value: string | undefined, option: string): string {
  if (value === undefined || !DATE.test(value))
    throw new UsageError(`Falta ${option} (AAAA-MM-DD).`);
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new UsageError(`${option} no es una fecha que exista.`);
  }
  return value;
}

export async function runTeamsCli(argv: readonly string[], deps: TeamsCliDeps): Promise<number> {
  const [command, ...rest] = argv;
  try {
    if (command !== "asignar" && command !== "cerrar") throw new UsageError("Orden desconocida.");
    const { values } = parseArgs({
      args: rest,
      options: {
        responsable: { type: "string" },
        tecnico: { type: "string", multiple: true },
        desde: { type: "string" },
        hasta: { type: "string" },
      },
      strict: true,
    });
    const manager = subject(values.responsable, "--responsable");
    const technicians = (values.tecnico ?? []).map((value) => subject(value, "--tecnico"));
    if (technicians.length === 0) throw new UsageError("Falta --tecnico.");
    if (command === "asignar") {
      return await assign(deps, manager, technicians, date(values.desde, "--desde"));
    }
    if (technicians.length !== 1) throw new UsageError("«cerrar» admite un solo --tecnico.");
    return await close(deps, manager, technicians[0] ?? "", date(values.hasta, "--hasta"));
  } catch (error) {
    if (error instanceof UsageError || (error instanceof TypeError && "code" in error)) {
      deps.err(`${error instanceof UsageError ? error.message : "Opción no válida."}\n${USAGE}\n`);
      return EXIT_CODES.usage;
    }
    deps.err("No se pudo completar la operación. Revisa el entorno e inténtalo de nuevo.\n");
    return EXIT_CODES.failed;
  }
}

async function assign(
  deps: TeamsCliDeps,
  managerSubject: string,
  technicianSubjects: readonly string[],
  from: string,
): Promise<number> {
  await deps.registry.ensure(SYSTEM_USER_ID, "sistema");
  const managerId = await deps.identity.resolve({ issuer: deps.issuer, subject: managerSubject });
  await deps.registry.ensure(managerId, "responsable");
  let code: number = EXIT_CODES.ok;
  for (const technicianSubject of technicianSubjects) {
    const technicianId = await deps.identity.resolve({
      issuer: deps.issuer,
      subject: technicianSubject,
    });
    const { alias } = await deps.registry.ensure(technicianId, "tecnico");
    const label = alias ?? "El técnico";
    const mine = await deps.teams.listByManager(managerId);
    if (mine.some((a) => a.technicianId === technicianId && a.validTo === null)) {
      deps.out(`${label} ya estaba asignado a ese responsable.\n`);
      continue;
    }
    try {
      await deps.teams.assign({
        id: deps.newId(),
        technicianId,
        managerId,
        validFrom: from,
        createdBy: SYSTEM_USER_ID,
      });
      deps.out(`${label} asignado a su responsable desde ${from}.\n`);
    } catch (error) {
      if (!(error instanceof TeamRuleError)) throw error;
      deps.err(`${label}: ${RULE_MESSAGES[error.code]}\n`);
      code = EXIT_CODES.rule;
    }
  }
  return code;
}

async function close(
  deps: TeamsCliDeps,
  managerSubject: string,
  technicianSubject: string,
  until: string,
): Promise<number> {
  const managerId = await deps.identity.resolve({ issuer: deps.issuer, subject: managerSubject });
  const technicianId = await deps.identity.resolve({
    issuer: deps.issuer,
    subject: technicianSubject,
  });
  const open = (await deps.teams.listByManager(managerId)).find(
    (a) => a.technicianId === technicianId && a.validTo === null,
  );
  if (open === undefined) {
    deps.err("No hay una asociación vigente de ese técnico con ese responsable.\n");
    return EXIT_CODES.rule;
  }
  try {
    await deps.teams.close(open.id, until);
  } catch (error) {
    if (!(error instanceof TeamRuleError)) throw error;
    deps.err(`${RULE_MESSAGES[error.code]}\n`);
    return EXIT_CODES.rule;
  }
  deps.out(`Asociación cerrada el ${until}; el historial se conserva.\n`);
  return EXIT_CODES.ok;
}
