import { interesDeParada, type Interes } from "@/lib/criterios/intereses";
import { aReservasPublicas } from "@/lib/reservas/publico";
import type { Reserva, ReservaPublica } from "@/lib/reservas/tipos";
import { calcularApertura, calcularEtiquetasEncaje, formatearEtiquetasEncaje, vecinosResueltos } from "@/lib/alternativas/encaje";
import { distanciaMetros } from "@/lib/alternativas/equivalencia";
import { avisoRecortada, horaDeMinutos, minutosDeHora, type HorarioParada } from "./horario";
import { calcularTiemposDia, type HorarioCalculado } from "./tiempos";
import { zonaDeParada } from "./zona";
import { paisDelDia } from "./pais";
import { calcularPaseoDia, ordenarParadasResueltas, type AvisoPaseo } from "./paseo";
import type { OpcionesTramos, Tramo } from "./tramos";
import type { AnclaAlojamiento, Dia, EtapaPlan, Foto, TrasladoPlan, OrigenAlternativa, Parada, Plan, Procedencia, Recomendacion } from "./tipos";
import type { CiudadEfectiva } from "@/lib/lugares/ciudad";
import type { CajaDelimitadora } from "@/lib/lugares/tipos";
import type { EventosVersion } from "@/lib/eventos/tipos";
import { calcularPresupuesto } from "@/lib/presupuesto/calcular";
import type { PresupuestoPublico } from "@/lib/presupuesto/texto";
import { fotoSegura } from "@/lib/lugares/urlFoto";

// Serialización hacia el cliente. hora_inicio/hora_fin son internas (costura
// con VROOM en fase 2) y no se envían nunca: que no se envíen es lo que
// comprueba esquema-plan-ac2, no una convención de nombres.
export interface FranjaPublica {
  id: string;
  etiqueta: string;
  // Minutos desde la medianoche, como `horario.minutos` de las paradas: el
  // navegador comprueba con ellos si otra franja sirve, aunque esté vacía.
  ventana: { desdeMin: number; hastaMin: number };
}

// alt-ac5: la procedencia y la distancia de una alternativa se derivan al
// serializar, igual que la procedencia de una parada (repositorio.ts) --
// nunca se guardan por duplicado.
export interface AlternativaPublica {
  id?: string;
  nombre: string;
  descripcion: string;
  motivo: string;
  duracion_min: number;
  origen?: OrigenAlternativa;
  distancia_m?: number;
  foto?: Foto;
  coordenadas?: { lat: number; lon: number };
  procedencia: Procedencia;
  // arreglo-un-toque: su horario de OSM, para comprobar en el navegador si
  // abre en el hueco de una parada en conflicto.
  fuenteOsm?: { comprobadoEn?: string; regla: string; codigoPais?: string };
  // encaje-y-paseo (enc-ac1): hechos deterministas ya formateados como
  // texto ("A 350 m de la parada anterior", "Abre a esa hora"...) --
  // nunca las horas de franja en sí (esquema-plan-ac2), de las que se
  // derivan sin enviarlas.
  etiquetasEncaje: string[];
}

// hor-ac1/hor-ac2: el rango ya viene resuelto en hora local del lugar (el
// cliente no recibe las horas de franja ni la zona) y la apertura ya
// redactada, para que la tarjeta no calcule nada.
export interface HorarioPublico extends HorarioParada {
  aviso?: string;
  apertura: string;
  // La etiqueta de OSM dice que a esa hora estará cerrado (o cerrará antes de
  // acabar la visita): alimenta el aviso «puede estar cerrado» de la tarjeta.
  // Presente solo si el lugar trae opening_hours de OSM; `comprobadoEn` es su
  // check_date. La tarjeta no recibe el lugar entero, solo esto.
  fuenteOsm?: { comprobadoEn?: string; regla?: string; codigoPais?: string };
  // Minutos desde la medianoche del día, para que el navegador recalcule los
  // conflictos de horario sin las horas de franja (que siguen siendo internas):
  // la parada (inicio, fin) y la ventana de su franja (desde, hasta).
  minutos?: { inicio: number; fin: number; franjaDesde: number; franjaHasta: number };
}

export interface ParadaPublica extends Omit<Parada, "alternativas"> {
  alternativas?: AlternativaPublica[];
  horario?: HorarioPublico;
  // casado-place-id: lo añade la ruta del plan tras aPlanPublico, que no lee
  // la base. Solo el estado, nunca el place_id.
  // Interés del usuario con el que encaja la categoría de la parada (el
  // primero de su lista); ausente si no marcó intereses o ninguno encaja.
  interes?: Interes;
  // sitio-propio: solo en paradas que puso el usuario; derivados de `resolucion`
  // al serializar, nunca guardados.
  estadoSitio?: EstadoSitio;
  motivoSitio?: string;
  google?: { estado: "sin-ubicacion" | "pendiente" | "sin-coincidencia" | "casado" };
}

