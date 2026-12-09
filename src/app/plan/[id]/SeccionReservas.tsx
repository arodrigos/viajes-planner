"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { EstadoVacio } from "@/app/EstadoVacio";
import { IconoBedDouble, IconoPlane, IconoTicket, IconoTrainFront } from "@/lib/iconos/lucide";
import { crearColaBorrados } from "@/lib/reservas/borradoDiferido";
import { agruparPorDia, descripcionReserva, horaPrincipalReserva, resumenReservas } from "@/lib/reservas/presentar";
import { aBorradorReserva } from "@/lib/reservas/importar/aBorrador";
import type { BorradorImportado, EventoIcs } from "@/lib/reservas/importar/tipos";
import { piezasReserva } from "@/lib/reservas/resumen";
import { TOPE_RESERVAS, type Reserva } from "@/lib/reservas/tipos";
import { TEXTOS_IMPORTAR as TI, TEXTOS_RESERVAS as T } from "@/lib/textos/reservas";
import { AvisoDeshacer } from "./AvisoDeshacer";
import { useAvisoUnico } from "./avisoUnico";
import { FormularioReserva } from "./FormularioReserva";

// ssr:false: la importación de .ics solo existe en el navegador (#456); así no
// se emite una copia del parser en el servidor ni va en el JS inicial del plan.
const BotonImportar = dynamic(() => import("./ImportarReservas").then((m) => m.BotonImportar), { ssr: false });
const ListaEventos = dynamic(() => import("./ImportarReservas").then((m) => m.ListaEventos), { ssr: false });

// Sección del dueño para apuntar a mano sus reservas. Guardar una reserva no
// toca el plan: esta sección solo habla con /api/plan/[id]/reservas. La lista
// se pide al abrirla (no al cargar el plan) porque son datos personales.
// El archivo importado vive solo en memoria: eventos ya leídos, cuáles se han
// usado y cuál está en el formulario.
interface Importacion {
  eventos: EventoIcs[];
  hechos: number[];
  actual: { evento: EventoIcs; borrador: BorradorImportado } | null;
  eligiendo: boolean;
  guardadaUna: boolean;
}

const ICONO_TIPO = {
  vuelo: IconoPlane,
  tren: IconoTrainFront,
  hotel: IconoBedDouble,
  entrada: IconoTicket,
} as const;

// Zona horaria del destino a partir del centro de su caja: solo sirve para
// pasar a hora local un UTC sin GEO, y se marca como deducida.
async function zonaDelCentro(centro: { lat: number; lon: number } | null | undefined): Promise<string | null> {
  if (!centro) return null;
  try {
    return (await import("@photostructure/tz-lookup")).default(centro.lat, centro.lon);
  } catch {
    return null;
  }
}

