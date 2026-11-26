// Formulario corto «Nueva tarea» de «Mi trabajo» (D13): título, cliente buscable, presupuesto de la lista del
// cliente y subcliente, proyecto y bloque, con Crear y Crear y empezar. Componente de presentación: valida en el
// momento y entrega los datos; quien lo usa llama a crear_tarea e iniciar_tarea. El servidor es quien comprueba
// que los vínculos son coherentes (por ejemplo, que el presupuesto es del cliente). Todo texto, incluidos los
// nombres del catálogo (datos no fiables), se muestra con JSX, que React escapa.
import { useRef, useState, type SyntheticEvent } from "react";

export const MAX_TITULO = 120;

// Identificador del catálogo: UUID v4, como en el contrato.
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface NuevaTarea {
  readonly titulo: string;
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
      <label className="mt-campo">
        <span>{etiqueta}</span>
        <input
          value={valor}
          onChange={(e) => {
            onChange(e.target.value.trim());
          }}
        />
      </label>
      {idValido(valor) ? null : <p className="mt-error-campo">El identificador no es válido.</p>}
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
  dosEnMarcha,
}: NewTaskFormProps) {
  const [titulo, setTitulo] = useState("");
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
    tituloLimpio !== "" && [subclienteId, proyectoId, bloqueId].every((valor) => idValido(valor));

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
      className="mt-formulario"
      aria-label="Nueva tarea"
      onSubmit={(evento: SyntheticEvent<HTMLFormElement>) => {
        evento.preventDefault();
        enviar(false);
      }}
    >
      <label className="mt-campo">
        <span>Título *</span>
        <input
          value={titulo}
          maxLength={MAX_TITULO}
          required
          onChange={(e) => {
            setTitulo(e.target.value);
          }}
        />
      </label>
      <p className="mt-recordatorio">No incluyas datos personales de otras personas.</p>
      <label className="mt-campo">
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
      <button type="button" className="mt-boton" onClick={buscar}>
        Buscar cliente
      </button>
      {clientes?.length === 0 ? <p className="mt-vacio">No hay clientes con ese nombre.</p> : null}
      {clientes !== undefined && clientes.length > 0 ? (
        <label className="mt-campo">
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
        <label className="mt-campo">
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
      {errorDeCatalogo === undefined ? null : <p className="mt-error-campo">{errorDeCatalogo}</p>}
      {error === undefined ? null : (
        <p role="alert" className="mt-aviso">
          {error}
        </p>
      )}
      <div className="mt-acciones">
        <button type="button" className="mt-boton" onClick={onCancel}>
          Cancelar
        </button>
        <button type="submit" className="mt-boton" disabled={!datosValidos || enviando}>
          Crear
        </button>
        <button
          type="button"
          className="mt-boton mt-boton-primario"
          disabled={!datosValidos || enviando || dosEnMarcha}
          onClick={() => {
            enviar(true);
          }}
        >
          Crear y empezar
        </button>
      </div>
      {dosEnMarcha ? (
        <p className="mt-aviso-limite">
          Ya tienes dos tareas en marcha. Para una antes de empezar otra.
        </p>
      ) : null}
    </form>
  );
}
