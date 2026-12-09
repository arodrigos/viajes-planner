"use client";

import { useEffect, useRef } from "react";
import { IconoX } from "@/lib/iconos/lucide";
import type { ArregloPropuesto } from "@/lib/plan/arreglos";
import { TEXTOS_ARREGLOS } from "@/lib/textos/arreglos";
import type { Arreglos } from "./useArreglos";

const FOCALIZABLES = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

// Hoja que sube desde abajo con las opciones para una parada en conflicto. El
// foco entra en ella, queda atrapado dentro y vuelve a «Arreglar» al cerrarse.
// Al abrirse añade una entrada de historial para que Atrás la cierre sin salir
// del plan; cerrada por cualquier otra vía, consume esa misma entrada, así que
// con la hoja cerrada un solo Atrás sale del plan.
export function HojaArreglos({ nombreParada, opciones, onElegir, onCerrar }: { nombreParada: string; opciones: ArregloPropuesto[]; onElegir: (arreglo: ArregloPropuesto) => void; onCerrar: () => void }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const hoja = useRef<HTMLDivElement>(null);
  const alCerrar = useRef(onCerrar);
  useEffect(() => {
    alCerrar.current = onCerrar;
  });
  useEffect(() => {
    const origen = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    titulo.current?.focus();
    // null: Next completa su propio estado interno al parchear pushState.
    window.history.pushState(null, "");
    let entradaPropia = true;
    const alAtras = () => {
      entradaPropia = false;
      alCerrar.current();
    };
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === "Escape") return alCerrar.current();
      if (e.key !== "Tab" || !hoja.current) return;
      const controles = Array.from(hoja.current.querySelectorAll<HTMLElement>(FOCALIZABLES));
      if (controles.length === 0) return;
      const primero = controles[0];
      const ultimo = controles[controles.length - 1];
      const dentro = hoja.current.contains(document.activeElement);
      if (e.shiftKey && (!dentro || document.activeElement === primero || document.activeElement === titulo.current)) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && (!dentro || document.activeElement === ultimo)) {
        e.preventDefault();
        primero.focus();
      }
    };
    window.addEventListener("popstate", alAtras);
    window.addEventListener("keydown", alTeclear);
    return () => {
      window.removeEventListener("popstate", alAtras);
      window.removeEventListener("keydown", alTeclear);
      if (entradaPropia) window.history.back();
      origen?.focus();
    };
  }, []);
  return (
    <div className="hoja-arreglos-fondo" data-testid="hoja-arreglos-fondo" onClick={onCerrar}>
      <div className="hoja-arreglos" role="dialog" aria-modal="true" aria-labelledby="titulo-hoja-arreglos" data-testid="hoja-arreglos" ref={hoja} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="boton hoja-cerrar" data-testid="hoja-cerrar" onClick={onCerrar}>
          <IconoX /> {TEXTOS_ARREGLOS.cerrar.texto}
        </button>
        <h2 id="titulo-hoja-arreglos" ref={titulo} tabIndex={-1}>
          {TEXTOS_ARREGLOS.tituloHoja.texto.replace("{parada}", nombreParada)}
        </h2>
        {opciones.length === 0 ? (
          <p data-testid="hoja-sin-opciones">{TEXTOS_ARREGLOS.sinOpciones.texto}</p>
        ) : (
          <ul className="pila">
            {opciones.map((o, i) => (
              <li key={`${o.tipo}-${i}`}>
                <button type="button" className="boton" data-testid={`arreglo-${o.tipo}`} onClick={() => onElegir(o)}>
                  {o.etiqueta}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="boton" data-testid="arreglo-dejarla" onClick={onCerrar}>
          {TEXTOS_ARREGLOS.dejarla.texto}
        </button>
      </div>
    </div>
  );
}

export function AvisoArreglo({ arreglos }: { arreglos: Arreglos }) {
  return (
    <div className="aviso-orden-vivo aviso-arreglo-vivo" role="status" aria-live="polite" data-testid="aviso-arreglo">
      {arreglos.error ? (
        <div className="aviso-orden aviso-orden-error">
          <span>{arreglos.error}</span>
        </div>
      ) : (
        arreglos.aviso && (
          <div className="aviso-orden">
            <span>{arreglos.aviso.conDeshacer ? `${arreglos.aviso.texto} · ` : arreglos.aviso.texto}</span>
            <span className="fila">
              {arreglos.aviso.conDeshacer && (
                <button type="button" className="boton" onClick={arreglos.deshacer}>
                  {TEXTOS_ARREGLOS.deshacer.texto}
                </button>
              )}
              <button type="button" className="boton" aria-label={TEXTOS_ARREGLOS.cerrarAviso.texto} onClick={arreglos.cerrarAviso}>
                <IconoX />
              </button>
            </span>
          </div>
        )
      )}
    </div>
  );
}
