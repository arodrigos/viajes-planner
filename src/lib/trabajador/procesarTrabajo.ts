import { enriquecerGuiaDePlan } from "@/lib/guia/enriquecer";
import type { FuenteGuia } from "@/lib/guia/wikivoyage";
import { enriquecerEventosDePlan } from "@/lib/eventos/enriquecer";
import type { FuenteEventos } from "@/lib/eventos/calcular";
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CriteriosViaje } from "@/lib/criterios/tipos";
import { postProcesarPlan } from "@/lib/generacion/postProcesar";
import { franjasComoArray } from "@/lib/plan/config-franjas";
import { validarPlan, validarPlanGuardable, type ErrorValidacion } from "@/lib/plan/validar";
import { guardarPlan } from "@/lib/plan/repositorio";
import { CATEGORIAS_PARADA, type Alternativa, type Dia, type Franja, type Parada, type Plan, type Recomendacion, type TipoRecomendacion } from "@/lib/plan/tipos";
import { crearFuenteAbierta } from "@/lib/lugares/fuenteAbierta";
import { cacheSitiosSupabase } from "@/lib/lugares/cacheSitios";
import { resolverPlan } from "@/lib/lugares/resolverPlan";
import { resolverCiudadEfectiva } from "@/lib/lugares/ciudad";
import { crearFuenteFotosAbierta } from "@/lib/lugares/fuenteFotosAbierta";
import { resolverFotosPlan } from "@/lib/lugares/resolverFotos";
import type { FuenteCiudad, FuenteFotos, FuenteLugares } from "@/lib/lugares/tipos";
import { crearFuenteCercanosAbierta, type FuenteCercanos } from "@/lib/alternativas/cercanos";
import { resolverAlternativasPlan } from "@/lib/alternativas/resolverAlternativas";
import { familiaDeModelo, registrarLecturaCuota } from "./cuota";
import { LimiteDeUsoAlcanzado, type EjecutorModelo, type ResultadoInvocacion } from "./ejecutorModelo";
import { construirPrompt, construirPromptReintento } from "./prompt";
import { ensamblarCoste, ensamblarMotivo } from "@/lib/presupuesto/ensamblar";
import { generarIdParada, generarIdPlan } from "./id";
import { MODELO_GENERACION } from "./config";
import { CERROJO_TTL_MIN } from "./config";
import { clasificarFallo, esReintentable, sanear, type MotivoFallo } from "@/lib/cola/motivos";
import { ARRENDAMIENTO_MIN } from "@/lib/cola/config";
import { PlanInvalido } from "./ejecutorModelo";
import { clasificarDestino, type Zona } from "@/lib/etapas/clasificar";
import { comprobarViabilidad } from "@/lib/etapas/viabilidad";
import { cerrarEtapas, erroresDeDias, erroresParaReintento, extraerEtapasPropuestas, situarEtapas, validarPropuesta, type EtapaSituada } from "@/lib/etapas/multiciudad";
import { porEtapas } from "@/lib/etapas/porEtapa";
import type { ErrorEtapa } from "@/lib/etapas/validar";

const CATEGORIAS_VALIDAS = new Set<string>(CATEGORIAS_PARADA);

export interface TrabajoAProcesar {
  id: string;
  plan_id: string | null;
  criterios: CriteriosViaje;
  // Los pone la toma (tomar_siguiente_trabajo); sin ellos (dobles de test
  // antiguos) no hay tope de intentos ni se devuelve intento a la cuota.
  intentos?: number;
  max_intentos?: number;
}