export type EstadoSitio = "buscando" | "resuelto" | "no-encontrado" | "error";

// Texto para la persona según por qué no se resolvió el sitio; la parada
// «fuera de caja» no es un error del nombre sino de la ciudad.
export function motivoDeSitio(parada: Pick<Parada, "nombre" | "resolucion">, ciudad: string): string | undefined {
  const resolucion = parada.resolucion;
  if (resolucion?.estado === "error") return "No hemos podido buscarlo ahora; lo intentaremos en unos minutos.";
  if (resolucion?.estado !== "no-resuelta") return undefined;
  if (resolucion.categoria_motivo === "fuera-de-caja") return `Hay un sitio con ese nombre, pero fuera de ${ciudad}.`;
  if (resolucion.categoria_motivo === "nombre-distinto") return `No hemos encontrado «${parada.nombre}» con ese nombre exacto en ${ciudad}. Revisa cómo se escribe.`;
  return `No hemos encontrado «${parada.nombre}» en el mapa de ${ciudad}. Revisa cómo se escribe.`;
}

function estadoDeSitio(resolucion: Parada["resolucion"]): EstadoSitio {
  if (!resolucion) return "buscando";
  if (resolucion.estado === "resuelta") return "resuelto";
  return resolucion.estado === "no-resuelta" ? "no-encontrado" : "error";
}

export interface DiaPublico {
  fecha: string;
  // etapas-pais: índice de la etapa del día, solo en viajes de varias ciudades.
  etapa?: number;
  ancla_alojamiento?: AnclaAlojamiento;
  franjas: FranjaPublica[];
  paradas: ParadaPublica[];
  // encaje-y-paseo (enc-ac2): ausente cuando el día tiene menos de dos
  // paradas resueltas -- nunca un paseo a medias.
  paseo?: { km: number; kmTransporte?: number; aviso?: AvisoPaseo };
  // tramos-dia: n − 1 tramos entre paradas resueltas consecutivas; ausente
  // con menos de dos.
  tramos?: Tramo[];
}

export interface PlanPublico {
  // reservas-datos: solo tipo genérico y hora (ReservaPublica), nunca el detalle.
  reservas?: ReservaPublica[];
  id: string;
  version: number;
  destino: string;
  personas: number;
  // vista-por-dias: zona horaria del destino, para decidir qué día es «hoy».
  zona?: string;
  calculo?: { perfil: string | null; transporte: string[] | null };
  dias: DiaPublico[];
  avisos: string[];
  recomendaciones: Recomendacion[];
  // ciu-ac5: la ciudad efectiva, para que el mapa pueda centrarse en ella y
  // para que el script de verificación del modelo real pueda comprobarla
  // sin depender de un acceso directo a la base de datos.
  ciudad?: CiudadEfectiva;
  // etapas-pais: solo en viajes de varias ciudades.
  etapas?: EtapaPlan[];
  traslados?: TrasladoPlan[];
  // eventos: ausente hasta que el trabajador los consulta.
  eventos?: EventosVersion;
  // mot-ac1: suma de las visitas con coste, calculada aquí y no en el
  // cliente.
  presupuesto: PresupuestoPublico;
  // compartir-datos: número de personas con las que el dueño ha compartido el
  // plan; solo lo pone la ruta del plan al dueño.
  compartidoCon?: number;
}

function textoApertura(resultado: ReturnType<typeof calcularApertura>): string {
  if (resultado.estado === "abierta") return "Abierto durante la visita";
  if (resultado.estado === "desconocida") return "Horario no disponible";
  return resultado.cierre ? `Cierra a las ${resultado.cierre}, antes de que acabe la visita` : "Cerrado a esa hora";
}

