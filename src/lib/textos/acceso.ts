import { t } from "./tipos";

// Textos del acceso con código (PanelAcceso). Sin «dueño del producto»: quien
// entra es de la familia y no tiene a quién avisar; la salida es pedir otro código.
export const TEXTOS_ACCESO = {
  introCorreo: t("ayuda", "Para pedir el plan hace falta confirmar tu correo. Lo que has escrito no se pierde."),
  etiquetaCorreo: t("titulo", "Tu correo"),
  ayudaCorreo: t("ayuda", "Solo funcionan los correos autorizados de la familia. Te enviaremos un código por correo."),
  pedirCodigo: t("boton", "Pedir código de acceso"),
  enviandoCodigo: t("estado", "Enviando…"),
  errorEnvio: t("error", "No se ha podido enviar el código. Vuelve a intentarlo en un momento."),
  errorEnvioRed: t("error", "No se ha podido enviar el código. Comprueba tu conexión y vuelve a intentarlo."),
  tituloCodigo: t("titulo", "Escribe tu código"),
  enviadoA: t("estado", "Te hemos enviado un código a"),
  inicioSesion: t("ayuda", "Este código es un inicio de sesión: crea tu cuenta la primera vez y la reconoce las siguientes."),
  etiquetaCodigo: t("titulo", "Código de acceso"),
  ayudaCodigo: t("ayuda", "Puedes pegar el código o dejar que el móvil lo rellene. Caduca en una hora y es de un solo uso."),
  resumenAyuda: t("titulo", "¿No te llega el código?"),
  ayudaCorreoLlega: t("ayuda", "El código llega en un correo que empieza por «Tu código de acceso», sin ningún enlace que abrir."),
  ayudaEnlace: t("ayuda", "Si te llega un enlace en vez de un código, pide otro código y vuelve a intentarlo."),
  ayudaReenvio: t("ayuda", "Puedes pedir otro código cada 60 segundos."),
  entrar: t("boton", "Entrar y pedir el plan"),
  comprobando: t("estado", "Comprobando…"),
  codigoIncompleto: t("error", "El código está incompleto: revísalo en el correo y vuelve a escribirlo"),
  codigoIncorrecto: t("error", "Ese código no es correcto, ha caducado o ya se ha usado. Puedes volver a intentarlo o pedir uno nuevo."),
  errorComprobarRed: t("error", "No se ha podido comprobar el código. Comprueba tu conexión y vuelve a intentarlo."),
  pedirOtro: t("boton", "Pedir otro código"),
  enviandoOtro: t("estado", "Enviando otro código…"),
  listoParaPedirOtro: t("estado", "Ya puedes pedir otro código"),
  usarOtroCorreo: t("boton", "Usar otro correo"),
  codigoCaducado: t("error", "El código ha caducado. Pide otro con tu correo y vuelve a intentarlo."),
} as const;
