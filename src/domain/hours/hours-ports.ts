// Puertos del servicio de horas (Parte 12). El dominio define qué necesita; la persistencia y la capa de
// identidad lo implementan. Ninguno devuelve nombres ni identificadores externos.

// Alias público de cada técnico (D5): «TEC-0001». En el chat solo circula el alias; el identificador interno se
// queda en el servidor. Devuelve un alias por cada id conocido; los desconocidos no aparecen en el mapa.
export interface AliasDirectory {
  aliasesFor(technicianIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

// Técnicos con actividad. Se usa para los ámbitos que no son «propio» ni «equipo» (Administración, Dirección):
// quién tiene sesiones. Solo identificadores internos.
export interface TechnicianDirectory {
  listTechnicianIds(): Promise<readonly string[]>;
}
