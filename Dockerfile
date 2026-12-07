# Imagen de producción del servidor MCP (Parte 8, B1; decisión L11). Tres etapas:
# 1. build: compila el servidor y el widget con mcp-use build (necesita todas las dependencias).
# 2. deps: solo las dependencias de producción.
# 3. runtime: distroless, sin shell ni gestor de paquetes, con usuario sin privilegios.
# Imágenes base fijadas por digest. La de compilación es la misma que la del contenedor de desarrollo.
# Ningún secreto entra en la imagen: la configuración llega por variables de entorno al arrancar.

FROM node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Sin scripts de instalación (Parte 11): un paquete comprometido no ejecuta código al construir. El único del
# lockfile que tiene uno es fsevents, solo de macOS.
RUN npm ci --ignore-scripts
COPY . .
# mcp-use build carga index.ts, que valida la configuración al cargarse. Estos valores son sintéticos y no
# secretos (dominios .invalid y persistencia en memoria): solo sirven para compilar y no quedan en la imagen.
RUN OAUTH_ISSUER=https://issuer.invalid \
    OAUTH_JWKS_URL=https://issuer.invalid/certs \
    MCP_RESOURCE_URL=https://server.invalid/mcp \
    PERSISTENCE=memory \
    MCP_USE_ANONYMIZED_TELEMETRY=false \
    npx mcp-use build --inline

FROM node:26.14.0-trixie-slim@sha256:0266f6c9d930c7e62881a56f737231ea23fc02b0e96703da0784a09032f71389 AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:a84242e747fbb5aaaa0180c273b6f7130ca34b3300082192ef58eea96089eb3c AS runtime
# La imagen nonroot ya entra como 65532, y WORKDIR crea la carpeta con el usuario activo. Se crea como root
# para que el proceso no pueda modificar el código de la aplicación; el usuario sin privilegios llega al final.
USER 0:0
WORKDIR /app
# Producción explícita: sin modo de desarrollo de los widgets y sin telemetría (ni envío ni escritura de
# .mcp-use/usage.json, así que el sistema de ficheros puede ser de solo lectura).
ENV NODE_ENV=production \
    MCP_USE_ANONYMIZED_TELEMETRY=false
# Los ficheros son de root y el proceso no puede modificarlos. src/ y migrations/ permiten ejecutar las
# migraciones con la misma imagen (comando: src/persistence/migrate-cli.ts).
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/.mcp-use/build ./.mcp-use/build
COPY package.json ./
COPY src ./src
COPY migrations ./migrations
# Usuario sin privilegios explícito, aunque coincida con el de la imagen nonroot.
USER 65532:65532
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD ["/nodejs/bin/node", "src/healthcheck.ts"]
# La imagen ya arranca con node. Sin --with-inspector: el Inspector no se monta en producción (Parte 1).
CMD ["node_modules/@mcp-use/cli/dist/bin.js", "start"]