function aAlternativaPublica(
  dia: Dia,
  parada: Parada,
  alternativa: NonNullable<Parada["alternativas"]>[number],
  horario: HorarioParada | undefined,
  zona: string | null,
  paisDia?: string,
): AlternativaPublica {
  const procedencia: Procedencia = alternativa.lugar
    ? { fuente: alternativa.lugar.fuente, url: alternativa.lugar.url }
    : { fuente: "propuesto-sin-verificar" };

  // enc-ac1: sin horario de la parada (su franja_id siempre referencia una
  // franja del día, así que no debería faltar) no hay intervalo con el que
  // evaluar la apertura -- la alternativa se sirve igual, sin esa etiqueta.
  // La alternativa ocupa el hueco de la parada, con su propia duración.
  const vecinos = vecinosResueltos(dia, parada.id);
  const etiquetasEncaje = horario
    ? formatearEtiquetasEncaje(
        calcularEtiquetasEncaje({
          parada,
          alternativa,
          coordenadasAnterior: vecinos.anterior,
          coordenadasSiguiente: vecinos.siguiente,
          intervalo: {
            fecha: dia.fecha,
            inicio: horario.inicio,
            fin: horaDeMinutos(Math.min(minutosDeHora(horario.inicio) + alternativa.duracion_min, 24 * 60 - 1)),
          },
          zona,
          codigoPais: paisDia,
        }),
      )
    : [];

  return {
    id: alternativa.id,
    nombre: alternativa.nombre,
    descripcion: alternativa.descripcion,
    motivo: alternativa.motivo,
    duracion_min: alternativa.duracion_min,
    origen: alternativa.origen,
    ...(parada.coordenadas && alternativa.coordenadas
      ? { distancia_m: Math.round(distanciaMetros(parada.coordenadas, alternativa.coordenadas)) }
      : {}),
    foto: fotoSegura(alternativa.foto),
    coordenadas: alternativa.coordenadas,
    procedencia,
    ...(alternativa.lugar?.etiquetas.opening_hours
      ? { fuenteOsm: { regla: alternativa.lugar.etiquetas.opening_hours, ...((alternativa.lugar.etiquetas.codigo_pais ?? paisDia) ? { codigoPais: alternativa.lugar.etiquetas.codigo_pais ?? paisDia } : {}), ...(alternativa.lugar.etiquetas.check_date_opening_hours ? { comprobadoEn: alternativa.lugar.etiquetas.check_date_opening_hours } : {}) } }
      : {}),
    etiquetasEncaje,
  };
}

// alt-ac1 (verificacion_modelo_real): la procedencia pública de una parada
// se deriva aquí, a partir de `lugar`, el mismo único sitio que ya usa
// `aAlternativaPublica` -- antes solo se derivaba al leer con
// `repositorio.recuperarPlan`, así que un `Plan` que nunca pasó por la base
// de datos (como el de `scripts/generar-plan-real.ts --resolver`) se
// serializaba siempre con `propuesto-sin-verificar` aunque `lugar` ya
// tuviera coordenadas reales.
function aParadaPublica(dia: Dia, parada: Parada, horarios: Record<string, HorarioCalculado>, caja?: CajaDelimitadora, intereses: readonly Interes[] | null = null, ciudad = ""): ParadaPublica {
  const procedencia: Procedencia = parada.lugar
    ? { fuente: parada.lugar.fuente, url: parada.lugar.url }
    : { fuente: "propuesto-sin-verificar" };
  const calculado = horarios[parada.id];
  const horario: HorarioParada | undefined = calculado
    ? { inicio: horaDeMinutos(calculado.inicioMin), fin: horaDeMinutos(calculado.finMin), recortada: calculado.recortada }
    : undefined;
  const franjaDeParada = dia.franjas.find((f) => f.id === parada.franja_id);
  const zona = zonaDeParada(parada, caja);
  const paisDia = paisDelDia(dia.paradas);
  const pais = parada.lugar?.etiquetas.codigo_pais ?? paisDia;
  const apertura = horario
    ? calcularApertura(parada.lugar?.etiquetas.opening_hours, { fecha: dia.fecha, inicio: horario.inicio, fin: horario.fin }, zona, pais)
    : undefined;
  const etiquetaFranja = dia.franjas.find((f) => f.id === parada.franja_id)?.etiqueta ?? "";
  const interes = interesDeParada(parada.categoria, intereses);
  return {
    ...parada,
    ...(interes ? { interes } : {}),
    ...(parada.propia ? { estadoSitio: estadoDeSitio(parada.resolucion), ...(motivoDeSitio(parada, ciudad) ? { motivoSitio: motivoDeSitio(parada, ciudad) } : {}) } : {}),
    foto: fotoSegura(parada.foto),
    procedencia,
    alternativas: parada.alternativas?.map((alternativa) => aAlternativaPublica(dia, parada, alternativa, horario, zona, paisDia)),
    ...(horario && apertura
      ? {
          horario: {
            ...horario,
            ...(horario.recortada ? { aviso: avisoRecortada(etiquetaFranja, calculado?.excesoMin ?? 0) } : {}),
            apertura: textoApertura(apertura),
            ...(calculado && franjaDeParada
              ? { minutos: { inicio: calculado.inicioMin, fin: calculado.finMin, franjaDesde: minutosDeHora(franjaDeParada.hora_inicio), franjaHasta: minutosDeHora(franjaDeParada.hora_fin) } }
              : {}),
            ...(parada.lugar?.etiquetas.opening_hours
              ? { fuenteOsm: { ...(parada.lugar.etiquetas.check_date_opening_hours ? { comprobadoEn: parada.lugar.etiquetas.check_date_opening_hours } : {}), regla: parada.lugar.etiquetas.opening_hours, ...(pais ? { codigoPais: pais } : {}) } }
              : {}),
          },
        }
      : {}),
  };
}

