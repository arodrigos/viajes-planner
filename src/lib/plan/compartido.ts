import type { DiaPublico, ParadaPublica, PlanPublico } from "./publico";
import type { EtapaPlan, TrasladoPlan } from "./tipos";

type ParadaCompartida = Omit<ParadaPublica, "google">;
type DiaCompartido = Omit<DiaPublico, "ancla_alojamiento" | "paradas"> & { paradas: ParadaCompartida[] };
type EtapaCompartida = Omit<EtapaPlan, "alojamiento_noche_eur">;
type TrasladoCompartido = Omit<TrasladoPlan, "coste_eur">;

export interface PlanCompartido extends Omit<PlanPublico, "presupuesto" | "dias" | "etapas" | "traslados" | "compartidoCon"> {
  dias: DiaCompartido[];
  etapas?: EtapaCompartida[];
  traslados?: TrasladoCompartido[];
  compartido: { rol: "miembro" };
}

// seg-ac5 (S5): allowlist por nivel. Un campo nuevo en PlanPublico, el día, la
// parada, la etapa o el traslado NO llega al miembro hasta que alguien lo
// añade aquí; con la lista de exclusión de antes, un campo privado nuevo
// salía por defecto. Los objetos anidados (horario, coste, guia...) pasan
// enteros: solo se filtran las claves de cada nivel.
const CLAVES_PLAN = ["id", "version", "destino", "personas", "zona", "calculo", "dias", "avisos", "recomendaciones", "ciudad", "etapas", "traslados", "eventos", "reservas"] as const;
const CLAVES_DIA = ["fecha", "etapa", "franjas", "paradas", "paseo", "tramos"] as const;
const CLAVES_PARADA = [
  "id", "franja_id", "nombre", "descripcion", "duracion_min", "prioridad", "procedencia", "coordenadas", "categoria", "lugar", "resolucion", "foto",
  "foto_intentada_en", "alternativas", "alternativas_intentadas_en", "visitada", "motivo", "coste", "guia", "curiosidades", "guia_intentada_en",
  "guia_formato", "propia", "nota", "horario", "interes", "estadoSitio", "motivoSitio",
] as const;
const CLAVES_ETAPA = ["ciudad", "pais", "dias", "dia_inicio", "motivo", "zona", "ajustes"] as const;
const CLAVES_TRASLADO = ["desde", "hasta", "modo", "distancia_km", "duracion_min", "procedencia"] as const;

function permitir<T extends object, K extends keyof T & string>(objeto: T, claves: readonly K[]): Pick<T, K> {
  const copia: Partial<Pick<T, K>> = {};
  for (const clave of claves) if (Object.hasOwn(objeto, clave)) copia[clave] = objeto[clave];
  return copia as Pick<T, K>;
}

// Lo que ve quien recibe el plan en solo lectura: los días y paradas completos
// (con su nota y su precio orientativo de entrada, que Adrián confirmó) pero
// nada del dinero de la familia ni de dónde duerme. Se quita en el servidor,
// nunca solo en la interfaz, porque la copia offline guarda el JSON entero.
//
// Acepta también el plan ya adornado por la ruta del dueño (trabajoId,
// regenerando) y lo descarta: la proyección es válida por construcción, no
// por el orden en que la ruta monte la respuesta.
export function aPlanCompartido(plan: PlanPublico & { trabajoId?: string; regenerando?: boolean }): PlanCompartido {
  const { dias, etapas, traslados, ...resto } = permitir(plan, CLAVES_PLAN);
  return {
    ...resto,
    dias: dias.map((dia) => {
      const { paradas, ...restoDia } = permitir(dia, CLAVES_DIA);
      return { ...restoDia, paradas: paradas.map((parada) => permitir(parada, CLAVES_PARADA)) };
    }),
    ...(etapas ? { etapas: etapas.map((etapa) => permitir(etapa, CLAVES_ETAPA)) } : {}),
    ...(traslados ? { traslados: traslados.map((traslado) => permitir(traslado, CLAVES_TRASLADO)) } : {}),
    compartido: { rol: "miembro" },
  };
}
