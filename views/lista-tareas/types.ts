// Tipos del widget, deducidos del contrato público (solo tipos: Zod no entra en el paquete del widget).
import type { z } from "zod";
import type { listarTareasEntrada, tareaPublica } from "../../src/mcp/contracts.ts";

export type TareaPublica = z.infer<typeof tareaPublica>;
export type Filtros = z.infer<typeof listarTareasEntrada>;
