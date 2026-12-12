import { eventosSeguros } from "@/lib/eventos/seguridad";
import { curiosidadesSeguras, guiaSegura } from "@/lib/guia/seguridad";
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { idsExternosVisitados } from "./visitas";
import type { Alternativa, AnclaAlojamiento, Dia, EtapaPlan, Franja, Lugar, Parada, Plan, Procedencia, Recomendacion, TrasladoPlan } from "./tipos";
import type { CiudadEfectiva } from "@/lib/lugares/ciudad";
import { fotoSegura } from "@/lib/lugares/urlFoto";

// Lo que se lee de la base pasa por el saneado: un item manipulado en la tabla
// no llega al plan.
function curiosidadesSegurasDe(bruto: Parada["curiosidades"] | null | undefined): { curiosidades?: Parada["curiosidades"] } {
  const segura = curiosidadesSeguras(bruto);
  return segura ? { curiosidades: segura } : {};
}

// Forma en la que se guardan los días dentro de plan_versiones.dias: todo
// menos las paradas, que tienen su propia tabla porque procedencias y
// visitas (bloques posteriores) necesitan referenciarlas una a una.
interface DiaAlmacenado {
  fecha: string;
  ancla_alojamiento?: AnclaAlojamiento;
  franjas: Franja[];
  etapa?: number;
}

// Limpieza de mejor esfuerzo: sus errores se ignoran a propósito para no
// tapar el fallo original de la inserción que la dispara. Se borran las
// paradas por si el fallo fue en las alternativas, y las procedencias huérfanas.
async function retirarVersionIncompleta(supabase: SupabaseClient, planVersionId: string, procedenciaIds: string[]): Promise<void> {
  const { data: paradas } = await supabase.from("paradas").select("id").eq("plan_version_id", planVersionId);
  const paradaIds = (paradas ?? []).map((p) => p.id as string);
  if (paradaIds.length > 0) {
    await supabase.from("paradas_alternativas").delete().in("parada_id", paradaIds);
    await supabase.from("paradas").delete().eq("plan_version_id", planVersionId);
  }
  await supabase.from("plan_versiones").delete().eq("id", planVersionId);
  if (procedenciaIds.length > 0) await supabase.from("procedencias").delete().in("id", procedenciaIds);
}

// Columnas de una parada que dependen de su contenido (no de su sitio en la
// versión): las comparten guardarPlan y la sustitución, para que una parada
// retocada se escriba igual que una guardada entera.
export function camposDeParada(parada: Parada): Record<string, unknown> {
  return {
    nombre: parada.nombre,
    descripcion: parada.descripcion,
    lat: parada.coordenadas?.lat ?? null,
    lon: parada.coordenadas?.lon ?? null,
    duracion_min: parada.duracion_min,
    prioridad: parada.prioridad,
    categoria: parada.categoria ?? null,
    lugar: parada.lugar ?? null,
    foto: fotoSegura(parada.foto) ?? null,
    resolucion: parada.resolucion ?? null,
    foto_intentada_en: parada.foto_intentada_en ?? null,
    motivo: parada.motivo ?? null,
    coste: parada.coste ?? null,
    guia: parada.guia ?? null,
    curiosidades: parada.curiosidades ?? null,
    guia_intentada_en: parada.guia_intentada_en ?? null,
    guia_formato: parada.guia_formato ?? null,
    alternativas_intentadas_en: parada.alternativas_intentadas_en ?? null,
    nota: parada.nota ?? null,
    propia: parada.propia ?? false,
  };
}

// `categoria` es opcional en el tipo (la parada sustituida que sustituir.ts
// convierte en alternativa puede no tenerla) pero la columna es NOT NULL:
// mismo "otro" de reserva que usa el enum para la parada sin categoría.
export function filaDeAlternativa(alternativa: Alternativa, paradaId: string): Record<string, unknown> {
  return {
    parada_id: paradaId,
    origen: alternativa.origen,
    nombre: alternativa.nombre,
    descripcion: alternativa.descripcion,
    motivo: alternativa.motivo,
    duracion_min: alternativa.duracion_min,
    categoria: alternativa.categoria ?? "otro",
    lat: alternativa.coordenadas?.lat ?? null,
    lon: alternativa.coordenadas?.lon ?? null,
    lugar: alternativa.lugar ?? null,
    foto: fotoSegura(alternativa.foto) ?? null,
    guia: alternativa.guia ?? null,
    curiosidades: alternativa.curiosidades ?? null,
    guia_intentada_en: alternativa.guia_intentada_en ?? null,
    guia_formato: alternativa.guia_formato ?? null,
    motivo_parada: alternativa.motivo_parada ?? null,
    coste_parada: alternativa.coste_parada ?? null,
  };
}

