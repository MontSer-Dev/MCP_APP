// Widget «Informe mensual» (Parte 13, T7; S1, S5, S6.8). Elige mes y filtros, genera el informe
// (generar_informe: el modelo y la persona solo reciben confirmación y totales) y lo descarga en Excel
// (descargar_informe, solo App, devuelve el archivo en base64 dentro de _meta). El archivo se entrega al host
// con la petición de descarga (download-file.ts); este componente no lo guarda en su estado ni lo muestra. Ojo:
// `useCallTool` de mcp-use conserva internamente el último resultado (con el base64) mientras la vista siga
// montada, y no hay API pública para evitarlo (nota de la verificación independiente). Este
// widget solo llama a esas dos herramientas. La identidad nunca sale de aquí: el técnico se filtra por alias
// (TEC-0001) y el servidor decide el alcance. Todo texto, incluido el que llega del servidor, se muestra con
// JSX, que React escapa.
import { ThemeProvider, useCallTool } from "mcp-use/react";
import { useId, useRef, useState, type ReactNode } from "react";
import { descargarArchivo } from "./download-file.ts";
import { guardarEnElNavegador } from "./save-file.ts";
import { esMesValido, formatoHoras, mesActualMadrid, mesAnterior } from "./months.ts";
import "./styles.css";
import { errorMessage } from "./tool-error-message.ts";

// Copias de piezas del contrato (src/mcp/report-contracts.ts): el widget solo puede importar de su carpeta.
// widget-server-parity.test.ts comprueba que coinciden con los esquemas reales.
const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const INFORME_META_KEY = "archivo_base64";
const MAX_MOTIVO = 500;
const ALIAS = /^TEC-\d{4,}$/;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NOMBRE_ARCHIVO = /^informe-\d{4}-\d{2}\.xlsx$/;

const ERROR_GENERAR = "No se pudo generar el informe. Inténtalo de nuevo.";
const ERROR_DESCARGAR = "No se pudo descargar el informe. Inténtalo de nuevo.";
const ERROR_FILTROS =
  "Revisa los filtros: el alias es del tipo TEC-0001 y los identificadores, UUID.";
const DESCARGA_DENEGADA = "El cliente no permitió la descarga.";
const DESCARGA_CON_NAVEGADOR =
  "El cliente no admite la descarga directa; se ha intentado guardar con el navegador. Si no aparece el archivo, díselo a Administración.";
const DESCARGA_ACEPTADA =
  "El cliente aceptó la descarga. Si no se guardó el archivo, díselo a Administración.";
const AVISO_DESCARGA =
  "La descarga depende de tu aplicación: si no se guarda, díselo a Administración.";
const AVISO_MOTIVO =
  "Solo Dirección: sin motivo recibes solo el resumen; con motivo, el detalle, y queda registrado.";
const AVISO_RESUMEN =
  "⚠ El informe solo lleva el resumen: el Registro va vacío. Indica un motivo para obtener el detalle.";

interface Filtros {
  readonly mes: string;
  readonly ambito: "" | "propio" | "equipo";
  readonly tecnico: string;
  readonly cliente: string;
  readonly bloque: string;
  readonly motivo: string;
}

// Argumentos de generar_informe y descargar_informe (informeEntrada): solo los campos con valor.
interface ArgumentosInforme {
  readonly mes: string;
  readonly ambito?: "propio" | "equipo";
  readonly tecnico?: string;
  readonly cliente_id?: string;
  readonly bloque_id?: string;
  readonly motivo?: string;
}

interface Totales {
  readonly mes: string;
  readonly ambito: string;
  readonly detalle: boolean;
  readonly sesiones: number;
  readonly total_horas_imputadas: number;
  readonly total_horas_reales: number;
  readonly horas_sin_presupuesto: number;
}

interface Aviso {
  readonly tipo: "error" | "ok";
  readonly texto: string;
}

// Devuelve los argumentos o undefined si algún filtro no tiene la forma esperada (el servidor vuelve a validar).
function argumentosDe(filtros: Filtros): ArgumentosInforme | undefined {
  const tecnico = filtros.tecnico.trim();
  const cliente = filtros.cliente.trim();
  const bloque = filtros.bloque.trim();
  const motivo = filtros.motivo.trim();
  if (!esMesValido(filtros.mes)) return undefined;
  if (tecnico !== "" && !ALIAS.test(tecnico)) return undefined;
  if (cliente !== "" && !UUID_V4.test(cliente)) return undefined;
  if (bloque !== "" && !UUID_V4.test(bloque)) return undefined;
  if (motivo.length > MAX_MOTIVO) return undefined;
  return {
    mes: filtros.mes,
    ...(filtros.ambito === "" ? {} : { ambito: filtros.ambito }),
    ...(tecnico === "" ? {} : { tecnico }),
    ...(cliente === "" ? {} : { cliente_id: cliente }),
    ...(bloque === "" ? {} : { bloque_id: bloque }),
    ...(motivo === "" ? {} : { motivo }),
  };
}

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null;
}

