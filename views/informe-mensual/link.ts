// Comprobación del enlace de descarga que manda el servidor (Parte 13, descargar_informe). El enlace es dato no
// fiable: solo se muestra si es https (o http en localhost), sin usuario ni clave y con ruta /descargas/.
const PREFIJO_RUTA = "/descargas/";
const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1"]);

export function esEnlaceDeDescarga(texto: string): boolean {
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return false;
  }
  const esquemaValido =
    url.protocol === "https:" || (url.protocol === "http:" && HOSTS_LOCALES.has(url.hostname));
  if (!esquemaValido) return false;
  if (url.username !== "" || url.password !== "") return false;
  return url.pathname.startsWith(PREFIJO_RUTA);
}
