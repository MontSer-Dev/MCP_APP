# Equipos: asociar técnicos con su responsable

Cierre de la Parte 13. Quien está **a cargo de quién** lo decide Administración **fuera del chat** (decisión **D15**: «Usuarios, roles y asociaciones: solo Administración, desde una interfaz administrativa fuera del chat; no hay herramienta MCP para ello»). Por eso no hay herramienta ni widget: es un comando local, como el de importar catálogos.

## Cómo se usa

Desde Windows, con el entorno arrancado (Git Bash, en la raíz del repositorio). El entorno se indica siempre, a propósito:

```
bash scripts/deploy/asignar-equipos.sh pruebas asignar montse pepe luis --desde 2026-11-01
bash scripts/deploy/asignar-equipos.sh produccion asignar montse pepe luis --desde 2026-11-01
bash scripts/deploy/asignar-equipos.sh pruebas cerrar montse pepe --hasta 2026-12-01
```

El primer nombre tras la orden es el **responsable**; los demás, sus **técnicos** (`cerrar` admite uno). Son nombres de usuario de Keycloak.

## Qué hace

1. `scripts/deploy/asignar-equipos.sh` busca el identificador (`sub`) de cada usuario con el administrador de arranque del propio contenedor de Keycloak, así que las credenciales no salen de él y no se escriben en ningún sitio.
2. Lanza el servicio `equipos` del perfil `operaciones` de `deploy/docker-compose.yml` (`src/admin/teams-cli.ts`). Ese servicio traduce el `sub` al identificador interno (dando de alta a la persona si nunca ha entrado), la **registra en `app.users`** y aplica las reglas de equipos de siempre:
   - un técnico tiene **un solo responsable** en cada fecha;
   - nadie se asocia consigo mismo, ni un responsable figura como técnico de otro;
   - el historial **no se borra ni se reescribe**: una asociación solo se cierra, una vez;
   - repetir `asignar` **no duplica nada** («ya estaba asignado»).
3. Escribe solo alias y fechas por la salida. Nunca imprime identificadores internos ni `sub`.

Códigos de salida: 0 correcto, 2 error de uso, 4 una regla de equipos no se cumple, 6 fallo interno.

## Los alias

Hasta ahora **nadie** estaba registrado en `app.users` (su tabla estaba vacía en la práctica), así que las horas de un técnico salían con el alias provisional `TEC-????`. Registrar a un técnico le da su **alias fijo e irrepetible** (D5: `TEC-0001`, `TEC-0002`…, por orden de alta). Un responsable se registra sin alias. También se crea un usuario de sistema (`00000000-0000-4000-8000-0000000000a1`) que figura como autor (`created_by`) de las asociaciones, porque la columna exige un usuario y este comando no lo ejecuta ninguna persona que inicie sesión.

## Qué ve el responsable

Un responsable ve las tareas y las horas de sus técnicos **solo desde la fecha de inicio de la asociación** (`--desde`): una fecha posterior a lo ya trabajado oculta lo anterior. Si un técnico cambia de equipo, hay que cerrar la asociación antes de crear la nueva, para que el historial diga quién estaba a cargo de quién en cada fecha. Las tareas y horas que **crea** un responsable no existen: solo el técnico escribe (D8), y asignar tareas a otros no está en el plan.

## Seguridad

- El servicio recibe **dos roles de base de datos** (aplicación e identidad) por `--env-file`, a diferencia del comando de importar catálogos, que solo recibe el de la aplicación. No recibe el de migraciones. Ningún secreto pasa por la línea de comandos ni por el chat.
- El comando no está expuesto al modelo ni al widget.
- Este comando **no deja entrada en la auditoría** de cambios: queda el historial de la propia tabla (`created_by`, fechas, sin borrado). Está pendiente decidir si hace falta auditarlo.
- Los ficheros que carga se ejecutan con Node sin compilar: `test/import/strip-only-syntax.test.ts` comprueba que no usan sintaxis que Node rechaza.

## Cómo se comprueba

`test/admin/teams-cli.test.ts` (el comando, con puertos en memoria), el contrato `test/persistence/user-registry-contract.ts` (memoria y PostgreSQL) y las pruebas de equipos de la Parte 10, que ya cubrían las reglas.