// perfil: `criterios.perfil` del trabajo propietario (propiedad.ts) --
// ausente en una llamada que no lo conoce (p. ej. un script sin trabajo
// detrás), en cuyo caso el paseo usa el umbral no familiar, el más
// permisivo.
// vista-por-dias: «hoy» se decide en la zona del destino. Se toma la de la
// primera parada ubicada (o la caja de la ciudad); sin ninguna, el cliente usa
// la del dispositivo.
function zonaDelPlan(plan: Plan): string | undefined {
  for (const dia of plan.dias) {
    const caja = plan.ciudad?.caja ?? (dia.etapa !== undefined ? plan.etapas?.[dia.etapa]?.ciudad.caja : undefined);
    for (const parada of dia.paradas) {
      const zona = zonaDeParada(parada, caja);
      if (zona) return zona;
    }
  }
  return undefined;
}

// Nombre de la ciudad para los textos del sitio propio: la de la etapa del día,
// la efectiva del plan o, sin ninguna, el destino tal como lo escribió el usuario.
function nombreCiudadDelDia(plan: Plan, dia: Dia): string {
  const etapa = dia.etapa !== undefined ? plan.etapas?.[dia.etapa]?.ciudad.nombre : undefined;
  return etapa ?? plan.ciudad?.nombre ?? plan.destino;
}

export function aPlanPublico(plan: Plan, perfil: string | null = null, presupuestoEur: number | null = null, transporte: readonly string[] | null = null, intereses: readonly Interes[] | null = null, reservas: readonly Reserva[] = []): PlanPublico {
  const opciones: OpcionesTramos = { perfil, transporte };
  const { total_eur, total_estimado_eur, total_de_fuente_eur, alojamiento_eur, traslados_eur, actividades_eur, por_dia } = calcularPresupuesto(plan);
  return {
    id: plan.id,
    version: plan.version,
    destino: plan.destino,
    personas: plan.personas,
    ...(zonaDelPlan(plan) ? { zona: zonaDelPlan(plan) } : {}),
    // hor-ac3: con qué perfil y transporte se calcularon las horas, para que
    // «Optimizar» y los arreglos del navegador usen las mismas.
    calculo: { perfil, transporte: transporte ? [...transporte] : null },
    ...(reservas.length > 0 ? { reservas: aReservasPublicas(reservas) } : {}),
    dias: plan.dias.map((dia) => {
      // Una sola llamada por día: conector, rango, paseo y «sal a las» salen
      // de la misma cadena de tiempos.
      const { tramos, horarios } = calcularTiemposDia(dia, opciones);
      const resueltas = ordenarParadasResueltas(dia.franjas, dia.paradas);
      return {
        fecha: dia.fecha,
        ...(dia.etapa !== undefined ? { etapa: dia.etapa } : {}),
        ancla_alojamiento: dia.ancla_alojamiento,
        franjas: dia.franjas.map((f) => ({ id: f.id, etiqueta: f.etiqueta, ventana: { desdeMin: minutosDeHora(f.hora_inicio), hastaMin: minutosDeHora(f.hora_fin) } })),
        paradas: dia.paradas.map((parada) => aParadaPublica(dia, parada, horarios, plan.ciudad?.caja ?? (dia.etapa !== undefined ? plan.etapas?.[dia.etapa]?.ciudad.caja : undefined), intereses, nombreCiudadDelDia(plan, dia))),
        paseo: calcularPaseoDia(resueltas, tramos, perfil) ?? undefined,
        ...(tramos.length > 0 ? { tramos } : {}),
      };
    }),
    avisos: plan.avisos ?? [],
    recomendaciones: plan.recomendaciones ?? [],
    ...(plan.ciudad ? { ciudad: plan.ciudad } : {}),
    ...(plan.etapas ? { etapas: plan.etapas } : {}),
    ...(plan.traslados ? { traslados: plan.traslados } : {}),
    ...(plan.eventos ? { eventos: plan.eventos } : {}),
    presupuesto: { total_eur, total_estimado_eur, total_de_fuente_eur, alojamiento_eur, traslados_eur, actividades_eur, por_dia, ...(presupuestoEur !== null ? { tu_presupuesto_eur: presupuestoEur } : {}) },
  };
}
