import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CADUCIDAD_HORAS } from "./config";
import { porcentajeParaEtapa } from "./etapas";
import { esReintentable, MOTIVOS, type MotivoFallo } from "./motivos";
import { TEXTOS_FALLOS } from "@/lib/textos/fallos";

export interface MotivoPublico {
  codigo: MotivoFallo;
  texto: string;
  reintentable: boolean;
}

export interface EstadoTrabajo {
  id: string;
  estado: string;
  etapa: string | null;
  porcentaje: number;
  // En un fallido (no descartado) es el motivo de lista cerrada con su texto; en
  // pausado y caducado, el texto de siempre. Nunca ultimo_error ni el detalle
  // saneado que guarda el trabajador: eso va solo al registro.
  motivo: string | MotivoPublico | null;
  creado_en: string;
  falladoEn: string | null;
  // Id del trabajo creado al reintentar este; ausente si no se ha reintentado.
  reintentadoComo: string | null;
  intentos: number;
  // vista-ac1: un trabajo pausado por cuota necesita su hora de reanudación
  // para explicarse, no solo el motivo.
  reintento_no_antes_de: string | null;
  // final-ac1: el trabajador ya escribe esta columna al completar
  // (procesarTrabajo.ts); faltaba pedirla aquí para que la pantalla de
  // progreso pudiera enlazar al plan. Nulo en cualquier estado que no sea
  // "completado", y también en un "completado" escrito antes de esta tanda.
  plan_id: string | null;
  // Medios elegidos para el resumen de la espera; vacío = cualquier medio.
  transporte: string[];
  // Destino pedido, para el título de la espera; null si los criterios no lo traen.
  destino: string | null;
  // dmc-ac5: las razones de un trabajo descartado y los criterios con los que
  // se pidió, para que «Cambiar el viaje» los precargue. Solo salen aquí, de
  // la ruta ya filtrada por dueño: otro usuario recibe el mismo 404 que ante un
  // trabajo inexistente.
  inviable: { razones: { codigo: string; texto: string }[]; sugerencias: string[] } | null;
  criterios_inviable: unknown | null;
}

function transporteDe(criterios: unknown): string[] {
  const t = (criterios as { transporte?: unknown } | null)?.transporte;
  return Array.isArray(t) ? t.filter((m): m is string => typeof m === "string") : [];
}

function destinoDe(criterios: unknown): string | null {
  const d = (criterios as { destino_o_tipo?: unknown } | null)?.destino_o_tipo;
  return typeof d === "string" && d.trim() ? d : null;
}

// Un fallido anterior a la migración 040 no tiene motivo_fallo: se trata como
// un fallo del modelo (reintentable), nunca se enseña el texto libre antiguo.
function motivoPublico(codigo: unknown): MotivoPublico {
  const c = (MOTIVOS as readonly string[]).includes(codigo as string) ? (codigo as MotivoFallo) : "modelo-fallo";
  return { codigo: c, texto: TEXTOS_FALLOS[c].texto, reintentable: esReintentable(c) };
}

const MOTIVO_CADUCADO = "el trabajador no ha recogido el trabajo a tiempo";

// acceso-ac3: un trabajo que nadie toma caduca con motivo en vez de girar
// indefinidamente. Se comprueba en el momento de leer (no hay un cron
// aparte para esto): si sigue "encolado" pasada CADUCIDAD_HORAS desde su
// creación, se marca "caducado" aquí mismo antes de responder.
// borrar-ac1: un trabajo eliminado (marcado) deja de poder consultarse aquí
// -uno de los tres sitios que el borrado marcado obliga a filtrar, junto a
// listarViajes y planPerteneceAUsuario.
export async function obtenerTrabajo(
  supabase: SupabaseClient,
  id: string,
  usuarioId: string,
): Promise<EstadoTrabajo | null> {
  const { data, error } = await supabase
    .from("trabajos")
    .select("id, estado, etapa, motivo, creado_en, reintento_no_antes_de, plan_id, criterios, inviable, motivo_fallo, fallado_en, intentos")
    .eq("id", id)
    .eq("usuario_id", usuarioId)
    .is("eliminado_en", null)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el trabajo: ${error.message}`);
  if (!data) return null;

  if (data.estado === "encolado") {
    const creadoHaceMs = Date.now() - new Date(data.creado_en).getTime();
    if (creadoHaceMs > CADUCIDAD_HORAS * 3_600_000) {
      await supabase.from("trabajos").update({ estado: "caducado", motivo: MOTIVO_CADUCADO }).eq("id", id);
      return {
        id: data.id,
        estado: "caducado",
        etapa: data.etapa,
        porcentaje: porcentajeParaEtapa(data.etapa),
        motivo: MOTIVO_CADUCADO,
        creado_en: data.creado_en,
        falladoEn: null,
        reintentadoComo: null,
        intentos: data.intentos ?? 0,
        reintento_no_antes_de: null,
        plan_id: null,
        transporte: transporteDe(data.criterios),
        destino: destinoDe(data.criterios),
        inviable: null,
        criterios_inviable: null,
      };
    }
  }

  const fallido = data.estado === "fallido";
  let reintentadoComo: string | null = null;
  if (fallido && !data.inviable) {
    const { data: hijo, error: errorHijo } = await supabase.from("trabajos").select("id").eq("reintento_de", id).maybeSingle();
    if (errorHijo) throw new Error(`No se pudo leer el reintento: ${errorHijo.message}`);
    reintentadoComo = (hijo?.id as string | undefined) ?? null;
  }

  return {
    id: data.id,
    estado: data.estado,
    etapa: data.etapa,
    porcentaje: porcentajeParaEtapa(data.etapa),
    motivo: fallido ? (data.inviable ? null : motivoPublico(data.motivo_fallo)) : data.motivo,
    creado_en: data.creado_en,
    falladoEn: fallido ? data.fallado_en ?? null : null,
    reintentadoComo,
    intentos: data.intentos ?? 0,
    reintento_no_antes_de: data.reintento_no_antes_de,
    plan_id: data.plan_id,
    transporte: transporteDe(data.criterios),
    destino: destinoDe(data.criterios),
    inviable: data.inviable ?? null,
    criterios_inviable: data.inviable ? data.criterios : null,
  };
}
