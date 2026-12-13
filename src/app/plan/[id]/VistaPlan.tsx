"use client";

import { TEXTO_ESQUELETO_PLAN, TEXTOS_ESPERA as TE } from "@/lib/textos/espera";
import { useRouter, useSearchParams } from "next/navigation";
import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import { ajustarDia, diaPorDefecto, hoyEnZona, leerDiaDeUrl, valorParaUrl, type DiaElegido } from "@/lib/plan/dias";
import { eventosDelDia } from "./SeccionEventos";
import { CabeceraPlan } from "./CabeceraPlan";
import { PanelDia } from "./PanelDia";
import { EstadoCopia } from "./EstadoCopia";
import { AvisoRed } from "./AvisoRed";
import { leerCopiaPlan } from "@/lib/sinConexion/guardados";
import { subirTodo, usePendientes } from "@/lib/sinConexion/estadoRed";
import { Compartir } from "./Compartir";
import { SeccionGastos } from "./SeccionGastos";
import { SeccionPreparativos } from "./SeccionPreparativos";
import { SeccionReservas } from "./SeccionReservas";
import { centroDeCaja } from "@/lib/reservas/importar/zona";
import { hotelDelDia, reservasDelDia, reservasPublicasDelDia } from "@/lib/reservas/enElDia";
import type { Reserva } from "@/lib/reservas/tipos";
import { ComoLeerPlan } from "./ComoLeerPlan";
import { GuardarMapas } from "./GuardarMapas";
import { PanelResumen } from "./PanelResumen";
import { SelectorDias } from "./SelectorDias";
import { AvisoOrden } from "./AvisoOrden";
import { AvisoArreglo } from "./HojaArreglos";
import { useArreglos } from "./useArreglos";
import { TEXTOS_ORDEN, useOrdenDia } from "./useOrdenDia";
import { borrarCopiaPlan } from "@/lib/sinConexion/borrar";
import { CABECERA_REINTENTO, REINTENTO_COPIA_MS } from "@/lib/sinConexion/reglas";
import { TEXTOS_COMPARTIR } from "@/lib/textos/compartir";
import type { PlanPublico } from "./tiposVista";

const PLAN_VACIO: PlanPublico = { id: "", version: 0, destino: "", dias: [], avisos: [], recomendaciones: [], regenerando: false, trabajoId: "" };

// Con la sesión caducada el acceso es la entrada de Mis viajes, que ya pide el
// código por correo: no existe una ruta /acceso propia.
function AvisoSesion({ copiaDe, id }: { copiaDe: string | null; id: string }) {
  const fecha = copiaDe ? new Date(copiaDe) : null;
  const texto =
    fecha && !Number.isNaN(fecha.getTime())
      ? TE.sesionCaducadaConCopia.texto.replace("{fecha}", fecha.toLocaleDateString("es-ES", { day: "numeric", month: "long" }))
      : TE.sesionCaducada.texto;
  return (
    <div role="status" className="aviso-red" data-testid="aviso-sesion">
      <p>{texto}</p>
      <p>
        <a href={`/viajes?volver=${encodeURIComponent(`/plan/${id}`)}`} className="boton">
          {TE.entrarDeNuevo.texto}
        </a>
      </p>
    </div>
  );
}

