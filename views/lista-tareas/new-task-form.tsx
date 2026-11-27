// Formulario «Nueva tarea», ÚNICO para «Mis tareas» y «Mi trabajo». Título, prioridad y fecha límite son
// obligatorios (el servidor los exige también: crear_tarea); descripción, cliente buscable, presupuesto de la lista
// del cliente, subcliente, proyecto y bloque son opcionales. «Crear y empezar» solo se ofrece donde hay
// cronómetros (permitirEmpezar). Componente de presentación: valida en el momento y entrega los datos; quien lo usa
// llama a crear_tarea (e iniciar_tarea). El servidor comprueba que los vínculos son coherentes. Todo texto,
// incluidos los nombres del catálogo (datos no fiables), se muestra con JSX, que React escapa.
// Este fichero existe con el mismo contenido en views/lista-tareas/ y views/mi-trabajo/ (cada widget solo
// importa de su carpeta); test/views/new-task-form-parity.test.ts vigila que sean idénticos.
import { useRef, useState, type SyntheticEvent } from "react";
import "./new-task-form.css";

// Límites del contrato (src/mcp/contracts.ts); se vigilan en widget-server-parity.test.ts.
export const MAX_TITULO = 120;
export const MAX_DESCRIPCION = 1000;
const PRIORIDADES = [
  ["baja", "Baja"],
  ["media", "Media"],
  ["alta", "Alta"],
] as const;

// Identificador del catálogo: UUID v4, como en el contrato.
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface NuevaTarea {
  readonly titulo: string;
  readonly prioridad: "baja" | "media" | "alta";
  readonly fecha_limite: string;
  readonly descripcion?: string;
  readonly cliente_id?: string;
  readonly subcliente_id?: string;
  readonly presupuesto_id?: string;
  readonly proyecto_id?: string;
  readonly bloque_id?: string;
}

export interface ClienteEncontrado {
  readonly id: string;
  readonly nombre: string;
}

export interface PresupuestoDelCliente {
  readonly id: string;
  readonly numero: string;
  readonly proyecto_id: string | null;
}

export interface NewTaskFormProps {
  // `empezar` es true con «Crear y empezar».
  readonly onSubmit: (datos: NuevaTarea, empezar: boolean) => void;
  readonly onCancel: () => void;
  readonly buscarClientes: (consulta: string) => Promise<readonly ClienteEncontrado[]>;
  readonly listarPresupuestos: (clienteId: string) => Promise<readonly PresupuestoDelCliente[]>;
  readonly error: string | undefined;
  readonly enviando: boolean;
  // «Crear y empezar» solo existe donde hay cronómetros («Mi trabajo»).
  readonly permitirEmpezar: boolean;
  // Con dos tareas en marcha (D7) no se puede empezar otra.
  readonly dosEnMarcha: boolean;
}

function idValido(valor: string): boolean {
  return valor === "" || UUID_V4.test(valor);
}

interface CampoDeIdentificadorProps {
  readonly etiqueta: string;
  readonly valor: string;
  readonly onChange: (valor: string) => void;
}

function CampoDeIdentificador({ etiqueta, valor, onChange }: CampoDeIdentificadorProps) {
  return (
    <>
      <label className="nt-campo">
        <span>{etiqueta}</span>
        <input
          value={valor}
          onChange={(e) => {
            onChange(e.target.value.trim());
          }}
        />
      </label>
      {idValido(valor) ? null : <p className="nt-error-campo">El identificador no es válido.</p>}
    </>
  );
}