export async function guardarPlan(supabase: SupabaseClient, plan: Plan): Promise<{ version: number }> {
  // ciu-ac1: `ciudad` solo se incluye en el upsert cuando el plan la trae
  // -- omitir la clave (en vez de escribir null) deja intacta la ciudad ya
  // guardada de una versión anterior cuando este guardado no la recalculó.
  const { error: errorPlan } = await supabase
    .from("planes")
    .upsert({ id: plan.id, destino: plan.destino, ...(plan.ciudad !== undefined ? { ciudad: plan.ciudad } : {}) }, { onConflict: "id" });
  if (errorPlan) throw new Error(`No se pudo guardar el plan: ${errorPlan.message}`);

  const { data: versionesPrevias, error: errorVersiones } = await supabase
    .from("plan_versiones")
    .select("version")
    .eq("plan_id", plan.id)
    .order("version", { ascending: false })
    .limit(1);
  if (errorVersiones) throw new Error(`No se pudo leer la versión previa: ${errorVersiones.message}`);
  const siguienteVersion = (versionesPrevias?.[0]?.version ?? 0) + 1;

  const diasAlmacenados: DiaAlmacenado[] = plan.dias.map((dia) => ({
    fecha: dia.fecha,
    ancla_alojamiento: dia.ancla_alojamiento,
    franjas: dia.franjas,
    ...(dia.etapa !== undefined ? { etapa: dia.etapa } : {}),
  }));

  const { data: versionInsertada, error: errorInsertarVersion } = await supabase
    .from("plan_versiones")
    .insert({
      plan_id: plan.id,
      version: siguienteVersion,
      personas: plan.personas,
      dias: diasAlmacenados,
      avisos: plan.avisos ?? [],
      recomendaciones: plan.recomendaciones ?? [],
      // etapas-pais: null en los viajes de una sola ciudad.
      etapas: plan.etapas ?? null,
      traslados: plan.traslados ?? null,
      // eventos: una versión nueva (p. ej. tras sustituir una parada) conserva los de la anterior.
      eventos: plan.eventos ?? null,
      eventos_intentados_en: plan.eventos_intentados_en ?? null,
    })
    .select("id")
    .single();
  if (errorInsertarVersion || !versionInsertada) {
    throw new Error(`No se pudo crear la versión del plan: ${errorInsertarVersion?.message}`);
  }
  const planVersionId = versionInsertada.id as string;

  // alr-ac1: los ids de procedencias y paradas se generan aquí para poder
  // insertar cada tabla con UNA petición de array, sin esperar a que
  // PostgREST devuelva los ids ni depender del orden de su respuesta. Así el
  // número de peticiones es constante (≤ 6) sea cual sea el tamaño del plan.
  const filasProcedencias: { id: string; fuente: string }[] = [];
  const filasParadas: Record<string, unknown>[] = [];
  const filasAlternativas: Record<string, unknown>[] = [];

  for (const [diaIndex, dia] of plan.dias.entries()) {
    for (const parada of dia.paradas) {
      // El CHECK de `procedencias.fuente` solo admite 'propuesto-sin-verificar'
      // (migración 005); la procedencia real ('osm'/'wikipedia') se deriva al
      // LEER a partir de `lugar`, nunca se escribe aquí -- aunque `parada`
      // venga de un `recuperarPlan` previo (sustituirParada) con `procedencia`
      // ya derivada a 'osm'/'wikipedia', lo que se guarda es siempre el valor
      // fijo que el CHECK acepta.
      const procedenciaId = crypto.randomUUID();
      const paradaId = crypto.randomUUID();
      filasProcedencias.push({ id: procedenciaId, fuente: "propuesto-sin-verificar" });
      filasParadas.push({
        id: paradaId,
        id_externo: parada.id,
        plan_version_id: planVersionId,
        dia_index: diaIndex,
        franja_id: parada.franja_id,
        procedencia_id: procedenciaId,
        ...camposDeParada(parada),
      });

      // alt-ac3: solo las alternativas que ya pasaron el filtro de
      // equivalencia llegan aquí (resolverAlternativasPlan) -- se guardan
      // todas tal cual, sin ningún filtro adicional en el repositorio.
      // `categoria` es opcional en el tipo (p. ej. la parada sustituida que
      // sustituir.ts convierte en alternativa puede no tenerla si el modelo
      // nunca la dio), pero la columna es NOT NULL: mismo "otro" de reserva
      // que ya usa el enum para la parada sin categoría.
      // Sin nombres repetidos por parada: los planes ya duplicados por el
      // defecto anterior se limpian solos en su siguiente versión.
      const nombresVistos = new Set<string>();
      for (const alternativa of parada.alternativas ?? []) {
        const clave = alternativa.nombre.trim().toLowerCase();
        if (nombresVistos.has(clave)) continue;
        nombresVistos.add(clave);
        filasAlternativas.push(filaDeAlternativa(alternativa, paradaId));
      }
    }
  }

  // Orden fijo por las FK: procedencias → paradas → alternativas. Sin filas
  // no se pide nada (un insert de array vacío sería una petición inútil).
  // Si cualquier inserción falla, la versión ya creada se retira: sin ello
  // recuperarPlan serviría la versión más reciente, que quedaría a medias,
  // en vez de la anterior completa.
  try {
    if (filasProcedencias.length > 0) {
      const { error } = await supabase.from("procedencias").insert(filasProcedencias);
      if (error) throw new Error(`No se pudo guardar la procedencia: ${error.message}`);
    }
    if (filasParadas.length > 0) {
      const { error } = await supabase.from("paradas").insert(filasParadas);
      if (error) throw new Error(`No se pudieron guardar las paradas: ${error.message}`);
    }
    if (filasAlternativas.length > 0) {
      const { error } = await supabase.from("paradas_alternativas").insert(filasAlternativas);
      if (error) throw new Error(`No se pudieron guardar las alternativas: ${error.message}`);
    }
  } catch (fallo) {
    await retirarVersionIncompleta(supabase, planVersionId, filasProcedencias.map((f) => f.id));
    throw fallo;
  }

  return { version: siguienteVersion };
}

