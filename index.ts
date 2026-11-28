import { MCPServer } from "mcp-use";

import { createAccessTokenVerifier, createOAuthProvider } from "./src/auth/oauth-provider.js";
import { identityFromRequest } from "./src/auth/request-identity.js";
import { loadAuthConfig } from "./src/config/auth-config.js";
import { loadPersistenceConfig } from "./src/config/database-config.js";
import { assertProductionReady } from "./src/config/production-config.js";
import { seedDemoTasks } from "./src/config/demo-tasks.js";
import { loadServerConfig } from "./src/config/server-config.js";
import { INSTRUCCIONES_DEL_SERVIDOR, SERVER_INFO } from "./src/config/server-info.js";
import { createBudgetService } from "./src/domain/catalog/budget-service.js";
import { createCatalogService } from "./src/domain/catalog/catalog-service.js";
import { createPeriodService } from "./src/domain/period-service.js";
import { createSessionService } from "./src/domain/sessions/session-service.js";
import { createDetailAccess } from "./src/domain/detail-access.js";
import { createHoursService } from "./src/domain/hours/hours-service.js";
import { createReportService } from "./src/domain/monthly-report/report-service.js";
import { createTaskService } from "./src/domain/task-service.js";
import { registerBodyLimit } from "./src/http/body-limit.js";
import { registerResponseHeaders } from "./src/http/cache-headers.js";
import { registerOriginGuard } from "./src/http/origin-guard.js";
import {
  registerPersonRateLimit,
  registerServerRateLimit,
  registerWriteRateLimit,
} from "./src/http/rate-limit.js";
import { registerCancelSession } from "./src/mcp/tools/cancel-session.js";
import { registerCompleteTask } from "./src/mcp/tools/complete-task.js";
import { registerCorrectSession } from "./src/mcp/tools/correct-session.js";
import { registerCreateTask } from "./src/mcp/tools/create-task.js";
import { registerDeleteTask } from "./src/mcp/tools/delete-task.js";
import { registerDownloadReport } from "./src/mcp/tools/download-report.js";
import { registerEditTask } from "./src/mcp/tools/edit-task.js";
import { registerGenerateReport } from "./src/mcp/tools/generate-report.js";
import { registerListBudgets } from "./src/mcp/tools/list-budgets.js";
import { registerListTasks } from "./src/mcp/tools/list-tasks.js";
import { createNameLookup } from "./src/mcp/tools/hours-names.js";
import { registerMyTeam } from "./src/mcp/tools/my-team.js";
import { registerTaskSummary } from "./src/mcp/tools/task-summary.js";
import { createTaskSummaryService } from "./src/domain/task-summary.js";
import { registerMyWork } from "./src/mcp/tools/my-work.js";
import { registerQueryHours } from "./src/mcp/tools/query-hours.js";
import { registerManageBudgets } from "./src/mcp/tools/manage-budgets.js";
import { registerManageCatalog } from "./src/mcp/tools/manage-catalog.js";
import { registerSearchClients } from "./src/mcp/tools/search-clients.js";
import { registerStartTask } from "./src/mcp/tools/start-task.js";
import { registerStopTask } from "./src/mcp/tools/stop-task.js";
import { createCurrentActor } from "./src/mcp/tool-scopes.js";
import { createPersistence } from "./src/persistence/create-persistence.js";
import { authorize } from "./src/security/authorization.js";
import { createDeletePermits } from "./src/security/delete-permits.js";
import { createDownloadGrants } from "./src/security/download-grants.js";
import { createDownloadLogin } from "./src/security/download-login.js";
import { createIdTokenVerifier } from "./src/auth/id-token-verifier.js";
import { registerDownloadRoutes } from "./src/http/download-route.js";
import { createReportDownloads, type ReportGrantPayload } from "./src/mcp/report-download.js";
import { writeInternalLog } from "./src/observability/internal-log.js";

// MCP server (Parts 4 and 5). Tools go through the domain service and the central authorization policy.
// Identity comes only from the verified access token (Part 7), never from tool arguments or the UI.
// Part 6 (C1): the HTTP configuration is validated at start-up; an invalid value stops the server here.
const serverConfig = loadServerConfig(process.env);
// Part 7 (C1–C4): the server is an OAuth protected resource. Without a valid issuer, keys URL and resource
// URL it does not start.
const authConfig = loadAuthConfig(process.env);
// One verifier (and one cache of the issuer's public keys) for mcp-use and the per-person write limit.
const tokenVerifier = createAccessTokenVerifier(authConfig);
// Part 8 (A1, A3; decision L3): PERSISTENCE=postgres|memory, required. With PostgreSQL, tasks and audit use
// the application role and identity mappings the identity role (D6); migrations run separately
// (npm run migrate), never from the server.
const persistenceConfig = loadPersistenceConfig(process.env);
// Part 8 (C2, decision L17): with NODE_ENV=production (always set by the image), development settings stop
// the server here: in-memory data, a non-https issuer, resource or origin, or the default origins.
assertProductionReady(process.env);
const persistence = createPersistence(persistenceConfig);

