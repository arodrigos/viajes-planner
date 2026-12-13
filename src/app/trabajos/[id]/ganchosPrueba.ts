// Gancho de pruebas del UAT (solo se instala con ?pruebas=1, ver lib/testing/ganchosUat).
// prog-ac*: simula lo que recibe el sondeo de /trabajos/[id] sin tocar la base.
// La máquina de estados real sigue funcionando; solo cambia la respuesta.
export interface SimulacionTrabajo {
  estado?: "en-curso" | "fallido" | "completado" | "caducado";
  motivo?: string;
  reintentadoComo?: string;
  respuesta?: 401 | 404 | 503;
}

let simulacion: SimulacionTrabajo | null = null;

export function simulacionTrabajo(): SimulacionTrabajo | null {
  return simulacion;
}

export function simularEstadoTrabajo(entrada: SimulacionTrabajo): void {
  simulacion = entrada && typeof entrada === "object" ? { ...entrada } : null;
}