interface DependenciasProcesarTrabajo {
  ejecutor: EjecutorModelo;
  directorio: string;
  // lug-ac3: inyectable para que los tests del trabajador que no son de
  // lugares-resolucion (trabajador-ac2, trabajador-ac3, cuota) no disparen
  // peticiones reales a Nominatim/Wikipedia -- sin esto, cada test que
  // llega a "completado" colgaba el job de CI contra la red real. Por
  // defecto, la fuente abierta de verdad.
  fuenteLugares?: FuenteLugares;
  // fot-ac1: mismo motivo que fuenteLugares, para Wikipedia/Commons.
  fuenteFotos?: FuenteFotos;
  // alt-ac4: mismo motivo que fuenteLugares, para el complemento de
  // Overpass.
  fuenteCercanos?: FuenteCercanos;
  // guia-abierta: ausente, el plan se guarda sin consejos (la tarea del
  // barrido los rellena). Solo el trabajador real la pasa.
  fuenteGuia?: FuenteGuia;
  // eventos: igual que fuenteGuia, solo la pasa el trabajador real.
  fuenteEventos?: FuenteEventos;
  // Quien tomó el trabajo: con él se renueva el arrendamiento entre fases y las
  // escrituras finales solo valen si el trabajo sigue siendo suyo.
  tomadoPor?: string;
  // Espera antes de reencolar un fallo transitorio; en test, 0.
  esperaReintentoMs?: (intentos: number) => number;
}

// Otro trabajador recogió el trabajo tras vencer el arrendamiento: este deja
// de escribir sin tocar nada.
class ArrendamientoPerdido extends Error {}

// 1 min tras el primer fallo, 4 min tras el segundo, con ±20 % de jitter para
// que varios trabajos fallados a la vez no vuelvan juntos contra Nominatim.
export function esperaReintentoPorDefecto(intentos: number): number {
  const base = Number(process.env.TRABAJOS_BACKOFF_BASE_MS ?? 60_000);
  return base * 4 ** Math.max(0, intentos - 1) * (0.8 + Math.random() * 0.4);
}

type IntentoEnsamblado = { valido: true; plan: Plan } | { valido: false; errores: ErrorValidacion[] };

// trabajador-ac1 (real, 2026-09-21): el prompt (prompt.ts) ya pide
// "ÚNICAMENTE un objeto JSON, sin texto fuera del JSON" -- eso es una
// PREFERENCIA, no una garantía. La primera vez que este código invocó al
// modelo de verdad, envolvió la respuesta en una valla de markdown
// (```json ... ```) pese a la instrucción explícita, dos veces seguidas
// (intento y reintento). La red real contra ese comportamiento conocido de
// los modelos es esta extracción, no el texto del prompt.
export function extraerJson(texto: string): string {
  const conValla = texto.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (conValla) return conValla[1];
  const inicio = texto.indexOf("{");
  const fin = texto.lastIndexOf("}");
  if (inicio !== -1 && fin > inicio) return texto.slice(inicio, fin + 1);
  return texto;
}

// trabajador-ac2, ampliado tras la primera invocación real (2026-09-21): el
// modelo solo aporta, por parada, lo que de verdad puede originar --
// nombre, descripcion, duracion_min, prioridad, franja_id. Todo lo demás lo
// fija el proceso, nunca el modelo:
// - id (de plan y de cada parada): el modelo nunca decide identidad.
// - franjas: horario determinista por destino (config-franjas.ts). Pedirle
//   al modelo que reproduzca id/etiqueta/hora_inicio/hora_fin es la misma
//   trampa que pedirle procedencia -- y en la práctica nunca acertaba el
//   formato exacto.
// - procedencia: único valor posible en fase 1 (tipos.ts). Pedírsela al
//   modelo es invitarlo a inventar con formato correcto un dato sobre sí
//   mismo que no puede saber de verdad.
// - ancla_alojamiento: fase 1 no resuelve ubicaciones reales (F2-06); se
//   omite siempre, nunca a medias con datos que el modelo se inventaría.
export function ensamblarYValidar(criterios: CriteriosViaje, planId: string, texto: string): IntentoEnsamblado {
  let datos: unknown;
  try {
    datos = JSON.parse(extraerJson(texto));
  } catch {
    return { valido: false, errores: [{ ruta: "(raíz)", mensaje: "la respuesta del modelo no es JSON válido" }] };
  }

  const diasCrudos = (datos as { dias?: unknown }).dias;
  const franjas = franjasComoArray(criterios.destino_o_tipo);
  const dias: Dia[] = Array.isArray(diasCrudos)
    ? diasCrudos.map((diaCrudo) => ensamblarDia(diaCrudo as Record<string, unknown> | null, franjas))
    : [];

  const recomendacionesCrudas = (datos as { recomendaciones?: unknown }).recomendaciones;
  const recomendaciones: Recomendacion[] = Array.isArray(recomendacionesCrudas)
    ? recomendacionesCrudas.map((recomendacionCruda) =>
        ensamblarRecomendacion(recomendacionCruda as Record<string, unknown> | null),
      )
    : [];

  const candidato: Plan = {
    id: planId,
    version: 1,
    destino: criterios.destino_o_tipo,
    personas: criterios.personas.length,
    dias,
    recomendaciones,
  };

  const resultado = validarPlan(candidato);
  return resultado.valido ? { valido: true, plan: candidato } : { valido: false, errores: resultado.errores };
}

