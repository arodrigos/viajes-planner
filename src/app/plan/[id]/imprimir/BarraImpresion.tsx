"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { IconoCopy, IconoFlechaIzquierda, IconoPrinter } from "@/lib/iconos/lucide";
import { ayudaImpresion, type AyudaImpresion } from "@/lib/plan/ayudaImpresion";
import { TEXTOS_IMPRESION as T } from "@/lib/textos/impresion";
import estilos from "./imprimir.module.css";

interface Props {
  modo: "dia" | "todos";
  hrefEsteDia: string;
  hrefTodo: string;
  hrefVolver: string;
}

let ayudaCacheada: AyudaImpresion | undefined;
function ayudaDelNavegador(): AyudaImpresion {
  // useSyncExternalStore exige el mismo objeto entre lecturas.
  ayudaCacheada ??= ayudaImpresion({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
  });
  return ayudaCacheada;
}

export function BarraImpresion({ modo, hrefEsteDia, hrefTodo, hrefVolver }: Props) {
  // La ayuda depende del navegador: en el servidor no existe (null) y el cliente
  // la lee del propio navegador, que no cambia mientras la página está abierta.
  const ayuda = useSyncExternalStore(() => () => {}, ayudaDelNavegador, () => null);
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiado(true);
    } catch {
      setCopiado(false);
    }
  }

  return (
    <div className={estilos.barra}>
      <Link href={hrefVolver} className={estilos.volver}>
        <IconoFlechaIzquierda /> {T.volver.texto}
      </Link>
      <nav aria-label={T.queImprimir.texto} className={estilos.selector}>
        <Link href={hrefEsteDia} aria-current={modo === "dia" ? "page" : undefined}>
          {T.esteDia.texto}
        </Link>
        <Link href={hrefTodo} aria-current={modo === "todos" ? "page" : undefined}>
          {T.todoElViaje.texto}
        </Link>
      </nav>
      <div className={estilos.acciones}>
        <button type="button" className="boton boton-principal" onClick={() => window.print()}>
          <IconoPrinter /> {T.imprimir.texto}
        </button>
        {ayuda?.planB && (
          <button type="button" className="boton" onClick={() => void copiar()}>
            <IconoCopy /> {T.copiarEnlace.texto}
          </button>
        )}
      </div>
      {ayuda && <p className={estilos.ayuda}>{ayuda.textoCompleto}</p>}
      <p role="status" className={estilos.ayuda}>
        {copiado ? T.enlaceCopiado.texto : ""}
      </p>
    </div>
  );
}
