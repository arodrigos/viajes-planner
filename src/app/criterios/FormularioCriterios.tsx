"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { guardarBorrador, leerBorrador } from "@/lib/criterios/borrador";
import { validarCriterios } from "@/lib/criterios/validar";
import { erroresDeCampos, type CampoCriterios } from "@/lib/criterios/erroresCampo";
import { accesoPendienteCaducado, borrarAccesoPendiente, leerAccesoPendiente } from "@/lib/auth/accesoPendiente";
import { TEXTOS_ACCESO } from "@/lib/textos/acceso";
import { TEXTOS_CRITERIOS as T } from "@/lib/textos/criterios";
import { PanelAcceso, type CodigoPedido } from "./PanelAcceso";
import { ETIQUETA_INTERES, INTERESES, MAX_INTERESES, RITMOS, type Interes, type Ritmo } from "@/lib/criterios/intereses";
import { MODOS_TRANSPORTE, type CriteriosViaje, type Modo, type Perfil } from "@/lib/criterios/tipos";

const ETIQUETAS_MODO: Record<Modo, string> = { coche: "Coche", avion: "Avión", tren: "Tren", autobus: "Autobús" };

const ETIQUETAS_RITMO: Record<Ritmo, string> = { tranquilo: "Tranquilo", normal: "Normal", intenso: "Intenso" };
const AYUDA_RITMO: Record<Ritmo, string> = {
  tranquilo: T.ayudaRitmoTranquilo.texto,
  normal: T.ayudaRitmoNormal.texto,
  intenso: T.ayudaRitmoIntenso.texto,
};

const CRITERIOS_INICIALES: CriteriosViaje = {
  destino_o_tipo: "",
  fechas: { modo: "epoca", epoca: "" },
  dias: 5,
  personas: [{ edad: 30 }],
  perfil: "familiar",
  presupuesto_eur: 1000,
  alojamiento: undefined,
};

// pantalla-ac5: qué pantalla se muestra dentro de /criterios además del
// propio formulario. "pidiendo-acceso" es el único caso: se entra en cuanto
// `POST /api/plan` responde 401 y se sale al verificar el código, SIN
// navegar ni salir nunca de esta página.
type Vista = "formulario" | "pidiendo-acceso";