// Part 6 (C2): the bind host and port are explicit, even when they match the mcp-use defaults (audit H6).
const server = new MCPServer({
  ...SERVER_INFO,
  // Closing of Part 13 (AM-55): usage instructions the model reads on connect (a request, not a block).
  instructions: INSTRUCCIONES_DEL_SERVIDOR,
  host: serverConfig.host,
  port: serverConfig.port,
  // Part 7: every request needs a Keycloak access token for this resource (RS256, issuer, expiry,
  // audience); each tool also requires its scope (tareas:leer or tareas:escribir).
  oauth: createOAuthProvider(authConfig, tokenVerifier),
  // mcp-use's own check compares host names only (audit H1); it stays on, and the exact-origin guard
  // below closes its gaps (any port of localhost, any scheme).
  allowedOrigins: serverConfig.allowedOrigins.map((origin) => new URL(origin).hostname),
  // Part 6 (C4): Host validation (DNS rebinding) stays on even when listening on 0.0.0.0 (audit H6).
  allowedHosts: [...serverConfig.allowedHosts],
  // Part 6 (C5): CORS only for the exact allowed origins, without credentials. Every option is written
  // out even where it matches the mcp-use default (CLAUDE.md: explicit security configuration).
  cors: {
    enabled: true,
    origin: [...serverConfig.allowedOrigins],
    methods: ["GET", "HEAD", "POST", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "mcp-protocol-version",
      "mcp-method",
      "mcp-name",
    ],
    credentials: false,
  },
  // 2025-11-25 clients stay accepted: Claude Desktop reaches the server through mcp-remote@0.16.4, which
  // speaks that revision, so "reject" (audit H5) waits until the hosts in use speak 2026-07-28 (Part 9).
  legacy: "stateless",
  // Part 9 (B1): the request logger stays on at "info" (method, path, status, duration; no identity,
  // arguments or headers), written out although it is the default. Production refuses any other
  // MCP_USE_LOG_LEVEL, which would override this level (src/config/production-config.ts).
  logging: { enabled: true, level: "info" },
});

// Part 6 (C5, C11): no response is cached, plus nosniff and Referrer-Policy; registered first so it also
// covers the exact-origin guard's rejections. mcp-use's own Host and Origin 403s run before any server.use middleware and carry no
// Cache-Control (verifier advisory A1: a 403 is not heuristically cacheable and holds no data).
registerResponseHeaders(server);
// Part 6 (C3): exact Origin check (scheme, host and port); foreign origins get a generic 403.
registerOriginGuard(server, serverConfig.allowedOrigins);

// Part 10 (D11): a month closed by the administration role stops every change to its tasks. The period service owns
// that state; the task service only asks it whether the month of a date is open.
const periodService = createPeriodService({
  authorizer: authorize,
  repository: persistence.periods,
});

// Part 10 (S8): one authorization function for the four roles; the task service never decides permissions.
const taskService = createTaskService({
  authorize,
  isMonthOpen: (date) => periodService.isOpenFor(date),
  repository: persistence.repository,
  // Part 12 (S5): a task can be linked to a client, subclient, budget, project and block; the service checks
  // each link against the catalog (without it, any link is refused).
  catalog: persistence.catalog,
  // Closing of Part 13: a task is only completed once it has been started, and not while its timer runs.
  sessions: persistence.sessions,
});

// Part 12 (T1, T2, T7): work sessions. The server clock sets every start and stop; at most two sessions open per
// technician; a closed month blocks every change. The session service asks the same authorization function.
const sessionService = createSessionService({
  authorize,
  isMonthOpen: (date) => periodService.isOpenFor(date),
  sessions: persistence.sessions,
  tasks: persistence.repository,
});

// Part 11 (T7): catalogs and budgets. Both services ask the same authorization function; the budget service
// also asks whether a budget has hours (always false until Part 12 records them).
const catalogService = createCatalogService({ authorize, repository: persistence.catalog });
const budgetService = createBudgetService({
  authorize,
  repository: persistence.catalog,
  hoursUsage: persistence.hoursUsage,
});

