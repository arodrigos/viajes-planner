import type { SupabaseClient } from "@supabase/supabase-js";
import { guardarGasto } from "@/lib/gastos/repositorio";
import type { CategoriaGasto, GastoEntrada } from "@/lib/gastos/tipos";
import { franjasComoArray } from "@/lib/plan/config-franjas";
import { guardarPlan } from "@/lib/plan/repositorio";
import type { Parada, Plan } from "@/lib/plan/tipos";
import { guardarMarca } from "@/lib/preparativos/repositorio";
import type { EstadoMarca, MarcaEntrada } from "@/lib/preparativos/validar";
import { crearReserva } from "@/lib/reservas/repositorio";
import { TOPE_RESERVAS, type ReservaEntrada } from "@/lib/reservas/tipos";

// Contrato «Perfiles de prueba» del run de refinamiento de viajes: tres viajes
// con datos inventados (nunca de la familia) que usan las pruebas, axe y las
// medidas de rendimiento. Los recuentos son fijos: un perfil que cambia de
// tamaño entre ejecuciones no sirve de línea base.
export const PERFILES = ["vacio", "a-medias", "largo"] as const;
export type IdPerfil = (typeof PERFILES)[number];
export const PREFIJO_PERFIL = "[prueba] ";

export interface ContenidoPerfil {
  titulo: string;
  destino: string;
  dias: number;
  reservas: ReservaEntrada[];
  gastos: Array<{ id: string; entrada: GastoEntrada }>;
  marcas: Array<{ elemento: string; entrada: MarcaEntrada }>;
  conInvitado: boolean;
}