export const COLUMNAS_ALTERNATIVA =
  "id, parada_id, origen, nombre, descripcion, motivo, duracion_min, categoria, lat, lon, lugar, foto, guia, curiosidades, guia_intentada_en, guia_formato, motivo_parada, coste_parada";

export function alternativaDeFila(fila: Record<string, unknown>): Alternativa {
  const lat = fila.lat as number | null;
  const lon = fila.lon as number | null;
  return {
    id: fila.id as string,
    nombre: fila.nombre as string,
    descripcion: fila.descripcion as string,
    motivo: fila.motivo as string,
    duracion_min: fila.duracion_min as number,
    categoria: fila.categoria as Alternativa["categoria"],
    origen: fila.origen as Alternativa["origen"],
    ...(lat !== null && lon !== null ? { coordenadas: { lat, lon } } : {}),
    ...(fila.lugar ? { lugar: fila.lugar as Lugar } : {}),
    ...(fotoSegura(fila.foto as Alternativa["foto"]) ? { foto: fila.foto as Alternativa["foto"] } : {}),
    ...(guiaSegura(fila.guia as Alternativa["guia"]) ? { guia: fila.guia as Alternativa["guia"] } : {}),
    ...(curiosidadesSegurasDe(fila.curiosidades as Alternativa["curiosidades"])),
    ...(fila.guia_intentada_en ? { guia_intentada_en: fila.guia_intentada_en as string } : {}),
    ...(typeof fila.guia_formato === "number" ? { guia_formato: fila.guia_formato } : {}),
    ...(fila.motivo_parada ? { motivo_parada: fila.motivo_parada as string } : {}),
    ...(fila.coste_parada ? { coste_parada: fila.coste_parada as Alternativa["coste_parada"] } : {}),
  };
}

export const COLUMNAS_PARADA =
  "id, id_externo, dia_index, franja_id, nombre, descripcion, lat, lon, duracion_min, prioridad, categoria, lugar, foto, resolucion, motivo, coste, guia, curiosidades, guia_intentada_en, guia_formato, alternativas_intentadas_en, orden, nota, propia, procedencias(fuente)";

