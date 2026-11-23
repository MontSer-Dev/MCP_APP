// Traducción de identidad (Parte 7, C5; S6: «Resolver identidad por tupla (issuer, subject) exclusivamente en
// backend»; decisión D-2). La identidad verificada del token se traduce al identificador interno del
// técnico, que es el que usan el dominio y la autorización. En el primer acceso se da de alta.
import type { CallerIdentity } from "./caller-identity.ts";

export interface IdentityResolver {
  resolve(identity: CallerIdentity): Promise<string>;
}
