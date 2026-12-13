import type { ContextoRuta } from "@/lib/api/contexto";
import { NextRequest, NextResponse } from "next/server";
import { requireSesion } from "@/lib/auth/sesion";
import { clienteServicio } from "@/lib/db/cliente";
import { reintentarTrabajo } from "@/lib/cola/reintentar";
import { esUuid } from "@/lib/gastos/validar";

const error = (status: number, codigo: string, mensaje: string, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error: codigo, mensaje, ...extra }, { status });

// El trabajo ajeno o inexistente responde 404 igual que GET: no se confirma
// que un identificador existe si no es del usuario (ASVS 8.2.1).
export async function POST(request: NextRequest, ctx: ContextoRuta<"/api/trabajos/[id]/reintentar">) {
  const sesion = await requireSesion(request);
  if (sesion instanceof Response) return sesion;

  const { id } = await ctx.params;
  if (!esUuid(id)) return error(404, "no-encontrado", "No hemos encontrado este viaje.");

  const r = await reintentarTrabajo(clienteServicio(), id, sesion.usuarioId);
  switch (r.estado) {
    case "creado":
      return NextResponse.json({ trabajoId: r.trabajoId }, { status: 201 });
    case "no-existe":
      return error(404, "no-encontrado", "No hemos encontrado este viaje.");
    case "no-reintentable":
      return error(409, "no-reintentable", "Este viaje no se puede volver a preparar tal como está.");
    case "ya-reintentado":
      return error(409, "ya-reintentado", "Este viaje ya se está preparando de nuevo.", { trabajoId: r.trabajoId });
    case "limite":
      return error(429, "limite-por-hora", "Has preparado demasiados viajes en la última hora.", { reintentarDesde: r.reintentarDesde });
  }
}