// Part 7 (C5): (issuer, sub) of the verified token → internal id, created on first access (decision D-2).
// Synthetic demo data for the manual test (Part 4, plan test 7): only when explicitly requested with
// LOCAL_DEMO_DATA=true, and then for each new identity, since there is no single local owner any more.
// Only with in-memory persistence: with PostgreSQL the server refuses to start (Part 8, A3).
const identities = persistence.identities(
  process.env.LOCAL_DEMO_DATA === "true"
    ? (tecnicoId) => seedDemoTasks(taskService, tecnicoId, persistence.sessions)
    : undefined,
);

// Tools read the identity that mcp-use verified and mapped (ctx.auth.user): the internal id comes from the
// identity resolver and the role from the token's realm role (Part 10, S8.6). Without it, they deny.
const currentActor = createCurrentActor(identities);

// Per-person limits. Middleware gets no ctx.auth, so it verifies the same token again with the shared
// verifier (Part 7, C5); the result is kept per Request so both limits verify it only once.
const identityOf = identityFromRequest(tokenVerifier);
const personByRequest = new WeakMap<Request, Promise<string | undefined>>();
const subjectOf = (request: Request): Promise<string | undefined> => {
  let person = personByRequest.get(request);
  if (person === undefined) {
    person = identityOf(request).then((identity) =>
      identity === undefined ? undefined : identities.resolve(identity),
    );
    personByRequest.set(request, person);
  }
  return person;
};
// Part 7 (C9, L20): requests per person per minute, below the general limit. Counted before the general
// limit, so requests it rejects do not spend the shared quota (PR C verifier B1): one person over their
// quota cannot leave the others without service. Only the bearer token is read here, not the body.
registerPersonRateLimit(server, { perMinute: serverConfig.personRateLimitPerMinute, subjectOf });
// Part 6 (C7): requests per minute for the whole server (mcp-use does not hand the client address to
// the app). Counted after the Origin check, so a web page sending blind cross-origin POSTs to the local
// server cannot spend the shared quota (PR B verifier A3, review R1/R4).
registerServerRateLimit(server, serverConfig.rateLimitPerMinute);
// Part 6 (C6): bodies above MAX_BODY_BYTES get a generic 413, also when sent in chunks.
registerBodyLimit(server, serverConfig.maxBodyBytes);
// Part 6 (C7, AM-14): writes per person per minute and per day, stricter than the general limit.
registerWriteRateLimit(server, {
  perMinute: serverConfig.writeLimitPerMinute,
  perDay: serverConfig.writeLimitPerDay,
  subjectOf,
});

// Part 6 (C9): every write is audited, in PostgreSQL or in memory depending on PERSISTENCE (Part 8, A3).
const deps = { taskService, currentActor, audit: persistence.audit };

// Exported so mcp-env.d.ts gives the widget each tool's input and output types. Visibility (Part 5):
// listar_tareas, crear_tarea and completar_tarea are visible to the model and the App; editar_tarea and
// borrar_tarea are App-only, and borrar_tarea needs a single-use delete permit (in memory, like the repository).
export const listarTareas = registerListTasks(server, deps);
export const crearTarea = registerCreateTask(server, deps);
export const completarTarea = registerCompleteTask(server, deps);
export const editarTarea = registerEditTask(server, deps);
// One permit store shared by borrar_tarea and gestionar_presupuestos: the resource type is part of what a permit
// is bound to, so a task permit never deletes a budget or the other way round.
const deletePermits = createDeletePermits();
export const borrarTarea = registerDeleteTask(server, { ...deps, permits: deletePermits });

// Part 12 (T8): hours. The service resolves the scope with the same authorization function: a technician sees
// only their own, a manager their team on the dates they were in charge, administration everything, and
// management only summaries unless it states a reason, which is audited (D2). Only the alias reaches the chat (D5).
const hoursService = createHoursService({
  authorize,
  sessions: persistence.sessions,
  tasks: persistence.repository,
  team: persistence.team,
  directory: persistence.technicians,
  aliases: persistence.aliases,
  detailAccess: createDetailAccess({ authorizer: authorize, auditLog: persistence.auditChanges }),
});

// Part 12 (T8): iniciar_tarea and parar_tarea are visible to the model and the App (bounded writes, D7, no
// confirmation); corregir_sesion and anular_sesion are App-only. Only the owning technician can use them: the
// session service denies every other role, and a session of someone else answers "not found".
const sessionDeps = { sessionService, currentActor, audit: persistence.audit };
export const iniciarTarea = registerStartTask(server, sessionDeps);
export const pararTarea = registerStopTask(server, sessionDeps);
export const corregirSesion = registerCorrectSession(server, sessionDeps);
// anular_sesion uses the same single-use delete permit store as borrar_tarea and gestionar_presupuestos (the
// resource type is part of what a permit is bound to, so a task or budget permit never cancels a session).
export const anularSesion = registerCancelSession(server, {
  ...sessionDeps,
  permits: deletePermits,
});

