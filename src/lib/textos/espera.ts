import { t } from "./tipos";

// Pantalla de espera del plan (/trabajos/[id]) y tarjeta del viaje que se prepara en Mis viajes.
// «{destino}» se sustituye con conDestino(): el catálogo solo guarda textos fijos.
export const TEXTOS_ESPERA = {
  titulo: t("titulo", "Estamos preparando tu viaje a {destino}"),
  tituloSinDestino: t("titulo", "Estamos preparando tu viaje"),
  duracion: t("ayuda", "Suele tardar entre 2 y 6 minutos. Puedes cerrar esta pantalla: tu viaje ya está en Mis viajes con su progreso."),
  sesion: t("ayuda", "Sigues con la sesión que iniciaste con tu código: no hace falta que vuelvas a pedirlo en este navegador."),
  irAMisViajes: t("boton", "Ir a Mis viajes"),
  verPlan: t("boton", "Ver el plan"),
  listo: t("estado", "Tu plan está listo"),
  progreso: t("estado", "Progreso de la preparación del plan"),
  cargando: t("estado", "Consultando cómo va tu viaje…"),
  fallo: t("error", "No hemos podido preparar el plan. Vuelve a intentarlo o cambia los criterios del viaje."),
  volverAIntentarlo: t("boton", "Cambiar el viaje"),
  errorConsulta: t("error", "No hemos podido consultar cómo va tu viaje. Revisa tu conexión: esta dirección seguirá funcionando."),
  tarjetaPreparando: t("estado", "Preparando tu viaje a {destino} · paso {n} de {de}"),
  tarjetaFallo: t("error", "No hemos podido preparar el plan. Vuelve a intentarlo."),
  verProgreso: t("enlace", "Ver progreso"),
  verQuePaso: t("enlace", "Ver qué pasó y volver a intentarlo"),
  vacioTitulo: t("titulo", "Aún no tienes viajes"),
  vacioTexto: t("vacio", "Cuéntanos adónde vas y con quién: te preparamos un plan día a día que verás aquí."),
  planificar: t("boton", "Planificar un viaje"),
  errorCargaViajes: t("error", "No hemos podido cargar tus viajes. Comprueba la conexión y toca Reintentar."),
  errorCargaPlan: t("error", "No hemos podido cargar el plan. Comprueba la conexión y toca Reintentar."),
  reintentar: t("boton", "Reintentar"),
  sesionCaducada: t("estado", "Tu sesión ha caducado."),
  sesionCaducadaConCopia: t("estado", "Tu sesión ha caducado. Estás viendo la copia guardada del {fecha}."),
  entrarDeNuevo: t("enlace", "Entrar de nuevo"),
  cargandoPlan: t("estado", "Cargando tu plan…"),
  gastosVacioTitulo: t("titulo", "Aún no hay gastos"),
  anadirGasto: t("boton", "Añadir gasto"),
  compartirVacioTitulo: t("titulo", "No has invitado a nadie"),
  anadirCorreo: t("boton", "Añadir un correo"),
} as const;

export function conDestino(texto: string, destino: string | null | undefined): string {
  return texto.replace("{destino}", destino?.trim() || "tu destino");
}

// Aviso fijo de la cabecera del plan; también se pinta en el esqueleto para que el LCP no espere a la API.
export const TEXTO_ESQUELETO_PLAN = "Estamos reuniendo tu plan: el destino, las fechas, los días y las paradas con sus horarios.";

export const AVISO_NAVEGACION = "Esta herramienta no es una fuente de navegación ni de seguridad.";
