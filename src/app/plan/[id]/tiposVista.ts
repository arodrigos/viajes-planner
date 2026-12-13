import type { DatosPreparativos } from "@/lib/preparativos/tipos";
import type { Interes } from "@/lib/criterios/intereses";
import type { EstadoGoogleParada } from "@/lib/google/estados";
import type { CiudadEfectiva } from "@/lib/lugares/ciudad";
import type { AnclaAlojamiento, CosteParada, CuriosidadesParada, GuiaParada, EtapaPlan, TrasladoPlan } from "@/lib/plan/tipos";
import type { Tramo } from "@/lib/plan/tramos";
import type { PresupuestoPublico } from "@/lib/presupuesto/texto";
import type { EventosVersion } from "@/lib/eventos/tipos";
import type { ReservaPublica } from "@/lib/reservas/tipos";

// Forma que el cliente recibe de /api/plan/[id]; sale de VistaPlan.tsx al
// trocearlo en componentes.

export interface FranjaPublica {
  id: string;
  etiqueta: string;
  // Ausente en una copia guardada antes de arreglo-un-toque.
  ventana?: { desdeMin: number; hastaMin: number };
}

export interface ProcedenciaPublica {
  fuente: "propuesto-sin-verificar" | "osm" | "wikipedia";
  url?: string;
}

export interface FotoPublica {
  url: string;
  autor: string;
  licencia: string;
  licencia_url: string;
  pagina_url: string;
}

// bloque alternativas-equivalentes
export interface AlternativaPublica {
  id?: string;
  nombre: string;
  descripcion: string;
  motivo: string;
  origen?: "modelo" | "cercano";
  distancia_m?: number;
  foto?: FotoPublica;
  coordenadas?: { lat: number; lon: number };
  duracion_min?: number;
  fuenteOsm?: { comprobadoEn?: string; regla: string; codigoPais?: string };
  procedencia: ProcedenciaPublica;
  // encaje-y-paseo (enc-ac1): ya formateadas por el servidor
  // (formatearEtiquetasEncaje) -- este componente solo las pinta.
  etiquetasEncaje: string[];
}

// encaje-y-paseo (enc-ac2)
export interface AvisoPaseoPublico {
  texto: string;
  paradaId: string;
}

export interface PaseoPublico {
  km: number;
  kmTransporte?: number;
  aviso?: AvisoPaseoPublico;
}

export interface ParadaPublica {
  id: string;
  franja_id: string;
  nombre: string;
  descripcion: string;
  procedencia: ProcedenciaPublica;
  coordenadas?: { lat: number; lon: number };
  // Ya viaja en el JSON (sale de `...parada`); aquí se tipa porque los conflictos de horario lo necesitan.
  duracion_min?: number;
  foto?: FotoPublica;
  alternativas?: AlternativaPublica[];
  // horario-local (hor-ac1/hor-ac2): ya resuelto por el servidor en hora
  // local del lugar.
  horario?: { inicio: string; fin: string; recortada: boolean; aviso?: string; apertura: string; fuenteOsm?: { comprobadoEn?: string; regla?: string; codigoPais?: string }; minutos?: { inicio: number; fin: number; franjaDesde: number; franjaHasta: number } };
  // bloque uso-en-destino (dest-ac1/dest-ac4): ausente cuando no está
  // visitada, mismo patrón que el resto de este tipo.
  visitada?: boolean;
  // motivo-y-presupuesto (mot-ac1): ausentes en planes anteriores.
  motivo?: string;
  coste?: CosteParada;
  // guia-abierta: texto de fuentes abiertas que escribe el trabajador.
  guia?: GuiaParada;
  curiosidades?: CuriosidadesParada;
  guia_intentada_en?: string;
  // Interés del usuario con el que encaja la categoría de la parada.
  interes?: Interes;
  // ficha-google: solo el estado; el place_id no llega nunca a la página.
  google?: { estado: EstadoGoogleParada };
  // sitio-propio: solo en los sitios que añadió el usuario. La nota es texto
  // plano y se pinta como tal; nunca se interpreta como HTML.
  propia?: true;
  nota?: string;
  estadoSitio?: "buscando" | "resuelto" | "no-encontrado" | "error";
  motivoSitio?: string;
}

export interface DiaPublico {
  fecha: string;
  // etapas-pais: índice de la etapa del día, solo en viajes de varias ciudades.
  etapa?: number;
  // optimizar-orden: el alojamiento es el inicio del recorrido si trae coordenadas.
  ancla_alojamiento?: AnclaAlojamiento;
  franjas: FranjaPublica[];
  paradas: ParadaPublica[];
  paseo?: PaseoPublico;
  // tramos-dia: ya calculados por el servidor; aquí solo se pintan.
  tramos?: Tramo[];
}

export interface RecomendacionPublica {
  tipo: string;
  nombre: string;
  motivo: string;
}

export interface PlanPublico {
  id: string;
  version: number;
  destino: string;
  dias: DiaPublico[];
  avisos: string[];
  recomendaciones: RecomendacionPublica[];
  // reg-ac4: el aviso de "se está regenerando" y su enlace al progreso
  // necesitan saber si hay una regeneración en vuelo y a qué trabajo
  // enlazar -- route.ts los añade por encima de aPlanPublico.
  regenerando: boolean;
  trabajoId: string;
  // ciudad-a-mano (man-ac1): ausente cuando el relleno todavía no la ha
  // intentado -- mismo patrón que el resto de campos opcionales de este
  // tipo (ver aPlanPublico en publico.ts).
  ciudad?: CiudadEfectiva;
  // Opcional en el cliente: los dobles de test y una respuesta cacheada de
  // antes de este bloque no lo traen y la cabecera simplemente no aparece.
  presupuesto?: PresupuestoPublico;
  // etapas-vista: solo en viajes de varias ciudades.
  etapas?: EtapaPlan[];
  traslados?: TrasladoPlan[];
  // reservas-datos: el tipo genérico y la hora; el detalle del dueño se pide aparte.
  reservas?: ReservaPublica[];
  // eventos: ausente mientras el trabajador no los haya consultado.
  eventos?: EventosVersion;
  personas?: number;
  // vista-por-dias: zona horaria del destino (la calcula el servidor).
  zona?: string;
  calculo?: { perfil: string | null; transporte: string[] | null };
  // compartir-datos: número de personas con acceso (solo lo ve el dueño) y,
  // en la proyección del miembro, su rol. Sin `compartido` el plan es del dueño.
  compartidoCon?: number;
  // preparativos: solo en la respuesta del dueño; el miembro no la recibe.
  preparativos?: DatosPreparativos;
  compartido?: { rol: "miembro" };
}