export function paradaDeFila(fila: Record<string, unknown>, alternativas: Alternativa[] | undefined, visitada: boolean): Parada {
  const lat = fila.lat as number | null;
  const lon = fila.lon as number | null;
  const lugar = fila.lugar as Lugar | null;
  // lug-ac1: la procedencia PÚBLICA se deriva aquí a partir de
  // `lugar`, nunca de la tabla `procedencias` (su CHECK solo admite
  // 'propuesto-sin-verificar': ver el porqué en tipos.ts).
  const procedencia: Procedencia = lugar ? { fuente: lugar.fuente, url: lugar.url } : { fuente: "propuesto-sin-verificar" };
  return {
    id: fila.id_externo as string,
    franja_id: fila.franja_id as string,
    nombre: fila.nombre as string,
    descripcion: fila.descripcion as string,
    duracion_min: fila.duracion_min as number,
    prioridad: fila.prioridad as number,
    procedencia,
    ...(lat !== null && lon !== null ? { coordenadas: { lat, lon } } : {}),
    ...(fila.categoria ? { categoria: fila.categoria as Parada["categoria"] } : {}),
    ...(lugar ? { lugar } : {}),
    ...(fotoSegura(fila.foto as Parada["foto"]) ? { foto: fila.foto as Parada["foto"] } : {}),
    ...(fila.resolucion ? { resolucion: fila.resolucion as Parada["resolucion"] } : {}),
    ...(fila.motivo ? { motivo: fila.motivo as string } : {}),
    ...(fila.coste ? { coste: fila.coste as Parada["coste"] } : {}),
    ...(guiaSegura(fila.guia as Parada["guia"]) ? { guia: fila.guia as Parada["guia"] } : {}),
    ...(fila.guia_intentada_en ? { guia_intentada_en: fila.guia_intentada_en as string } : {}),
    ...(typeof fila.guia_formato === "number" ? { guia_formato: fila.guia_formato } : {}),
    ...(curiosidadesSegurasDe(fila.curiosidades as Parada["curiosidades"])),
    ...(alternativas && alternativas.length > 0 ? { alternativas } : {}),
    ...(fila.alternativas_intentadas_en ? { alternativas_intentadas_en: fila.alternativas_intentadas_en as string } : {}),
    ...(visitada ? { visitada: true } : {}),
    ...(fila.propia === true ? { propia: true } : {}),
    ...(typeof fila.nota === "string" && fila.nota !== "" ? { nota: fila.nota } : {}),
  };
}

// Última versión de un plan con UNA parada y sus alternativas, para
// sustituir sin leer el plan entero (54 paradas y 134 alternativas tardaban
// segundos en cruzar PostgREST dos veces).
export async function recuperarParadaActual(supabase: SupabaseClient, planId: string, idExterno: string): Promise<Parada | null> {
  const { data: versiones, error: errorVersion } = await supabase
    .from("plan_versiones")
    .select("id")
    .eq("plan_id", planId)
    .order("version", { ascending: false })
    .limit(1);
  if (errorVersion) throw new Error(`No se pudo leer la versión del plan: ${errorVersion.message}`);
  const versionId = versiones?.[0]?.id as string | undefined;
  if (!versionId) return null;

  const { data: filas, error: errorParada } = await supabase
    .from("paradas")
    .select(COLUMNAS_PARADA)
    .eq("plan_version_id", versionId)
    .eq("id_externo", idExterno)
    .limit(1);
  if (errorParada) throw new Error(`No se pudo leer la parada: ${errorParada.message}`);
  const fila = filas?.[0] as unknown as Record<string, unknown> | undefined;
  if (!fila) return null;

  const { data: alternativas, error: errorAlternativas } = await supabase
    .from("paradas_alternativas")
    .select(COLUMNAS_ALTERNATIVA)
    .eq("parada_id", fila.id as string);
  if (errorAlternativas) throw new Error(`No se pudieron leer las alternativas: ${errorAlternativas.message}`);
  return paradaDeFila(fila, ((alternativas ?? []) as unknown as Record<string, unknown>[]).map(alternativaDeFila), false);
}