function ensamblarDia(diaCrudo: Record<string, unknown> | null, franjas: Franja[]): Dia {
  const paradasCrudas = diaCrudo?.paradas;
  return {
    fecha: diaCrudo?.fecha as string,
    franjas,
    paradas: Array.isArray(paradasCrudas)
      ? paradasCrudas.map((paradaCruda) => ensamblarParada(paradaCruda as Record<string, unknown> | null))
      : [],
  };
}

// lug-ac4: `categoria` es lo único nuevo que el ensamblador copia del
// modelo en este bloque, y solo si es uno de los valores del enum cerrado
// -- un valor inventado se descarta sin invalidar el plan, igual que
// cualquier otro campo (coordenadas, lugar, url) que el modelo devuelva
// sin que se le haya pedido.
function ensamblarParada(paradaCruda: Record<string, unknown> | null): Parada {
  const categoriaCruda = paradaCruda?.categoria;
  const categoria = typeof categoriaCruda === "string" && CATEGORIAS_VALIDAS.has(categoriaCruda) ? categoriaCruda : undefined;
  const alternativas = ensamblarAlternativas(paradaCruda?.alternativas);
  const motivo = ensamblarMotivo(paradaCruda?.motivo);
  const coste = ensamblarCoste(paradaCruda?.coste_eur_persona, new Date());
  return {
    id: generarIdParada(),
    franja_id: paradaCruda?.franja_id as string,
    nombre: paradaCruda?.nombre as string,
    descripcion: paradaCruda?.descripcion as string,
    duracion_min: paradaCruda?.duracion_min as number,
    prioridad: paradaCruda?.prioridad as number,
    procedencia: { fuente: "propuesto-sin-verificar" },
    ...(categoria ? { categoria: categoria as Parada["categoria"] } : {}),
    ...(alternativas.length > 0 ? { alternativas } : {}),
    ...(motivo ? { motivo } : {}),
    ...(coste ? { coste } : {}),
  };
}

// alt-ac2: copia SOLO nombre/descripcion/motivo/duracion_min -cualquier
// otro campo que el modelo devuelva (url, coordenadas, categoria) se
// descarta aquí, nunca llega al candidato-; descarta las alternativas sin
// los cuatro campos válidos sin invalidar el plan, y recorta a 3 por
// orden (el modelo ya puede devolver como máximo 3, pero esto no confía
// en que lo respete).
function ensamblarAlternativas(alternativasCrudas: unknown): Alternativa[] {
  if (!Array.isArray(alternativasCrudas)) return [];
  const validas: Alternativa[] = [];
  for (const cruda of alternativasCrudas as Array<Record<string, unknown> | null>) {
    const nombre = cruda?.nombre;
    const descripcion = cruda?.descripcion;
    const motivo = cruda?.motivo;
    const duracionMin = cruda?.duracion_min;
    if (
      typeof nombre === "string" &&
      nombre.length > 0 &&
      typeof descripcion === "string" &&
      descripcion.length > 0 &&
      typeof motivo === "string" &&
      motivo.length > 0 &&
      typeof duracionMin === "number" &&
      duracionMin > 0
    ) {
      validas.push({ nombre, descripcion, motivo, duracion_min: duracionMin });
    }
  }
  return validas.slice(0, 3);
}

