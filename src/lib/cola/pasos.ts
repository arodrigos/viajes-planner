
export type EstadoPaso = "hecho" | "en-curso" | "pendiente" | "fallido";
export interface Paso {
  texto: string;
  estado: EstadoPaso;
}

// Cuatro pasos que el usuario entiende, agrupando las nueve etapas internas
// del trabajador: así la pantalla no inventa campos nuevos, solo lee estado y etapa.
const TEXTOS_PASOS = ["Hemos recibido tus criterios", "Generando el plan", "Ubicando y comprobando los sitios", "Calculando desplazamientos y presupuesto"] as const;

const PASO_DE_ETAPA: Record<string, number> = {
  "preparando la petición": 1,
  "generando el plan": 1,
  "ubicando las paradas": 2,
  "verificando sitios": 2,
  "comprobando horarios": 2,
  "eligiendo zona de alojamiento": 3,
  "calculando desplazamientos": 3,
  "componiendo el presupuesto": 3,
  guardando: 3,
};

// Índice (0 a 3) del paso al que corresponde el estado y la etapa.
function indice(estado: string, etapa: string | null | undefined): number {
  if (estado === "encolado") return 0;
  // hasOwn: «in» aceptaría claves del prototipo («valueOf») que llegan de un texto libre.
  return etapa && Object.hasOwn(PASO_DE_ETAPA, etapa) ? PASO_DE_ETAPA[etapa] : estado === "en-curso" || estado === "fallido" ? 1 : 0;
}

export function pasosDelTrabajo(estado: string | null | undefined, etapa?: string | null): Paso[] {
  const e = String(estado ?? "").trim().toLowerCase();
  const i = indice(e, etapa);
  const construir = (marca: (k: number) => EstadoPaso): Paso[] => TEXTOS_PASOS.map((texto, k) => ({ texto, estado: marca(k) }));
  if (e === "completado") return construir(() => "hecho");
  if (e === "fallido" || e === "caducado") return construir((k) => (k < i ? "hecho" : k === i ? "fallido" : "pendiente"));
  // Cualquier otro (también pausado y lo desconocido) deja un paso en curso.
  const actual = ["en-curso", "pausado", "pausado-por-cuota"].includes(e) ? i : 0;
  return construir((k) => (k < actual ? "hecho" : k === actual ? "en-curso" : "pendiente"));
}

// «paso N de M» de la tarjeta de Mis viajes.
export function pasoActual(estado: string | null | undefined, etapa?: string | null): { n: number; de: number } {
  const pasos = pasosDelTrabajo(estado, etapa);
  const k = pasos.findIndex((p) => p.estado === "en-curso" || p.estado === "fallido");
  return { n: (k === -1 ? pasos.length : k + 1), de: pasos.length };
}
