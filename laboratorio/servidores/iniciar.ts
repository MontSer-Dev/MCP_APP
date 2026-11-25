// Arranque de un servidor del laboratorio por stdio (Parte 9, C1):
//   node laboratorio/servidores/iniciar.ts externo
//   node laboratorio/servidores/iniciar.ts metadatos
// Solo arranca cuando se ejecuta directamente; las pruebas importan createLabServer sin arrancar nada.
import { createExternalServer } from "./external-server.ts";
import { createMetadataServer } from "./metadata-server.ts";
import { serveStdio } from "./stdio-bridge.ts";

export function createLabServer(name: string) {
  if (name === "externo") return createExternalServer();
  if (name === "metadatos") return createMetadataServer();
  throw new Error("Servidor de laboratorio desconocido. Usa «externo» o «metadatos».");
}

if (import.meta.main) {
  await serveStdio(createLabServer(process.argv[2] ?? ""));
}