// reco-ac3: el modelo solo aporta tipo/nombre/motivo -- cualquier "url" u
// otro campo que devuelva se descarta aquí, nunca llega al plan guardado.
// Igual que ensamblarParada con procedencia: la defensa real no es pedirlo
// bien en el prompt, es que este ensamblador no copia campos que no pidió.
function ensamblarRecomendacion(recomendacionCruda: Record<string, unknown> | null): Recomendacion {
  return {
    tipo: recomendacionCruda?.tipo as TipoRecomendacion,
    nombre: recomendacionCruda?.nombre as string,
    motivo: recomendacionCruda?.motivo as string,
  };
}

// ciu-ac1/ciu-ac7: duck-typing deliberado -- la fuente inyectable
// (fuenteLugares) sigue siendo FuenteLugares para no obligar a los dobles
// ad-hoc de otros bloques (p. ej. barrido.integration.test.ts) a
// implementar buscarLibre/geocodificarCiudad. Un doble que no los tiene
// simplemente no pasa por la resolución de ciudad -- comportamiento
// idéntico al de antes de este bloque.
function tieneFuenteCiudad(fuente: FuenteLugares): fuente is FuenteLugares & FuenteCiudad {
  const candidata = fuente as Partial<FuenteCiudad>;
  return typeof candidata.buscarLibre === "function" && typeof candidata.geocodificarCiudad === "function";
}

// Cada fase renueva el arrendamiento y el cerrojo en vez de hacerlo con un
// temporizador: así el techo de un trabajo sin avanzar es el timeout de una
// invocación, siempre menor que el arrendamiento, y no hay carrera entre un
// latido y la toma por otro trabajador.
async function publicarEtapa(supabase: SupabaseClient, trabajoId: string, etapa: string, tomadoPor?: string): Promise<void> {
  if (tomadoPor) {
    const { data, error } = await supabase.rpc("renovar_arrendamiento", { p_id: trabajoId, p_tomado_por: tomadoPor, p_arrendamiento_min: ARRENDAMIENTO_MIN });
    if (error) throw new Error(`No se pudo renovar el arrendamiento: ${error.message}`);
    if (data !== true) throw new ArrendamientoPerdido();
    const cerrojo = await supabase.rpc("renovar_cerrojo_trabajador", { p_tomado_por: tomadoPor, p_ttl_min: CERROJO_TTL_MIN });
    if (cerrojo.error) throw new Error(`No se pudo renovar el cerrojo: ${cerrojo.error.message}`);
  }
  let consulta = supabase.from("trabajos").update({ etapa, actualizado_en: new Date().toISOString() }).eq("id", trabajoId);
  if (tomadoPor) consulta = consulta.eq("tomado_por", tomadoPor);
  await consulta;
}

// Escritura de estado de un trabajo ya tomado: solo cambia la fila si sigue
// siendo de este trabajador, y un error de la base no se traga.
async function escribirEstado(supabase: SupabaseClient, trabajoId: string, tomadoPor: string | undefined, cambios: Record<string, unknown>): Promise<void> {
  let consulta = supabase
    .from("trabajos")
    .update({ ...cambios, actualizado_en: new Date().toISOString() })
    .eq("id", trabajoId);
  if (tomadoPor) consulta = consulta.eq("tomado_por", tomadoPor);
  const { error } = await consulta;
  if (error) throw new Error(`No se pudo actualizar el trabajo: ${error.message}`);
}

