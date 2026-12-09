"use client";

import { useState } from "react";
import { cuandoCopia, useEstadoRed } from "@/lib/sinConexion/estadoRed";
import { cambiosSinSubir, sinRed, TEXTOS_SIN_CONEXION as T } from "@/lib/textos/sinConexion";

interface Props {
  // Hora de la lectura del plan que se está viendo.
  copiaDe: Date | null;
  // true cuando lo que se ve es la copia guardada aunque haya red (lectura lenta).
  esCopia?: boolean;
  pendientes: number;
  alSubirAhora: () => Promise<void>;
}

// Única franja de red del plan y único sitio de «Subir ahora»: así lo pendiente
// se ve y se fuerza en la primera pantalla, con o sin conexión.
export function AvisoRed({ copiaDe, esCopia = false, pendientes, alSubirAhora }: Props) {
  const { enLinea } = useEstadoRed();
  const [estado, setEstado] = useState<"quieto" | "subiendo" | "sin-red">("quieto");
  const sinConexion = !enLinea || esCopia;
  if (!sinConexion && pendientes === 0) return null;

  async function subir() {
    if (!navigator.onLine) {
      setEstado("sin-red");
      return;
    }
    setEstado("subiendo");
    try {
      await alSubirAhora();
    } catch {
      // Lo que no sube sigue en la cola y se reintenta solo.
    }
    setEstado("quieto");
  }

  return (
    <div role="status" className="aviso-red" data-testid="aviso-red">
      {sinConexion && copiaDe && <p>{sinRed(cuandoCopia(copiaDe))}</p>}
      {pendientes > 0 && (
        <p className="fila">
          <span data-testid="aviso-red-pendientes">{cambiosSinSubir(pendientes)}</span>
          <button type="button" onClick={() => void subir()} disabled={estado === "subiendo"}>
            {estado === "subiendo" ? T.subiendo.texto : T.subirAhora.texto}
          </button>
        </p>
      )}
      {estado === "sin-red" && !enLinea && pendientes > 0 && <p>{T.aunSinConexion.texto}</p>}
    </div>
  );
}
