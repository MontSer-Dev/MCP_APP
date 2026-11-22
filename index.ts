import { MCPServer } from "mcp-use";

import { seedDemoTasks } from "./src/config/demo-tasks.js";
import { localSubject } from "./src/config/local-subject.js";
import { SERVER_INFO } from "./src/config/server-info.js";
import { createTaskService } from "./src/domain/task-service.js";
import { registerListTasks } from "./src/mcp/tools/list-tasks.js";
import { InMemoryTaskRepository } from "./src/persistence/in-memory-task-repository.js";
import { ownerOnlyPolicy } from "./src/security/authorization.js";

// MCP server (Part 4). Tools go through the domain service and the central authorization policy.
// Local identity comes from LOCAL_OWNER_ID (decision D-3), never from tool arguments; Stage 3
// (Part 7) replaces it with the verified token. Repository: in memory until Part 8 (decision D-2).
const server = new MCPServer(SERVER_INFO);

const taskService = createTaskService({
  authorizer: ownerOnlyPolicy,
  repository: new InMemoryTaskRepository(),
});

// Synthetic demo data for the manual test (Part 4, plan test 7): only when explicitly requested with
// LOCAL_DEMO_DATA=true, and only for the local subject. A missing or invalid LOCAL_OWNER_ID stops the
// start-up here instead of seeding anyone else.
if (process.env.LOCAL_DEMO_DATA === "true") {
  await seedDemoTasks(taskService, localSubject(process.env));
}

// Exported so mcp-env.d.ts gives the widget the tool's input and output types.
export const listarTareas = registerListTasks(server, {
  taskService,
  currentSubject: () => localSubject(process.env),
});

export default server;
