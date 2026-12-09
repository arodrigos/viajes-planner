import { t } from "./tipos";

export const TEXTOS_VIAJES = {
  titulo: t("titulo", "Mis viajes"),
  cargando: t("estado", "Cargando tus viajes…"),
  proximos: t("titulo", "Próximos"),
  pasados: t("titulo", "Pasados"),
  sinProximos: t("vacio", "No tienes viajes próximos. Cuéntanos el siguiente y te preparamos el plan."),
  sinPasados: t("vacio", "Aquí aparecerán los viajes que ya hayas hecho."),
  errorCarga: t("error", "No se ha podido cargar tu lista de viajes. Vuelve a intentarlo en un momento."),
  reintentar: t("boton", "Reintentar"),
  errorEliminar: t("error", "No se ha podido eliminar el viaje. Vuelve a intentarlo en un momento."),
  cerrarSesion: t("boton", "Cerrar sesión"),
  cerrandoSesion: t("estado", "Cerrando…"),
  pedirOtro: t("boton", "Pedir otro viaje"),
  empezar: t("boton", "Cuéntanos tu viaje"),
  sinViajes: t("vacio", "Todavía no has pedido ningún viaje."),
  verItinerario: t("enlace", "Ver el itinerario"),
  verProgreso: t("enlace", "Ver el progreso"),
  eliminar: t("boton", "Eliminar"),
  cancelar: t("boton", "Cancelar"),
  eliminarDeVerdad: t("boton", "Eliminar de verdad"),
  eliminando: t("estado", "Eliminando…"),
  abrirHoy: t("enlace", "Abrir hoy"),
  enCursoDia: t("estado", "En curso · día"),
  empiezaManana: t("estado", "Empieza mañana"),
  empiezaDentroDe: t("estado", "Empieza dentro de"),
  estadoListo: t("estado", "Plan listo"),
  estadoPreparando: t("estado", "Preparando el plan…"),
  estadoPausado: t("estado", "En pausa"),
  estadoFallido: t("estado", "No se pudo preparar el plan"),
  estadoCaducado: t("estado", "Caducado"),
  estadoDesconocido: t("estado", "Estado sin identificar"),
} as const;

// Interpolan el destino: fuera del catálogo `t()` porque no son una cadena fija.
export const CONFIRMAR_VIAJE = {
  // Nombra el viaje y dice la consecuencia, sin prometer papelera ni recuperación.
  confirmarEliminar: (destino: string) => `Vas a eliminar el viaje a ${destino}. Dejarás de verlo y de poder abrirlo, y no se puede deshacer desde la aplicación.`,
  tituloEliminar: (destino: string) => `Eliminar viaje a ${destino}`,
} as const;
