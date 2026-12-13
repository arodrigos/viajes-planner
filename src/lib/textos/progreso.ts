import { t } from "./tipos";

// prog-ac*: la pantalla de progreso de /trabajos/[id] y su fila en Mis viajes.
// «{fecha}», «{hora}» y «{n}» se sustituyen donde se usan.
export const TEXTOS_PROGRESO = {
  falloTitulo: t("titulo", "No hemos podido preparar el viaje"),
  falloHora: t("estado", "Falló el {fecha} a las {hora}"),
  pasoFallo: t("estado", "Falló:"),
  reintentar: t("boton", "Reintentar la preparación"),
  reintentando: t("estado", "Reintentando…"),
  errorReintento: t("error", "No hemos podido reintentarlo ahora. Vuelve a intentarlo en un momento."),
  limiteHora: t("estado", "Has preparado {n} viajes en la última hora. Podrás reintentar a las {hora}."),
  definitivoTitulo: t("titulo", "Con estos datos no podemos preparar el viaje"),
  definitivoAyuda: t("ayuda", "Reintentar daría el mismo resultado. Cambia los datos y empieza un viaje nuevo."),
  planearNuevo: t("boton", "Planear un viaje nuevo"),
  yaReintentado: t("titulo", "Ya se está preparando de nuevo"),
  yaReintentadoAyuda: t("ayuda", "Este intento quedó atrás: el viaje sigue en otra pantalla."),
  sesionCaducada: t("estado", "Tu sesión ha caducado."),
  entrarDeNuevo: t("boton", "Entrar de nuevo"),
  noExiste: t("estado", "Este viaje ya no existe o no es tuyo."),
  aMisViajes: t("enlace", "← Mis viajes"),
  sinConexion: t("estado", "Sin conexión. Seguimos comprobando en cuanto vuelva la red"),
  servidorNoResponde: t("estado", "El servidor no responde. Seguimos intentándolo."),
  noSePudo: t("estado", "No se pudo preparar"),
  verQueHaPasado: t("enlace", "Ver qué ha pasado"),
} as const;
