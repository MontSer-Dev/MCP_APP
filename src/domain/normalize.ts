// Normalización de nombres para buscar y comparar (Parte 11, S3.1 y S3.10): sin mayúsculas, sin acentos, sin
// espacios sobrantes y sin caracteres invisibles, para que «espana» encuentre «ESPAÑA» y para que un nombre
// manipulado con caracteres de ancho cero no pase por distinto de otro existente (V3). Se usa para buscar,
// para detectar duplicados y para la unicidad; nunca se muestra: el nombre original es el que se enseña.
//
// Pasos: NFKD (separa las letras de sus acentos y unifica formas de compatibilidad como la ligadura «ﬁ» o las
// letras de anchura completa), se quitan las marcas combinadas (los acentos), se quitan los caracteres de
// formato (ancho cero, orden de bytes, control de dirección, guion blando), los espacios y controles
// se juntan en un solo espacio, y se pasa a minúsculas.
export function normalizeName(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/\p{Cf}/gu, "")
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim()
    .toLowerCase();
}
