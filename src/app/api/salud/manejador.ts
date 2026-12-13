import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { clienteServicio } from "@/lib/db/cliente";
import { leerEstadoGoogle } from "@/lib/google/resumen";
import { leerEstadoRelleno } from "@/lib/relleno";
import { contarFallidos24h } from "@/lib/cola/fallidos";
import { mensajeAcotado } from "@/lib/mensajeAcotado";
import {
  commitDesplegado,
  construirSalud,
  ESQUEMA_VERSION,
  ORIGEN_PASADA_ALTERNATIVAS,
  ORIGEN_TRABAJADOR,
  resumirPasadaAlternativas,
  type PasadaAlternativas,
  type EstadoGoogle, type EstadoRelleno, type ResultadoTickTrabajador } from "@/lib/salud";
import { MODELO_ACCESO } from "@/lib/trabajador/config";
import vercelConfig from "../../../../vercel.json";

// __SECRET:*__ del manifiesto, tal como los declara: los cinco que necesita
// la mitad web para arrancar de verdad.
const SECRETOS_REQUERIDOS = [
  "SUPABASE_URL",
  "SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_SCHEMA",
  "CRON_SECRET",
  "CORREOS_PERMITIDOS",
] as const;

// Estas variables no deberían existir jamás en el entorno de la mitad web:
// son las credenciales con las que el trabajador invoca `claude` bajo la
// suscripción del dueño del producto. Si alguna aparece aquí, la frontera entre las dos mitades
// (modelo de amenazas, mitigación de credenciales) se ha roto.
const VARIABLES_CREDENCIAL_MODELO = ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN", "CLAUDE_API_KEY"] as const;

interface EstadoSupabase {
  estado: "activa" | "error";
  vistoHaceSeg: number | null;
  commitSha: string | null;
  ultimoResultado: ResultadoTickTrabajador | null;
  pasadaAlternativas: PasadaAlternativas | null;
}

async function comprobarSupabase(completo: boolean): Promise<EstadoSupabase> {
  try {
    const supabase = clienteServicio();
    const { data, error } = await supabase
      .from("salud")
      .select("registrado_en, commit_sha, resultado")
      .eq("origen", ORIGEN_TRABAJADOR)
      .order("registrado_en", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    // La pasada de alternativas es detalle interno: solo se consulta con el
    // secreto, para que la lectura anónima sea una única consulta ligera (#201).
    const { data: pasada } = completo
      ? await supabase
          .from("salud")
          .select("registrado_en, commit_sha, resultado")
          .eq("origen", ORIGEN_PASADA_ALTERNATIVAS)
          .order("registrado_en", { ascending: false })
          .limit(1)
          .maybeSingle()
      : { data: null };
    const pasadaAlternativas = pasada
      ? resumirPasadaAlternativas(
          pasada.resultado,
          Math.floor((Date.now() - new Date(pasada.registrado_en).getTime()) / 1000),
          pasada.commit_sha ?? null,
        )
      : null;
    const vistoHaceSeg = data ? Math.floor((Date.now() - new Date(data.registrado_en).getTime()) / 1000) : null;
    return {
      estado: "activa",
      vistoHaceSeg,
      commitSha: data?.commit_sha ?? null,
      ultimoResultado: (data?.resultado as ResultadoTickTrabajador | null) ?? null,
      pasadaAlternativas,
    };
  } catch (error) {
    // Supabase caída se publica como estado y no como 500: salud tiene que
    // seguir respondiendo justo cuando hay que diagnosticar. El motivo va solo
    // al log, porque la respuesta es pública.
    console.error("[salud] no se pudo leer Supabase:", mensajeAcotado(error));
    return { estado: "error", vistoHaceSeg: null, commitSha: null, ultimoResultado: null, pasadaAlternativas: null };
  }
}

// Con el secreto (el toque diario de VPS1 lo manda) se devuelve el estado
// completo; sin cabecera, solo {ok, commit} (#201, seg-ac8). Comparar los
// hashes con timingSafeEqual evita filtrar el secreto por el tiempo de
// respuesta y no exige que tengan la misma longitud.
function secretoCorrecto(request: NextRequest): boolean {
  const secreto = process.env.CRON_SECRET;
  const cabecera = request.headers.get("authorization");
  if (!secreto || cabecera === null) return false;
  const hash = (valor: string) => createHash("sha256").update(valor).digest();
  return timingSafeEqual(hash(cabecera), hash(`Bearer ${secreto}`));
}

// Lectura pública: una sola consulta ligera (mantiene despierto el proyecto de
// Supabase) y nada de lo que devuelve sale en la respuesta.
async function respuestaPublica(): Promise<NextResponse> {
  try {
    await clienteServicio().from("salud").select("registrado_en").limit(1);
  } catch (error) {
    console.error("[salud] no se pudo leer Supabase:", mensajeAcotado(error));
  }
  const commit = commitDesplegado();
  const ok = commit.length === 40;
  return NextResponse.json({ ok, commit }, { status: ok ? 200 : 503 });
}

// esqueleto-ac1: además de identificar el commit desplegado, este es el
// "touch" que evita que Supabase pause el proyecto por inactividad. Una
// invocación sin el secreto no deja huella en `salud`.
async function tocarSiEsElCron(autorizado: boolean, supabaseActiva: boolean): Promise<void> {
  if (!autorizado || !supabaseActiva) return;
  await clienteServicio().from("salud").insert({ origen: "cron-salud" });
}

// sal-ac1: si cualquier consulta de recuento falla, la respuesta omite
// `relleno` entero y conserva el resto de los campos en vez de devolver 500
// -- el endpoint sigue sirviendo para diagnosticar justo cuando algo va mal.
async function leerRellenoSinTumbarSalud(): Promise<EstadoRelleno | undefined> {
  try {
    return await leerEstadoRelleno(clienteServicio());
  } catch {
    return undefined;
  }
}

// ctl-ac4: mismo criterio que el relleno -- si la rpc del controlador falla
// se omite `google` y el resto de la respuesta sigue.
async function leerGoogleSinTumbarSalud(claveTrabajador: boolean): Promise<EstadoGoogle | undefined> {
  try {
    return await leerEstadoGoogle(clienteServicio(), {
      // El trabajador vive en otra máquina: solo sabemos si tiene clave por
      // lo que escribe en su fila de salud.
      trabajador: claveTrabajador,
      navegador: Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_CLAVE_NAVEGADOR),
    });
  } catch {
    return undefined;
  }
}