// Versión nueva = copia hecha en la base (clonar_version_plan) con una sola
// parada reescrita. Si el retoque falla, la copia se retira entera: recuperarPlan
// sirve siempre la versión más reciente y no puede quedarse en una a medias.
export async function reemplazarParadaEnNuevaVersion(supabase: SupabaseClient, planId: string, parada: Parada): Promise<{ version: number }> {
  const { data: copia, error: errorCopia } = await supabase.rpc("clonar_version_plan", { p_plan_id: planId });
  const filaCopia = (copia as { version: number; plan_version_id: string }[] | null)?.[0];
  if (errorCopia || !filaCopia) throw new Error(`No se pudo copiar la versión del plan: ${errorCopia?.message ?? "sin versión previa"}`);

  try {
    const { data: actualizadas, error: errorParada } = await supabase
      .from("paradas")
      .update(camposDeParada(parada))
      .eq("plan_version_id", filaCopia.plan_version_id)
      .eq("id_externo", parada.id)
      .select("id");
    const paradaId = actualizadas?.[0]?.id as string | undefined;
    if (errorParada || !paradaId) throw new Error(`No se pudo reescribir la parada: ${errorParada?.message ?? "no está en la copia"}`);

    const { error: errorBorrado } = await supabase.from("paradas_alternativas").delete().eq("parada_id", paradaId);
    if (errorBorrado) throw new Error(`No se pudieron retirar las alternativas: ${errorBorrado.message}`);
    const nombresVistos = new Set<string>();
    const filas = (parada.alternativas ?? [])
      .filter((a) => {
        const clave = a.nombre.trim().toLowerCase();
        if (nombresVistos.has(clave)) return false;
        nombresVistos.add(clave);
        return true;
      })
      .map((a) => filaDeAlternativa(a, paradaId));
    if (filas.length > 0) {
      const { error: errorInsertar } = await supabase.from("paradas_alternativas").insert(filas);
      if (errorInsertar) throw new Error(`No se pudieron guardar las alternativas: ${errorInsertar.message}`);
    }
  } catch (fallo) {
    const { data: paradas } = await supabase.from("paradas").select("procedencia_id").eq("plan_version_id", filaCopia.plan_version_id);
    await retirarVersionIncompleta(supabase, filaCopia.plan_version_id, (paradas ?? []).map((p) => p.procedencia_id as string));
    throw fallo;
  }
  return { version: filaCopia.version };
}

// Paso de la lectura que falló: la respuesta 500 de /api/plan/[id] lo repite
// para poder reproducir el fallo desde fuera, porque nadie del pipeline lee
// los logs de la función.
export type PasoLecturaPlan = "plan" | "version" | "paradas" | "alternativas" | "visitas" | "presentar";

export class ErrorLecturaPlan extends Error {
  constructor(readonly paso: PasoLecturaPlan, mensaje: string) {
    super(mensaje);
    this.name = "ErrorLecturaPlan";
  }
}

// Orden de lectura de las paradas de un día: franja, después `orden` (el que
// guarda reordenar_dia_plan; nulo al final) y por último id_externo. Con
// `orden` nulo en todas sale exactamente el orden de antes de existir la columna.
export function compararParadasDelDia(ordenFranja: ReadonlyMap<string, number>) {
  return (a: Record<string, unknown>, b: Record<string, unknown>): number => {
    const franjaA = ordenFranja.get(a.franja_id as string) ?? Number.MAX_SAFE_INTEGER;
    const franjaB = ordenFranja.get(b.franja_id as string) ?? Number.MAX_SAFE_INTEGER;
    if (franjaA !== franjaB) return franjaA - franjaB;
    const ordenA = typeof a.orden === "number" ? a.orden : Number.MAX_SAFE_INTEGER;
    const ordenB = typeof b.orden === "number" ? b.orden : Number.MAX_SAFE_INTEGER;
    if (ordenA !== ordenB) return ordenA - ordenB;
    return (a.id_externo as string).localeCompare(b.id_externo as string);
  };
}

