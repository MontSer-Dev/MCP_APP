# Importación de catálogos desde el Excel

Procedimiento para Administración. Sirve para cargar **una sola vez** los clientes, subclientes, proyectos y
bloques que hoy están en el Excel. No hay ninguna pantalla ni herramienta del servidor para subir ficheros: la
importación es un comando local que se lanza a mano.

## Qué hace

1. Lee el fichero `.xlsx` y comprueba que es válido.
2. Compara con lo que ya hay en el catálogo y prepara un plan: qué se crearía, qué ya existe y qué se rechaza.
3. Escribe un **informe** con recuentos y con la posición (hoja, fila y columna) de cada problema.
4. Solo si se le pide expresamente (`--aplicar` con la huella del fichero), crea los datos de verdad.

Es **idempotente**: si se repite con el mismo fichero, no crea duplicados (lo que ya existe se omite).

## Qué necesita

- Un fichero `.xlsx` (no `.xlsm`, no `.xls`, no `.csv`) de **5 MB como máximo**.
- Cuatro hojas con estos nombres (no importan mayúsculas ni acentos). Las demás hojas se ignoran:

| Hoja        | Columnas que se leen                       |
| ----------- | ------------------------------------------ |
| Clientes    | `Nombre`                                   |
| Subclientes | `Cliente`, `Nombre`                        |
| Proyectos   | `Nombre`, `Cliente` (opcional), `Estado`   |
| Bloques     | `Departamento`, `Nombre`                   |

- La primera fila de cada hoja es la cabecera. `Estado` es `abierto` o `cerrado` (vacío se toma como abierto).
- Como mucho 20 000 filas por hoja y 50 columnas.
- Que el entorno esté arrancado (la base de datos tiene que estar sana) y las variables de entorno de producción.

## Dónde poner el fichero

**Fuera del repositorio.** Por ejemplo, en la carpeta de Windows `C:\mcp-app-importar` (se puede cambiar con la
variable `IMPORTAR_DIR`). Esa carpeta se monta en el contenedor en **solo lectura**: el comando no puede modificar
ni guardar el fichero. No copies el Excel real al repositorio ni se lo pases a ningún asistente.

## Paso 1: ejecución en seco

No escribe nada en la base de datos (solo la consulta para saber qué existe ya).

```
docker compose --env-file <fichero de entorno> -f deploy/docker-compose.yml --profile operaciones run --rm importar /importar/catalogos.xlsx
```

Sin Docker, desde el contenedor de desarrollo, el equivalente es `npm run importar:catalogos -- <ruta al fichero>`.

## Qué revisar en el informe

- **Huella SHA-256**: identifica ese fichero exacto. La necesitarás para aplicar.
- **Resumen por hoja**: leídas, vacías, válidas (se crearían), omitidas (ya existen), rechazadas y avisos.
- **Incidencias**: una línea por rechazo o aviso, con hoja, fila, columna, un código y una frase.

Códigos de rechazo: `REQUIRED_MISSING` (falta un dato), `TOO_LONG` (texto demasiado largo), `INVALID_STATE` (estado
no válido), `DUPLICATE_IN_FILE` (repetido en el fichero; se conserva la primera fila) y `PARENT_CLIENT_NOT_FOUND`
(el cliente indicado no existe).

Códigos de aviso (la fila se importa, pero conviene mirarla): `FORMULA_AS_TEXT` (la celda empieza por `=`, `+`, `-`
o `@`; se guarda como texto, sin evaluarla) e `INVISIBLE_CHARS` (tenía caracteres invisibles; se quitan).

Antes de aplicar, comprueba que no hay rechazos sin motivo y abre en el Excel las filas indicadas.

## Paso 2: aplicar con la huella

Copia la huella del informe de **ese** fichero y repite el comando con `--aplicar --sha256`:

```
... run --rm importar /importar/catalogos.xlsx --aplicar --sha256 <huella del informe>
```

Si la huella no es la del fichero (porque cambió o porque se pegó la de otro), **no se escribe nada**. Es la prueba
de que se revisó el informe de ese fichero.

Al terminar, el informe indica «aplicado» y cuántos elementos se crearon. Los que el catálogo no aceptó (por
ejemplo, un nombre muy parecido a otro que ya existe) quedan **sin crear** y se listan con su fila: se revisan y se
crean a mano desde el widget de catálogos, confirmando el posible duplicado si procede. La importación nunca
confirma duplicados por su cuenta.

## Si hay filas rechazadas

Con rechazos, `--aplicar` **no escribe nada** y sale con el código 5. Lo normal es corregir el Excel, repetir la
ejecución en seco y volver a aplicar con la nueva huella. Si las filas rechazadas se van a dejar fuera a propósito,
se puede añadir `--permitir-rechazos`: se importan las válidas y las rechazadas se quedan sin importar.

## Códigos de salida

| Código | Significado                                                     |
| ------ | --------------------------------------------------------------- |
| 0      | Correcto                                                        |
| 2      | Error de uso (argumentos mal escritos, falta la huella)         |
| 3      | Fichero no válido (extensión, tamaño, formato, hoja que falta)  |
| 4      | La huella no es la del fichero                                  |
| 5      | Hay filas rechazadas y no se ha permitido                       |
| 6      | Fallo interno (base de datos o error inesperado); se puede repetir |

## Qué no se guarda nunca

- **El fichero de origen**: solo se lee. No se copia, no se guarda en el servidor ni en el repositorio.
- **Los valores de las celdas en el informe**: el informe solo lleva el nombre del fichero, posiciones, códigos y
  recuentos. Tampoco aparecen rutas completas ni contraseñas.
- Lo que sí queda registrado es la auditoría normal de cambios de cada alta, hecha por un actor de sistema de la
  importación.

Una celda importada es un **dato no fiable**: nunca se evalúa ni se interpreta como una instrucción. Las fórmulas y
los textos que empiezan por `=` se guardan como texto.

## Límites conocidos

- **La biblioteca no ve las fórmulas.** `read-excel-file` solo entrega el valor que dejó guardado Excel, no el texto
  de la fórmula. Solo se avisa de las celdas cuyo valor empieza por `= + - @`, tabulador o retorno de carro; una
  fórmula cuyo resultado es un texto normal se importa como ese texto, sin aviso.
- **Sin defensa documentada contra ZIP bombs**, aparte del tope de 5 MB del fichero. Usa solo ficheros de confianza.
- **Un único mantenedor** de la biblioteca en npm (la versión está fijada: 9.3.15). Cualquier actualización requiere
  revisión.
- Los presupuestos no se importan. El histórico de horas queda fuera.
- La ejecución en seco necesita la base de datos para saber qué existe ya.
