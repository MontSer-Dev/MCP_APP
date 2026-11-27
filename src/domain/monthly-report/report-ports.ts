// Puertos del servicio de informes (Parte 13). El dominio define qué necesita; la persistencia lo implementa.

// Nombre visible de cada técnico (D3): el que se muestra junto al alias en el informe. NUNCA el nombre
// completo, el subject ni el tecnico_id. Devuelve un nombre por cada id que lo tiene; el resto no aparece (se
// muestra solo el alias).
export interface DisplayNameDirectory {
  displayNamesFor(technicianIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
