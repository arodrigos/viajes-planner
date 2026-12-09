"use client";

import { IconoX } from "@/lib/iconos/lucide";
import { TEXTOS_RESERVAS as T } from "@/lib/textos/reservas";

// Aviso fijo abajo con «Deshacer», sin temporizador (WCAG 2.2.1): se cierra con ✕,
// con la siguiente acción de cambio o al salir de la página. No roba el foco.
export function AvisoDeshacer({ mensaje, alDeshacer, alCerrar }: { mensaje: string; alDeshacer: () => void; alCerrar: () => void }) {
  return (
    <div className="aviso-orden-vivo aviso-deshacer" role="status" aria-live="polite" data-testid="aviso-deshacer">
      <div className="aviso-orden">
        <span data-sensible>{mensaje}</span>
        <span className="fila">
          <button type="button" onClick={alDeshacer}>{T.deshacer}</button>
          <button type="button" aria-label={T.cerrarAviso} onClick={alCerrar}><IconoX /></button>
        </span>
      </div>
    </div>
  );
}
