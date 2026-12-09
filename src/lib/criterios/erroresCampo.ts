import { TEXTOS_CRITERIOS as T } from "@/lib/textos/criterios";
import type { CriteriosViaje } from "./tipos";

export type CampoCriterios = "destino" | "fechas" | "dias" | "edad" | "presupuesto" | "alojamiento";

// Qué campo está mal y qué decirle a quien rellena. Los mensajes son del
// catálogo, no del validador del esquema: el esquema protege al servidor, esto
// guía a la persona. Si el esquema rechaza algo que esto no ve, el formulario
// cae al mensaje general (T.errorCriterios).
export function erroresDeCampos(c: CriteriosViaje): Partial<Record<CampoCriterios, string>> {
  const errores: Partial<Record<CampoCriterios, string>> = {};
  if (c.destino_o_tipo.trim() === "") errores.destino = T.errorDestino.texto;
  if (c.fechas.modo === "epoca") {
    if (c.fechas.epoca.trim() === "") errores.fechas = T.errorEpoca.texto;
  } else if (c.fechas.inicio === "" || c.fechas.fin === "") {
    errores.fechas = T.errorFechas.texto;
  } else if (c.fechas.fin < c.fechas.inicio) {
    // Las fechas ISO se ordenan como texto.
    errores.fechas = T.errorFechasOrden.texto;
  }
  if (!Number.isInteger(c.dias) || c.dias < 1 || c.dias > 60) errores.dias = T.errorDias.texto;
  if (c.personas.some((p) => !Number.isInteger(p.edad) || p.edad < 0 || p.edad > 120)) errores.edad = T.errorEdad.texto;
  if (!(c.presupuesto_eur > 0)) errores.presupuesto = T.errorPresupuesto.texto;
  if (c.alojamiento && c.alojamiento.direccion.trim() === "") errores.alojamiento = T.errorAlojamiento.texto;
  return errores;
}