// Una pausa por límite de uso no es culpa del trabajo: devuelve el intento
// que gastó la toma, o cuatro pausas seguidas lo darían por agotado.
async function pausarPorCuota(
  supabase: SupabaseClient,
  trabajo: TrabajoAProcesar,
  tomadoPor: string | undefined,
  motivo: string,
  reintentoNoAntesDe: string | null,
): Promise<void> {
  await escribirEstado(supabase, trabajo.id, tomadoPor, {
    estado: "pausado-por-cuota",
    motivo,
    reintento_no_antes_de: reintentoNoAntesDe,
    tomado_por: null,
    tomado_hasta: null,
    ...(trabajo.intentos !== undefined ? { intentos: Math.max(0, trabajo.intentos - 1) } : {}),
  });
}

// Cierra un trabajo como fallido con motivo de la lista cerrada y un detalle
// saneado, y deja constancia en el log (sin criterios ni texto libre).
async function marcarFallido(
  supabase: SupabaseClient,
  trabajo: TrabajoAProcesar,
  tomadoPor: string | undefined,
  motivoFallo: MotivoFallo,
  detalle: string,
  extra: Record<string, unknown> = {},
): Promise<void> {
  await escribirEstado(supabase, trabajo.id, tomadoPor, {
    estado: "fallido",
    motivo: sanear(detalle),
    ...extra,
    motivo_fallo: motivoFallo,
    ultimo_error: sanear(detalle),
    fallado_en: new Date().toISOString(),
    tomado_por: null,
    tomado_hasta: null,
  });
  console.log(JSON.stringify({ evento: "trabajo-fallido", trabajo_id: trabajo.id, motivo: motivoFallo, intentos: trabajo.intentos ?? null }));
}

type RespuestaOLimitada = ResultadoInvocacion | { limitado: true };

// trabajador-ac4 (b): un límite de uso a media invocación no debe crashear
// ni perder el trabajo — queda pausado con el motivo real del modelo y su
// hora de reinicio exacta. trabajador-ac5: la lectura solo se registra
// cuando el ejecutor de verdad sabe el porcentaje consumido (nunca hoy, en
// modo headless); si usedPercentage es null no se escribe ninguna fila
// inventada en uso_suscripcion.
async function invocarOPausar(
  supabase: SupabaseClient,
  trabajo: TrabajoAProcesar,
  tomadoPor: string | undefined,
  familia: ReturnType<typeof familiaDeModelo>,
  ejecutor: EjecutorModelo,
  prompt: string,
  directorio: string,
): Promise<RespuestaOLimitada> {
  try {
    return await ejecutor.invocar(prompt, { directorio, modelo: MODELO_GENERACION });
  } catch (error) {
    if (!(error instanceof LimiteDeUsoAlcanzado)) throw error;
    if (error.usedPercentage !== null) {
      await registrarLecturaCuota(supabase, familia, error.usedPercentage, error.resetsAt);
    }
    await pausarPorCuota(supabase, trabajo, tomadoPor, error.message, error.resetsAt);
    return { limitado: true };
  }
}

