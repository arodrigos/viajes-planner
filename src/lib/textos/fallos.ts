import { t } from "./tipos";
import type { MotivoFallo } from "@/lib/cola/motivos";

// Lo que ve la persona cuando un viaje no se ha podido preparar. Nunca el
// detalle técnico: ese va solo al registro del trabajador.
export const TEXTOS_FALLOS = {
  "tiempo-agotado": t("error", "La preparación ha tardado demasiado y se ha cortado. Vuelve a intentarlo."),
  "servicio-externo": t("error", "Un servicio que necesitamos no ha respondido a tiempo. Vuelve a intentarlo."),
  "modelo-fallo": t("error", "El asistente que prepara el plan no ha podido terminar. Vuelve a intentarlo."),
  "plan-invalido": t("error", "El plan que se ha preparado no era válido. Planea un viaje nuevo y revisa los datos."),
  "intentos-agotados": t("error", "Hemos probado varias veces y no ha salido. Vuelve a intentarlo."),
  "datos-invalidos": t("error", "Los datos del viaje no se pueden preparar tal como están. Revisa los datos y planea un viaje nuevo."),
} as const satisfies Record<MotivoFallo, ReturnType<typeof t>>;
