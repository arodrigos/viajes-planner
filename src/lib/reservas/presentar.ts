import { TEXTOS_RESERVAS as T } from "@/lib/textos/reservas";
import { TOPE_RESERVAS, type Reserva } from "./tipos";

export interface HoraPrincipal {
  hora: string;
  texto: string;
}

// La hora que la persona necesita al mirar la lista es la de salida del
// vuelo o tren (#463), nunca la de llegada: esa va como dato secundario.
export function horaPrincipalReserva(r: Reserva): HoraPrincipal | null {
  if (!r.hora_inicio) return null;
  switch (r.tipo) {
    case "vuelo":
    case "tren":
      return { hora: r.hora_inicio, texto: T.sale(r.hora_inicio) };
    case "hotel":
      return { hora: r.hora_inicio, texto: T.entradaHora(r.hora_inicio) };
    case "entrada":
      return { hora: r.hora_inicio, texto: T.aLas(r.hora_inicio) };
  }
}

export interface ResumenReservas {
  usadas: number;
  quedan: number;
  texto: string;
}

// Cuenta reservas, no ids distintos: el tope del servidor también las cuenta así.
export function resumenReservas(reservas: readonly Reserva[]): ResumenReservas {
  const usadas = Math.min(reservas.length, TOPE_RESERVAS);
  const quedan = TOPE_RESERVAS - usadas;
  return { usadas, quedan, texto: T.quedan(usadas, quedan) };
}

export interface GrupoDia {
  fecha: string;
  encabezado: string;
  reservas: Reserva[];
}

const clave = (r: Reserva) => `${r.hora_inicio ?? ""}`;

// «Sáb 12 de abril». Se formatea en UTC porque la fecha es un día de calendario, sin zona.
export function encabezadoDia(fecha: string): string {
  const [anyo, mes, dia] = fecha.split("-").map(Number);
  const texto = new Intl.DateTimeFormat("es", { weekday: "short", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(Date.UTC(anyo, mes - 1, dia)))
    .replace(/[.,]/g, "");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

// Cronológico y agrupado por día de inicio; dentro del día, la hora más temprana primero
// y las que no tienen hora (hotel) al principio.
export function agruparPorDia(reservas: readonly Reserva[]): GrupoDia[] {
  const ordenadas = [...reservas].sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio) || clave(a).localeCompare(clave(b)));
  const grupos: GrupoDia[] = [];
  for (const r of ordenadas) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo?.fecha === r.fecha_inicio) ultimo.reservas.push(r);
    else grupos.push({ fecha: r.fecha_inicio, encabezado: encabezadoDia(r.fecha_inicio), reservas: [r] });
  }
  return grupos;
}

// «vuelo MAD → FCO», «hotel Hotel Sole»: lo que dice el aviso de deshacer.
export function descripcionReserva(r: Reserva): string {
  const tipo = T.iconoDe[r.tipo].toLowerCase();
  const detalle = r.tipo === "vuelo" || r.tipo === "tren" ? `${r.origen ?? ""} → ${r.destino ?? ""}` : (r.nombre ?? "");
  return `${tipo} ${detalle}`.trim();
}
