import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { correoPermitido } from "./allowlist";
import type { Sesion } from "./sesion";

// Misma puerta que requireSesion (sesión + lista blanca), pero para páginas de
// servidor: no hay NextRequest, las cookies vienen de next/headers. Devuelve
// null en vez de una Response porque la página decide qué pintar.
export async function obtenerSesionServidor(): Promise<Sesion | null> {
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error("Faltan SUPABASE_URL o SUPABASE_ANON_KEY en el entorno");
  const almacen = await cookies();
  const supabase = createServerClient(url, anon, {
    // Solo lectura: renovar cookies aquí no es posible y ya lo hace el middleware.
    cookies: { getAll: () => almacen.getAll(), setAll: () => {} },
  });
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const email = data.user.email ?? "";
  return correoPermitido(email) ? { usuarioId: data.user.id, email } : null;
}
