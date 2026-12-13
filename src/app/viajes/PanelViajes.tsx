"use client";

import { useEffect, useRef, useState } from "react";
import { EstadoVacio } from "@/app/EstadoVacio";
import { TEXTOS_PROGRESO as P } from "@/lib/textos/progreso";
import { pasoActual } from "@/lib/cola/pasos";
import { IconoPlane, IconoX } from "@/lib/iconos/lucide";
import { TEXTOS_COMPARTIR } from "@/lib/textos/compartir";
import { conDestino, TEXTOS_ESPERA as E } from "@/lib/textos/espera";
import { CONFIRMAR_VIAJE, TEXTOS_VIAJES as T } from "@/lib/textos/viajes";
import { esViajePasado, hoyLocalISO } from "@/lib/viajes/clasificar";
import {
  esFechaISO,
  etiquetaEstado,
  formatearRangoViaje,
  ordenarPasados,
  ordenarProximos,
  situacionViaje,
  textoSituacion,
} from "@/lib/viajes/presentar";
import { borrarCopiaPlan, borrarCopias } from "@/lib/sinConexion/borrar";
import { PanelAcceso } from "../criterios/PanelAcceso";

interface ViajeListado {
  id: string;
  destino: string;
  fecha: string;
  fecha_inicio?: string | null;
  fecha_fin: string | null;
  estado: string;
  plan_id: string | null;
  // compartir-datos: el plan es de otra persona y se ve en solo lectura.
  compartido?: boolean;
}

