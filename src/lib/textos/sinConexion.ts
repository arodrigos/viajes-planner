import { t } from "./tipos";

// Sin la palabra «offline»: la guía de estilo pide decir qué pasa y qué hacer.
// Los textos con datos son funciones y quedan fuera del catálogo medido.
export const TEXTOS_SIN_CONEXION = {
  subirAhora: t("boton", "Subir ahora"),
  subiendo: t("estado", "Subiendo…"),
  aunSinConexion: t("estado", "Aún sin conexión: lo subiremos solo."),
  subido: t("estado", "Todo subido."),
} as const;

export const sinRed = (cuando: string) => `Sin conexión. Estás viendo la copia guardada ${cuando}. Se actualizará sola cuando vuelva la conexión.`;
export const cambiosSinSubir = (n: number) => (n === 1 ? "1 cambio sin subir" : `${n} cambios sin subir`);
