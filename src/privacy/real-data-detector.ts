export type RealDataKind = "email" | "dni" | "nie" | "iban" | "phone" | "card";

export interface RealDataSuspect {
  readonly kind: RealDataKind;
  readonly index: number;
}

interface Detector {
  readonly kind: RealDataKind;
  readonly pattern: RegExp;
  readonly isReal: (match: string) => boolean;
}

const DNI_LETTERS = "TRWAGMYFPDXBNJZSQVHLCKE";
const RESERVED_DOMAINS = ["example.com", "example.net", "example.org"];
const RESERVED_TLDS = ["test", "example", "invalid", "localhost"];

const digitsOnly = (value: string): string => value.replace(/\D/g, "");

function hasValidDniLetter(digits: string, letter: string): boolean {
  return DNI_LETTERS[Number(digits) % 23] === letter;
}

function isRealEmailDomain(email: string): boolean {
  const domain = (email.split("@")[1] ?? "").toLowerCase();
  const tld = domain.split(".").pop() ?? "";
  const reserved =
    RESERVED_TLDS.includes(tld) ||
    RESERVED_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
  return !reserved;
}

function isValidDni(value: string): boolean {
  return hasValidDniLetter(value.slice(0, 8), value.slice(8));
}

function isValidNie(value: string): boolean {
  const prefix = String("XYZ".indexOf(value.charAt(0)));
  return hasValidDniLetter(prefix + value.slice(1, 8), value.slice(8));
}

function isValidIban(value: string): boolean {
  const compact = value.replace(/\s/g, "");
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const code = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    remainder = Number(`${String(remainder)}${code}`) % 97;
  }
  return remainder === 1;
}

function passesLuhn(value: string): boolean {
  const digits = digitsOnly(value);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  for (let position = 0; position < digits.length; position++) {
    const char = digits.charAt(digits.length - 1 - position);
    const digit = Number(char) * (position % 2 === 1 ? 2 : 1);
    sum += digit > 9 ? digit - 9 : digit;
  }
  return sum % 10 === 0;
}

// Order matters: a match that overlaps an earlier detector's match is ignored.
const DETECTORS: readonly Detector[] = [
  {
    kind: "email",
    pattern: /[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}\b/g,
    isReal: isRealEmailDomain,
  },
  {
    kind: "iban",
    pattern: /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,7}(?: ?[A-Z0-9]{1,3})?\b/g,
    isReal: isValidIban,
  },
  { kind: "nie", pattern: /\b[XYZ]\d{7}[A-Z]\b/g, isReal: isValidNie },
  { kind: "dni", pattern: /\b\d{8}[A-Z]\b/g, isReal: isValidDni },
  { kind: "card", pattern: /(?<!\w)(?:\d[ -]?){12,18}\d(?!\w)/g, isReal: passesLuhn },
  {
    kind: "phone",
    pattern: /(?<![\w+])(?:\+34[ -]?)?[6789]\d{2}[ -]?\d{3}[ -]?\d{3}(?!\w)/g,
    isReal: () => true,
  },
];

export function findRealDataSuspects(text: string): RealDataSuspect[] {
  const taken: [number, number][] = [];
  const suspects: RealDataSuspect[] = [];
  for (const { kind, pattern, isReal } of DETECTORS) {
    for (const match of text.matchAll(pattern)) {
      const start = match.index;
      const end = start + match[0].length;
      const overlaps = taken.some(([s, e]) => start < e && end > s);
      if (!overlaps && isReal(match[0])) {
        taken.push([start, end]);
        suspects.push({ kind, index: start });
      }
    }
  }
  return suspects.sort((a, b) => a.index - b.index);
}

export interface FileSuspect {
  readonly path: string;
  readonly line: number;
  readonly kind: RealDataKind;
}

export function findSuspectsInFile(path: string, content: string): FileSuspect[] {
  return content
    .split("\n")
    .flatMap((text, i) =>
      findRealDataSuspects(text).map(({ kind }) => ({ path, line: i + 1, kind })),
    );
}