const DIA_MS = 86_400_000;
const sumar = (fecha: string, n: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
// Fecha fija: la última escritura gana, y así repetir la siembra no cambia nada.
const ACTUALIZADO = "2026-12-01T10:00:00.000Z";

// Los ids de gasto son UUID deterministas: sembrar dos veces hace upsert, no duplica.
const idGasto = (perfil: number, i: number) => `00000000-0000-4000-8000-${String(perfil).padStart(4, "0")}${String(i).padStart(8, "0")}`;

const ELEMENTOS = ["tarjetas-embarque", "copia-documentos", "confirmar-alojamiento", "descargar-mapas", "vaciar-nevera", "liquidos-cabina", "botiquin", "cargadores", "adaptador-enchufe", "comprobar-enchufe"];
const ESTADOS: EstadoMarca[] = ["hecho", "pendiente", "no_hace_falta"];
const CATEGORIAS: CategoriaGasto[] = ["comida", "entradas", "transporte", "alojamiento"];

function marcas(n: number): ContenidoPerfil["marcas"] {
  return ELEMENTOS.slice(0, n).map((elemento, i) => ({ elemento, entrada: { estado: ESTADOS[i % 3], actualizado_cliente: ACTUALIZADO } }));
}

function gastos(perfil: number, n: number, dias: number, inicio: string): ContenidoPerfil["gastos"] {
  return Array.from({ length: n }, (_, i) => {
    const categoria = CATEGORIAS[i % 4];
    const entrada: GastoEntrada = {
      importe_centimos: 850 + i * 370,
      fecha: categoria === "alojamiento" ? null : sumar(inicio, i % dias),
      categoria,
      concepto: `Gasto de prueba ${i + 1}`,
      actualizado_cliente: ACTUALIZADO,
    };
    return { id: idGasto(perfil, i), entrada };
  });
}

const VUELO_IDA = (inicio: string): ReservaEntrada => ({
  tipo: "vuelo", sentido: "ida", origen: "MAD", destino: "FCO", fecha_inicio: inicio, hora_inicio: "07:35", zona_inicio: "Europe/Madrid", fecha_fin: inicio, hora_fin: "10:05", zona_fin: "Europe/Rome", localizador: "PRUEBA1",
});

function reservasMedias(inicio: string): ReservaEntrada[] {
  return [
    VUELO_IDA(inicio),
    { tipo: "hotel", nombre: "Hotel de prueba Trastevere", fecha_inicio: inicio, fecha_fin: sumar(inicio, 3), hora_inicio: "15:00" },
    { tipo: "entrada", nombre: "Visita de prueba al Coliseo", fecha_inicio: sumar(inicio, 1), hora_inicio: "09:30", hora_fin: "11:30" },
    { tipo: "tren", sentido: "ida", origen: "Roma", destino: "Florencia", fecha_inicio: sumar(inicio, 2), hora_inicio: "08:10", fecha_fin: sumar(inicio, 2), hora_fin: "09:35" },
    { tipo: "vuelo", sentido: "vuelta", origen: "FCO", destino: "MAD", fecha_inicio: sumar(inicio, 3), hora_inicio: "18:20", zona_inicio: "Europe/Rome", fecha_fin: sumar(inicio, 3), hora_fin: "21:00", zona_fin: "Europe/Madrid" },
  ];
}

// 30 reservas, el tope del producto: vuelo de ida, hotel, y el resto entradas
// repartidas por los 7 días a horas distintas.
function reservasLargo(inicio: string): ReservaEntrada[] {
  const base = [VUELO_IDA(inicio), { tipo: "hotel", nombre: "Hotel de prueba Centro", fecha_inicio: inicio, fecha_fin: sumar(inicio, 6), hora_inicio: "15:00" } as ReservaEntrada];
  const entradas = Array.from({ length: TOPE_RESERVAS - base.length }, (_, i): ReservaEntrada => {
    const hora = 9 + (i % 9);
    return { tipo: "entrada", nombre: `Entrada de prueba ${i + 1}`, fecha_inicio: sumar(inicio, i % 7), hora_inicio: `${String(hora).padStart(2, "0")}:00`, hora_fin: `${String(hora).padStart(2, "0")}:45` };
  });
  return [...base, ...entradas];
}

// `inicio` es el primer día del viaje (el vuelo de ida sale ese día).
export function contenidoPerfil(id: IdPerfil, inicio: string): ContenidoPerfil {
  if (id === "vacio") return { titulo: `${PREFIJO_PERFIL}vacío`, destino: "Lisboa", dias: 2, reservas: [], gastos: [], marcas: [], conInvitado: false };
  if (id === "a-medias") return { titulo: `${PREFIJO_PERFIL}a medias`, destino: "Roma", dias: 4, reservas: reservasMedias(inicio), gastos: gastos(2, 4, 4, inicio), marcas: marcas(6), conInvitado: false };
  return { titulo: `${PREFIJO_PERFIL}largo`, destino: "Roma", dias: 7, reservas: reservasLargo(inicio), gastos: gastos(3, 20, 7, inicio), marcas: marcas(10), conInvitado: true };
}

const FRANJAS = franjasComoArray("Roma");
function parada(id: string, lat: number): Parada {
  return { id, franja_id: "manana", nombre: `Sitio ${id}`, descripcion: "Descripción de prueba", duracion_min: 60, prioridad: 50, procedencia: { fuente: "propuesto-sin-verificar" }, coordenadas: { lat, lon: 12.49 } };
}

// Siembra el perfil en la pila local (nunca contra DEV) y devuelve el id del plan.
// Idempotente: el id del plan es fijo por perfil y todo lo demás es upsert.
export async function sembrarPerfil(servicio: SupabaseClient, id: IdPerfil, duenyoId: string, inicio = "2027-03-06"): Promise<string> {
  const c = contenidoPerfil(id, inicio);
  const planId = `perfil-prueba-${id}`;
  const plan: Plan = {
    id: planId,
    version: 1,
    destino: c.destino,
    personas: 2,
    dias: Array.from({ length: c.dias }, (_, d) => ({
      fecha: sumar(inicio, d),
      franjas: FRANJAS,
      paradas: [parada(`${id}-${d}-a`, 41.89 + d / 100), parada(`${id}-${d}-b`, 41.9 + d / 100)],
    })),
  };
  await guardarPlan(servicio, plan);
  const previo = await servicio.from("trabajos").select("id").eq("plan_id", planId).maybeSingle();
  if (!previo.data) {
    const { error } = await servicio.from("trabajos").insert({ usuario_id: duenyoId, tipo: "generacion", criterios: { destino_o_tipo: c.destino }, estado: "completado", plan_id: planId });
    if (error) throw new Error(`No se pudo sembrar el trabajo del perfil ${id}: ${error.message}`);
  }
  await servicio.from("reservas").delete().eq("plan_id", planId);
  for (const r of c.reservas) await crearReserva(servicio, planId, r);
  for (const g of c.gastos) await guardarGasto(servicio, planId, g.id, g.entrada);
  for (const m of c.marcas) await guardarMarca(servicio, planId, m.elemento, m.entrada);
  return planId;
}
