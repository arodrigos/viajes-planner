// Familia Sonnet por defecto (cuota-suscripcion explica por qué: no gastar
// la asignación de Opus, que es la que consume el pipeline horizontal).
export const MODELO_GENERACION = process.env.TRABAJADOR_MODELO ?? "claude-sonnet-5";
// /api/salud (esqueleto-ac1) lo expone tal cual: decisión de arquitectura
// que no cambia con el entorno, a diferencia de MODELO_GENERACION.
export const MODELO_ACCESO = "suscripcion";

export const CERROJO_TTL_MIN = Number(process.env.TRABAJADOR_CERROJO_TTL_MIN ?? 10);
// Tiempo que el trabajador se queda despierto tras vaciar la cola antes de
// morir (arquitectura: "se queda un rato antes de morir" para que la guía
// responda en caliente). En tests se sobreescribe a un valor minúsculo.
export const ESPERA_OCIOSA_MS = Number(process.env.TRABAJADOR_ESPERA_OCIOSA_MS ?? 120_000);
export const INTERVALO_REINTENTO_OCIOSO_MS = Number(process.env.TRABAJADOR_INTERVALO_OCIOSO_MS ?? 3_000);

// Tope de una invocación de `claude -p`. Por defecto 8 min: deja 60 s de
// margen bajo el arrendamiento (10 min) y el cerrojo (10 min). Configurable
// porque aún no se ha medido el p99 real de un plan multiciudad.
export const EJECUTOR_TIMEOUT_MS = Number(process.env.TRABAJADOR_EJECUTOR_TIMEOUT_MS ?? 480_000);
// Cuánto se espera tras SIGTERM antes de matar el grupo con SIGKILL.
export const EJECUTOR_GRACIA_KILL_MS = 10_000;
export const MARGEN_TIMEOUT_MS = 60_000;

// Invariante: una invocación nunca puede durar más que lo que dura el
// arrendamiento del trabajo ni el cerrojo, o un segundo tick recogería un
// trabajo que sigue en marcha. Devuelve el motivo si no se cumple.
export function validarTiempos(t: { ejecutorMs: number; arrendamientoMin: number; cerrojoTtlMin: number }): string | null {
  if (!Number.isFinite(t.ejecutorMs) || t.ejecutorMs <= 0) return "EJECUTOR_TIMEOUT_MS no es un número positivo";
  if (t.ejecutorMs + MARGEN_TIMEOUT_MS >= t.arrendamientoMin * 60_000) return "EJECUTOR_TIMEOUT_MS + 60 s debe ser menor que el arrendamiento";
  if (t.ejecutorMs + MARGEN_TIMEOUT_MS > t.cerrojoTtlMin * 60_000) return "EJECUTOR_TIMEOUT_MS + 60 s no puede superar el TTL del cerrojo";
  return null;
}
