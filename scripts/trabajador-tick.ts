// Entrypoint del cron del trabajador (cada dos minutos, manifiesto.cron).
// NO se ejecuta desde este agente de desarrollo: instalarlo es un paso de
// traspaso, fuera del terreno de esta etapa (CLAUDE.md, regla 8). Vive en
// su propio directorio de trabajo, efímero por trabajo, y usa la sesión de
// Claude Code de la cuenta que ejecuta el trabajador
// vía el binario `claude` del PATH heredado, nunca una clave de API.
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { clienteServicio } from "../src/lib/db/cliente";
import { ejecutorClaudeCode } from "../src/lib/trabajador/ejecutorClaudeCode";
import { ARRENDAMIENTO_MIN } from "../src/lib/cola/config";
import { CERROJO_TTL_MIN, EJECUTOR_TIMEOUT_MS, validarTiempos } from "../src/lib/trabajador/config";
import { tick } from "../src/lib/trabajador/tick";
import { crearFuenteGuiaAbierta } from "../src/lib/guia/wikivoyage";
import { crearFuenteCuriosidadesWikimedia } from "../src/lib/guia/fuenteCuriosidades";
import { crearFuenteFestivos } from "../src/lib/eventos/festivos";
import { crearFuenteWikidata } from "../src/lib/eventos/wikidata";
import { cacheSitiosSupabase } from "../src/lib/lugares/cacheSitios";

// bar-ac4: el SHA que de verdad corre aquí, no el que Vercel informa --
// git pull --ff-only (el propio wrapper del cron) ya deja el checkout en
// el commit correcto antes de llegar a este script.
function commitShaActual(): string {
  try {
    return execSync("git rev-parse HEAD", { cwd: __dirname, encoding: "utf8" }).trim();
  } catch {
    return "desconocido";
  }
}

async function main() {
  // Un timeout que no cabe en el arrendamiento deja pisarse a dos trabajadores:
  // mejor no arrancar que arrancar mal.
  const incoherencia = validarTiempos({ ejecutorMs: EJECUTOR_TIMEOUT_MS, arrendamientoMin: ARRENDAMIENTO_MIN, cerrojoTtlMin: CERROJO_TTL_MIN });
  if (incoherencia) throw new Error(`Configuración de tiempos incoherente: ${incoherencia}`);
  const supabase = clienteServicio();
  const commitSha = commitShaActual();

  const directorio = mkdtempSync(join(tmpdir(), "viajes-trabajo-"));
  try {
    const resultado = await tick(supabase, {
      ejecutor: ejecutorClaudeCode,
      directorio,
      commitSha,
      // Sin la variable el casado de place_id no hace nada y /api/salud lo dice.
      google: { clave: process.env.GOOGLE_PLACES_CLAVE || undefined },
      // Solo el trabajador de verdad habla con Wikivoyage: los tests de tick
      // no pasan fuenteGuia y quedan sin red.
      fuenteGuia: crearFuenteGuiaAbierta({ cache: cacheSitiosSupabase(supabase) }),
      fuenteCuriosidades: crearFuenteCuriosidadesWikimedia(),
      fuenteEventos: {
        festivos: crearFuenteFestivos({ cache: cacheSitiosSupabase(supabase) }),
        wikidata: crearFuenteWikidata({ cache: cacheSitiosSupabase(supabase) }),
      },
    });
    console.log(`[trabajador] cerrojo=${resultado.cerrojoAdquirido} procesados=${resultado.trabajosProcesados} sha=${commitSha}`);
  } finally {
    rmSync(directorio, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error("[trabajador] tick falló:", error);
  process.exitCode = 1;
});
