// Ayudante de pruebas (Parte 11, T8): construye un .xlsx mínimo y válido SOLO con node:zlib y Buffer. No hay
// ninguna biblioteca para ESCRIBIR xlsx y no se añade ninguna dependencia: un .xlsx es un zip con unas pocas
// partes XML. Sirve para fabricar libros SINTÉTICOS (nunca el Excel real) con los casos que importan:
// fórmulas con valor en caché, textos que empiezan por `=`, caracteres invisibles, fechas y números.
import { crc32, deflateRawSync } from "node:zlib";

// Una celda: texto, número, booleano, vacía (null), fecha, o fórmula con el valor que dejó guardado el editor.
export type BuilderCell =
  | string
  | number
  | boolean
  | null
  | { readonly date: Date }
  | { readonly formula: string; readonly cached: string | number };

export interface BuilderSheet {
  readonly name: string;
  // La primera fila es la cabecera. Una fila vacía (`[]`) se escribe como fila sin celdas.
  readonly rows: readonly (readonly BuilderCell[])[];
}

export interface BuildOptions {
  // Cadenas compartidas (lo habitual en Excel) o en línea. Por defecto compartidas.
  readonly sharedStrings?: boolean;
  // Deflate (lo habitual) o almacenado sin comprimir. Por defecto deflate.
  readonly compress?: boolean;
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function columnLetters(index: number): string {
  let rest = index + 1;
  let letters = "";
  while (rest > 0) {
    const remainder = (rest - 1) % 26;
    letters = String.fromCharCode(65 + remainder) + letters;
    rest = Math.floor((rest - 1) / 26);
  }
  return letters;
}

// Texto como elemento <t> conservando espacios en los extremos.
const textElement = (text: string): string => `<t xml:space="preserve">${escapeXml(text)}</t>`;

// Días desde 1899-12-30, el origen de las fechas de Excel.
const excelSerial = (date: Date): number => date.getTime() / 86_400_000 + 25_569;

interface SheetXml {
  xml: string;
}

function sheetXml(
  rows: BuilderSheet["rows"],
  shared: string[] | null,
  sharedIndex: Map<string, number>,
): SheetXml {
  const sharedId = (text: string): number => {
    const known = sharedIndex.get(text);
    if (known !== undefined) return known;
    const id = shared?.length ?? 0;
    shared?.push(text);
    sharedIndex.set(text, id);
    return id;
  };
  const rowXml = rows.map((cells, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const cellsXml = cells
      .map((cell, columnIndex) => {
        if (cell === null) return "";
        const ref = `${columnLetters(columnIndex)}${String(rowNumber)}`;
        if (typeof cell === "string") {
          return shared === null
            ? `<c r="${ref}" t="inlineStr"><is>${textElement(cell)}</is></c>`
            : `<c r="${ref}" t="s"><v>${String(sharedId(cell))}</v></c>`;
        }
        if (typeof cell === "number") return `<c r="${ref}"><v>${String(cell)}</v></c>`;
        if (typeof cell === "boolean") return `<c r="${ref}" t="b"><v>${cell ? "1" : "0"}</v></c>`;
        if ("date" in cell) {
          return `<c r="${ref}" s="1"><v>${String(excelSerial(cell.date))}</v></c>`;
        }
        const type = typeof cell.cached === "string" ? ' t="str"' : "";
        return `<c r="${ref}"${type}><f>${escapeXml(cell.formula)}</f><v>${escapeXml(String(cell.cached))}</v></c>`;
      })
      .join("");
    return `<row r="${String(rowNumber)}">${cellsXml}</row>`;
  });
  return {
    xml:
      `${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetData>${rowXml.join("")}</sheetData></worksheet>`,
  };
}

interface ZipPart {
  readonly name: string;
  readonly data: Buffer;
}

function zip(parts: readonly ZipPart[], compress: boolean): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const part of parts) {
    const name = Buffer.from(part.name, "utf8");
    const body = compress ? deflateRawSync(part.data) : part.data;
    const method = compress ? 8 : 0;
    const checksum = crc32(part.data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0x0021, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(part.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0x0021, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(part.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);

    offset += local.length + name.length + body.length;
  }
  const centralSize = centrals.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}

export function buildXlsx(sheets: readonly BuilderSheet[], options: BuildOptions = {}): Buffer {
  const useShared = options.sharedStrings ?? true;
  const shared: string[] | null = useShared ? [] : null;
  const sharedIndex = new Map<string, number>();
  const sheetParts = sheets.map((sheet, index) => ({
    name: `xl/worksheets/sheet${String(index + 1)}.xml`,
    data: Buffer.from(sheetXml(sheet.rows, shared, sharedIndex).xml, "utf8"),
  }));

  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const relNs = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const pkgRel = "http://schemas.openxmlformats.org/package/2006/relationships";
  const sheetOverrides = sheets
    .map(
      (_s, i) =>
        `<Override PartName="/xl/worksheets/sheet${String(i + 1)}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join("");
  const contentTypes =
    `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    (shared === null
      ? ""
      : '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>') +
    `${sheetOverrides}</Types>`;
  const rootRels =
    `${XML_HEAD}<Relationships xmlns="${pkgRel}">` +
    `<Relationship Id="rId1" Type="${relNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const workbook =
    `${XML_HEAD}<workbook xmlns="${main}" xmlns:r="${relNs}"><sheets>` +
    sheets
      .map(
        (sheet, i) =>
          `<sheet name="${escapeXml(sheet.name)}" sheetId="${String(i + 1)}" r:id="rId${String(i + 1)}"/>`,
      )
      .join("") +
    "</sheets></workbook>";
  const extraRels: string[] = [
    `<Relationship Id="rIdStyles" Type="${relNs}/styles" Target="styles.xml"/>`,
  ];
  if (shared !== null) {
    extraRels.push(
      `<Relationship Id="rIdShared" Type="${relNs}/sharedStrings" Target="sharedStrings.xml"/>`,
    );
  }
  const workbookRels =
    `${XML_HEAD}<Relationships xmlns="${pkgRel}">` +
    sheets
      .map(
        (_s, i) =>
          `<Relationship Id="rId${String(i + 1)}" Type="${relNs}/worksheet" Target="worksheets/sheet${String(i + 1)}.xml"/>`,
      )
      .join("") +
    `${extraRels.join("")}</Relationships>`;
  // Dos estilos: el 0 general y el 1 con el formato de fecha 14 (aaaa-mm-dd según la configuración regional).
  const styles =
    `${XML_HEAD}<styleSheet xmlns="${main}">` +
    '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
    "</styleSheet>";

  const parts: ZipPart[] = [
    { name: "[Content_Types].xml", data: Buffer.from(contentTypes, "utf8") },
    { name: "_rels/.rels", data: Buffer.from(rootRels, "utf8") },
    { name: "xl/workbook.xml", data: Buffer.from(workbook, "utf8") },
    { name: "xl/_rels/workbook.xml.rels", data: Buffer.from(workbookRels, "utf8") },
    { name: "xl/styles.xml", data: Buffer.from(styles, "utf8") },
    ...sheetParts,
  ];
  if (shared !== null) {
    const sst =
      `${XML_HEAD}<sst xmlns="${main}" count="${String(shared.length)}" uniqueCount="${String(shared.length)}">` +
      shared.map((text) => `<si>${textElement(text)}</si>`).join("") +
      "</sst>";
    parts.push({ name: "xl/sharedStrings.xml", data: Buffer.from(sst, "utf8") });
  }
  return zip(parts, options.compress ?? true);
}
