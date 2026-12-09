import { t } from "./tipos";

// Textos del formulario de criterios (/criterios). Cada mensaje de fallo se
// elige por el tipo de fallo (red, límite, nuestro, datos), nunca por lo que
// diga el cuerpo de la respuesta: así no se cuela texto de Supabase ni de HTML.
export const TEXTOS_CRITERIOS = {
  avisoPrevio: t("ayuda", "Para pedir el plan confirmarás tu correo con un código: es un inicio de sesión y la primera vez crea tu cuenta. Lo escrito no se pierde."),
  enviando: t("estado", "Enviando…"),
  continuar: t("boton", "Continuar"),
  etiquetaFormulario: t("titulo", "Criterios del viaje"),

  errorRed: t("error", "No hemos podido enviar tus criterios. Comprueba la conexión y vuelve a pulsar Continuar."),
  errorNuestro: t("error", "No hemos podido preparar tu viaje por un fallo nuestro. Tus datos siguen en el formulario: vuelve a intentarlo en unos minutos."),
  errorLimite: t("error", "Has alcanzado el límite de viajes por hora. Vuelve a intentarlo dentro de una hora: lo escrito no se pierde."),
  errorCriterios: t("error", "Los criterios no son válidos. Revisa el formulario e inténtalo de nuevo."),

  // Errores por campo: salen al salir del campo o al enviar, nunca al teclear.
  errorDestino: t("ayuda", "Escribe a dónde quieres ir."),
  errorEpoca: t("ayuda", "Escribe la época del año o elige fechas concretas."),
  errorFechas: t("ayuda", "Elige la fecha de ida y la de vuelta."),
  errorFechasOrden: t("ayuda", "La fecha de vuelta tiene que ser posterior a la de ida. Corrígela y vuelve a pulsar Continuar."),
  errorDias: t("ayuda", "Pon un número de días entre 1 y 60."),
  errorEdad: t("ayuda", "Pon una edad entre 0 y 120 años."),
  errorPresupuesto: t("ayuda", "Pon un presupuesto mayor que 0."),
  errorAlojamiento: t("ayuda", "Escribe la dirección del alojamiento o desmarca la casilla."),

  etiquetaDestino: t("titulo", "Destino o tipo de viaje"),
  ayudaDestino: t("ayuda", "Un destino («Roma») o un tipo de viaje («playa tranquila»). Vale un país, una región o varios países: te propondremos ciudades."),
  usarEpoca: t("titulo", "Usar una época del año"),
  etiquetaPresupuesto: t("titulo", "Presupuesto total (€)"),
  ayudaPresupuesto: t("ayuda", "Presupuesto total del viaje, no por persona."),
  leyendaTransporte: t("titulo", "¿Cómo te moverías entre ciudades?"),
  ayudaTransporte: t("ayuda", "Solo cuenta si el destino es un país, una región o varios países: así elegimos los traslados. Si no marcas ninguna, vale cualquiera."),
  ayudaIntereses: t("ayuda", "Marca hasta 3; si no marcas ninguno, el plan sale como siempre."),
  avisoIntereses: t("ayuda", "Puedes marcar hasta 3 intereses"),
  leyendaAlojamiento: t("titulo", "Alojamiento (opcional, solo si ya lo has reservado)"),
  tengoAlojamiento: t("titulo", "Ya tengo alojamiento reservado"),
  ayudaRitmoTranquilo: t("ayuda", "Menos paradas cada día"),
  ayudaRitmoNormal: t("ayuda", "El ritmo de siempre"),
  ayudaRitmoIntenso: t("ayuda", "Más paradas cada día"),
} as const;
