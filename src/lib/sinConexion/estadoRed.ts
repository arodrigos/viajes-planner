"use client";

import { useEffect, useState } from "react";
import { colaDeSalida } from "@/lib/gastos/cola";
import { colaPreparativos } from "@/lib/preparativos/cola";

export interface EstadoRed {
  enLinea: boolean;
  desde: Date | null;
}

// Empieza «en línea» también en servidor para no desajustar la hidratación; el
// efecto lee el valor real y escucha los dos eventos del navegador.
export function useEstadoRed(): EstadoRed {
  const [estado, setEstado] = useState<EstadoRed>({ enLinea: true, desde: null });
  useEffect(() => {
    const poner = (enLinea: boolean) => setEstado((e) => (e.enLinea === enLinea && e.desde ? e : { enLinea, desde: new Date() }));
    poner(navigator.onLine !== false);
    const alVolver = () => poner(true);
    const alPerder = () => poner(false);
    window.addEventListener("online", alVolver);
    window.addEventListener("offline", alPerder);
    return () => {
      window.removeEventListener("online", alVolver);
      window.removeEventListener("offline", alPerder);
    };
  }, []);
  return estado;
}

async function contar(planId: string): Promise<number> {
  const [gastos, marcas] = await Promise.all([
    colaDeSalida().pendientes(planId).catch(() => []),
    colaPreparativos().pendientes(planId).catch(() => []),
  ]);
  return [...gastos, ...marcas].filter((o) => o.estado !== "rechazada").length;
}

// Gastos sin subir + marcas de preparativos pendientes de este plan.
export function usePendientes(planId: string): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    let vivo = true;
    const leer = () => void contar(planId).then((v) => vivo && setN(v));
    leer();
    const bajas = [colaDeSalida().alCambiar(leer), colaPreparativos().alCambiar(leer)];
    return () => {
      vivo = false;
      bajas.forEach((b) => b());
    };
  }, [planId]);
  return n;
}

export async function subirTodo(): Promise<void> {
  await Promise.all([colaDeSalida().sincronizar(), colaPreparativos().sincronizar()]);
}

const DIA = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" });
const HORA = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", hour12: false });

// «hoy a las 09:41» si la copia es de hoy; si no, con su día.
export function cuandoCopia(copia: Date, ahora: Date = new Date()): string {
  const mismoDia = copia.toDateString() === ahora.toDateString();
  return `${mismoDia ? "hoy" : `el ${DIA.format(copia)}`} a las ${HORA.format(copia)}`;
}