function leerTotales(resultado: unknown): Totales | undefined {
  const contenido = esObjeto(resultado) ? resultado.structuredContent : undefined;
  if (!esObjeto(contenido)) return undefined;
  const { mes, ambito, detalle, sesiones } = contenido;
  const { total_horas_imputadas, total_horas_reales, horas_sin_presupuesto } = contenido;
  if (
    typeof mes !== "string" ||
    typeof ambito !== "string" ||
    typeof detalle !== "boolean" ||
    typeof sesiones !== "number" ||
    typeof total_horas_imputadas !== "number" ||
    typeof total_horas_reales !== "number" ||
    typeof horas_sin_presupuesto !== "number"
  ) {
    return undefined;
  }
  return {
    mes,
    ambito,
    detalle,
    sesiones,
    total_horas_imputadas,
    total_horas_reales,
    horas_sin_presupuesto,
  };
}

interface ArchivoRecibido {
  readonly nombre: string;
  readonly tipoMime: string;
  readonly base64: string;
}

// El nombre lo da el servidor y se comprueba su forma; nunca sale de lo que escribe la persona.
function leerArchivo(resultado: unknown): ArchivoRecibido | undefined {
  if (!esObjeto(resultado)) return undefined;
  const contenido = resultado.structuredContent;
  const meta = resultado._meta;
  if (!esObjeto(contenido) || !esObjeto(meta)) return undefined;
  const { nombre_archivo: nombre, tipo_mime: tipoMime } = contenido;
  const base64 = meta[INFORME_META_KEY];
  if (typeof nombre !== "string" || !NOMBRE_ARCHIVO.test(nombre)) return undefined;
  if (tipoMime !== XLSX_MIME) return undefined;
  if (typeof base64 !== "string" || base64 === "") return undefined;
  return { nombre, tipoMime, base64 };
}

function nombreDelAmbito(ambito: string): string {
  switch (ambito) {
    case "propio":
      return "Mi informe";
    case "equipo":
      return "Mi equipo";
    case "global":
      return "Global";
    case "resumen":
      return "Resumen";
    default:
      return ambito;
  }
}

function ConTemaDelHost({ children }: { readonly children: ReactNode }) {
  return <ThemeProvider colorScheme>{children}</ThemeProvider>;
}