export function FormularioCriterios() {
  const router = useRouter();
  const [criterios, setCriterios] = useState<CriteriosViaje>(CRITERIOS_INICIALES);
  const [conAlojamiento, setConAlojamiento] = useState(false);
  const [errores, setErrores] = useState<Partial<Record<CampoCriterios, string>>>({});
  const [enfocar, setEnfocar] = useState(0);
  const formulario = useRef<HTMLFormElement>(null);
  const [cargado, setCargado] = useState(false);
  const [vista, setVista] = useState<Vista>("formulario");
  const [mensajeEnvio, setMensajeEnvio] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [avisoIntereses, setAvisoIntereses] = useState(false);
  const [codigoRecuperado, setCodigoRecuperado] = useState<CodigoPedido | null>(null);

  useEffect(() => {
    // localStorage no existe en el servidor: hidratar el borrador tiene que
    // esperar a este efecto aunque dispare un segundo render, no hay forma
    // de leerlo durante el render inicial sin desincronizar SSR e hidratación.
    // Sigue siendo una red de seguridad contra cerrar la pestaña, ya no una
    // pieza del flujo de acceso (pantalla-ac5/ac7): el acceso ya no sale
    // nunca de esta página, así que no hay salto de contexto que sobrevivir.
    const borrador = leerBorrador();
    if (borrador) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- hidratación desde localStorage, no sincronización derivada de props/estado
      setCriterios(borrador);
      setConAlojamiento(Boolean(borrador.alojamiento));
    }
    // b3-ac7: si el móvil descartó la pestaña al ir al correo, se vuelve al
    // paso del código sin pedir otro (gastaría el cupo de correos de Auth).
    const ahora = Date.now();
    const pendiente = leerAccesoPendiente(ahora);
    if (pendiente) {
      setCriterios(pendiente.criterios);
      setConAlojamiento(Boolean(pendiente.criterios.alojamiento));
      setCodigoRecuperado({ correo: pendiente.correo, pedidoEn: pendiente.pedidoEn });
      setVista("pidiendo-acceso");
    } else if (accesoPendienteCaducado(ahora)) {
      borrarAccesoPendiente();
      setMensajeEnvio(TEXTOS_ACCESO.codigoCaducado.texto);
    }
    setCargado(true);
  }, []);

  useEffect(() => {
    if (cargado) guardarBorrador(criterios);
  }, [criterios, cargado]);

  async function enviarPlan(datos: CriteriosViaje) {
    setEnviando(true);
    setMensajeEnvio(null);
    try {
      const respuesta = await fetch("/api/plan", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(datos),
      });

      if (respuesta.status === 202) {
        const { id } = (await respuesta.json()) as { id: string };
        router.push(`/trabajos/${id}`);
        return;
      }
      if (respuesta.status === 401) {
        // pantalla-ac5/ac7: sin bandera de "envío pendiente" -no hace falta,
        // porque no se sale de esta página. `criterios` sigue en memoria tal
        // cual, y PanelAcceso llama a onVerificado() en cuanto el código se
        // canjea con éxito.
        setVista("pidiendo-acceso");
        return;
      }
      // El mensaje se elige por el tipo de fallo, nunca por el cuerpo de la
      // respuesta: puede traer texto de Supabase o HTML que no es para nadie.
      if (respuesta.status === 429) {
        // El borrador ya está en localStorage desde el primer cambio.
        setMensajeEnvio(T.errorLimite.texto);
        return;
      }
      if (respuesta.status === 400) {
        // Solo un 400 es de verdad un problema de los datos. Se señala el
        // campo con la validación local; si el servidor ve algo que ella no,
        // queda el mensaje general.
        setErrores(erroresDeCampos(datos));
        setMensajeEnvio(T.errorCriterios.texto);
        return;
      }
      setMensajeEnvio(T.errorNuestro.texto);
    } catch {
      setMensajeEnvio(T.errorRed.texto);
    } finally {
      setEnviando(false);
    }
  }

  function actualizarPersona(indice: number, edad: number) {
    setCriterios((c) => ({
      ...c,
      personas: c.personas.map((p, i) => (i === indice ? { edad } : p)),
    }));
  }

  function añadirPersona() {
    setCriterios((c) => ({ ...c, personas: [...c.personas, { edad: 18 }] }));
  }

  function quitarPersona(indice: number) {
    setCriterios((c) => ({ ...c, personas: c.personas.filter((_, i) => i !== indice) }));
  }

  // Sin ninguna casilla la clave desaparece (no queda []): «cualquier medio»
  // es la ausencia del campo, igual que en los criterios antiguos.
  function alternarModo(modo: Modo, marcado: boolean) {
    setCriterios((c) => {
      const elegidos = MODOS_TRANSPORTE.filter((m) => (m === modo ? marcado : (c.transporte ?? []).includes(m)));
      const siguiente: CriteriosViaje = { ...c };
      delete siguiente.transporte;
      if (elegidos.length > 0) siguiente.transporte = elegidos;
      return siguiente;
    });
  }

  // Normal o sin marcar es lo mismo: la clave desaparece, como en transporte.
  function elegirRitmo(ritmo: Ritmo) {
    setCriterios((c) => {
      const siguiente: CriteriosViaje = { ...c };
      delete siguiente.ritmo;
      if (ritmo !== "normal") siguiente.ritmo = ritmo;
      return siguiente;
    });
  }

  // El cuarto interés no se marca y se explica por qué; el orden de marcado
  // se conserva porque decide cuál cita «por qué se propone».
  function alternarInteres(interes: Interes, marcado: boolean) {
    const actuales = criterios.intereses ?? [];
    if (marcado && actuales.length >= MAX_INTERESES) {
      setAvisoIntereses(true);
      return;
    }
    setAvisoIntereses(false);
    const elegidos = marcado ? [...actuales, interes] : actuales.filter((i) => i !== interes);
    setCriterios((c) => {
      const siguiente: CriteriosViaje = { ...c };
      delete siguiente.intereses;
      if (elegidos.length > 0) siguiente.intereses = elegidos;
      return siguiente;
    });
  }

  // Un campo se valida al salir de él, no mientras se escribe: un error a
  // media palabra regaña a quien aún no ha terminado. Moverse dentro del mismo
  // grupo (inicio → fin) no cuenta como salir.
  function alSalir(campo: CampoCriterios) {
    return (e: React.FocusEvent<HTMLElement>) => {
      if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
      const mensaje = erroresDeCampos(criterios)[campo];
      setErrores((previos) => {
        const siguientes = { ...previos };
        if (mensaje) siguientes[campo] = mensaje;
        else delete siguientes[campo];
        return siguientes;
      });
    };
  }

  function alSubmit(e: React.FormEvent) {
    e.preventDefault();
    const porCampo = erroresDeCampos(criterios);
    setErrores(porCampo);
    if (Object.keys(porCampo).length > 0) {
      setEnfocar((n) => n + 1);
      return;
    }
    // Sin error de campo pero con el esquema en contra (p. ej. un destino de
    // más de 120 caracteres): mensaje general en vez de enviar a ciegas.
    if (!validarCriterios(criterios).valido) {
      setMensajeEnvio(T.errorCriterios.texto);
      return;
    }
    setMensajeEnvio(null);
    void enviarPlan(criterios);
  }

  // Al enviar con errores, el foco va al primer campo mal: así lo anuncia el
  // lector de pantalla y quien usa teclado no tiene que buscarlo.
  useEffect(() => {
    if (enfocar > 0) formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [enfocar]);

  if (vista === "pidiendo-acceso") {
    return <PanelAcceso criterios={criterios} recuperado={codigoRecuperado} onVerificado={() => void enviarPlan(criterios)} />;
  }

  return (
    <form ref={formulario} onSubmit={alSubmit} noValidate aria-label={T.etiquetaFormulario.texto} className="formulario">
      {/* usabilidad-ac8(b): el aviso previo es la pieza central de este
          bloque. Va ANTES de cualquier interacción, no solo cuando el envío
          falla con 401 -convierte la sorpresa de "pulsé Continuar y no pasó
          nada" en una expectativa desde el principio. */}
      <div className="aviso">
        {/* txt-ac1: el aviso previo también fija que el código no es una
            comprobación suelta, es un inicio de sesión -con cuenta propia
            detrás, aunque hoy nadie la vea ni la gestione desde aquí. */}
        <p>{T.avisoPrevio.texto}</p>
      </div>
      {enviando && <p role="status">{T.enviando.texto}</p>}
      <div className="campo">
        <label htmlFor="destino_o_tipo">{T.etiquetaDestino.texto}</label>
        <input
          id="destino_o_tipo"
          type="text"
          aria-describedby={errores.destino ? "ayuda-destino_o_tipo error-destino" : "ayuda-destino_o_tipo"}
          aria-invalid={errores.destino ? true : undefined}
          value={criterios.destino_o_tipo}
          onChange={(e) => setCriterios((c) => ({ ...c, destino_o_tipo: e.target.value }))}
          onBlur={alSalir("destino")}
        />
        <p id="ayuda-destino_o_tipo" className="ayuda">
          {T.ayudaDestino.texto}
        </p>
        <MensajeCampo id="error-destino" texto={errores.destino} />
      </div>

      <fieldset onBlur={alSalir("fechas")}>
        <legend>Fechas o época</legend>
        <label>
          <input
            type="radio"
            name="modo_fechas"
            checked={criterios.fechas.modo === "epoca"}
            onChange={() => setCriterios((c) => ({ ...c, fechas: { modo: "epoca", epoca: "" } }))}
          />
          {T.usarEpoca.texto}
        </label>
        {criterios.fechas.modo === "epoca" && (
          <input
            aria-label="Época del año"
            aria-invalid={errores.fechas ? true : undefined}
            aria-describedby={errores.fechas ? "error-fechas" : undefined}
            type="text"
            value={criterios.fechas.epoca}
            onChange={(e) => setCriterios((c) => ({ ...c, fechas: { modo: "epoca", epoca: e.target.value } }))}
          />
        )}
        <label>
          <input
            type="radio"
            name="modo_fechas"
            checked={criterios.fechas.modo === "fechas"}
            onChange={() => setCriterios((c) => ({ ...c, fechas: { modo: "fechas", inicio: "", fin: "" } }))}
          />
          Usar fechas concretas
        </label>
        {criterios.fechas.modo === "fechas" && (
          <div className="fila">
            <input
              aria-label="Fecha de inicio"
              aria-invalid={errores.fechas ? true : undefined}
              aria-describedby={errores.fechas ? "error-fechas" : undefined}
              type="date"
              value={criterios.fechas.inicio}
              onChange={(e) =>
                setCriterios((c) => ({
                  ...c,
                  fechas: { modo: "fechas", inicio: e.target.value, fin: c.fechas.modo === "fechas" ? c.fechas.fin : "" },
                }))
              }
            />
            <input
              aria-label="Fecha de fin"
              aria-invalid={errores.fechas ? true : undefined}
              aria-describedby={errores.fechas ? "error-fechas" : undefined}
              type="date"
              value={criterios.fechas.fin}
              onChange={(e) =>
                setCriterios((c) => ({
                  ...c,
                  fechas: { modo: "fechas", inicio: c.fechas.modo === "fechas" ? c.fechas.inicio : "", fin: e.target.value },
                }))
              }
            />
          </div>
        )}
        <MensajeCampo id="error-fechas" texto={errores.fechas} />
      </fieldset>

      <div className="campo">
        <label htmlFor="dias">Número de días</label>
        <input
          id="dias"
          type="number"
          min={1}
          max={60}
          aria-invalid={errores.dias ? true : undefined}
          aria-describedby={errores.dias ? "error-dias" : undefined}
          value={criterios.dias}
          onChange={(e) => setCriterios((c) => ({ ...c, dias: Number(e.target.value) }))}
          onBlur={alSalir("dias")}
        />
        <MensajeCampo id="error-dias" texto={errores.dias} />
      </div>

      <fieldset onBlur={alSalir("edad")}>
        <legend>Personas y edades</legend>
        {criterios.personas.map((persona, indice) => (
          <div key={indice} className="fila">
            <label htmlFor={`edad-${indice}`}>Persona {indice + 1}, edad</label>
            <input
              id={`edad-${indice}`}
              type="number"
              min={0}
              max={120}
              aria-invalid={errores.edad ? true : undefined}
              aria-describedby={errores.edad ? "error-edad" : undefined}
              value={persona.edad}
              onChange={(e) => actualizarPersona(indice, Number(e.target.value))}
            />
            {criterios.personas.length > 1 && (
              <button type="button" onClick={() => quitarPersona(indice)}>
                Quitar
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={añadirPersona}>
          + Añadir persona
        </button>
        <MensajeCampo id="error-edad" texto={errores.edad} />
      </fieldset>

      <div className="campo">
        <label htmlFor="perfil">Perfil de viaje</label>
        <select
          id="perfil"
          value={criterios.perfil}
          onChange={(e) => setCriterios((c) => ({ ...c, perfil: e.target.value as Perfil }))}
        >
          <option value="familiar">Familiar</option>
          <option value="amigos">Con amigos</option>
          <option value="pareja">En pareja</option>
          <option value="solo">En solitario</option>
        </select>
      </div>

      <div className="campo">
        <label htmlFor="presupuesto_eur">{T.etiquetaPresupuesto.texto}</label>
        <input
          id="presupuesto_eur"
          type="number"
          min={1}
          aria-describedby={errores.presupuesto ? "ayuda-presupuesto_eur error-presupuesto" : "ayuda-presupuesto_eur"}
          aria-invalid={errores.presupuesto ? true : undefined}
          value={criterios.presupuesto_eur}
          onChange={(e) => setCriterios((c) => ({ ...c, presupuesto_eur: Number(e.target.value) }))}
          onBlur={alSalir("presupuesto")}
        />
        <p id="ayuda-presupuesto_eur" className="ayuda">
          {T.ayudaPresupuesto.texto}
        </p>
        <MensajeCampo id="error-presupuesto" texto={errores.presupuesto} />
      </div>

      <fieldset aria-describedby="ayuda-transporte">
        <legend>{T.leyendaTransporte.texto}</legend>
        {MODOS_TRANSPORTE.map((modo) => (
          <label key={modo}>
            <input
              type="checkbox"
              checked={(criterios.transporte ?? []).includes(modo)}
              onChange={(e) => alternarModo(modo, e.target.checked)}
            />
            {ETIQUETAS_MODO[modo]}
          </label>
        ))}
        <p id="ayuda-transporte" className="ayuda">
          {T.ayudaTransporte.texto}
        </p>
      </fieldset>

      <fieldset aria-describedby="ayuda-ritmo">
        <legend>Ritmo del viaje</legend>
        {RITMOS.map((ritmo) => (
          <label key={ritmo}>
            <input
              type="radio"
              name="ritmo"
              checked={(criterios.ritmo ?? "normal") === ritmo}
              onChange={() => elegirRitmo(ritmo)}
            />
            {ETIQUETAS_RITMO[ritmo]}
          </label>
        ))}
        <p id="ayuda-ritmo" className="ayuda" data-testid="ayuda-ritmo">
          {AYUDA_RITMO[criterios.ritmo ?? "normal"]}
        </p>
      </fieldset>

      <fieldset aria-describedby="ayuda-intereses">
        <legend>Intereses (opcional)</legend>
        {INTERESES.map((interes) => (
          <label key={interes}>
            <input
              type="checkbox"
              checked={(criterios.intereses ?? []).includes(interes)}
              onChange={(e) => alternarInteres(interes, e.target.checked)}
            />
            {ETIQUETA_INTERES[interes]}
          </label>
        ))}
        <p id="ayuda-intereses" className="ayuda">
          {T.ayudaIntereses.texto}
        </p>
        {avisoIntereses && (
          <p role="status" className="ayuda">
            {T.avisoIntereses.texto}
          </p>
        )}
      </fieldset>

      <fieldset onBlur={alSalir("alojamiento")}>
        <legend>{T.leyendaAlojamiento.texto}</legend>
        <label>
          <input
            type="checkbox"
            checked={conAlojamiento}
            onChange={(e) => {
              setConAlojamiento(e.target.checked);
              setCriterios((c) => ({ ...c, alojamiento: e.target.checked ? { direccion: "" } : undefined }));
            }}
          />
          {T.tengoAlojamiento.texto}
        </label>
        {conAlojamiento && (
          <input
            aria-label="Dirección del alojamiento"
            aria-invalid={errores.alojamiento ? true : undefined}
            aria-describedby={errores.alojamiento ? "error-alojamiento" : undefined}
            type="text"
            value={criterios.alojamiento?.direccion ?? ""}
            onChange={(e) => setCriterios((c) => ({ ...c, alojamiento: { direccion: e.target.value } }))}
          />
        )}
        <MensajeCampo id="error-alojamiento" texto={errores.alojamiento} />
      </fieldset>

      {/* Junto al botón: es donde está el pulgar, y arriba del todo quedaría fuera de la pantalla. */}
      {mensajeEnvio && (
        <p role="alert" className="mensaje-error">
          {mensajeEnvio}
        </p>
      )}
      <button type="submit" disabled={enviando}>
        {T.continuar.texto}
      </button>
    </form>
  );
}

// Sin role="alert": el campo apunta a su mensaje con aria-describedby y, al
// enviar, el foco va al primero. Un alert por campo leería varios a la vez.
function MensajeCampo({ id, texto }: { id: string; texto?: string }) {
  if (!texto) return null;
  return (
    <p id={id} className="mensaje-error">
      {texto}
    </p>
  );
}
