import type { Reserva, TipoReserva } from "@/lib/reservas/tipos";
import { aPlanCompartido } from "./compartido";
import type { ParadaPublica, PlanPublico } from "./publico";

export type DiaAImprimir = "todos" | number;
export type RolImpresion = "dueno" | "miembro";

export interface ParadaImpresa {
  hora: string;
  nombre: string;
  direccion?: string;
  telefono?: string;
  apertura?: string;
  nota?: string;
  // «maps: lat,lng» o una URL https; vacío si no hay nada fiable que imprimir.
  enlaceMaps: string;
}

export interface ReservaImpresa {
  hora?: string;
  tipo: string;
  detalle: string;
  // Solo el dueño: la clave ni existe en la hoja del miembro.
  localizador?: string;
}

export interface DiaImpreso {
  numero: number;
  fecha: string;
  paradas: ParadaImpresa[];
  reservas: ReservaImpresa[];
}

export interface HojaImpresion {
  titulo: string;
  version: number;
  impresoEn: string;
  dias: DiaImpreso[];
}

const ETIQUETA_TIPO: Record<TipoReserva, string> = { vuelo: "Vuelo", tren: "Tren", hotel: "Hotel", entrada: "Entrada" };

function enlaceDe(parada: ParadaPublica): string {
  const c = parada.coordenadas;
  if (c && Number.isFinite(c.lat) && Number.isFinite(c.lon)) return `maps: ${Number(c.lat.toFixed(6))},${Number(c.lon.toFixed(6))}`;
  const url = parada.procedencia?.url;
  if (!url) return "";
  try {
    // Solo https: un http, javascript: o data: en papel o en un enlace no se imprime.
    return new URL(url).protocol === "https:" ? url : "";
  } catch {
    return "";
  }
}

function detalleDueno(r: Reserva): string {
  const ruta = r.origen && r.destino ? `${r.origen} → ${r.destino}` : "";
  return [r.nombre, r.direccion, ruta].filter(Boolean).join(" · ");
}

export function proyeccionImpresion(
  plan: PlanPublico,
  rol: RolImpresion,
  dia: DiaAImprimir,
  opciones: { ahora?: Date; reservas?: readonly Reserva[] } = {},
): HojaImpresion | { estado: "dia-inexistente" } {
  // El miembro parte siempre de la proyección compartida y, además, la hoja se
  // construye campo a campo: un campo nuevo del plan no llega al papel solo.
  const fuente = rol === "miembro" ? aPlanCompartido(plan) : plan;
  const total = fuente.dias.length;
  if (dia !== "todos" && !(Number.isInteger(dia) && dia >= 1 && dia <= total)) return { estado: "dia-inexistente" };

  const dias: DiaImpreso[] = fuente.dias.map((d, i) => {
    const paradas = [...d.paradas]
      .sort((a, b) => (a.horario?.inicio ?? "99:99").localeCompare(b.horario?.inicio ?? "99:99"))
      .map((p): ParadaImpresa => ({
        hora: p.horario?.inicio ?? "",
        nombre: p.nombre,
        ...(p.lugar?.etiquetas.direccion ? { direccion: p.lugar.etiquetas.direccion } : {}),
        ...(p.lugar?.etiquetas.telefono ? { telefono: p.lugar.etiquetas.telefono } : {}),
        ...(p.horario?.apertura ? { apertura: p.horario.apertura } : {}),
        ...(p.nota ? { nota: p.nota } : {}),
        enlaceMaps: enlaceDe(p as ParadaPublica),
      }));
    const reservas: ReservaImpresa[] =
      rol === "dueno"
        ? (opciones.reservas ?? [])
            .filter((r) => r.fecha_inicio === d.fecha)
            .map((r) => ({ hora: r.hora_inicio, tipo: ETIQUETA_TIPO[r.tipo], detalle: detalleDueno(r), ...(r.localizador ? { localizador: r.localizador } : {}) }))
        : // El hotel es dónde duerme la familia: no sale en la hoja del miembro.
          (plan.reservas ?? []).filter((r) => r.fecha === d.fecha && r.tipo !== "hotel").map((r) => ({ hora: r.hora, tipo: ETIQUETA_TIPO[r.tipo], detalle: "" }));
    return { numero: i + 1, fecha: d.fecha, paradas, reservas };
  });

  return {
    titulo: plan.destino,
    version: plan.version,
    impresoEn: (opciones.ahora ?? new Date()).toISOString(),
    dias: dia === "todos" ? dias : [dias[dia - 1]],
  };
}