export async function GET(request: NextRequest) {
  // Una credencial equivocada es un 401, no una degradación silenciosa a la vista pública.
  if (request.headers.get("authorization") !== null && !secretoCorrecto(request)) {
    return NextResponse.json({ error: "no autorizado" }, { status: 401 });
  }
  if (request.headers.get("authorization") === null) return respuestaPublica();
  const autorizado = true;
  const { estado, vistoHaceSeg, commitSha, ultimoResultado, pasadaAlternativas } = await comprobarSupabase(autorizado);
  await tocarSiEsElCron(autorizado, estado === "activa");
  const relleno = autorizado ? await leerRellenoSinTumbarSalud() : undefined;
  const google = autorizado ? await leerGoogleSinTumbarSalud(ultimoResultado?.google_clave === 1) : undefined;

  const salud = construirSalud({
    cronsRegistrados: vercelConfig.crons.length,
    supabase: estado,
    esquema: process.env.SUPABASE_SCHEMA,
    esquemaVersion: ESQUEMA_VERSION,
    modeloAcceso: MODELO_ACCESO,
    trabajadorVistoHaceSeg: vistoHaceSeg,
    trabajadorCommitSha: commitSha,
    trabajadorUltimoResultado: ultimoResultado,
    pasadaAlternativas,
    secretosFaltantes: SECRETOS_REQUERIDOS.filter((nombre) => !process.env[nombre]),
    credencialesModeloEnWeb: VARIABLES_CREDENCIAL_MODELO.some((nombre) => Boolean(process.env[nombre])),
    fuentes: { lugares: "osm+wikipedia", mapa: "openfreemap", guia: "wikivoyage+wikipedia", eventos: "openholidays+nager+wikidata", fichas: "google-ui-kit" },
    relleno,
    google,
  });
  // Como relleno y google: si la consulta falla, se omite y el resto sigue. La
  // función async recoge también el fallo síncrono de clienteServicio() (falta SUPABASE_SCHEMA).
  const fallidos24h = autorizado ? await (async () => contarFallidos24h(clienteServicio()))().catch(() => undefined) : undefined;
  return NextResponse.json(fallidos24h ? { ...salud, fallidos_24h: fallidos24h } : salud, { status: salud.ok ? 200 : 503 });
}
