import { describe, expect, it } from "vitest";
import { clienteDePrueba } from "@/lib/db/clienteDePrueba";
import { obtenerTrabajo } from "@/lib/cola/consultar";
import { listarViajes } from "@/lib/cola/listar";
import { reintentarTrabajo } from "@/lib/cola/reintentar";

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

// prog-ac1, prog-ac6 y prog-ac8: reintento contra la base real. Lo que se prueba es la
// atomicidad (índice único + función con límite), que un doble no puede dar.
describe.skipIf(!SUPABASE_URL || !SERVICE_KEY)("reintentarTrabajo (prog-ac1, prog-ac6, prog-ac8)", () => {
  const supabase = clienteDePrueba("servicio");
  const usuarios: string[] = [];

  async function usuarioNuevo(): Promise<string> {
    const { data, error } = await supabase.auth.admin.createUser({ email: `reintentar-${Date.now()}-${usuarios.length}@ej.com`, email_confirm: true });
    if (error || !data.user) throw new Error(`No se pudo crear el usuario de prueba: ${error?.message}`);
    usuarios.push(data.user.id);
    return data.user.id;
  }

  async function sembrarFallido(usuarioId: string, motivo: string, extra: Record<string, unknown> = {}): Promise<string> {
    const { data, error } = await supabase
      .from("trabajos")
      .insert({
        usuario_id: usuarioId,
        tipo: "generacion",
        criterios: { destino_o_tipo: "Oporto" },
        estado: "fallido",
        motivo_fallo: motivo,
        fallado_en: new Date().toISOString(),
        intentos: 3,
        ...extra,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`No se pudo sembrar el fallido: ${error?.message}`);
    return data.id as string;
  }

  it("prog-ac6: reintenta un fallido reintentable con contador a cero y reintento_de apuntando al fallido", async () => {
    const dueno = await usuarioNuevo();
    const id = await sembrarFallido(dueno, "tiempo-agotado");
    const r = await reintentarTrabajo(supabase, id, dueno);
    expect(r.estado).toBe("creado");
    if (r.estado !== "creado") return;
    const { data } = await supabase.from("trabajos").select("estado, intentos, reintento_de, criterios").eq("id", r.trabajoId).single();
    expect(data).toMatchObject({ estado: "encolado", intentos: 0, reintento_de: id, criterios: { destino_o_tipo: "Oporto" } });
    // El fallido original no cambia: sigue siendo el registro de lo que pasó.
    const original = await obtenerTrabajo(supabase, id, dueno);
    expect(original?.estado).toBe("fallido");
    expect(original?.reintentadoComo).toBe(r.trabajoId);
  });

  it("prog-ac6: un segundo reintento devuelve ya-reintentado con el id del nuevo", async () => {
    const dueno = await usuarioNuevo();
    const id = await sembrarFallido(dueno, "modelo-fallo");
    const primero = await reintentarTrabajo(supabase, id, dueno);
    const segundo = await reintentarTrabajo(supabase, id, dueno);
    expect(primero.estado).toBe("creado");
    expect(segundo).toMatchObject({ estado: "ya-reintentado", trabajoId: primero.estado === "creado" ? primero.trabajoId : "" });
  });

  it("prog-ac6: dos peticiones simultáneas crean un solo trabajo", async () => {
    const dueno = await usuarioNuevo();
    const id = await sembrarFallido(dueno, "servicio-externo");
    const [a, b] = await Promise.all([reintentarTrabajo(supabase, id, dueno), reintentarTrabajo(supabase, id, dueno)]);
    expect([a.estado, b.estado].sort()).toEqual(["creado", "ya-reintentado"]);
    const { count } = await supabase.from("trabajos").select("id", { count: "exact", head: true }).eq("reintento_de", id);
    expect(count).toBe(1);
  });

  it("prog-ac6: un fallo definitivo (plan-invalido) y un descartado inviable no se reintentan", async () => {
    const dueno = await usuarioNuevo();
    const definitivo = await sembrarFallido(dueno, "plan-invalido");
    const inviable = await sembrarFallido(dueno, "datos-invalidos", { inviable: { razones: [], sugerencias: [] } });
    expect((await reintentarTrabajo(supabase, definitivo, dueno)).estado).toBe("no-reintentable");
    expect((await reintentarTrabajo(supabase, inviable, dueno)).estado).toBe("no-reintentable");
    const { count } = await supabase.from("trabajos").select("id", { count: "exact", head: true }).in("reintento_de", [definitivo, inviable]);
    expect(count).toBe(0);
  });

  it("prog-ac6: el trabajo de otro usuario es inexistente y no se crea nada", async () => {
    const dueno = await usuarioNuevo();
    const ajeno = await usuarioNuevo();
    const id = await sembrarFallido(ajeno, "tiempo-agotado");
    expect((await reintentarTrabajo(supabase, id, dueno)).estado).toBe("no-existe");
    const { count } = await supabase.from("trabajos").select("id", { count: "exact", head: true }).eq("reintento_de", id);
    expect(count).toBe(0);
  });

  it("prog-ac6: con 5 trabajos en la última hora el reintento devuelve límite con la hora de liberación y no crea nada", async () => {
    const saturado = await usuarioNuevo();
    const fallido = await sembrarFallido(saturado, "tiempo-agotado");
    for (let i = 0; i < 4; i++) await supabase.from("trabajos").insert({ usuario_id: saturado, tipo: "generacion", criterios: {} });
    const r = await reintentarTrabajo(supabase, fallido, saturado);
    expect(r.estado).toBe("limite");
    if (r.estado === "limite") expect(new Date(r.reintentarDesde).getTime()).toBeGreaterThan(Date.now());
    const { count } = await supabase.from("trabajos").select("id", { count: "exact", head: true }).eq("reintento_de", fallido);
    expect(count).toBe(0);
  });

  it("prog-ac8: Mis viajes lista el último intento de la cadena, no el fallido que ya tiene hijo", async () => {
    const usuario = await usuarioNuevo();
    const id = await sembrarFallido(usuario, "tiempo-agotado");
    const r = await reintentarTrabajo(supabase, id, usuario);
    const ids = (await listarViajes(supabase, usuario)).map((v) => v.id);
    expect(ids).toEqual([r.estado === "creado" ? r.trabajoId : ""]);
  });

  it("prog-ac1: el estado de un fallido trae motivo de lista cerrada y nunca el detalle interno", async () => {
    const dueno = await usuarioNuevo();
    const id = await sembrarFallido(dueno, "tiempo-agotado", { ultimo_error: "secreto interno /ruta/x" });
    const estado = await obtenerTrabajo(supabase, id, dueno);
    expect(estado?.motivo).toMatchObject({ codigo: "tiempo-agotado", reintentable: true });
    expect(JSON.stringify(estado)).not.toContain("secreto interno");
    expect(estado?.falladoEn).toBeTruthy();
  });
});