// Part 12 (T8): consultar_horas, mi_trabajo (widget "Mi trabajo", technicians) and mi_equipo (widget "Mi equipo",
// read-only, managers) are visible to the model and the App and need only the read scope. None of them writes.
// Closing of Part 13 (D1): the hours queries also return titles and catalog names (sanitized, delimited as data).
const names = createNameLookup({ tasks: persistence.repository, catalog: persistence.catalog });
const hoursDeps = { hoursService, taskService, names, currentActor, audit: persistence.audit };
export const consultarHoras = registerQueryHours(server, hoursDeps);
export const miTrabajo = registerMyWork(server, hoursDeps);
export const miEquipo = registerMyTeam(server, hoursDeps);

// Closing of Part 13 (D2): resumen_tareas (widget "Resumen de tareas", read-only) counts the active tasks by state and
// by client WITHOUT technicians. Only Direccion and Administracion: the summary service asks authorize with the
// action resumen_tareas, so no role check lives here.
export const resumenTareas = registerTaskSummary(server, {
  summaryService: createTaskSummaryService({ authorize, tasks: persistence.repository }),
  names,
  currentActor,
});

// Part 13 (T6): the monthly Excel report. generar_informe (model and App) returns only the confirmation and the
// totals; descargar_informe (App-only) hands the .xlsx to the widget inside _meta and never stores it. Both need
// only the read scope, ask the same hours service (same authorization, same split) on every call, and are
// audited. They also count against the write limits (src/http/rate-limit.ts): sensitive and costly operations.
const reportService = createReportService({
  authorize,
  hoursService,
  catalog: persistence.catalog,
  displayNames: persistence.displayNames,
});
// Closing of Part 13: Claude Desktop cannot save files from a widget, so the Excel is delivered through a one-use link
// (one minute) that is opened in the real browser. The browser logs in again with Keycloak (authorization code with
// PKCE; silent when there is already a session) and the file is only delivered to the SAME person who asked for it.
// The file is not stored: it is generated when the link is opened. Routes: src/http/download-route.ts.
const DOWNLOAD_TTL_MS = 60_000;
const downloadClientId = process.env.DOWNLOAD_CLIENT_ID ?? "mcp-app-descargas";
const publicBaseUrl = (process.env.MCP_URL ?? new URL(authConfig.resource).origin).replace(
  /\/+$/u,
  "",
);
const downloadGrants = createDownloadGrants<ReportGrantPayload>({ ttlMs: DOWNLOAD_TTL_MS });
const reportDownloads = createReportDownloads({
  grants: downloadGrants,
  reportService,
  auditChanges: persistence.auditChanges,
  resolveInternalId: (identity) => identities.resolve(identity),
  ttlSeconds: DOWNLOAD_TTL_MS / 1000,
});
const downloadLogin = createDownloadLogin({
  authorizationEndpoint: `${authConfig.issuer}/protocol/openid-connect/auth`,
  // Server to server: the token endpoint next to the keys URL (inside the container network).
  tokenEndpoint: new URL("token", new URL("./", authConfig.jwksUrl)).toString(),
  clientId: downloadClientId,
  redirectUri: `${publicBaseUrl}/descargas/retorno`,
  verifyIdToken: createIdTokenVerifier({
    issuer: authConfig.issuer,
    jwksUrl: authConfig.jwksUrl,
    clientId: downloadClientId,
  }),
});
registerDownloadRoutes(server, {
  grants: downloadGrants,
  login: downloadLogin,
  downloads: reportDownloads,
  internalLog: writeInternalLog,
});
const reportDeps = {
  reportService,
  downloads: reportDownloads,
  publicBaseUrl,
  currentActor,
  audit: persistence.audit,
  auditChanges: persistence.auditChanges,
};
export const generarInforme = registerGenerateReport(server, reportDeps);
export const descargarInforme = registerDownloadReport(server, reportDeps);

// Part 11 (T7): buscar_clientes and listar_presupuestos are visible to the model and the App (read scope);
// gestionar_catalogo (any known role) and gestionar_presupuestos (administration only) are App-only writes.
// Visibility is a promise of the host, not a control: the services authorize every call the same way.
const catalogDeps = { catalogService, budgetService, currentActor, audit: persistence.audit };
export const buscarClientes = registerSearchClients(server, catalogDeps);
export const listarPresupuestos = registerListBudgets(server, catalogDeps);
export const gestionarCatalogo = registerManageCatalog(server, catalogDeps);
export const gestionarPresupuestos = registerManageBudgets(server, {
  ...catalogDeps,
  permits: deletePermits,
});

export default server;
