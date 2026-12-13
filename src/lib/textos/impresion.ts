import { t } from "./tipos";

// imp-ac*: textos de «Imprimir el plan». Las ayudas de según qué dispositivo
// viven en lib/plan/ayudaImpresion.ts porque su texto es parte del criterio.
export const TEXTOS_IMPRESION = {
  grupoMenu: t("titulo", "Llevar el plan"),
  imprimirDia: t("boton", "Imprimir este día"),
  imprimirTodo: t("boton", "Imprimir todo el viaje"),
  imprimir: t("boton", "Imprimir o guardar PDF"),
  telefono: t("estado", "Teléfono"),
  copiarEnlace: t("boton", "Copiar enlace"),
  enlaceCopiado: t("estado", "Enlace copiado"),
  queImprimir: t("titulo", "Qué imprimir"),
  esteDia: t("enlace", "Este día"),
  todoElViaje: t("enlace", "Todo el viaje"),
  volver: t("enlace", "Volver al plan"),
  entraParaImprimir: t("vacio", "Entra para imprimir este plan"),
  entrar: t("boton", "Entrar"),
  diaNoExiste: t("vacio", "Ese día no existe en este plan"),
  diaSinParadas: t("vacio", "Día sin paradas"),
  impresoEl: t("estado", "Impreso el"),
  version: t("estado", "versión"),
} as const;