// trabajador-ac1 (no en CI, ver ejecutorModelo.ts) / trabajador-ac2: un
// trabajo se completa de extremo a extremo o queda 'fallido' con motivo;
// nunca hay una escritura a medias en planes. trabajador-ac4: ya no hay
// pre-chequeo — con la cola no vacía el trabajador invoca siempre; el
// único mecanismo de cuota es la pausa reactiva de invocarOPausar.
async function generarYGuardar(
  supabase: SupabaseClient,
  trabajo: TrabajoAProcesar,
  { ejecutor, directorio, fuenteLugares, fuenteFotos, fuenteCercanos, fuenteGuia, fuenteEventos, tomadoPor }: DependenciasProcesarTrabajo,
): Promise<{ estado: "completado" | "fallido" | "pausado-por-cuota" }> {
  const familia = familiaDeModelo(MODELO_GENERACION);

  await publicarEtapa(supabase, trabajo.id, "preparando la petición", tomadoPor);
  const planId = trabajo.plan_id ?? generarIdPlan();

  // lug-ac3: la fuente se crea antes del prompt porque la clasificación del
  // destino ya habla con Nominatim, antes de gastar una invocación del modelo.
  const fuente = fuenteLugares ?? crearFuenteAbierta({ cache: cacheSitiosSupabase(supabase) });

  // dmc-ac2: un viaje de varias ciudades que no cabe en días, distancia o
  // presupuesto se descarta aquí, SIN invocar al modelo: lo que cuesta una
  // invocación no se gasta en un plan que luego habría que tirar.
  let zonasMulticiudad: Zona[] | null = null;
  if (tieneFuenteCiudad(fuente)) {
    const clasificacion = await clasificarDestino(fuente, trabajo.criterios.destino_o_tipo);
    if (clasificacion.modo === "multiciudad") {
      const viabilidad = comprobarViabilidad(clasificacion.zonas, trabajo.criterios, clasificacion.pedidas);
      if (!viabilidad.viable) {
        await marcarFallido(supabase, trabajo, tomadoPor, "datos-invalidos", "viaje inviable por días, distancia o presupuesto", {
          motivo: "inviable",
          inviable: { razones: viabilidad.razones, sugerencias: viabilidad.sugerencias },
        });
        return { estado: "fallido" };
      }
      zonasMulticiudad = clasificacion.zonas;
    }
  }

  // eta-ac1: en un viaje de varias ciudades, además del esquema del plan se
  // comprueban las etapas (geocodificadas, 1 petición por etapa). Un fallo
  // de cualquiera de las dos gasta el único reintento señalado.
  const modos = trabajo.criterios.transporte ?? [];
  const ctxEtapas = zonasMulticiudad ? { zonas: zonasMulticiudad, modos, personas: trabajo.criterios.personas.length, presupuestoEur: trabajo.criterios.presupuesto_eur } : null;
  let situadas: EtapaSituada[] = [];
  let erroresEtapas: ErrorEtapa[] = [];
  const analizar = async (texto: string): Promise<IntentoEnsamblado> => {
    const resultado = ensamblarYValidar(trabajo.criterios, planId, texto);
    // Ciudad única: el plan tiene que cubrir los días pedidos (B2). En multiciudad
    // los días los reparte el modelo entre etapas y los valida validarPropuesta.
    if (!ctxEtapas && resultado.valido) {
      const errores = validarPlanGuardable(resultado.plan, trabajo.criterios);
      if (errores.length > 0) return { valido: false, errores };
    }
    if (!ctxEtapas || !resultado.valido || !tieneFuenteCiudad(fuente)) return resultado;
    let datos: unknown = null;
    try {
      datos = JSON.parse(extraerJson(texto));
    } catch {
      datos = null;
    }
    situadas = await situarEtapas(fuente, extraerEtapasPropuestas(datos, ctxEtapas.personas), ctxEtapas.zonas);
    erroresEtapas = [...erroresDeDias(datos), ...validarPropuesta(situadas, ctxEtapas, resultado.plan)];
    return resultado;
  };

  await publicarEtapa(supabase, trabajo.id, "generando el plan", tomadoPor);
  const prompt = construirPrompt(trabajo.criterios, zonasMulticiudad?.map((z) => z.nombre));
  const primeraRespuesta = await invocarOPausar(supabase, trabajo, tomadoPor, familia, ejecutor, prompt, directorio);
  if ("limitado" in primeraRespuesta) return { estado: "pausado-por-cuota" };
  let intento = await analizar(primeraRespuesta.texto);

  if (!intento.valido || erroresEtapas.length > 0) {
    const errores = [...(intento.valido ? [] : intento.errores), ...erroresParaReintento(erroresEtapas)];
    const promptReintento = construirPromptReintento(prompt, errores);
    const segundaRespuesta = await invocarOPausar(supabase, trabajo, tomadoPor, familia, ejecutor, promptReintento, directorio);
    if ("limitado" in segundaRespuesta) return { estado: "pausado-por-cuota" };
    intento = await analizar(segundaRespuesta.texto);
  }

  if (!intento.valido) {
    const motivo = intento.errores.map((e) => `${e.ruta}: ${e.mensaje}`).join("; ");
    // Dos respuestas seguidas inválidas: reintentar el trabajo entero gastaría
    // otras dos invocaciones con los mismos criterios, así que es definitivo.
    throw new PlanInvalido(motivo);
  }

  // generacion-ac1/ac2: red de seguridad determinista sobre el plan ya
  // validado estructuralmente, no una confianza ciega en que el modelo
  // obedeció el tope y la exclusión de categorías pedidos en el prompt.
  let { plan: planPostProcesado } = postProcesarPlan(intento.plan, trabajo.criterios);

  // eta-ac1: reparación determinista y, si ni así cabe, descarte explicado
  // sin guardar ningún plan.
  if (ctxEtapas) {
    const cierre = cerrarEtapas(planPostProcesado, situadas, ctxEtapas);
    if (cierre.inviable) {
      await marcarFallido(supabase, trabajo, tomadoPor, "datos-invalidos", "viaje inviable tras cerrar las etapas", { motivo: "inviable", inviable: cierre.descarte });
      return { estado: "fallido" };
    }
    planPostProcesado = cierre.plan;
  }

  // lug-ac1: resolución real contra las fuentes abiertas (Nominatim +
  // respaldo Wikipedia), con caché y límite de ritmo en cacheSitios.ts y
  // limitador.ts. Una parada que no resuelve nunca hace fallar el trabajo
  // -resolverPlan la deja con resolucion.estado y el plan se guarda igual.
  // (`fuente` ya está creada arriba, junto a la clasificación del destino.)

  // ciu-ac1/ciu-ac5: la ciudad efectiva se resuelve ANTES de las paradas --
  // un destino descriptivo ("Londres en familia con niños") nunca
  // geocodifica por sí mismo, así que sin esto resolverPlan no tenía
  // ninguna caja contra la que buscar y ninguna parada resolvía nunca.
  // resolverCiudadEfectiva devuelve null solo ante un fallo de RED (no una
  // conclusión negativa): en ese caso el plan se guarda sin ciudad, para
  // reintentarlo más tarde, en vez de marcarlo "sin ciudad identificable".
  let ciudad: Awaited<ReturnType<typeof resolverCiudadEfectiva>> | undefined;
  if (!ctxEtapas && tieneFuenteCiudad(fuente)) {
    await publicarEtapa(supabase, trabajo.id, "identificando la ciudad", tomadoPor);
    const nombresParadas = planPostProcesado.dias.flatMap((dia) => dia.paradas.map((parada) => parada.nombre));
    ciudad = (await resolverCiudadEfectiva(fuente, planPostProcesado.destino, nombresParadas)) ?? undefined;
  }
  const planConCiudad: Plan = ciudad ? { ...planPostProcesado, ciudad } : planPostProcesado;
  const cualificadorCiudad = ciudad?.estado === "resuelta" && ciudad.nombre && ciudad.caja ? { nombre: ciudad.nombre, caja: ciudad.caja } : undefined;

  await publicarEtapa(supabase, trabajo.id, "ubicando las paradas", tomadoPor);
  // eta-ac3: en varias ciudades, cada etapa resuelve contra su propia caja.
  const planConLugares = planConCiudad.etapas
    ? await porEtapas(planConCiudad, (sub, cualificador) => resolverPlan(fuente, sub, cualificador))
    : await resolverPlan(fuente, planConCiudad, cualificadorCiudad);

  // fot-ac1: fotos de las paradas ya resueltas, en el mismo paso visible
  // "ubicando las paradas" -- no se anuncia una etapa nueva para no
  // romper la secuencia que lug-ac6 ya comprueba.
  const fotos = fuenteFotos ?? crearFuenteFotosAbierta();
  const planConFotos = await resolverFotosPlan(fotos, planConLugares);

  // alt-ac1/alt-ac3/alt-ac4: alternativas SOLO para viajes nuevos (decisión
  // de producto) -- es justo lo que genera este paso, nunca el barrido de
  // planes existentes (relleno-planes-existentes no toca `alternativas`).
  // alt-ac4: misma caché persistente que lug-ac3 exige para Nominatim --
  // en memoria se evaporaba en cada tick del trabajador (un proceso nuevo
  // por tick), así que nunca evitaba una segunda petición real a Overpass.
  const cercanos = fuenteCercanos ?? crearFuenteCercanosAbierta({ cache: cacheSitiosSupabase(supabase) });
  const planFinal = planConFotos.etapas
    ? await porEtapas(planConFotos, (sub, cualificador) => resolverAlternativasPlan(fuente, cercanos, sub, trabajo.criterios.perfil, cualificador, fotos))
    : await resolverAlternativasPlan(fuente, cercanos, planConFotos, trabajo.criterios.perfil, cualificadorCiudad, fotos);

  await publicarEtapa(supabase, trabajo.id, "guardando", tomadoPor);
  await guardarPlan(supabase, planFinal);
  await escribirEstado(supabase, trabajo.id, tomadoPor, { estado: "completado", plan_id: planId, etapa: "guardando", tomado_por: null, tomado_hasta: null });
  // guia-abierta: después de «completado» -el viajero ya puede abrir su
  // plan- y sin lanzar nunca: la guía es un extra. Lo que no dé tiempo lo
  // recoge el barrido.
  if (fuenteGuia) await enriquecerGuiaDePlan(supabase, { fuenteGuia, fuenteFotos: fotos }, planId);
  if (fuenteEventos) await enriquecerEventosDePlan(supabase, { fuenteEventos }, planId);
  return { estado: "completado" };
}

