// Guardado del archivo con el propio navegador, como último recurso cuando el host rechaza `ui/download-file`
// (Claude Desktop lo rechaza sin ningún cuadro de diálogo, comprobado a mano). Un enlace con el atributo `download`
// sobre un Blob temporal. NO se puede saber si el navegador lo guardó (la vista está en un iframe con permisos que
// no controlamos): devuelve si pudo intentarlo, no si funcionó. El archivo solo vive en el Blob unos instantes y la
// dirección temporal se libera enseguida; este módulo no guarda nada más.
export interface ArchivoParaGuardar {
  readonly nombre: string;
  readonly tipoMime: string;
  readonly base64: string;
}

// Tiempo que se espera antes de liberar la dirección temporal, para que el navegador la use.
const LIBERAR_TRAS_MS = 1000;

export function guardarEnElNavegador(archivo: ArchivoParaGuardar): boolean {
  if (typeof URL.createObjectURL !== "function") return false;
  try {
    const bytes = Uint8Array.from(atob(archivo.base64), (c) => c.charCodeAt(0));
    const direccion = URL.createObjectURL(new Blob([bytes], { type: archivo.tipoMime }));
    const enlace = document.createElement("a");
    enlace.href = direccion;
    enlace.download = archivo.nombre;
    enlace.rel = "noopener";
    enlace.style.display = "none";
    document.body.appendChild(enlace);
    try {
      enlace.click();
    } finally {
      enlace.remove();
      setTimeout(() => {
        URL.revokeObjectURL(direccion);
      }, LIBERAR_TRAS_MS);
    }
    return true;
  } catch {
    return false;
  }
}
