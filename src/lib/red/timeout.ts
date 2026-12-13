// Tiempo máximo de cada petición a un servicio externo (Nominatim, Wikipedia,
// Wikivoyage, Overpass). Sin él, un servidor que acepta la conexión y no
// responde dejaba colgado el tick entero del trabajador (#416, #418).
// Se lee en cada llamada, no al importar, para poder acortarlo en los tests.
export const FETCH_TIMEOUT_MS_DEFECTO = 20_000;

export function senalDeTiempo(): AbortSignal {
  const ms = Number(process.env.FETCH_TIMEOUT_MS);
  return AbortSignal.timeout(Number.isFinite(ms) && ms > 0 ? ms : FETCH_TIMEOUT_MS_DEFECTO);
}