export function SeccionReservas({
  planId,
  fechas,
  onCambio,
  centroDestino,
}: {
  planId: string;
  fechas: string[];
  onCambio?: (reservas: Reserva[]) => void;
  centroDestino?: { lat: number; lon: number } | null;
}) {
  const [importacion, setImportacion] = useState<Importacion | null>(null);
  const [abierta, setAbierta] = useState(false);
  const [reservas, setReservas] = useState<Reserva[] | null>(null);
  const [errorLista, setErrorLista] = useState(false);
  const [formulario, setFormulario] = useState<"nueva" | string | null>(null);
  const [errorBorrar, setErrorBorrar] = useState(false);
  const [aviso, setAviso] = useState<{ id: string; mensaje: string } | null>(null);
  const { abrir: abrirUnico, soltar: soltarUnico, registrar: registrarUnico } = useAvisoUnico();
  useEffect(() => {
    registrarUnico(cerrarAviso);
  });
  // Reservas quitadas de la pantalla cuyo DELETE aún no ha salido: si el servidor
  // falla, se devuelven a la lista tal como estaban.
  const quitadas = useRef(new Map<string, Reserva>());
  const [cola] = useState(() =>
    crearColaBorrados((id) => {
      const reserva = quitadas.current.get(id);
      // keepalive: el envío también ha de salir si la página se oculta o se cierra.
      void fetch(`/api/plan/${planId}/reservas/${id}`, {
        method: "DELETE",
        keepalive: true,
      })
        .then((r) => {
          if (r.ok || r.status === 404) return quitadas.current.delete(id);
          throw new Error(String(r.status));
        })
        .catch(() => {
          if (!reserva) return;
          quitadas.current.delete(id);
          setReservas((previas) => ordenar([...(previas ?? []).filter((p) => p.id !== id), reserva]));
          setErrorBorrar(true);
        });
    }),
  );

  // El DELETE pendiente sale al ocultar la página o al salir de la sección.
  useEffect(() => {
    const alOcultar = () => {
      if (document.visibilityState === "hidden") cola.cerrar();
    };
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", alOcultar);
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("pagehide", alOcultar);
      cola.cerrar();
    };
  }, [cola]);

  useEffect(() => {
    if (!abierta || reservas !== null) return;
    let vivo = true;
    fetch(`/api/plan/${planId}/reservas`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const datos: Reserva[] = await r.json();
        if (vivo) setReservas(datos);
      })
      .catch(() => {
        if (vivo) setErrorLista(true);
      });
    return () => {
      vivo = false;
    };
  }, [abierta, reservas, planId]);

  // El día necesita la lista del dueño para pintar sus reservas: se le avisa
  // cada vez que cambia, sin que la sección deje de ser autónoma.
  useEffect(() => {
    if (reservas !== null) onCambio?.(reservas);
  }, [reservas, onCambio]);

  function ordenar(lista: Reserva[]) {
    return agruparPorDia(lista).flatMap((g) => g.reservas);
  }

  function guardada(r: Reserva) {
    cerrarAviso();
    setReservas((previas) => ordenar([...(previas ?? []).filter((p) => p.id !== r.id), r]));
    setFormulario(null);
    setImportacion((i) =>
      i?.actual
        ? {
            ...i,
            hechos: [...i.hechos, i.actual.evento.indice],
            actual: null,
            guardadaUna: true,
          }
        : i,
    );
  }

  async function empezar(eventos: EventoIcs[]) {
    if (eventos.length === 1) await usar(eventos, [], eventos[0]);
    else
      setImportacion({
        eventos,
        hechos: [],
        actual: null,
        eligiendo: true,
        guardadaUna: false,
      });
  }

  async function usar(eventos: EventoIcs[], hechos: number[], evento: EventoIcs) {
    const borrador = aBorradorReserva(evento, {
      zonaDestino: await zonaDelCentro(centroDestino),
    });
    setFormulario(null);
    setImportacion({
      eventos,
      hechos,
      actual: { evento, borrador },
      eligiendo: false,
      guardadaUna: hechos.length > 0,
    });
  }

  function cancelarImportacion() {
    setImportacion(null);
  }

  // Otra acción de cambio cierra el aviso anterior (y envía su DELETE) antes de empezar.
  function cerrarAviso() {
    soltarUnico();
    cola.cerrar();
    setAviso(null);
  }

  function borrar(r: Reserva) {
    setErrorBorrar(false);
    quitadas.current.set(r.id, r);
    // Abre antes de encolar: cierra el aviso ajeno (o el propio anterior, enviando su DELETE).
    abrirUnico();
    cola.borrar(r.id);
    setReservas((previas) => (previas ?? []).filter((p) => p.id !== r.id));
    setAviso({ id: r.id, mensaje: T.borrada(descripcionReserva(r)) });
  }

  function deshacer() {
    const id = cola.deshacer();
    const r = id ? quitadas.current.get(id) : undefined;
    if (id) quitadas.current.delete(id);
    if (r) setReservas((previas) => ordenar([...(previas ?? []), r]));
    setAviso(null);
  }

  const lleno = (reservas?.length ?? 0) >= TOPE_RESERVAS;
  const pendientes = importacion ? importacion.eventos.filter((e) => !importacion.hechos.includes(e.indice)) : [];
  const siguiente = importacion && !importacion.actual && !importacion.eligiendo && importacion.guardadaUna ? pendientes[0] : undefined;
  const enFormulario = Boolean(importacion?.actual || importacion?.eligiendo || formulario === "nueva");

  return (
    <>
      <details className="seccion-reservas pila" open={abierta} onToggle={(e) => setAbierta(e.currentTarget.open)}>
        <summary>{T.titulo}</summary>
        {errorLista && <p role="alert">{T.errorLista}</p>}
        {reservas !== null && (
          <p className="resumen-reservas" data-testid="reservas-resumen">
            {resumenReservas(reservas).texto}
          </p>
        )}
        {reservas !== null && !enFormulario && (
          <>
            {importacion?.guardadaUna && (
              <div className="aviso-importar pila" role="status" data-testid="importar-aviso">
                <strong>{TI.guardada}</strong>
                {siguiente && !lleno && (
                  <button type="button" className="boton" onClick={() => void usar(importacion.eventos, importacion.hechos, siguiente)}>
                    {TI.siguiente(importacion.hechos.length + 1, importacion.eventos.length)}
                  </button>
                )}
                {siguiente && lleno && <p>{TI.topeEnArchivo}</p>}
              </div>
            )}
            {reservas.length === 0 && <EstadoVacio testId="reservas-vacio" icono={IconoTicket} titulo={T.vacioTitulo} texto={T.vacio} />}
            {lleno ? (
              <p className="aviso-tope" role="status" data-testid="reservas-tope">
                {T.avisoTope}
              </p>
            ) : (
              <>
                <button
                  type="button"
                  className="boton boton-principal"
                  onClick={() => {
                    cerrarAviso();
                    setImportacion(null);
                    setFormulario("nueva");
                  }}
                >
                  {T.apuntar}
                </button>
                <BotonImportar
                  deshabilitado={false}
                  onEventos={(e) => {
                    cerrarAviso();
                    void empezar(e);
                  }}
                />
              </>
            )}
          </>
        )}
        {importacion?.actual ? (
          <FormularioReserva key={importacion.actual.evento.indice} planId={planId} fechas={fechas} borrador={importacion.actual.borrador} onGuardada={guardada} onCancelar={cancelarImportacion} />
        ) : importacion?.eligiendo ? (
          <ListaEventos
            eventos={importacion.eventos}
            hechos={new Set(importacion.hechos)}
            fechas={fechas}
            onUsar={(e) => void usar(importacion.eventos, importacion.hechos, e)}
            onCancelar={cancelarImportacion}
          />
        ) : formulario === "nueva" ? (
          <FormularioReserva planId={planId} fechas={fechas} onGuardada={guardada} onCancelar={() => setFormulario(null)} />
        ) : null}
        {errorBorrar && <p role="alert">{T.errorBorrar}</p>}
        {reservas !== null &&
          agruparPorDia(reservas).map((grupo) => (
            <section key={grupo.fecha} className="pila" aria-labelledby={`reservas-dia-${grupo.fecha}`}>
              <h3 id={`reservas-dia-${grupo.fecha}`} className="dia-reservas">
                {grupo.encabezado}
              </h3>
              <ul className="pila" aria-label={grupo.encabezado}>
                {grupo.reservas.map((r) => {
                  const Icono = ICONO_TIPO[r.tipo];
                  const principal = horaPrincipalReserva(r);
                  return formulario === r.id ? (
                    <li key={r.id}>
                      <FormularioReserva planId={planId} fechas={fechas} inicial={r} onGuardada={guardada} onCancelar={() => setFormulario(null)} />
                    </li>
                  ) : (
                    <li key={r.id} className="fila fila-reserva" data-testid="reserva" data-tipo={r.tipo}>
                      <Icono />
                      <span className="cuerpo-reserva">
                        {principal && (
                          <strong className="hora-reserva-lista" data-testid="reserva-hora">
                            {principal.texto}
                          </strong>
                        )}
                        <span data-sensible>{piezasReserva(r).join(" · ")}</span>
                      </span>
                      <span className="fila">
                        <button
                          type="button"
                          onClick={() => {
                            cerrarAviso();
                            setFormulario(r.id);
                          }}
                        >
                          {T.editar}
                        </button>
                        <button type="button" className="accion-peligro" onClick={() => borrar(r)}>
                          {T.borrar}
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
      </details>
      {aviso && <AvisoDeshacer mensaje={aviso.mensaje} alDeshacer={deshacer} alCerrar={cerrarAviso} />}
    </>
  );
}
