// vista-por-dias: lógica pura del selector de día. Vive fuera de los
// componentes para poder probarla con property tests sin montar nada.

export type DiaElegido = "resumen" | number;

// El número de día es 1..N, el mismo que se ve en el chip y en la URL.
export function diaPorDefecto(fechas: readonly string[], hoy: string): DiaElegido {
  const i = fechas.indexOf(hoy);
  return i === -1 ? "resumen" : i + 1;
}

// ?dia llega de la URL, es decir, de cualquiera: nunca debe lanzar. Sin ?dia
// devuelve null y decide quien llama (hoy o el resumen); con ?dia, igual que lo
// elegido a mano: un día de más se queda en el último y lo que no es un día, en el primero.
export function leerDiaDeUrl(valor: string | null | undefined, total: number): DiaElegido | null {
  if (valor === null || valor === undefined) return null;
  if (valor === "resumen") return "resumen";
  // Sin días no hay a qué ajustar: el resumen (recomendaciones, avisos) es lo único que se ve.
  if (total < 1) return null;
  return ajustarDia(/^[1-9][0-9]*$/.test(valor) ? Number(valor) : 0, total);
}

// Lo elegido a mano sobrevive a una recarga del plan: si el plan nuevo tiene
// menos días, el último; un valor que no es un entero positivo, el primero.
export function ajustarDia(dia: unknown, total: number): DiaElegido {
  if (dia === "resumen") return "resumen";
  if (typeof dia !== "number" || !Number.isInteger(dia) || dia < 1) return 1;
  return Math.min(dia, Math.max(total, 1));
}

export function valorParaUrl(dia: DiaElegido): string {
  return String(dia);
}

// «Hoy» se calcula en la zona del destino y no en la del móvil: un viajero con
// el móvil aún en su zona de origen vería el día equivocado a primera y última hora.
export function hoyEnZona(zona: string | undefined, ahora: Date = new Date()): string {
  const partes = (zona: string | undefined) =>
    new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", ...(zona ? { timeZone: zona } : {}) }).format(ahora);
  try {
    return partes(zona);
  } catch {
    return partes(undefined);
  }
}

function partesFecha(iso: string) {
  const [anio, mes, dia] = iso.split("-").map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  const formato = (opciones: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-ES", { ...opciones, timeZone: "UTC" }).format(fecha);
  return { semana: formato({ weekday: "short" }).replace(".", ""), dia: formato({ day: "numeric" }), mes: formato({ month: "short" }).replace(".", "") };
}

// «mié 16 oct»: el ISO crudo nunca llega a la pantalla.
export function formatearFechaDia(iso: string): string {
  const { semana, dia, mes } = partesFecha(iso);
  return `${semana} ${dia} ${mes}`;
}

// «mié 16»: lo que cabe en un chip del selector.
export function formatearFechaChip(iso: string): string {
  const { semana, dia } = partesFecha(iso);
  return `${semana} ${dia}`;
}