export async function recuperarPlan(
  supabase: SupabaseClient,
  planId: string,
  version?: number,
): Promise<Plan | null> {
  // Plan, versión y visitas dependen solo de planId: van en paralelo para no
  // sumar tres viajes a la base en el primer byte de /api/plan (LCP de /plan).
  let consultaVersion = supabase
    .from("plan_versiones")
    .select("id, version, personas, dias, avisos, recomendaciones, etapas, traslados, eventos, eventos_intentados_en")
    .eq("plan_id", planId);
  consultaVersion =
    version === undefined
      ? consultaVersion.order("version", { ascending: false }).limit(1)
      : consultaVersion.eq("version", version);
  // dest-ac4: a través de CUALQUIER versión de este plan, nunca solo de la
  // que se está leyendo -- es lo que hace que la marca sobreviva a una
  // sustitución (nueva versión, mismo id_externo).
  const visitadosPendientes = idsExternosVisitados(supabase, planId).then(
    (ids) => ({ ids, fallo: null as unknown }),
    (fallo: unknown) => ({ ids: new Set<string>(), fallo }),
  );
  const [{ data: planRow, error: errorPlan }, { data: versionRows, error: errorVersion }] = await Promise.all([
    supabase.from("planes").select("id, destino, ciudad").eq("id", planId).maybeSingle(),
    consultaVersion,
  ]);
  if (errorPlan) throw new ErrorLecturaPlan("plan", `No se pudo leer el plan: ${errorPlan.message}`);
  if (!planRow) return null;
  if (errorVersion) throw new ErrorLecturaPlan("version", `No se pudo leer la versión del plan: ${errorVersion.message}`);
  const versionRow = versionRows?.[0];
  if (!versionRow) return null;

  const { data: paradaRows, error: errorParadas } = await supabase
    .from("paradas")
    .select(COLUMNAS_PARADA)
    .eq("plan_version_id", versionRow.id)
    .order("dia_index", { ascending: true });
  if (errorParadas) throw new ErrorLecturaPlan("paradas", `No se pudieron leer las paradas: ${errorParadas.message}`);

  // alt-ac5: las alternativas se leen aparte, indexadas por el id INTERNO
  // de la parada (paradas.id, nunca id_externo -- es la clave real de la
  // FK) y se adjuntan al construir cada Parada pública más abajo.
  const idsParadas = (paradaRows ?? []).map((fila) => fila.id as string);
  const { data: alternativaRows, error: errorAlternativas } =
    idsParadas.length > 0
      ? await supabase
          .from("paradas_alternativas")
          .select(COLUMNAS_ALTERNATIVA)
          .in("parada_id", idsParadas)
      : { data: [] as never[], error: null };
  if (errorAlternativas) throw new ErrorLecturaPlan("alternativas", `No se pudieron leer las alternativas: ${errorAlternativas.message}`);

  const visitados = await visitadosPendientes;
  if (visitados.fallo !== null) {
    throw new ErrorLecturaPlan("visitas", visitados.fallo instanceof Error ? visitados.fallo.message : "error desconocido");
  }
  const idsVisitados = visitados.ids;

  const alternativasPorParadaId = new Map<string, Alternativa[]>();
  for (const fila of alternativaRows ?? []) {
    const alternativa = alternativaDeFila(fila);
    const listaExistente = alternativasPorParadaId.get(fila.parada_id as string) ?? [];
    listaExistente.push(alternativa);
    alternativasPorParadaId.set(fila.parada_id as string, listaExistente);
  }

  const diasAlmacenados = versionRow.dias as DiaAlmacenado[];
  const dias: Dia[] = diasAlmacenados.map((diaMeta, indice) => {
    // Postgres no garantiza el orden de filas con el mismo dia_index sin un
    // ORDER BY que las desambigüe: sin esto, dos paradas del mismo día podían
    // volver en cualquier orden según el layout físico de la tabla (expuesto
    // al añadir relleno.integration.test.ts, que vacía `planes` entero antes
    // de cada test y cambió ese layout). El orden correcto es el cronológico
    // de la franja (vía diaMeta.franjas, configuración por destino), con
    // id_externo como desempate estable dentro de la misma franja.
    const ordenFranja = new Map(diaMeta.franjas.map((franja, i) => [franja.id, i]));
    const paradasDelDia: Parada[] = (paradaRows ?? [])
      .filter((fila) => fila.dia_index === indice)
      .sort(compararParadasDelDia(ordenFranja))
      .map((fila) => paradaDeFila(fila, alternativasPorParadaId.get(fila.id as string), idsVisitados.has(fila.id_externo as string)));
    return {
      fecha: diaMeta.fecha,
      ...(diaMeta.etapa !== undefined ? { etapa: diaMeta.etapa } : {}),
      ancla_alojamiento: diaMeta.ancla_alojamiento,
      franjas: diaMeta.franjas,
      paradas: paradasDelDia,
    };
  });

  return {
    id: planRow.id as string,
    version: versionRow.version as number,
    destino: planRow.destino as string,
    personas: versionRow.personas as number,
    dias,
    avisos: (versionRow.avisos as string[] | null) ?? [],
    recomendaciones: (versionRow.recomendaciones as Recomendacion[] | null) ?? [],
    ...(planRow.ciudad ? { ciudad: planRow.ciudad as CiudadEfectiva } : {}),
    ...(versionRow.etapas ? { etapas: versionRow.etapas as EtapaPlan[] } : {}),
    ...(versionRow.traslados ? { traslados: versionRow.traslados as TrasladoPlan[] } : {}),
    ...(eventosSeguros(versionRow.eventos) ? { eventos: eventosSeguros(versionRow.eventos) } : {}),
    ...(versionRow.eventos_intentados_en ? { eventos_intentados_en: versionRow.eventos_intentados_en as string } : {}),
  };
}
