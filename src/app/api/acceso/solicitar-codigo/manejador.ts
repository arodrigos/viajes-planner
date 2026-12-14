import { NextResponse } from "next/server";
import { z } from "zod";
import { leerCuerpoJson } from "@/lib/api/cuerpo";
import { clienteServicio } from "@/lib/db/cliente";
import { permitirSolicitudCodigo } from "@/lib/auth/limiteSolicitudes";
import { clienteAnonimo } from "@/lib/db/cliente";
import { conEsperaMinima, procesarSolicitudCodigo, type TipoRechazoAuth } from "@/lib/auth/solicitarCodigo";

// #387: igual en las dos ramas (autorizado o no) y por encima de lo que tarda Supabase en enviar.
export const ESPERA_MINIMA_MS = 1200;

export const MENSAJE_CODIGO_SOLICITADO =
  "Si tu correo está autorizado, te llegará un código en un minuto. Si no te llega, espera un minuto y vuelve a pedirlo.";

const RESPUESTA_UNIFORME = () => NextResponse.json({ ok: true, mensaje: MENSAJE_CODIGO_SOLICITADO });

// Lo que se habría devuelto si la respuesta no tuviera que ser uniforme.
// Solo va al log: operación distingue límite, dirección rechazada y fallo sin
// que el cliente lo pueda ver.
const HTTP_EQUIVALENTE: Record<TipoRechazoAuth, 429 | 400 | 502> = {
  "limite-envios": 429,
  "correo-invalido": 400,
  "fallo-envio": 502,
};

// pantalla-ac8(d): "enviado", "correo-no-permitido" y cualquier rechazo de
// Auth devuelven EXACTAMENTE la misma respuesta -mismo estado, mismo cuerpo-,
// así que no hay forma de distinguir desde fuera si un correo está en la
// lista blanca (un 429 o un 400 solo para autorizados lo delataría). Solo
// "configuracion-invalida" (lista blanca vacía, error del operador, nunca
// depende del correo pedido) se queda como 500 real.
const Cuerpo = z.object({ email: z.string().min(1).max(254) });

// Solo lo pone el CI: los e2e piden código muchas veces con el mismo correo y el
// límite propio (1 cada 60 s) les dejaría sin correo nuevo. En Vercel se ignora
// aunque alguien la defina: sin el límite, un script agotaría el cupo de correo.
const SIN_LIMITE_PROPIO = () => !process.env.VERCEL && process.env.SOLICITUD_CODIGO_SIN_LIMITE === "1";

export async function POST(request: Request) {
  const leido = await leerCuerpoJson(request);
  const cuerpo = "respuesta" in leido ? null : Cuerpo.safeParse(leido.cuerpo);
  if (!cuerpo?.success) return NextResponse.json({ error: "peticion-invalida" }, { status: 400 });
  const { email } = cuerpo.data;

  const resultado = await conEsperaMinima(
    procesarSolicitudCodigo(clienteAnonimo(), email, SIN_LIMITE_PROPIO() ? undefined : (correo) => permitirSolicitudCodigo(clienteServicio(), correo)),
    ESPERA_MINIMA_MS,
  );

  switch (resultado.estado) {
    case "rechazado-por-auth":
      // Nunca error.message ni el correo: llevan la dirección y detalles del proveedor.
      console.warn({
        evento: "solicitar-codigo-rechazado",
        tipo: resultado.tipo,
        http_equivalente: HTTP_EQUIVALENTE[resultado.tipo],
        status: resultado.status,
        code: resultado.code,
      });
      return RESPUESTA_UNIFORME();
    case "enviado":
    case "correo-no-permitido":
    case "limitado-propio":
      return RESPUESTA_UNIFORME();
    case "configuracion-invalida":
      // El motivo nombra la variable de entorno: solo al log del servidor.
      console.error(`solicitar-codigo: configuración inválida: ${resultado.motivo}`);
      return NextResponse.json({ error: "No se puede pedir el código ahora" }, { status: 500 });
  }
}
