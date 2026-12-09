// compartir-ui: textos de la sección «Compartir» del dueño y de la vista del
// invitado. Los errores de la invitación los trae la API ya redactados.
export const TEXTOS_COMPARTIR = {
  titulo: "Compartir",
  ayuda: "Solo correos que ya pueden entrar en viajes. Verán el plan y tus notas, pero no tu presupuesto ni el alojamiento, y no podrán cambiarlo.",
  campo: "Correo de la persona",
  invitar: "Invitar",
  invitando: "Invitando…",
  conAcceso: "Con acceso",
  vacio: "Todavía no lo has compartido con nadie",
  quitar: "Quitar acceso",
  // Nombra el correo y la consecuencia: quien confirma sabe a quién se lo quita.
  confirmarQuitar: (correo: string) => `¿Quitar el acceso a ${correo}? Dejará de ver este plan y su copia guardada se borrará cuando vuelva a abrirlo con conexión.`,
  cancelar: "Cancelar",
  confirmarQuitarBoton: "Sí, quitar acceso",
  quitando: "Quitando…",
  errorLista: "No se ha podido cargar quién tiene acceso. Vuelve a intentarlo en un momento.",
  errorGenerico: "No se ha podido completar la acción. Vuelve a intentarlo en un momento.",
  cabeceraInvitado: "Compartido contigo · solo lectura",
  etiquetaViaje: "Compartido contigo",
  accesoRetirado: "Ya no tienes acceso a este plan. Quien lo creó ha dejado de compartirlo.",
  irAMisViajes: "Ir a Mis viajes",
} as const;
