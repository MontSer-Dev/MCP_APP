# Keycloak de la producción local (Parte 8, C1; decisión L17): imagen optimizada, la receta oficial para
# producción. Las opciones de compilación (PostgreSQL, salud y la ruta /auth) se fijan aquí una vez, y el
# servicio arranca con `start --optimized` sin recompilarse, así que puede tener el sistema de ficheros de
# solo lectura. Misma imagen base y digest que el Keycloak de desarrollo.
FROM quay.io/keycloak/keycloak:26.8.3@sha256:d4b6ba7b426d96b94d4b47d631d6eaa435c86a4857785491522aec92c51bc222 AS build
ENV KC_DB=postgres \
    KC_HEALTH_ENABLED=true \
    KC_HTTP_RELATIVE_PATH=/auth
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8.3@sha256:d4b6ba7b426d96b94d4b47d631d6eaa435c86a4857785491522aec92c51bc222
COPY --from=build /opt/keycloak/ /opt/keycloak/
