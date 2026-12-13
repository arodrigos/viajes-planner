import type { SupabaseClient } from "@supabase/supabase-js";
import type { ContextoRuta } from "@/lib/api/contexto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSesion } from "@/lib/auth/sesion";
import { clienteServicio } from "@/lib/db/cliente";
import { rolEnPlan } from "@/lib/plan/propiedad";
import { analizarListaSitios, type EstadoLinea } from "@/lib/sitios/importar";

// Tope del texto pegado: 20 sitios de 80 caracteres caben de sobra, y lo que
// pase de aquí no es una lista de sitios.
export const TEXTO_MAX_BYTES = 10 * 1024;

const Cuerpo = z.object({ version_base: z.number().int().min(1), dia: z.number().int().min(0).default(0), texto: z.string() });

function error(status: number, codigo: string, mensaje: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: codigo, mensaje, ...extra }, { status });
}

// Estado vigente del plan, para que el 409 deje a la hoja recalcular su vista
// previa sin cerrarse.
async function estadoActual(supabase: SupabaseClient, planId: string) {
  const { data: pv } = await supabase.from("plan_versiones").select("id, version").eq("plan_id", planId).order("version", { ascending: false }).limit(1).maybeSingle();
  if (!pv) return { version: 0, existentes: [] as string[], pendientes: 0 };
  const { data: paradas } = await supabase.from("paradas").select("nombre, resolucion").eq("plan_version_id", pv.id).eq("propia", true);
  const filas = (paradas ?? []) as { nombre: string; resolucion: unknown }[];
  return { version: pv.version as number, existentes: filas.map((p) => p.nombre), pendientes: filas.filter((p) => p.resolucion === null).length };
}

// Importa una lista de sitios (uno por línea) como sitios propios, en una sola
// versión nueva. El servidor no se fía de la vista previa del cliente: vuelve a
// analizar el texto con la misma función contra el estado actual del plan.
export async function POST(request: NextRequest, ctx: ContextoRuta<"/api/plan/[id]/sitios/importar">) {
  const sesion = await requireSesion(request);
  if (sesion instanceof Response) return sesion;
  const { id } = await ctx.params;
  const supabase = clienteServicio();

  const rol = await rolEnPlan(supabase, id, sesion);
  if (rol === null) return error(404, "no-encontrado", "No se ha encontrado el plan.");
  if (rol.rol !== "duenyo") return error(403, "sin-permiso", "Solo quien creó el viaje puede importar sitios.");

  const bruto = await request.text();
  if (new TextEncoder().encode(bruto).length > TEXTO_MAX_BYTES + 512) return error(413, "texto-demasiado-largo", "La lista es demasiado larga.");
  let json: unknown;
  try {
    json = JSON.parse(bruto);
  } catch {
    return error(400, "cuerpo-invalido", "La petición no es válida.");
  }
  const cuerpo = Cuerpo.safeParse(json);
  if (!cuerpo.success) return error(400, "cuerpo-invalido", "La petición no es válida.");
  if (new TextEncoder().encode(cuerpo.data.texto).length > TEXTO_MAX_BYTES) return error(413, "texto-demasiado-largo", "La lista es demasiado larga.");

  try {
    const actual = await estadoActual(supabase, id);
    if (actual.version !== cuerpo.data.version_base) {
      return error(409, "version-desfasada", "El plan ha cambiado mientras pegabas la lista.", actual);
    }
    const { lineas } = analizarListaSitios(cuerpo.data.texto, actual);
    const nombres = lineas.filter((l) => l.estado === "se-anade").map((l) => l.nombre as string);
    const rechazados = lineas.filter((l) => l.estado !== "se-anade").map((l) => ({ linea: l.original, estado: l.estado as EstadoLinea }));
    if (nombres.length === 0) return error(400, "nada-que-anadir", "Ninguna línea se puede añadir.");

    const { data, error: fallo } = await supabase.rpc("importar_sitios_propios", { p_plan_id: id, p_version_base: cuerpo.data.version_base, p_dia_index: cuerpo.data.dia, p_nombres: nombres });
    if (fallo) {
      if (fallo.code === "23505" || fallo.message.includes("version-desfasada")) {
        return error(409, "version-desfasada", "El plan ha cambiado mientras pegabas la lista.", await estadoActual(supabase, id));
      }
      if (fallo.message.includes("demasiados-pendientes")) {
        return error(409, "demasiados-pendientes", "Ya hay demasiados sitios esperando a que los busquemos.", await estadoActual(supabase, id));
      }
      if (fallo.message.includes("dia-invalido")) return error(400, "cuerpo-invalido", "Ese día no existe en el plan.");
      throw new Error(fallo.message);
    }
    const fila = (data as { version: number }[] | null)?.[0];
    if (!fila) throw new Error("la función no devolvió la versión nueva");
    // Solo se devuelven nombres aceptados: el texto pegado no se guarda ni se registra.
    return NextResponse.json({ anadidos: nombres, rechazados, version: fila.version }, { status: 201 });
  } catch (fallo) {
    const detalle = (fallo instanceof Error ? fallo.message : "error desconocido").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "<id>").slice(0, 300);
    console.error("POST /api/plan/[id]/sitios/importar:", detalle);
    return error(500, "error-interno", "No se han podido añadir los sitios.");
  }
}