export function NewTaskForm({
  onSubmit,
  onCancel,
  buscarClientes,
  listarPresupuestos,
  error,
  enviando,
  permitirEmpezar,
  dosEnMarcha,
}: NewTaskFormProps) {
  const [titulo, setTitulo] = useState("");
  const [tocado, setTocado] = useState(false);
  const [prioridad, setPrioridad] = useState<NuevaTarea["prioridad"]>("media");
  const [fecha, setFecha] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [consulta, setConsulta] = useState("");
  const [clientes, setClientes] = useState<readonly ClienteEncontrado[] | undefined>(undefined);
  const [clienteId, setClienteId] = useState("");
  const [presupuestos, setPresupuestos] = useState<readonly PresupuestoDelCliente[]>([]);
  const [presupuestoId, setPresupuestoId] = useState("");
  const [subclienteId, setSubclienteId] = useState("");
  const [proyectoId, setProyectoId] = useState("");
  const [bloqueId, setBloqueId] = useState("");
  const [errorDeCatalogo, setErrorDeCatalogo] = useState<string | undefined>(undefined);
  // Cada búsqueda tiene su número: la respuesta tardía de una búsqueda anterior se descarta.
  const numeroDeBusqueda = useRef(0);

  const tituloLimpio = titulo.trim();
  const datosValidos =
    tituloLimpio !== "" &&
    fecha !== "" &&
    [subclienteId, proyectoId, bloqueId].every((valor) => idValido(valor));

  const buscar = () => {
    const termino = consulta.trim();
    if (termino === "") return;
    const numero = ++numeroDeBusqueda.current;
    setErrorDeCatalogo(undefined);
    setClienteId("");
    setPresupuestos([]);
    setPresupuestoId("");
    buscarClientes(termino)
      .then((encontrados) => {
        if (numero === numeroDeBusqueda.current) setClientes(encontrados);
      })
      .catch(() => {
        if (numero !== numeroDeBusqueda.current) return;
        setClientes(undefined);
        setErrorDeCatalogo("No se pudo buscar el cliente. Inténtalo de nuevo.");
      });
  };

  const elegirCliente = (id: string) => {
    const numero = ++numeroDeBusqueda.current;
    setClienteId(id);
    setPresupuestos([]);
    setPresupuestoId("");
    setErrorDeCatalogo(undefined);
    if (id === "") return;
    listarPresupuestos(id)
      .then((lista) => {
        if (numero === numeroDeBusqueda.current) setPresupuestos(lista);
      })
      .catch(() => {
        if (numero === numeroDeBusqueda.current) {
          setErrorDeCatalogo("No se pudieron cargar los presupuestos. Inténtalo de nuevo.");
        }
      });
  };

  // Un presupuesto con proyecto propone ese proyecto; se puede cambiar a mano.
  const elegirPresupuesto = (id: string) => {
    setPresupuestoId(id);
    const elegido = presupuestos.find((presupuesto) => presupuesto.id === id);
    if (elegido?.proyecto_id != null) setProyectoId(elegido.proyecto_id);
  };

  const enviar = (empezar: boolean) => {
    if (!datosValidos || enviando) return;
    onSubmit(
      {
        titulo: tituloLimpio,
        prioridad,
        fecha_limite: fecha,
        ...(descripcion === "" ? {} : { descripcion }),
        ...(clienteId === "" ? {} : { cliente_id: clienteId }),
        ...(subclienteId === "" ? {} : { subcliente_id: subclienteId }),
        ...(presupuestoId === "" ? {} : { presupuesto_id: presupuestoId }),
        ...(proyectoId === "" ? {} : { proyecto_id: proyectoId }),
        ...(bloqueId === "" ? {} : { bloque_id: bloqueId }),
      },
      empezar,
    );
  };

  return (
    <form
      className="nt-formulario"
      aria-label="Nueva tarea"
      onSubmit={(evento: SyntheticEvent<HTMLFormElement>) => {
        evento.preventDefault();
        enviar(false);
      }}
    >
      <label className="nt-campo">
        <span>Título *</span>
        <input
          value={titulo}
          maxLength={MAX_TITULO}
          required
          onChange={(e) => {
            setTitulo(e.target.value);
            setTocado(true);
          }}
        />
        <span className="nt-contador">{`${String(titulo.length)}/${String(MAX_TITULO)}`}</span>
      </label>
      {tocado && tituloLimpio === "" ? (
        <p className="nt-error-campo">El título no puede estar vacío.</p>
      ) : null}
      <fieldset className="nt-campo">
        <legend>Prioridad *</legend>
        {PRIORIDADES.map(([valor, texto]) => (
          <label key={valor}>
            <input
              type="radio"
              name="prioridad"
              value={valor}
              checked={prioridad === valor}
              onChange={() => {
                setPrioridad(valor);
              }}
            />
            {texto}
          </label>
        ))}
      </fieldset>
      <label className="nt-campo">
        <span>Fecha límite *</span>
        <input
          type="date"
          value={fecha}
          required
          onChange={(e) => {
            setFecha(e.target.value);
          }}
        />
      </label>
      <label className="nt-campo">
        <span>Descripción</span>
        <textarea
          value={descripcion}
          maxLength={MAX_DESCRIPCION}
          onChange={(e) => {
            setDescripcion(e.target.value);
          }}
        />
        <span className="nt-contador">{`${String(descripcion.length)}/${String(MAX_DESCRIPCION)}`}</span>
      </label>
      <p className="nt-recordatorio">No incluyas datos personales de otras personas.</p>
      <p className="nt-opcionales">
        Cliente, presupuesto, subcliente, proyecto y bloque son opcionales.
      </p>
      <label className="nt-campo">
        <span>Cliente</span>
        <input
          type="search"
          value={consulta}
          onChange={(e) => {
            setConsulta(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              buscar();
            }
          }}
        />
      </label>
      <button type="button" className="nt-boton" onClick={buscar}>
        Buscar cliente
      </button>
      {clientes?.length === 0 ? <p className="nt-vacio">No hay clientes con ese nombre.</p> : null}
      {clientes !== undefined && clientes.length > 0 ? (
        <label className="nt-campo">
          <span>Clientes encontrados</span>
          <select
            value={clienteId}
            onChange={(e) => {
              elegirCliente(e.target.value);
            }}
          >
            <option value="">Elige un cliente</option>
            {clientes.map((cliente) => (
              <option key={cliente.id} value={cliente.id}>
                {cliente.nombre}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {clienteId === "" ? null : (
        <label className="nt-campo">
          <span>Presupuesto</span>
          <select
            value={presupuestoId}
            onChange={(e) => {
              elegirPresupuesto(e.target.value);
            }}
          >
            <option value="">Sin presupuesto</option>
            {presupuestos.map((presupuesto) => (
              <option key={presupuesto.id} value={presupuesto.id}>
                {presupuesto.numero}
              </option>
            ))}
          </select>
        </label>
      )}
      <CampoDeIdentificador
        etiqueta="Subcliente (identificador)"
        valor={subclienteId}
        onChange={setSubclienteId}
      />
      <CampoDeIdentificador
        etiqueta="Proyecto (identificador)"
        valor={proyectoId}
        onChange={setProyectoId}
      />
      <CampoDeIdentificador
        etiqueta="Bloque (identificador)"
        valor={bloqueId}
        onChange={setBloqueId}
      />
      {errorDeCatalogo === undefined ? null : <p className="nt-error-campo">{errorDeCatalogo}</p>}
      {error === undefined ? null : (
        <p role="alert" className="nt-aviso">
          {error}
        </p>
      )}
      <div className="nt-acciones">
        <button type="button" className="nt-boton" onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="submit"
          className={permitirEmpezar ? "nt-boton" : "nt-boton nt-boton-primario"}
          disabled={!datosValidos || enviando}
        >
          Crear
        </button>
        {permitirEmpezar ? (
          <button
            type="button"
            className="nt-boton nt-boton-primario"
            disabled={!datosValidos || enviando || dosEnMarcha}
            onClick={() => {
              enviar(true);
            }}
          >
            Crear y empezar
          </button>
        ) : null}
      </div>
      {permitirEmpezar && dosEnMarcha ? (
        <p className="nt-aviso-limite">
          Ya tienes dos tareas en marcha. Para una antes de empezar otra.
        </p>
      ) : null}
    </form>
  );
}