export function VistaPlan({ id }: { id: string }) {
  const router = useRouter();
  const parametros = useSearchParams();
  const [plan, setPlan] = useState<PlanPublico | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Un 404 con red es que el plan ya no es nuestro (o nunca lo fue): se borra la copia.
  const [sinAcceso, setSinAcceso] = useState(false);
  // B7: con un 401 el plan se enseña desde la copia guardada, si la hay.
  const [sesionCaducada, setSesionCaducada] = useState<{ copiaDe: string | null } | null>(null);
  // Hora de lectura de lo que se está viendo y si viene de la copia del SW.
  const [lectura, setLectura] = useState<{ leidoEn: string | null; esCopia: boolean } | null>(null);
  // alt-ac5: recargar (tras usar una alternativa) es volver a pedir
  // /api/plan/[id] -- esa ruta devuelve siempre la versión más reciente,
  // así que no hace falta nada más que repetir la misma petición.
  const [recargarContador, setRecargarContador] = useState(0);
  const pendientes = usePendientes(id);
  const [elegidoPorUsuario, setElegidoPorUsuario] = useState<DiaElegido | null>(null);
  const moverFoco = useRef(false);
  // Las reservas completas solo las tiene el dueño; un invitado usa plan.reservas.
  const [reservasDueno, setReservasDueno] = useState<Reserva[] | null>(null);

  useEffect(() => {
    let cancelado = false;

    async function cargar() {
      try {
        const respuesta = await fetch(`/api/plan/${id}`);
        if (respuesta.status === 404) {
          // La copia y el mapa se borran aunque la pantalla ya no esté: es lo que
          // impide seguir viendo sin conexión un plan al que se retiró el acceso.
          await borrarCopiaPlan(id);
          if (!cancelado) {
            setPlan(null);
            setSinAcceso(true);
          }
          return;
        }
        if (respuesta.status === 401) {
          const copia = await leerCopiaPlan(id);
          if (cancelado) return;
          setError(null);
          setSesionCaducada({ copiaDe: copia?.leidoEn ?? null });
          if (copia) {
            setPlan(copia.plan as PlanPublico);
            setLectura({ leidoEn: copia.leidoEn, esCopia: true });
          }
          return;
        }
        if (!respuesta.ok) {
          if (!cancelado) setError(TE.errorCargaPlan.texto);
          return;
        }
        const datos: PlanPublico = await respuesta.json();
        if (!cancelado) {
          setPlan(datos);
          setError(null);
          setSinAcceso(false);
          setSesionCaducada(null);
          setLectura({ leidoEn: respuesta.headers?.get("x-plan-leido-en") ?? null, esCopia: respuesta.headers?.get("x-copia-guardada") === "1" });
        }
      } catch {
        if (!cancelado) setError(TE.errorCargaPlan.texto);
      }
    }

    cargar();
    return () => {
      cancelado = true;
    };
  }, [id, recargarContador]);

  // La lista del dueño se pide al cargar para pintar sus reservas en el día
  // sin esperar a que abra la sección «Reservas».
  const esDueno = plan !== null && plan.compartido?.rol !== "miembro";
  useEffect(() => {
    if (!esDueno || lectura?.esCopia) return;
    let vivo = true;
    fetch(`/api/plan/${id}/reservas`)
      .then((r) => (r.ok ? r.json() : null))
      .then((datos: unknown) => {
        if (vivo && Array.isArray(datos)) setReservasDueno(datos as Reserva[]);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [id, esDueno, lectura?.esCopia]);

  // Referencia estable: la lista de preparativos se recalcula solo si cambian los tipos.
  const tiposReserva = useMemo(() => (reservasDueno ?? []).map((r) => r.tipo), [reservasDueno]);

  const fijos = useMemo(
    () => (reservasDueno ? (fecha: string) => reservasDelDia(reservasDueno, fecha) : (fecha: string) => reservasPublicasDelDia(plan?.reservas ?? [], fecha)),
    [reservasDueno, plan?.reservas],
  );

  const esCopia = lectura?.esCopia === true;
  const soloLectura = plan?.compartido?.rol === "miembro";

  // El plan que devuelve el guardado del orden sustituye al de la pantalla; una
  // copia guardada (sin red) no se reordena: los controles no se pintan.
  const orden = useOrdenDia(plan ?? PLAN_VACIO, (nuevo) => {
    setPlan(nuevo);
    setLectura({ leidoEn: new Date().toISOString(), esCopia: false });
  });

  // arreglo-un-toque: mismo canal que el orden para pintar el plan que cambia.
  const arreglos = useArreglos(plan ?? PLAN_VACIO, (nuevo) => {
    setPlan(nuevo);
    setLectura({ leidoEn: new Date().toISOString(), esCopia: false });
  });

  // Al volver la conexión, la copia se sustituye sola por la versión fresca.
  useEffect(() => {
    if (!esCopia) return;
    const alVolver = () => setRecargarContador((n) => n + 1);
    window.addEventListener("online", alVolver);
    return () => window.removeEventListener("online", alVolver);
  }, [esCopia]);

  // Con la copia en pantalla pero red disponible (lectura lenta que el SW cortó a
  // los 6 s), se reintenta en segundo plano y la copia se cambia por la versión
  // fresca en cuanto llega, sin esperar al evento «online».
  useEffect(() => {
    if (!esCopia) return;
    let cancelado = false;
    let enCurso = false;
    const intentar = async () => {
      if (enCurso || navigator.onLine === false) return;
      enCurso = true;
      try {
        const respuesta = await fetch(`/api/plan/${id}`, { headers: { [CABECERA_REINTENTO]: "1" } });
        if (!respuesta.ok || respuesta.headers.get("x-copia-guardada") === "1") return;
        const datos: PlanPublico = await respuesta.json();
        if (cancelado) return;
        setPlan(datos);
        setError(null);
        setLectura({ leidoEn: respuesta.headers.get("x-plan-leido-en") ?? new Date().toISOString(), esCopia: false });
      } catch {
        // Sigue sin llegar: la copia se queda y se vuelve a intentar.
      } finally {
        enCurso = false;
      }
    };
    void intentar();
    const temporizador = setInterval(intentar, REINTENTO_COPIA_MS);
    return () => {
      cancelado = true;
      clearInterval(temporizador);
    };
  }, [esCopia, id]);

  // Primera visita: el SW toma el control después de cargar, así que ni el plan
  // ni las fotos ya pintadas pasaron por él. Se repiten para que queden guardados.
  useEffect(() => {
    if (!("serviceWorker" in navigator) || navigator.serviceWorker.controller) return;
    const alControlar = () => {
      setRecargarContador((n) => n + 1);
      for (const img of document.querySelectorAll<HTMLImageElement>("img.foto-parada, img.foto-alternativa")) {
        if (img.complete && img.naturalWidth > 0) void fetch(img.currentSrc || img.src, { mode: "cors" }).catch(() => undefined);
      }
    };
    navigator.serviceWorker.addEventListener("controllerchange", alControlar, { once: true });
    return () => navigator.serviceWorker.removeEventListener("controllerchange", alControlar);
  }, []);

  const fechas = useMemo(() => plan?.dias.map((d) => d.fecha) ?? [], [plan]);
  const hoy = hoyEnZona(plan?.zona);
  const dePorDefecto = diaPorDefecto(fechas, hoy);
  // El día elegido a mano gana a la URL, y la URL a «hoy»: así recargar
  // conserva el día y un ?dia inválido cae en el valor por defecto.
  const dia: DiaElegido = (elegidoPorUsuario === null ? null : ajustarDia(elegidoPorUsuario, fechas.length)) ?? leerDiaDeUrl(parametros.get("dia"), fechas.length) ?? dePorDefecto;

  // La URL refleja siempre el día visible. replaceState y no router.replace:
  // Next lo integra con useSearchParams sin pedir nada al servidor (sin red no
  // habría respuesta RSC), y Atrás sale del plan en vez de recorrer los días.
  const valorUrl = valorParaUrl(dia);
  useEffect(() => {
    if (!plan || parametros.get("dia") === valorUrl) return;
    const url = new URL(window.location.href);
    url.searchParams.set("dia", valorUrl);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [plan, valorUrl, parametros]);

  // Tras cambiar de día el foco pasa al encabezado del panel, para que un
  // lector de pantalla anuncie dónde está.
  useEffect(() => {
    if (!moverFoco.current) return;
    moverFoco.current = false;
    document.getElementById("titulo-panel")?.focus();
  }, [dia]);

  function elegir(nuevo: DiaElegido) {
    moverFoco.current = true;
    // Transición: pintar el panel del día (tarjetas, mapa) es trabajo largo con la
    // CPU de un móvil, y el clic no debe esperar a ese render para el siguiente frame (INP).
    startTransition(() => setElegidoPorUsuario(nuevo));
  }

  return (
    <div className="pila">
      {error && (
        <>
          <p role="alert">{error}</p>
          <p>
            <button
              type="button"
              className="boton"
              onClick={() => {
                setError(null);
                setRecargarContador((n) => n + 1);
              }}
            >
              {TE.reintentar.texto}
            </button>
          </p>
        </>
      )}
      {sinAcceso && (
        <>
          <h1>Tu plan de viaje</h1>
          <p role="alert" data-testid="acceso-retirado">
            {TEXTOS_COMPARTIR.accesoRetirado}
          </p>
          <p>
            <a href="/viajes" className="boton">
              {TEXTOS_COMPARTIR.irAMisViajes}
            </a>
          </p>
        </>
      )}
      {sesionCaducada && !plan && (
        <>
          <h1>Tu plan de viaje</h1>
          <AvisoSesion copiaDe={null} id={id} />
        </>
      )}
      {!error && !plan && !sinAcceso && !sesionCaducada && (
        <>
          <h1>Tu plan de viaje</h1>
          {/* Esqueleto con la forma real (carril de días y tarjetas de parada): reserva el alto y evita saltos al cargar. */}
          {/* Párrafo estático con el tamaño y el peso de la línea resumen definitiva (.resumen-plan, dos líneas en móvil): el LCP es el mayor elemento pintado, y si este fuera menor se iría al resumen cuando responde la API. */}
          <p className="resumen-plan">{TEXTO_ESQUELETO_PLAN}</p>
          <div className="esqueleto" role="status" aria-busy="true" data-testid="esqueleto-plan">
            <span className="solo-lectores">{TE.cargandoPlan.texto}</span>
            <div className="esqueleto-bloque esqueleto-bloque-corto" />
            <div className="esqueleto-bloque" />
            <div className="esqueleto-bloque" />
          </div>
        </>
      )}

      {plan && (
        <>
          <CabeceraPlan
            plan={plan}
            planId={id}
            onRegenerado={(trabajoId) => router.push(`/trabajos/${trabajoId}`)}
            onCiudadGuardada={() => setRecargarContador((n) => n + 1)}
            soloLectura={soloLectura}
            dia={dia}
          />
          {sesionCaducada && <AvisoSesion copiaDe={sesionCaducada.copiaDe} id={id} />}
          <AvisoRed copiaDe={lectura?.leidoEn ? new Date(lectura.leidoEn) : null} esCopia={esCopia && !sesionCaducada} pendientes={pendientes} alSubirAhora={subirTodo} />
          {!esCopia && lectura?.leidoEn ? <EstadoCopia planId={id} leidoEn={lectura.leidoEn} /> : null}
          {!soloLectura && <GuardarMapas planId={id} dias={plan.dias} puedeGuardar={!esCopia} />}
          {!soloLectura && !esCopia && <SeccionReservas planId={id} fechas={fechas} onCambio={setReservasDueno} centroDestino={centroDeCaja(plan.ciudad?.caja)} />}
          {!soloLectura && !esCopia && plan.presupuesto && <SeccionGastos planId={id} fechas={fechas} hoy={hoy} presupuesto={plan.presupuesto} />}
          {!soloLectura && (
            <SeccionPreparativos
              planId={id}
              datos={plan.preparativos}
              latitud={plan.ciudad?.caja ? (plan.ciudad.caja.minLat + plan.ciudad.caja.maxLat) / 2 : null}
              tiposReserva={tiposReserva}
            />
          )}
          {!soloLectura && !esCopia && <Compartir planId={id} />}
          <SelectorDias fechas={fechas} elegido={dia} hoy={hoy} onElegir={elegir} />
          {dia === "resumen" ? (
            <PanelResumen plan={plan} onElegirDia={elegir} />
          ) : (
            (() => {
              const indice = dia - 1;
              const diaPlan = plan.dias[indice];
              const etapa = diaPlan.etapa !== undefined ? plan.etapas?.[diaPlan.etapa] : undefined;
              return (
                <PanelDia
                  key={diaPlan.fecha}
                  dia={diaPlan}
                  indice={indice}
                  eventos={eventosDelDia(plan.eventos?.eventos, diaPlan.fecha).filter((e) => diaPlan.etapa === undefined || e.etapa === diaPlan.etapa)}
                  destino={plan.destino}
                  etapa={etapa ? { ciudad: etapa.ciudad.nombre ?? etapa.pais, caja: etapa.ciudad.caja } : undefined}
                  planId={id}
                  version={plan.version}
                  puedeAnadirSitios={!esCopia && !soloLectura}
                  soloLectura={soloLectura}
                  hoy={hoy}
                  zona={plan.zona}
                  calculo={plan.calculo}
                  onPlanActualizado={() => setRecargarContador((n) => n + 1)}
                  onIrAResumen={() => elegir("resumen")}
                  ordenPendiente={orden.recalculando(indice) ? orden.ordenEnPantalla(indice) : undefined}
                  onMover={esCopia || soloLectura ? undefined : (idParada, direccion) => orden.mover(indice, idParada, direccion)}
                  onOptimizar={esCopia || soloLectura ? undefined : (nuevo, aviso) => (nuevo ? orden.aplicarOrden(indice, nuevo, { inmediato: true, aviso }) : orden.informar(aviso || TEXTOS_ORDEN.yaOptimo))}
                  // Soltar es un gesto único: no hay ráfaga que agrupar.
                  diasPlan={plan.dias}
                  fijos={fijos}
                  hotel={(() => {
                    const h = reservasDueno && !soloLectura ? hotelDelDia(reservasDueno, diaPlan.fecha) : undefined;
                    return h ? { nombre: h.nombre, ubicacion: h.ubicacion } : null;
                  })()}
                  onArreglar={esCopia || soloLectura ? undefined : (arreglo, idParada) => void arreglos.aplicar(arreglo, idParada, indice)}
                  onReordenar={esCopia || soloLectura ? undefined : (nuevo) => orden.aplicarOrden(indice, nuevo, { inmediato: true })}
                />
              );
            })()
          )}
          <AvisoOrden orden={orden} />
          <AvisoArreglo arreglos={arreglos} />
          {soloLectura && (
            <>
              <GuardarMapas planId={id} dias={plan.dias} puedeGuardar={!esCopia} />
              <ComoLeerPlan />
            </>
          )}
        </>
      )}
    </div>
  );
}
