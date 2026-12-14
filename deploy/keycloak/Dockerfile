# Keycloak de la producción local (Parte 8, C1; decisión L17): imagen optimizada, la receta oficial para
# producción. Las opciones de compilación (PostgreSQL, salud y la ruta /auth) se fijan aquí una vez, y el
# servicio arranca con `start --optimized` sin recompilarse, así que puede tener el sistema de ficheros de
# solo lectura. Misma imagen base y digest que el Keycloak de desarrollo.
FROM quay.io/keycloak/keycloak:26.8.2@sha256:b12c63c23040beff917078db3d32acfefae21383dc96362cd4b47dd7a9e3ec43 AS build
ENV KC_DB=postgres \
    KC_HEALTH_ENABLED=true \
    KC_HTTP_RELATIVE_PATH=/auth
RUN /opt/keycloak/bin/kc.sh build

FROM quay.io/keycloak/keycloak:26.8.2@sha256:b12c63c23040beff917078db3d32acfefae21383dc96362cd4b47dd7a9e3ec43
COPY --from=build /opt/keycloak/ /opt/keycloak/
