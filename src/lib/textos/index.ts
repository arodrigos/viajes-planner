import { TEXTOS_ACCESO } from "./acceso";
import { TEXTOS_AHORA } from "./ahora";
import { TEXTOS_CONFLICTOS } from "./conflictos";
import { TEXTOS_CRITERIOS } from "./criterios";
import { TEXTOS_ESPERA } from "./espera";
import { TEXTOS_FALLOS } from "./fallos";
import { TEXTOS_FICHA } from "./ficha";
import { TEXTOS_HORARIO } from "./horario";
import { TEXTOS_IMPRESION } from "./impresion";
import { TEXTOS_PORTADA } from "./portada";
import { TEXTOS_PROGRESO } from "./progreso";
import { TEXTOS_SIN_CONEXION } from "./sinConexion";
import { TEXTOS_VIAJES } from "./viajes";

// Todo catálogo nuevo se añade aquí: el test recorre este objeto, así que un
// texto fuera de él escapa a las reglas de docs/guia-de-estilo.md.
export const CATALOGO = { acceso: TEXTOS_ACCESO, ahora: TEXTOS_AHORA, conflictos: TEXTOS_CONFLICTOS, criterios: TEXTOS_CRITERIOS, espera: TEXTOS_ESPERA, fallos: TEXTOS_FALLOS, ficha: TEXTOS_FICHA, horario: TEXTOS_HORARIO, impresion: TEXTOS_IMPRESION, portada: TEXTOS_PORTADA, progreso: TEXTOS_PROGRESO, sinConexion: TEXTOS_SIN_CONEXION, viajes: TEXTOS_VIAJES } as const;
