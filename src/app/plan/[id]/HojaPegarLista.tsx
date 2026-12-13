"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { IconoCheck, IconoX } from "@/lib/iconos/lucide";
import { analizarListaSitios, lineasQueQuedan } from "@/lib/sitios/importar";
import { TEXTOS_IMPORTAR as T } from "@/lib/textos/importarSitios";

interface Props {
  planId: string;
  indiceDia: number;
  version: number;
  existentes: string[];
  pendientes: number;
  onCerrar: () => void;
  onImportado: () => void;
}

// Hoja de «Pegar una lista»: cabecera y pie fijos, solo se desplaza el cuerpo, y
// su alto sigue a visualViewport para que el teclado en pantalla no tape el pie.
// El estado del plan (versión, sitios propios, pendientes) se copia al montar y
// se corrige con lo que trae un 409, sin cerrar la hoja ni perder el texto.
export function HojaPegarLista({ planId, indiceDia, version, existentes, pendientes, onCerrar, onImportado }: Props) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [estadoPlan, setEstadoPlan] = useState({ version, existentes, pendientes });
  const [actualizado, setActualizado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [alto, setAlto] = useState<number | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  const { lineas } = useMemo(() => analizarListaSitios(texto, estadoPlan), [texto, estadoPlan]);
  const seAnaden = lineas.filter((l) => l.estado === "se-anade").length;
  const noSe = lineas.length - seAnaden;

  useEffect(() => {
    const origen = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    campo.current?.focus();
    return () => origen?.focus();
  }, []);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const ajustar = () => setAlto(vv.height);
    ajustar();
    vv.addEventListener("resize", ajustar);
    return () => vv.removeEventListener("resize", ajustar);
  }, []);

  function pedirCerrar() {
    if (texto.trim() === "") onCerrar();
    else setConfirmando(true);
  }

  async function enviar() {
    setEnviando(true);
    setError(null);
    try {
      const r = await fetch(`/api/plan/${planId}/sitios/importar`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ version_base: estadoPlan.version, dia: indiceDia, texto }),
      });
      if (r.status === 409) {
        const d = (await r.json()) as { version: number; existentes: string[]; pendientes: number };
        setEstadoPlan({ version: d.version, existentes: d.existentes, pendientes: d.pendientes });
        setActualizado(true);
        setAviso(T.desfasado);
        return;
      }
      if (r.status === 403 || r.status === 404) return setError(T.sinPermiso);
      if (!r.ok) return setError(T.red);
      const d = (await r.json()) as { anadidos: string[]; version: number };
      const quedan = lineasQueQuedan(lineas);
      onImportado();
      if (quedan.length === 0) return onCerrar();
      setEstadoPlan((p) => ({ version: d.version, existentes: [...p.existentes, ...d.anadidos], pendientes: p.pendientes + d.anadidos.length }));
      setActualizado(false);
      setTexto(quedan.join("\n"));
      setAviso(T.quedan(d.anadidos.length));
    } catch {
      setError(T.red);
    } finally {
      setEnviando(false);
    }
  }

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
    } catch {
      setError(T.red);
    }
  }

  // En el documento y no en la hoja: tras pulsar el velo el foco queda en el body
  // y un onKeyDown de la hoja no vería el Esc.
  // Se vuelve a registrar en cada render para ver el estado vigente de pedirCerrar.
  useEffect(() => {
    const escuchar = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (confirmando) {
        setConfirmando(false);
        campo.current?.focus();
      } else pedirCerrar();
    };
    document.addEventListener("keydown", escuchar, true);
    return () => document.removeEventListener("keydown", escuchar, true);
  });

  const sinLineas = lineas.length > 0 && seAnaden === 0;
  return (
    <div className="hoja-pegar-fondo" data-testid="hoja-pegar-fondo" onClick={() => texto.trim() === "" && onCerrar()}>
      <div className="hoja-pegar" role="dialog" aria-modal="true" aria-labelledby={`${id}-titulo`} data-testid="hoja-pegar" style={alto ? { maxHeight: `${alto}px` } : undefined} onClick={(e) => e.stopPropagation()}>
        <header className="hoja-pegar-cabecera">
          <h2 id={`${id}-titulo`} ref={titulo} tabIndex={-1}>
            {T.titulo}
          </h2>
          <button type="button" className="boton hoja-cerrar" aria-label={T.cerrar} onClick={pedirCerrar}>
            <IconoX />
          </button>
        </header>
        <div className="hoja-pegar-cuerpo">
          {aviso && (
            <p role="status" className="aviso-sitio" data-testid="aviso-pegar">
              {aviso}
            </p>
          )}
          <div className="campo">
            <label htmlFor={`${id}-texto`}>{T.etiquetaCampo}</label>
            <textarea id={`${id}-texto`} ref={campo} rows={4} className="campo-lista" value={texto} aria-describedby={`${id}-ayuda`} onChange={(e) => { setTexto(e.target.value); setCopiado(false); }} />
            <p className="ayuda" id={`${id}-ayuda`}>
              {T.ayuda} {T.ayudaEnlaces}
            </p>
          </div>
          {sinLineas && <p className="mensaje-error">{T.ninguna}</p>}
          {lineas.length === 0 ? (
            <p className="ayuda">{T.vacio}</p>
          ) : (
            <ul className="pila lista-resultado" aria-label={T.resultado} data-testid="resultado-lineas">
              {lineas.map((l, i) => (
                <li key={i} className={l.estado === "se-anade" ? "linea-ok" : "linea-no"} data-estado={l.estado}>
                  {l.estado === "se-anade" ? <IconoCheck tamano={16} /> : <IconoX tamano={16} />}
                  <span>
                    {l.delEnlace && l.estado === "se-anade" ? (
                      <>
                        {T.estado[l.estado]} · <strong>{l.nombre}</strong> {T.delEnlace}
                      </>
                    ) : (
                      <>
                        <strong>{l.nombre ?? l.original}</strong> — {T.estado[l.estado]}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {aviso && aviso !== T.desfasado && (
            <button type="button" className="boton" onClick={copiar}>
              {copiado ? T.copiado : T.copiar}
            </button>
          )}
          {error && (
            <p role="alert" className="mensaje-error" data-testid="error-pegar">
              {error}
            </p>
          )}
        </div>
        <footer className="hoja-pegar-pie">
          <p aria-live="polite" data-testid="resumen-pegar">
            {T.resumen(seAnaden, noSe)}
          </p>
          <button type="button" className="boton boton-principal" disabled={seAnaden === 0 || enviando} onClick={() => void enviar()}>
            {T.boton(seAnaden, actualizado)}
          </button>
        </footer>
        {confirmando && (
          <div className="hoja-pegar-confirmar" role="alertdialog" aria-modal="true" aria-labelledby={`${id}-conf`} data-testid="confirmar-descartar">
            <p id={`${id}-conf`}>{T.confirmarTitulo}</p>
            <div className="fila">
              <button type="button" className="boton boton-principal" autoFocus onClick={() => { setConfirmando(false); campo.current?.focus(); }}>
                {T.seguir}
              </button>
              <button type="button" className="boton" onClick={onCerrar}>
                {T.descartar}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
