"use client";

import { useEffect, useRef, useState } from "react";
import { borrarAccesoPendiente, guardarAccesoPendiente } from "@/lib/auth/accesoPendiente";
import { CODIGO_VALIDO, normalizarCodigo } from "@/lib/auth/codigoValido";
import type { CriteriosViaje } from "@/lib/criterios/tipos";
import { limpiarDatosDeOtroUsuario } from "@/lib/sinConexion/guardados";
import { TEXTOS_ACCESO as T } from "@/lib/textos/acceso";
import { mensajeFalloReenvio } from "./avisoReenvio";

type Paso = "email" | "codigo";

const SEGUNDOS_REENVIO = 60;

// Se enseña el correo medio oculto: la pantalla puede verla alguien más y el
// usuario solo necesita reconocerlo.
function enmascarar(correo: string): string {
  const [local, dominio] = correo.split("@");
  if (!local || !dominio) return correo;
  return `${local[0]}•••••@${dominio}`;
}

// El código ya pedido que se recupera tras una recarga: correo y cuándo se pidió.
export interface CodigoPedido {
  correo: string;
  pedidoEn: number;
}

// pantalla-ac5/ac6: la pantalla que pide el correo cuando `POST /api/plan`
// responde 401, en dos pasos DENTRO DE LA MISMA PÁGINA -correo y código-, sin
// ningún enlace ni redirección de por medio. `onVerificado` lo llama quien nos
// monta (FormularioCriterios) en cuanto el canje del código responde 200, para
// reenviar los criterios que tiene en memoria. `criterios` solo se usa para
// guardar lo pendiente en sessionStorage (b3-ac7): Mis viajes no lo pasa porque
// no tiene criterios que conservar; `recuperado` arranca ya en
// el paso del código, sin pedir otro (que gastaría el cupo de correos).
export function PanelAcceso({
  criterios,
  onVerificado,
  recuperado,
}: {
  criterios?: CriteriosViaje;
  onVerificado: () => void;
  recuperado?: CodigoPedido | null;
}) {
  const [paso, setPaso] = useState<Paso>(recuperado ? "codigo" : "email");
  const [email, setEmail] = useState(recuperado?.correo ?? "");
  const [codigo, setCodigo] = useState("");
  const [enviandoEmail, setEnviandoEmail] = useState(false);
  const [enviandoCodigo, setEnviandoCodigo] = useState(false);
  const [avisoCodigo, setAvisoCodigo] = useState<string | null>(null);
  const [errorEmail, setErrorEmail] = useState<string | null>(null);
  const [errorCodigo, setErrorCodigo] = useState<string | null>(null);
  const [errorReenvio, setErrorReenvio] = useState<string | null>(null);
  const [reenviando, setReenviando] = useState(false);
  const [segundosParaReenvio, setSegundosParaReenvio] = useState(() =>
    recuperado ? Math.max(0, SEGUNDOS_REENVIO - Math.floor((Date.now() - recuperado.pedidoEn) / 1000)) : 0,
  );
  // b3-ac6: la cuenta atrás es visual; el lector solo oye el aviso final.
  const [anunciarListo, setAnunciarListo] = useState(false);
  const campoCodigoRef = useRef<HTMLInputElement>(null);
  const botonReenvioRef = useRef<HTMLButtonElement>(null);
  const restaurarFocoReenvio = useRef(false);
  const alertaReenvioRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (segundosParaReenvio <= 0) return;
    const id = setInterval(
      () =>
        setSegundosParaReenvio((s) => {
          if (s === 1) setAnunciarListo(true);
          return Math.max(0, s - 1);
        }),
      1000,
    );
    return () => clearInterval(id);
  }, [segundosParaReenvio]);

  // Un botón desactivado pierde el foco; sin devolverlo, tras el fallo quien
  // usa teclado o lector de pantalla se quedaría en el cuerpo de la página.
  useEffect(() => {
    if (!reenviando && restaurarFocoReenvio.current) {
      restaurarFocoReenvio.current = false;
      botonReenvioRef.current?.focus();
    }
  }, [reenviando]);

  // En un móvil pequeño el aviso se monta por debajo del borde de la pantalla y
  // la persona no ve respuesta alguna. scrollIntoView no mueve el foco, que se
  // queda en el botón. El `?.` es por jsdom, que no implementa el método.
  useEffect(() => {
    if (errorReenvio) alertaReenvioRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [errorReenvio]);

  function empezarCuentaAtras() {
    setAnunciarListo(false);
    setSegundosParaReenvio(SEGUNDOS_REENVIO);
    if (criterios) guardarAccesoPendiente({ criterios, correo: email, pedidoEn: Date.now() });
  }

  // pantalla-ac8(d): la respuesta de solicitar-codigo es UNIFORME para un
  // correo autorizado y uno que no lo está (mismo estado, mismo cuerpo), así
  // que esta función nunca ramifica por ese motivo: si la petición responde
  // bien, siempre se pasa al paso del código, esté o no el correo permitido.
  async function pedirCodigo() {
    setEnviandoEmail(true);
    setErrorEmail(null);
    try {
      const respuesta = await fetch("/api/acceso/solicitar-codigo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!respuesta.ok) {
        setErrorEmail(T.errorEnvio.texto);
        return;
      }
      // El servidor responde el mismo mensaje siempre (límite, dirección
      // rechazada o envío correcto); aquí solo se muestra, sin ramificar.
      const cuerpo = (await respuesta.json().catch(() => null)) as { mensaje?: unknown } | null;
      setAvisoCodigo(typeof cuerpo?.mensaje === "string" ? cuerpo.mensaje : null);
      setCodigo("");
      setErrorCodigo(null);
      setPaso("codigo");
      empezarCuentaAtras();
    } catch {
      setErrorEmail(T.errorEnvioRed.texto);
    } finally {
      setEnviandoEmail(false);
    }
  }

  // El reenvío tiene su propio estado de error: el de pedirCodigo solo se pinta
  // en el paso del correo y aquí la persona se quedaba sin respuesta. Tras un
  // fallo no se reinicia la cuenta atrás: el botón vuelve al momento.
  async function pedirOtroCodigo() {
    if (reenviando) return;
    restaurarFocoReenvio.current = document.activeElement === botonReenvioRef.current;
    setReenviando(true);
    setErrorReenvio(null);
    setErrorCodigo(null);
    try {
      const respuesta = await fetch("/api/acceso/solicitar-codigo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!respuesta.ok) {
        setErrorReenvio(mensajeFalloReenvio({ tipo: "respuesta", status: respuesta.status }));
        return;
      }
      const cuerpo = (await respuesta.json().catch(() => null)) as { mensaje?: unknown } | null;
      setAvisoCodigo(typeof cuerpo?.mensaje === "string" ? cuerpo.mensaje : null);
      empezarCuentaAtras();
    } catch {
      setErrorReenvio(mensajeFalloReenvio({ tipo: "red" }));
    } finally {
      setReenviando(false);
    }
  }

  // «Usar otro correo»: vuelve al paso del correo con el correo precargado y
  // sin tocar los criterios (viven en quien nos monta). Lo pendiente se borra:
  // ya no corresponde al correo que se va a corregir.
  function usarOtroCorreo() {
    borrarAccesoPendiente();
    setErrorCodigo(null);
    setErrorReenvio(null);
    setSegundosParaReenvio(0);
    setAnunciarListo(false);
    setPaso("email");
  }

  async function alSubmitEmail(e: React.FormEvent) {
    e.preventDefault();
    await pedirCodigo();
  }

  async function alSubmitCodigo(e: React.FormEvent) {
    e.preventDefault();
    if (enviandoCodigo) return;
    setErrorReenvio(null);
    // b3-ac2: el botón no se desactiva para validar; si falta algo, se dice
    // junto al campo y el foco va a él.
    if (!CODIGO_VALIDO.test(codigo)) {
      setErrorCodigo(T.codigoIncompleto.texto);
      campoCodigoRef.current?.focus();
      return;
    }
    setEnviandoCodigo(true);
    setErrorCodigo(null);
    try {
      const respuesta = await fetch("/api/acceso/verificar-codigo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, codigo }),
      });
      if (respuesta.ok) {
        const cuerpo: { usuarioId?: unknown } | null = await respuesta.json().catch(() => null);
        // seg-ac6: sin id no se puede saber de quién son las copias; se borran todas.
        await limpiarDatosDeOtroUsuario(typeof cuerpo?.usuarioId === "string" ? cuerpo.usuarioId : "");
        borrarAccesoPendiente();
        onVerificado();
        return;
      }
      // pantalla-ac8(a,b): cod-ac2 responde el mismo 401 tanto si el código
      // es incorrecto, como si ha caducado, como si ya se ha usado -así que
      // el mensaje tampoco distingue, pero cubre las dos acciones válidas:
      // reintentar (puede ser un error al teclear) o pedir uno nuevo (puede
      // estar caducado o consumido). El campo se limpia y recupera el foco
      // sin perder ni el correo ni los criterios, que viven fuera de aquí.
      setErrorCodigo(T.codigoIncorrecto.texto);
      setCodigo("");
      campoCodigoRef.current?.focus();
    } catch {
      setErrorCodigo(T.errorComprobarRed.texto);
    } finally {
      setEnviandoCodigo(false);
    }
  }

  if (paso === "email") {
    return (
      <form onSubmit={alSubmitEmail} aria-label="Pedir acceso" className="formulario">
        <p>{T.introCorreo.texto}</p>
        <div className="campo">
          <label htmlFor="email-acceso">{T.etiquetaCorreo.texto}</label>
          <input
            id="email-acceso"
            type="email"
            required
            aria-describedby="ayuda-email-acceso"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <p id="ayuda-email-acceso" className="ayuda">
            {T.ayudaCorreo.texto}
          </p>
        </div>
        <button type="submit" disabled={enviandoEmail}>
          {enviandoEmail ? T.enviandoCodigo.texto : T.pedirCodigo.texto}
        </button>
        {errorEmail && (
          <p role="alert" className="pila">
            {errorEmail}
          </p>
        )}
      </form>
    );
  }

  return (
    <form onSubmit={alSubmitCodigo} noValidate aria-label="Introducir código" className="formulario">
      <h2>{T.tituloCodigo.texto}</h2>
      <p role="status">
        {T.enviadoA.texto} {enmascarar(email)}.
      </p>
      {avisoCodigo && <p className="ayuda">{avisoCodigo}</p>}
      {/* txt-ac1: el código no es un simple candado de la pantalla, es un inicio
          de sesión -con cuenta propia detrás- y hoy nadie se lo dice al usuario
          antes de pedírselo. */}
      <p>{T.inicioSesion.texto}</p>
      <div className="campo">
        <label htmlFor="codigo-acceso">{T.etiquetaCodigo.texto}</label>
        {/* Sin maxLength: el atributo recortaría el texto pegado ANTES de
            normalizarlo y «48 21 39 …» perdería dígitos por los espacios.
            Ni `required`: la validación es propia (b3-ac2). */}
        <input
          id="codigo-acceso"
          ref={campoCodigoRef}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          enterKeyHint="go"
          aria-invalid={errorCodigo ? true : undefined}
          aria-describedby={errorCodigo ? "ayuda-codigo-acceso error-codigo-acceso" : "ayuda-codigo-acceso"}
          value={codigo}
          onChange={(e) => setCodigo(normalizarCodigo(e.target.value))}
        />
        <p id="ayuda-codigo-acceso" className="ayuda">
          {T.ayudaCodigo.texto}
        </p>
        {errorCodigo && (
          <p id="error-codigo-acceso" role="alert" className="pila">
            {errorCodigo}
          </p>
        )}
      </div>
      <button type="submit">{enviandoCodigo ? T.comprobando.texto : T.entrar.texto}</button>
      {/* aud-ac4/aud-ac5: el título citado tiene que ser el mismo que imprime
          supabase/templates/magic_link.html y confirmation.html. El texto no
          dice un número de dígitos fijo: Supabase Auth decide cuántos son. */}
      <details className="ayuda">
        <summary>{T.resumenAyuda.texto}</summary>
        <p>
          {T.ayudaCorreoLlega.texto} {T.ayudaEnlace.texto} {T.ayudaReenvio.texto}
        </p>
      </details>
      <button type="button" ref={botonReenvioRef} onClick={() => void pedirOtroCodigo()} disabled={segundosParaReenvio > 0 || reenviando}>
        {reenviando
          ? T.enviandoOtro.texto
          : segundosParaReenvio > 0
            ? `${T.pedirOtro.texto} (${segundosParaReenvio} s)`
            : T.pedirOtro.texto}
      </button>
      <span aria-live="polite" className="solo-lectores">
        {anunciarListo && segundosParaReenvio === 0 ? T.listoParaPedirOtro.texto : ""}
      </span>
      <button type="button" onClick={usarOtroCorreo}>
        {T.usarOtroCorreo.texto}
      </button>
      {errorReenvio && (
        <p role="alert" className="pila" ref={alertaReenvioRef}>
          {errorReenvio}
        </p>
      )}
    </form>
  );
}
