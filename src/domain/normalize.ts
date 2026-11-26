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
  return stripInvisible(text.normalize("NFKD").replace(/\p{M}/gu, ""))
    .replace(/[\s\p{Cc}]+/gu, " ")
    .trim()
    .toLowerCase();
}

// Caracteres que no se ven: los de formato (ancho cero, orden de bytes, controles de dirección, guion blando), los
// «ignorables por defecto» de Unicode (los rellenos de hangul U+115F, U+1160, U+3164 y U+FFA0, los selectores
// de variación, las etiquetas…) y el braille en blanco U+2800, que no es ignorable pero tampoco se ve. Una sola
// definición para la normalización, para los nombres que se guardan y para la importación (V3).
const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}⠀]/gu;

export function stripInvisible(text: string): string {
  return text.replace(INVISIBLE, "");
}
