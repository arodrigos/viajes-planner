import { clienteDePrueba } from "../src/lib/db/clienteDePrueba";

// Deja en la base (DEV) un trabajo fallido, vivo y reintentable del usuario de
// pruebas, para recorrer en el navegador «Reintentar la preparación» (/trabajos/<id>).
// Nunca va en el código desplegado. Solo toca filas de ese usuario: parte de
// uno de sus trabajos completados (mismos criterios y plan) y no borra nada.
// Idempotente: si ya hay un fallido vivo sin reintentar, imprime ese.
// Entorno: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_SCHEMA, CORREO_ACCESO.
const correo = (process.env.CORREO_ACCESO ?? "").trim().toLowerCase();
if (!correo) throw new Error("Falta la variable de entorno CORREO_ACCESO");

async function usuarioId(supabase: ReturnType<typeof clienteDePrueba>): Promise<string> {
  for (let pagina = 1; pagina <= 20; pagina++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new Error(`No se pudo listar usuarios: ${error.message}`);
    const hallado = data.users.find((u) => u.email?.toLowerCase() === correo);
    if (hallado) return hallado.id;
    if (data.users.length < 200) break;
  }
  throw new Error("No existe el usuario de pruebas");
}

async function main(): Promise<void> {
  const supabase = clienteDePrueba("servicio");
  const dueno = await usuarioId(supabase);

  const { data: vivos, error: errVivos } = await supabase
    .from("trabajos")
    .select("id, plan_id, reintento_de")
    .eq("usuario_id", dueno)
    .eq("estado", "fallido")
    .eq("motivo_fallo", "modelo-fallo")
    .is("inviable", null)
    .is("eliminado_en", null);
  if (errVivos) throw new Error(`No se pudo leer los fallidos: ${errVivos.message}`);
  for (const v of vivos ?? []) {
    const { data: hijo } = await supabase.from("trabajos").select("id").eq("reintento_de", v.id).maybeSingle();
    if (!hijo) return salida(v.id as string, v.plan_id as string | null, "ya existía");
  }

  const { data: base, error: errBase } = await supabase
    .from("trabajos")
    .select("criterios, plan_id")
    .eq("usuario_id", dueno)
    .eq("estado", "completado")
    .not("plan_id", "is", null)
    .is("eliminado_en", null)
    .order("creado_en", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (errBase) throw new Error(`No se pudo leer el trabajo base: ${errBase.message}`);
  if (!base) throw new Error("El usuario de pruebas no tiene un trabajo completado con plan del que partir");

  const { data, error } = await supabase
    .from("trabajos")
    .insert({
      usuario_id: dueno,
      tipo: "generacion",
      criterios: base.criterios,
      plan_id: base.plan_id,
      estado: "fallido",
      motivo_fallo: "modelo-fallo",
      fallado_en: new Date().toISOString(),
      intentos: 3,
    })
    .select("id, plan_id")
    .single();
  if (error || !data) throw new Error(`No se pudo dejar el fallido: ${error?.message}`);
  salida(data.id as string, data.plan_id as string | null, "creado");
}

function salida(trabajoId: string, planId: string | null, estado: string): void {
  console.log(JSON.stringify({ estado, trabajo_id: trabajoId, plan_id: planId, ruta: `/trabajos/${trabajoId}` }));
}

main().catch((fallo: unknown) => {
  console.error(fallo instanceof Error ? fallo.message : "error desconocido");
  process.exitCode = 1;
});
