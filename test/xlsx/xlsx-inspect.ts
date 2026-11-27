// Ayudante de PRUEBAS (Parte 13, T4; S7 «conservar evidencia»): lee un .xlsx generado SIN dependencias nuevas.
// Un .xlsx es un zip: se lee el directorio central y se descomprime con `node:zlib`. Devuelve el XML de cada parte.
import { inflateRawSync } from "node:zlib";

const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_FILE_HEADER = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;

// Nombre de la parte (por ejemplo «xl/worksheets/sheet1.xml») y su contenido en texto.
export type XlsxParts = Map<string, string>;

function findEndOfCentralDirectory(view: DataView): number {
  // El registro final mide 22 bytes más un comentario de hasta 65 535: se busca hacia atrás.
  for (let offset = view.byteLength - 22; offset >= 0; offset--) {
    if (view.getUint32(offset, true) === END_OF_CENTRAL_DIRECTORY) return offset;
  }
  throw new Error("No es un zip: falta el registro final del directorio central.");
}

export function readXlsxParts(bytes: Uint8Array): XlsxParts {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const end = findEndOfCentralDirectory(view);
  const entryCount = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true);
  const parts: XlsxParts = new Map();

  for (let index = 0; index < entryCount; index++) {
    if (view.getUint32(cursor, true) !== CENTRAL_FILE_HEADER) {
      throw new Error("Directorio central dañado.");
    }
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));

    if (view.getUint32(localOffset, true) !== LOCAL_FILE_HEADER) {
      throw new Error(`Cabecera local dañada para ${name}.`);
    }
    const localName = view.getUint16(localOffset + 26, true);
    const localExtra = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localName + localExtra;
    const raw = bytes.subarray(dataStart, dataStart + compressedSize);
    if (method !== 0 && method !== 8) {
      throw new Error(`Método de compresión no soportado: ${String(method)}.`);
    }
    const content = method === 8 ? inflateRawSync(raw) : raw;
    parts.set(name, decoder.decode(content));

    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return parts;
}

// Partes de las hojas, en orden numérico de nombre.
export function sheetParts(parts: XlsxParts): string[] {
  return [...parts.keys()]
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/u.test(name))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => parts.get(name) ?? "");
}