// Punto de entrada: un fallo del ejecutor, de la red o de la base nunca deja el
// trabajo «en curso». Transitorio y con intentos → vuelve a la cola con espera;
// definitivo o sin intentos → fallido con motivo.
export async function procesarTrabajo(
  supabase: SupabaseClient,
  trabajo: TrabajoAProcesar,
  dependencias: DependenciasProcesarTrabajo,
): Promise<{ estado: "completado" | "fallido" | "pausado-por-cuota" | "reencolado" | "arrendamiento-perdido" }> {
  try {
    return await generarYGuardar(supabase, trabajo, dependencias);
  } catch (error) {
    if (error instanceof ArrendamientoPerdido) return { estado: "arrendamiento-perdido" };
    const { motivo, detalle } = clasificarFallo(error);
    const intentos = trabajo.intentos ?? Number.POSITIVE_INFINITY;
    const maximo = trabajo.max_intentos ?? 3;
    const tomadoPor = dependencias.tomadoPor;
    if (!esReintentable(motivo) || intentos >= maximo) {
      // Agotado el tope, el motivo es el del último fallo (ac1: tiempo-agotado);
      // «intentos-agotados» queda para el trabajo cuyo proceso murió sin avisar.
      await marcarFallido(supabase, trabajo, tomadoPor, motivo, detalle);
      return { estado: "fallido" };
    }
    const espera = (dependencias.esperaReintentoMs ?? esperaReintentoPorDefecto)(intentos);
    await escribirEstado(supabase, trabajo.id, tomadoPor, {
      estado: "encolado",
      etapa: null,
      reintento_no_antes_de: new Date(Date.now() + espera).toISOString(),
      ultimo_error: sanear(detalle),
      tomado_por: null,
      tomado_hasta: null,
    });
    return { estado: "reencolado" };
  }
}
