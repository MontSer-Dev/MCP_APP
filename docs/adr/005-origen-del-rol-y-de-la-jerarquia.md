# ADR-005: Origen del rol y de la jerarquía

- **Estado:** Aceptado el 2026-11-26 por el responsable del proyecto («Oki», sobre la propuesta de rol en el token de Keycloak y jerarquía en la base de datos con fechas desde/hasta). Los puntos marcados como *supuesto* los fijó el agente y están pendientes de revisión en la PR.
- **Fecha:** 2026-11-26.
- **Origen (Plan V5, Parte 10):** «De dónde sale cada dato de identidad: el rol viene del proveedor de identidad (Keycloak), dentro del token, para gestionarlo en un único sitio y poder retirarlo al instante. La jerarquía (quién está a cargo de quién) se guarda en la base de datos de la aplicación y la mantiene Administración. Se documenta en un ADR.» Prompt: «Redacta el ADR de origen del rol y de la jerarquía.»

## Contexto

La Parte 10 pasa de «cada usuario ve solo lo suyo» a cuatro roles (técnico, responsable, administración, dirección). Hoy la identidad es la tupla (emisor, subject) del token verificado (`src/auth/caller-identity.ts`) y el token no lleva rol. La política vigente es `ownerOnlyPolicy` (`src/security/authorization.ts`).

Hechos que condicionan la decisión:

- El token de acceso vive 5 minutos (`accessTokenLifespan` = 300 s, D-4, `docs/caducidad-y-revocacion.md`). Un cambio en Keycloak, incluido quitar un rol, llega como mucho 5 minutos después.
- Un responsable ve las horas de sus técnicos **solo en las fechas en que estuvieron a su cargo**, y los informes de meses anteriores no cambian tras un cambio de equipo. Eso exige historial con fechas.
- Solo Administración cambia roles y asociaciones, desde una interfaz administrativa fuera del chat, sin herramienta MCP (D15).

## Alternativas

| Alternativa | Ventajas | Inconvenientes | Seguridad |
| ----------- | -------- | -------------- | --------- |
| **A. Rol en el token de Keycloak; jerarquía en la base de datos (propuesta del plan)** | El rol se gestiona y se retira en un único sitio. La jerarquía, que cambia con fechas y se audita, vive donde hay historial y transacciones | Dos fuentes: hay que explicar cuál manda para cada dato. El cambio de rol tarda hasta 5 minutos | Un rol retirado deja de valer con el siguiente token. La jerarquía no se puede alterar desde un token ni desde argumentos de herramientas |
| **B. Rol y jerarquía en la base de datos** | Una sola fuente y cambios inmediatos | Dos sitios donde dar de alta a una persona. Un rol en la base de datos no se retira junto con la sesión de Keycloak | Mayor superficie: un fallo en la aplicación puede otorgar roles |
| **C. Rol y jerarquía en Keycloak (grupos o atributos)** | Una sola fuente | Keycloak no guarda historial con fechas desde/hasta; los informes pasados cambiarían con cada cambio de equipo | Una pertenencia al grupo sin fecha incumple el requisito de historial |

## Decisión

**Alternativa A.**

1. **Rol:** viene del claim `realm_access.roles` del token de acceso verificado. Los roles de realm son `tecnico`, `responsable`, `administracion` y `direccion`. *Supuesto:* se usa el rol de realm y no el de cliente (más simple de gestionar en un único sitio).
2. **Un rol por persona.** *Supuesto:* si el token no trae ningún rol conocido, o trae más de uno, la autorización deniega. «Si la función no lo permite expresamente, se deniega» (CLAUDE.md). Los roles desconocidos se ignoran.
3. **Jerarquía:** una asociación técnico → responsable en la base de datos, con `desde` y `hasta`. Cada técnico tiene exactamente un responsable en cada fecha, las asociaciones de un mismo técnico no se solapan y un responsable no puede estar a cargo de otro responsable. Esas reglas las hace cumplir la base de datos además del dominio. Solo Administración las cambia, desde la interfaz administrativa.
4. **El rol nunca sale de los argumentos de una herramienta ni de la interfaz.** Sale del contexto autenticado del servidor, igual que la identidad (CLAUDE.md).
5. **Dónde se decide:** el dominio define la pregunta (puerto `TaskAuthorizer`, `src/domain/authorization.ts`) y la política vive en `src/security/authorization.ts`. El plan decía `src/dominio`; se mantiene la separación actual para que el dominio no dependa de la política.

## Consecuencias

- **Keycloak (configuración de seguridad):** hay que crear los cuatro roles de realm y comprobar que `realm_access.roles` viaja en el token de acceso. Eso toca `deploy/keycloak/realm-mcp-app.json`, así que **requiere aprobación explícita** antes de modificarlo.
- **Base de datos:** nueva migración para las asociaciones con historial, que también cubre los periodos de mes y la auditoría con antes y después. Se diseña aparte y requiere aprobación.
- **Revocación:** retirar un rol surte efecto como mucho a los 5 minutos. Se documenta junto a `docs/caducidad-y-revocacion.md`.
- **Modelo:** al modelo solo llega el alias del técnico (`TEC-0001`). El nombre real y el `subject` solo se consultan en la interfaz administrativa (D15).