export default function InformeMensualView() {
  const generar = useCallTool("generar_informe");
  const descargar = useCallTool("descargar_informe");
  const id = useId();
  const [filtros, setFiltros] = useState<Filtros>(() => ({
    mes: mesAnterior(mesActualMadrid(new Date())),
    ambito: "",
    tecnico: "",
    cliente: "",
    bloque: "",
    motivo: "",
  }));
  // Lo generado, con la clave de los filtros con los que se generó: si cambian, hay que volver a generar.
  const [generado, setGenerado] = useState<{ clave: string; totales: Totales } | undefined>();
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<Aviso | undefined>();
  // Evita el doble envío aunque dos clics lleguen antes de que React pinte el estado «ocupado».
  const enCurso = useRef(false);

  const argumentos = argumentosDe(filtros);
  const puedeDescargar =
    argumentos !== undefined &&
    generado !== undefined &&
    generado.clave === JSON.stringify(argumentos);

  const cambiar = <K extends keyof Filtros>(campo: K, valor: Filtros[K]) => {
    setFiltros((actuales) => ({ ...actuales, [campo]: valor }));
  };

  const alGenerar = async () => {
    if (enCurso.current) return;
    if (argumentos === undefined) {
      setAviso({ tipo: "error", texto: ERROR_FILTROS });
      return;
    }
    enCurso.current = true;
    setOcupado(true);
    setAviso(undefined);
    try {
      const totales = leerTotales(await generar.callTool(argumentos));
      if (totales === undefined) {
        setGenerado(undefined);
        setAviso({ tipo: "error", texto: ERROR_GENERAR });
      } else {
        setGenerado({ clave: JSON.stringify(argumentos), totales });
      }
    } catch (error) {
      setGenerado(undefined);
      setAviso({ tipo: "error", texto: errorMessage(error, ERROR_GENERAR) });
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  };

  const alDescargar = async () => {
    if (enCurso.current || !puedeDescargar) return;
    enCurso.current = true;
    setOcupado(true);
    setAviso(undefined);
    try {
      // El archivo vive solo en esta variable local mientras dura la descarga.
      const archivo = leerArchivo(await descargar.callTool(argumentos));
      if (archivo === undefined) {
        setAviso({ tipo: "error", texto: ERROR_DESCARGAR });
        return;
      }
      let aceptada: boolean;
      try {
        const respuesta = await descargarArchivo({
          contents: [
            {
              type: "resource",
              resource: {
                uri: `file:///${archivo.nombre}`,
                mimeType: archivo.tipoMime,
                blob: archivo.base64,
              },
            },
          ],
        });
        aceptada = respuesta.isError !== true;
      } catch {
        aceptada = false;
      }
      if (aceptada) {
        setAviso({ tipo: "ok", texto: DESCARGA_ACEPTADA });
      } else if (
        guardarEnElNavegador({
          nombre: archivo.nombre,
          tipoMime: archivo.tipoMime,
          base64: archivo.base64,
        })
      ) {
        setAviso({ tipo: "ok", texto: DESCARGA_CON_NAVEGADOR });
      } else {
        setAviso({ tipo: "error", texto: DESCARGA_DENEGADA });
      }
    } catch (error) {
      setAviso({ tipo: "error", texto: errorMessage(error, ERROR_DESCARGAR) });
    } finally {
      enCurso.current = false;
      setOcupado(false);
    }
  };

  return (
    <ConTemaDelHost>
      <main className="im">
        <h2>Informe mensual</h2>
        <form
          className="im-filtros"
          onSubmit={(evento) => {
            evento.preventDefault();
          }}
        >
          <div className="im-campo">
            <label htmlFor={`${id}-mes`}>Mes</label>
            <input
              id={`${id}-mes`}
              type="month"
              value={filtros.mes}
              onChange={(evento) => {
                cambiar("mes", evento.target.value);
              }}
            />
          </div>
          <div className="im-campo">
            <label htmlFor={`${id}-ambito`}>Ámbito</label>
            <select
              id={`${id}-ambito`}
              value={filtros.ambito}
              onChange={(evento) => {
                const valor = evento.target.value;
                cambiar("ambito", valor === "propio" || valor === "equipo" ? valor : "");
              }}
            >
              <option value="">Según mi rol</option>
              <option value="propio">Mi informe</option>
              <option value="equipo">Mi equipo</option>
            </select>
          </div>
          <div className="im-campo">
            <label htmlFor={`${id}-tecnico`}>Técnico (alias)</label>
            <input
              id={`${id}-tecnico`}
              type="text"
              placeholder="TEC-0001"
              autoComplete="off"
              value={filtros.tecnico}
              onChange={(evento) => {
                cambiar("tecnico", evento.target.value);
              }}
            />
          </div>
          <div className="im-campo">
            <label htmlFor={`${id}-cliente`}>Cliente (identificador)</label>
            <input
              id={`${id}-cliente`}
              type="text"
              autoComplete="off"
              value={filtros.cliente}
              onChange={(evento) => {
                cambiar("cliente", evento.target.value);
              }}
            />
          </div>
          <div className="im-campo">
            <label htmlFor={`${id}-bloque`}>Bloque (identificador)</label>
            <input
              id={`${id}-bloque`}
              type="text"
              autoComplete="off"
              value={filtros.bloque}
              onChange={(evento) => {
                cambiar("bloque", evento.target.value);
              }}
            />
          </div>
          <div className="im-campo">
            <label htmlFor={`${id}-motivo`}>Motivo (solo Dirección)</label>
            <input
              id={`${id}-motivo`}
              type="text"
              maxLength={MAX_MOTIVO}
              autoComplete="off"
              value={filtros.motivo}
              onChange={(evento) => {
                cambiar("motivo", evento.target.value);
              }}
            />
            <p className="im-dato">{AVISO_MOTIVO}</p>
          </div>
          <div className="im-acciones">
            <button
              type="button"
              className="im-boton"
              disabled={ocupado}
              onClick={() => {
                void alGenerar();
              }}
            >
              Generar informe
            </button>
            <button
              type="button"
              className="im-boton"
              disabled={ocupado || !puedeDescargar}
              onClick={() => {
                void alDescargar();
              }}
            >
              Descargar Excel
            </button>
          </div>
        </form>

        {generado === undefined ? null : (
          <section className="im-totales" aria-label="Totales del informe">
            <h3>Informe de {generado.totales.mes}</h3>
            <ul className="im-lista">
              <li>Sesiones: {generado.totales.sesiones}</li>
              <li>Horas imputadas: {formatoHoras(generado.totales.total_horas_imputadas)}</li>
              <li>Horas reales: {formatoHoras(generado.totales.total_horas_reales)}</li>
              <li>Horas sin presupuesto: {formatoHoras(generado.totales.horas_sin_presupuesto)}</li>
              <li>Ámbito aplicado: {nombreDelAmbito(generado.totales.ambito)}</li>
            </ul>
            {generado.totales.detalle ? null : (
              <p role="status" className="im-alerta">
                {AVISO_RESUMEN}
              </p>
            )}
          </section>
        )}

        {aviso === undefined ? null : aviso.tipo === "error" ? (
          <p role="alert" className="im-error">
            {aviso.texto}
          </p>
        ) : (
          <p role="status" className="im-dato">
            {aviso.texto}
          </p>
        )}
        <p className="im-dato">{AVISO_DESCARGA}</p>
      </main>
    </ConTemaDelHost>
  );
}