export function PanelViajes() {
  const [viajes, setViajes] = useState<ViajeListado[] | null>(null);
  const [correo, setCorreo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [necesitaAcceso, setNecesitaAcceso] = useState(false);
  const [recargaId, setRecargaId] = useState(0);
  const [cerrandoSesion, setCerrandoSesion] = useState(false);
  const [confirmandoId, setConfirmandoId] = useState<string | null>(null);
  const [eliminandoId, setEliminandoId] = useState<string | null>(null);
  const [errorEliminarId, setErrorEliminarId] = useState<string | null>(null);
  const volverA = useRef<string | null>(null);

  useEffect(() => {
    if (confirmandoId === null && volverA.current) {
      document.getElementById(volverA.current)?.focus();
      volverA.current = null;
    }
  }, [confirmandoId]);

  useEffect(() => {
    let cancelado = false;

    async function cargar() {
      try {
        const respuesta = await fetch("/api/viajes");
        if (cancelado) return;
        if (respuesta.status === 401) {
          setNecesitaAcceso(true);
          return;
        }
        if (!respuesta.ok) {
          setError(E.errorCargaViajes.texto);
          return;
        }
        const datos: { correo: string; viajes: ViajeListado[] } = await respuesta.json();
        if (cancelado) return;
        setError(null);
        setNecesitaAcceso(false);
        setCorreo(datos.correo);
        setViajes(datos.viajes);
      } catch {
        if (!cancelado) setError(E.errorCargaViajes.texto);
      }
    }

    cargar();
    return () => {
      cancelado = true;
    };
  }, [recargaId]);

  // viajes-ac5: cierre de sesión real (no solo borrar estado local); tras el
  // POST, /api/viajes ya responde 401 -se vuelve a "pidiendo-acceso"
  // directamente en vez de esperar a un recargar() que llegaría a la misma
  // conclusión con una petición de más.
  async function cerrarSesion() {
    setCerrandoSesion(true);
    try {
      await fetch("/api/auth/cerrar-sesion", { method: "POST" });
    } catch {
      // Sin red el POST falla; la copia local se borra igual y la sesión del
      // servidor caduca por su cuenta.
    } finally {
      // ses-ac1: las copias se van aunque el POST falle (sin red justo al
      // pulsar), porque el dispositivo puede ser de otra persona al minuto.
      await borrarCopias();
      setCerrandoSesion(false);
      setViajes(null);
      setNecesitaAcceso(true);
    }
  }

  // borrar-ac1: sin confirmar no desaparece nada -- este handler solo se
  // invoca desde el botón del segundo paso, nunca del primer "Eliminar".
  // borrar-ac2/ac3: el borrado real lo hace el servidor (marcado, filtrado
  // por sesión); aquí solo se refleja el resultado en la lista local.
  // Cancelar o Esc cierran sin enviar nada y devuelven el foco al botón de origen.
  function cancelarEliminar(id: string) {
    if (eliminandoId === id) return;
    volverA.current = `eliminar-viaje-${id}`;
    setConfirmandoId(null);
  }

  async function eliminarViaje(id: string) {
    setEliminandoId(id);
    setErrorEliminarId(null);
    try {
      const respuesta = await fetch(`/api/viajes/${id}`, { method: "DELETE" });
      if (!respuesta.ok) {
        setErrorEliminarId(id);
        return;
      }
      const planId = (viajes ?? []).find((v) => v.id === id)?.plan_id;
      if (planId) await borrarCopiaPlan(planId);
      setViajes((actuales) => (actuales ?? []).filter((v) => v.id !== id));
      setConfirmandoId(null);
    } catch {
      setErrorEliminarId(id);
    } finally {
      setEliminandoId(null);
    }
  }

  if (necesitaAcceso) {
    return (
      <PanelAcceso
        onVerificado={() => {
          // ses-ac2: copias de una sesión anterior en este navegador.
          void borrarCopias({ conservarGastos: true });
          setNecesitaAcceso(false);
          setRecargaId((n) => n + 1);
        }}
      />
    );
  }

  // viajes-ac4: el error se distingue del estado vacío -nunca una lista en
  // blanco indistinguible de "no hay viajes".
  // txt-ac4: el error dice qué hacer y trae su botón para hacerlo.
  if (error) {
    return (
      <div className="pila">
        <p role="alert">{error}</p>
        <p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setRecargaId((n) => n + 1);
            }}
          >
            {E.reintentar.texto}
          </button>
        </p>
      </div>
    );
  }

  if (!viajes)
    return (
      <>
        {/* Párrafo estático con la misma clase y al menos dos líneas en móvil, como la línea definitiva con el correo: así el LCP queda aquí y no se va a ella cuando responde /api/viajes. */}
        <p className="ayuda">Estos son los viajes de tu cuenta: los próximos y los que ya has hecho, con sus fechas.</p>
        <div className="esqueleto" role="status" aria-busy="true" data-testid="esqueleto-viajes">
          <span className="solo-lectores">{T.cargando.texto}</span>
          <div className="esqueleto-bloque" />
          <div className="esqueleto-bloque" />
        </div>
      </>
    );

  const hoy = hoyLocalISO(new Date());
  const proximos = ordenarProximos(viajes.filter((v) => !esViajePasado(v.fecha_fin, hoy)));
  const pasados = ordenarPasados(viajes.filter((v) => esViajePasado(v.fecha_fin, hoy)));

  const tarjetaViaje = (viaje: ViajeListado) => {
    // viajes-ac1: completado enlaza a su plan; cualquier otro estado
    // (encolado, en-curso, pausado, fallido, caducado) enlaza a la
    // pantalla de progreso, que ya sabe explicar cada uno de ellos.
    // El viaje en curso con plan listo abre «hoy»: sin parámetro dia, el plan
    // ya arranca en el día de hoy.
    const situacion = situacionViaje(viaje.fecha_inicio, viaje.fecha_fin, hoy);
    const textoDeSituacion = textoSituacion(situacion);
    const planListo = viaje.estado === "completado" && viaje.plan_id;
    const fallado = viaje.estado === "fallido" || viaje.estado === "caducado";
    const preparando = ["encolado", "en-curso", "pausado", "pausado-por-cuota"].includes(viaje.estado);
    const { n, de } = pasoActual(viaje.estado);
    const enlace = planListo
      ? {
          href: `/plan/${viaje.plan_id}`,
          texto: situacion.tipo === "en-curso" ? T.abrirHoy.texto : T.verItinerario.texto,
        }
      : { href: `/trabajos/${viaje.id}`, texto: fallado ? P.verQueHaPasado.texto : preparando ? E.verProgreso.texto : T.verProgreso.texto };
    return (
      <li key={viaje.id} className="tarjeta-parada pila">
        <div>
          <strong>{viaje.destino}</strong>
          {/* Un <time> admite una sola fecha: lleva el inicio y el texto del
              rango entero. Sin fechas exactas (una época) va como texto. */}
          {esFechaISO(viaje.fecha_inicio) ? (
            <p>
              <time dateTime={viaje.fecha_inicio}>{formatearRangoViaje(viaje.fecha_inicio, viaje.fecha_fin)}</time>
            </p>
          ) : (
            <p>{formatearRangoViaje(viaje.fecha, null)}</p>
          )}
          {textoDeSituacion && <p>{textoDeSituacion}</p>}
          {preparando ? (
            <>
              <p data-testid="tarjeta-preparando">
                {conDestino(E.tarjetaPreparando.texto, viaje.destino).replace("{n}", String(n)).replace("{de}", String(de))}
              </p>
              <progress value={n - 1} max={de} aria-label={E.progreso.texto} />
            </>
          ) : fallado ? (
            <p className="texto-peligro" data-testid="tarjeta-fallida">
              <IconoX tamano={16} /> {P.noSePudo.texto}
            </p>
          ) : (
            <p className="ayuda">{etiquetaEstado(viaje.estado)}</p>
          )}
          {viaje.compartido && (
            <p className="etiqueta-compartido" data-testid="etiqueta-compartido">
              {TEXTOS_COMPARTIR.etiquetaViaje}
            </p>
          )}
        </div>

        {confirmandoId === viaje.id ? (
          // borrar-ac4: nombra el viaje, dice lo que va a pasar y no
          // promete papelera ni recuperación; cancelar (autoFocus) es
          // la salida por defecto.
          // peso-ac2: «Cancelar» conserva el estilo neutro por
          // defecto -es la salida segura, no lleva marca de peligro-
          // y «Eliminar de verdad» pasa a `.boton-peligro` (relleno),
          // para que los dos dejen de compartir exactamente el mismo
          // estilo computado.
          <div
            className="aviso"
            role="alertdialog"
            aria-label={CONFIRMAR_VIAJE.tituloEliminar(viaje.destino)}
            onKeyDown={(evento) => {
              if (evento.key === "Escape") cancelarEliminar(viaje.id);
            }}
          >
            <p>{CONFIRMAR_VIAJE.confirmarEliminar(viaje.destino)}</p>
            <div className="fila">
              <button type="button" autoFocus onClick={() => cancelarEliminar(viaje.id)}>
                {T.cancelar.texto}
              </button>
              <button
                type="button"
                className="boton-peligro"
                onClick={() => void eliminarViaje(viaje.id)}
                disabled={eliminandoId === viaje.id}
              >
                {eliminandoId === viaje.id ? T.eliminando.texto : T.eliminarDeVerdad.texto}
              </button>
            </div>
            {errorEliminarId === viaje.id && <p role="alert">{T.errorEliminar.texto}</p>}
          </div>
        ) : (
          // peso-ac1: el enlace principal pasa a `.boton-principal`
          // (el mismo énfasis que ya usa `button[type="submit"]`) y
          // «Eliminar» pasa a `.accion-peligro` -color y borde de
          // peligro, sin relleno, para no competir en peso visual
          // con la acción principal de la misma fila-.
          <div className="fila">
            <a href={enlace.href} className="boton boton-principal">
              {enlace.texto}
            </a>
            {!viaje.compartido && (
              <button type="button" id={`eliminar-viaje-${viaje.id}`} className="accion-peligro" onClick={() => setConfirmandoId(viaje.id)}>
                {T.eliminar.texto}
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="pila">
      {/* otro-ac1: solo en la rama con viajes -el estado vacío ya tiene su
          propio enlace a /criterios ("Cuéntanos tu viaje") y duplicarlo
          sería un segundo camino, justo lo que el diseño prohíbe (otro-ac3).
          Va lo primero bajo el título, antes de la fila de la cuenta y del
          <ul>, para que se vea sin scroll aunque haya muchos viajes -era la
          queja del dueño del producto: no encontrarlo mirando la pantalla
          entera- y sin quedar pegado a «Cerrar sesión». Mismo destino que el
          enlace principal de la portada, pero con el estilo neutro de
          `.boton`: lo encuentra su posición, y el énfasis (`.boton-principal`)
          queda para la acción de cada tarjeta, que con varios viajes ya no
          compite con un segundo control igual de marcado. */}
      {viajes.length > 0 && (
        <p>
          <a href="/criterios" className="boton">
            {T.pedirOtro.texto}
          </a>
        </p>
      )}

      <div className="fila">
        {/* viajes-ac4: texto de ayuda que aclara de qué cuenta es la lista. */}
        <p className="ayuda">Estos son los viajes de la cuenta ligada a {correo}.</p>
        <button type="button" onClick={() => void cerrarSesion()} disabled={cerrandoSesion}>
          {cerrandoSesion ? T.cerrandoSesion.texto : T.cerrarSesion.texto}
        </button>
      </div>

      {viajes.length === 0 && (
        <EstadoVacio
          testId="viajes-vacio"
          icono={IconoPlane}
          ilustracion={<IlustracionViajes />}
          titulo={E.vacioTitulo.texto}
          texto={E.vacioTexto.texto}
          accion={{ texto: E.planificar.texto, href: "/criterios" }}
        />
      )}

      {viajes.length > 0 && (
        <>
          <section aria-labelledby="viajes-proximos" className="pila">
            <h2 id="viajes-proximos">{T.proximos.texto}</h2>
            {proximos.length > 0 ? (
              <ul className="pila">{proximos.map(tarjetaViaje)}</ul>
            ) : (
              <p className="ayuda">{T.sinProximos.texto}</p>
            )}
          </section>
          <section aria-labelledby="viajes-pasados" className="pila">
            <h2 id="viajes-pasados">{T.pasados.texto}</h2>
            {pasados.length > 0 ? (
              <ul className="pila">{pasados.map(tarjetaViaje)}</ul>
            ) : (
              <p className="ayuda">{T.sinPasados.texto}</p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

// SVG propio y decorativo (sin coste ni licencia): una maleta con el color del texto.
function IlustracionViajes() {
  return (
    <svg aria-hidden="true" focusable="false" width={96} height={96} viewBox="0 0 96 96" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
      <rect x="16" y="30" width="64" height="46" rx="8" />
      <path d="M36 30v-6a6 6 0 0 1 6-6h12a6 6 0 0 1 6 6v6" />
      <path d="M16 52h64" />
      <path d="M42 52v6h12v-6" />
    </svg>
  );
}
