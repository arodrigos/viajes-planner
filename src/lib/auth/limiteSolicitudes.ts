import "server-only";
import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

// El correo se guarda solo como HMAC con la clave de servicio: sin ella no se
// recupera la dirección ni probando una lista de correos conocidos.
export function hashCorreo(correo: string, clave: string): string {
  return createHmac("sha256", clave).update(correo.trim().toLowerCase()).digest("hex");
}

// seg-ac2: true si la solicitud cabe (1 cada 60 s y 5 por hora, decidido en
// la base con bloqueo por hash). Si la base falla se deja pasar: el límite de
// Auth sigue ahí y bloquear el acceso de la familia por un fallo nuestro es
// peor. atajo: fail-open, revisar si el cupo de correo vuelve a agotarse.
export async function permitirSolicitudCodigo(servicio: SupabaseClient, correo: string): Promise<boolean> {
  const clave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!clave) return true;
  const { data, error } = await servicio.rpc("registrar_solicitud_codigo", { p_correo_hash: hashCorreo(correo, clave) });
  if (error) {
    console.error("[solicitar-codigo] no se pudo aplicar el límite propio:", error.code ?? "sin-codigo");
    return true;
  }
  return data !== false;
}

// Las filas de más de 24 h ya no cuentan para el límite: las barre el
// trabajador desde su tick, porque el job que aplica migraciones rechaza
// cualquier `delete from` dentro de una función SQL.
export async function barrerSolicitudesCodigo(servicio: SupabaseClient, ahora: Date = new Date()): Promise<void> {
  const { error } = await servicio
    .from("solicitudes_codigo")
    .delete()
    .lt("creado_en", new Date(ahora.getTime() - 24 * 60 * 60 * 1000).toISOString());
  if (error) throw new Error(`No se pudo barrer solicitudes_codigo: ${error.message}`);
}
