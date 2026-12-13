"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { guardarBorrador } from "@/lib/criterios/borrador";
import type { CriteriosViaje } from "@/lib/criterios/tipos";
import { LIMITE_TRABAJOS_POR_HORA } from "@/lib/cola/config";
import { pasosDelTrabajo, type Paso } from "@/lib/cola/pasos";
import { IconoTriangleAlert, IconoWifiOff } from "@/lib/iconos/lucide";
import { crearSondeo, type AvisoSondeo, type MotivoParada, type ResultadoConsulta } from "@/lib/progreso/sondeo";
import { conDestino, TEXTOS_ESPERA as E } from "@/lib/textos/espera";
import { TEXTOS_FALLOS } from "@/lib/textos/fallos";
import { instalarGanchosUat } from "@/lib/testing/ganchosUat";
import { simulacionTrabajo, type SimulacionTrabajo } from "./ganchosPrueba";
import { TEXTOS_PROGRESO as P } from "@/lib/textos/progreso";

interface EstadoTrabajo {
  estado: string;
  etapa: string | null;
  porcentaje: number;
  // Texto (pausado, caducado) u objeto de lista cerrada (fallido reintentable).
  motivo: string | { codigo: string; texto: string; reintentable: boolean } | null;
  falladoEn?: string | null;
  reintentadoComo?: string | null;
  reintento_no_antes_de: string | null;
  // final-ac1: solo trae valor con estado "completado" (y no siempre, si el
  // trabajo se completó antes de esta tanda); en cualquier otro estado es
  // null.
  plan_id: string | null;
  // Ausente en respuestas anteriores a este campo.
  transporte?: string[];
  destino?: string | null;
  // dmc-ac3: presente solo en un trabajo descartado antes de invocar al modelo.
  inviable?: { razones: { codigo: string; texto: string }[]; sugerencias: string[] } | null;
  criterios_inviable?: CriteriosViaje | null;
}

const NOMBRE_MODO: Record<string, string> = { coche: "coche", avion: "avión", tren: "tren", autobus: "autobús" };

// Resumen de lo elegido en el formulario: «Tren, autobús» o «Cualquier medio».
export function textoTransporte(modos: string[] | undefined): string {
  if (!modos || modos.length === 0) return "Cualquier medio";
  const texto = modos.map((m) => NOMBRE_MODO[m] ?? m).join(", ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function formatearFecha(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "short" }).format(new Date(iso));
}

// vista-ac1: el usuario ve el NOMBRE de la etapa en curso, no una barra
// genérica -es lo que pidió el dueño del producto a cambio de aceptar más espera-, y cada
// estado que no es éxito se explica con su motivo y, cuando lo hay, con su
// hora de reanudación, en vez de seguir girando en silencio.
export function PantallaProgreso({ id }: { id: string }) {
  const [completado, setCompletado] = useState(false);
  const alCompletar = useCallback(() => setCompletado(true), []);
  return (
    <>
      <Espera id={id} alCompletar={alCompletar} />
      {/* Región viva siempre montada: un aviso que aparece junto con su contenido no se anuncia. */}
      <p role="status" aria-live="polite" className="ayuda" data-testid="anuncio-listo">
        {completado ? E.listo.texto : ""}
      </p>
    </>
  );
}

// Solo con ?pruebas=1 (ver ganchosUat): lo que el servidor devolvería, sin tocar la base.
function estadoSimulado(s: SimulacionTrabajo): EstadoTrabajo {
  const estado = s.estado ?? "en-curso";
  const codigo = s.motivo && s.motivo in TEXTOS_FALLOS ? (s.motivo as keyof typeof TEXTOS_FALLOS) : "modelo-fallo";
  return {
    estado,
    etapa: estado === "en-curso" ? "generando el plan" : null,
    porcentaje: estado === "completado" ? 100 : 30,
    // Los motivos definitivos coinciden con MOTIVOS_DEFINITIVOS de la cola (no se importa: arrastra código de servidor).
    motivo: estado === "fallido" ? { codigo, texto: TEXTOS_FALLOS[codigo].texto, reintentable: codigo !== "plan-invalido" && codigo !== "datos-invalidos" } : null,
    falladoEn: estado === "fallido" ? new Date().toISOString() : null,
    reintentadoComo: s.reintentadoComo ?? null,
    reintento_no_antes_de: null,
    plan_id: null,
  };
}

// Con getters locales y relleno propio: Intl con «2-digit» no da siempre DD/MM en es-ES.
function dosCifras(n: number): string {
  return String(n).padStart(2, "0");
}

function textoFalloEn(iso: string): { fecha: string; hora: string } {
  const d = new Date(iso);
  return { fecha: `${dosCifras(d.getDate())}/${dosCifras(d.getMonth() + 1)}`, hora: `${dosCifras(d.getHours())}:${dosCifras(d.getMinutes())}` };
}

// Un solo punto de entrada para sondeo y eventos del navegador; la decisión de
// cuándo consultar vive en la máquina de estados (src/lib/progreso/sondeo.ts).
function Espera({ id, alCompletar }: { id: string; alCompletar: () => void }) {
  const [trabajo, setTrabajo] = useState<EstadoTrabajo | null>(null);
  const [parada, setParada] = useState<MotivoParada | null>(null);
  const [aviso, setAviso] = useState<AvisoSondeo>(null);

  useEffect(() => {
    let cancelado = false;
    const consultar = async (): Promise<ResultadoConsulta> => {
      const simulado = simulacionTrabajo();
      if (simulado) {
        if (simulado.respuesta) return { tipo: "http", status: simulado.respuesta };
        const datos = estadoSimulado(simulado);
        if (!cancelado) setTrabajo(datos);
        return { tipo: "ok", estado: datos.estado };
      }
      try {
        const respuesta = await fetch(`/api/trabajos/${id}`);
        if (!respuesta.ok) return { tipo: "http", status: respuesta.status };
        const datos: EstadoTrabajo = await respuesta.json();
        if (!cancelado) setTrabajo(datos);
        return { tipo: "ok", estado: datos.estado };
      } catch {
        return { tipo: "red" };
      }
    };
    instalarGanchosUat();
    const sondeo = crearSondeo({
      consultar,
      reloj: { setTimeout: (f, ms) => window.setTimeout(f, ms), clearTimeout: (h) => window.clearTimeout(h as number) },
      alTerminar: (motivo) => {
        if (cancelado) return;
        setParada(motivo);
        if (motivo === "completado") alCompletar();
      },
      alCambiarAviso: (a) => {
        if (!cancelado) setAviso(a);
      },
    });
    const alCambiarVisibilidad = () => sondeo.visibilidad(document.visibilityState === "visible");
    const alVolverLaRed = () => sondeo.enLinea();
    document.addEventListener("visibilitychange", alCambiarVisibilidad);
    window.addEventListener("online", alVolverLaRed);
    sondeo.iniciar();
    return () => {
      cancelado = true;
      sondeo.detener();
      document.removeEventListener("visibilitychange", alCambiarVisibilidad);
      window.removeEventListener("online", alVolverLaRed);
    };
  }, [id, alCompletar]);

  return (
    <>
      {aviso && !parada && (
        <p role="status" className="estado-red" data-testid="aviso-red">
          <IconoWifiOff tamano={20} /> {aviso === "servidor" ? P.servidorNoResponde.texto : P.sinConexion.texto}
        </p>
      )}
      <Vista id={id} trabajo={trabajo} parada={parada} />
    </>
  );
}

function Vista({ id, trabajo, parada }: { id: string; trabajo: EstadoTrabajo | null; parada: MotivoParada | null }) {
  const router = useRouter();
  const [reintentando, setReintentando] = useState(false);
  const [errorReintento, setErrorReintento] = useState(false);
  const [limiteHasta, setLimiteHasta] = useState<string | null>(null);
  const [hijoTrasConflicto, setHijoTrasConflicto] = useState<string | null>(null);
  const [sesionCaducadaAlReintentar, setSesionCaducadaAlReintentar] = useState(false);

  // acceso-ac6(d): el middleware renueva la sesión en cada navegación, pero
  // esta pantalla vive minutos u horas sin recargar; si el token muere se
  // dice y se ofrece entrar de nuevo, sin repetir un genérico que no explica nada.
  if (parada === "sesion-caducada" || sesionCaducadaAlReintentar) {
    return (
      <>
        <h1>Tu sesión ha caducado</h1>
        <div className="pila" role="alert">
          <p>{P.sesionCaducada.texto}</p>
          <p>El trabajo sigue su curso y esta misma dirección te lo mostrará cuando vuelvas.</p>
          <p>
            <a href={`/viajes?volver=${encodeURIComponent(`/trabajos/${id}`)}`} className="boton boton-principal">
              {P.entrarDeNuevo.texto}
            </a>
          </p>
        </div>
      </>
    );
  }
  if (parada === "no-existe") {
    return (
      <>
        <h1>{P.noExiste.texto}</h1>
        <p>
          <a href="/viajes" className="boton boton-principal">
            {P.aMisViajes.texto}
          </a>
        </p>
      </>
    );
  }
  if (!trabajo)
    return (
      <>
        <h1>Tu viaje</h1>
        <p role="status">{E.cargando.texto}</p>
      </>
    );

  async function reintentar() {
    setReintentando(true);
    setErrorReintento(false);
    try {
      const respuesta = await fetch(`/api/trabajos/${id}/reintentar`, { method: "POST" });
      const cuerpo = (await respuesta.json().catch(() => ({}))) as { trabajoId?: string; error?: string; reintentarDesde?: string };
      if (respuesta.status === 201 && cuerpo.trabajoId) {
        // El botón sigue deshabilitado hasta que la navegación lo desmonte: un segundo clic no crea otro trabajo.
        router.push(`/trabajos/${cuerpo.trabajoId}`);
        return;
      }
      if (respuesta.status === 409 && cuerpo.error === "ya-reintentado" && cuerpo.trabajoId) setHijoTrasConflicto(cuerpo.trabajoId);
      else if (respuesta.status === 429 && cuerpo.reintentarDesde) setLimiteHasta(cuerpo.reintentarDesde);
      else if (respuesta.status === 401) setSesionCaducadaAlReintentar(true);
      else setErrorReintento(true);
    } catch {
      setErrorReintento(true);
    }
    setReintentando(false);
  }

  if (trabajo.estado === "caducado") {
    return (
      <>
        <h1>El trabajo ha caducado</h1>
        <div className="pila">
          <p>El trabajo ha caducado.</p>
          <p>{typeof trabajo.motivo === "string" ? trabajo.motivo : null}</p>
        </div>
      </>
    );
  }

  // usabilidad-ac8(b): en todo estado de espera hay que decir cómo volver a
  // encontrar el trabajo (gente cerrando la pestaña creyendo que lo perdía).
  // Ahora lo dice el texto de duración, y «Ir a Mis viajes» es la acción primaria.
  const titulo = conDestino(trabajo.destino ? E.titulo.texto : E.tituloSinDestino.texto, trabajo.destino);
  const pasos = pasosDelTrabajo(trabajo.estado, trabajo.etapa);
  const avisoDireccion = (
    <>
      <ListaPasos pasos={pasos} porcentaje={trabajo.porcentaje} />
      <p className="ayuda">{E.duracion.texto}</p>
      {/* txt-ac2: por qué no se vuelve a pedir el código al volver. */}
      <p className="ayuda">{E.sesion.texto}</p>
      <p>
        <a href="/viajes" className="boton boton-principal">
          {E.irAMisViajes.texto}
        </a>
      </p>
    </>
  );

  const resumen = (
    <p data-testid="resumen-viaje">
      Medios entre ciudades: <span data-testid="resumen-transporte">{textoTransporte(trabajo.transporte)}</span>
    </p>
  );

  if (trabajo.estado === "encolado") {
    return (
      <>
        <h1>{titulo}</h1>
        <div className="pila">
          {resumen}
          {avisoDireccion}
        </div>
      </>
    );
  }

  if (trabajo.estado === "pausado-por-cuota") {
    return (
      <>
        <h1>{titulo}</h1>
        <div className="pila">
          <p>El viaje está pausado, no roto: la suscripción ha llegado a su límite de uso y se retomará sola.</p>
          <p>{typeof trabajo.motivo === "string" ? trabajo.motivo : null}</p>
          {trabajo.reintento_no_antes_de && <p>Se retomará a partir de {formatearFecha(trabajo.reintento_no_antes_de)}.</p>}
          {avisoDireccion}
        </div>
      </>
    );
  }

  // dmc-ac3: un descarte previo no es un fallo nuestro, es una respuesta: se
  // explica con cifras y se ofrece volver al formulario con lo pedido. El
  // borrador es lo que /criterios ya lee al abrirse, así que precargar es
  // escribirlo antes de navegar.
  if (trabajo.estado === "fallido" && trabajo.inviable) {
    const { razones, sugerencias } = trabajo.inviable;
    const criterios = trabajo.criterios_inviable;
    return (
      <>
        <h1>No hemos generado tu plan</h1>
        <div className="pila" data-testid="viaje-inviable">
          <ul data-testid="razones-inviable">
            {razones.map((r) => (
              <li key={r.codigo}>{r.texto}</li>
            ))}
          </ul>
          <h2>Qué puedes hacer</h2>
          <ul data-testid="sugerencias-inviable">
            {sugerencias.map((texto) => (
              <li key={texto}>{texto}</li>
            ))}
          </ul>
          <p>
            <button
              type="button"
              className="boton boton-principal"
              onClick={() => {
                if (criterios) guardarBorrador(criterios);
                router.push("/criterios");
              }}
            >
              Cambiar el viaje
            </button>
          </p>
        </div>
      </>
    );
  }

  if (trabajo.estado === "fallido") {
    const motivo = trabajo.motivo && typeof trabajo.motivo === "object" ? trabajo.motivo : null;
    const hijo = trabajo.reintentadoComo ?? hijoTrasConflicto;
    const definitivo = !hijo && motivo !== null && !motivo.reintentable;
    const cuando = trabajo.falladoEn ?? null;
    return (
      <>
        <h1>{definitivo ? P.definitivoTitulo.texto : hijo ? P.yaReintentado.texto : P.falloTitulo.texto}</h1>
        <div className="pila">
          <div className="caja-fallo" role="alert" data-testid="fallo-trabajo">
            <IconoTriangleAlert tamano={24} />
            <div>
              {motivo && <p data-testid="motivo-fallo">{motivo.texto}</p>}
              {cuando && (
                <p className="ayuda">
                  {P.falloHora.texto.replace("{fecha}", textoFalloEn(cuando).fecha).replace("{hora}", textoFalloEn(cuando).hora)}
                </p>
              )}
            </div>
          </div>
          <ListaPasos pasos={pasos} porcentaje={null} />
          {hijo ? (
            <>
              <p className="ayuda">{P.yaReintentadoAyuda.texto}</p>
              <p>
                <a href={`/trabajos/${hijo}`} className="boton boton-principal">
                  {E.verProgreso.texto}
                </a>
              </p>
            </>
          ) : definitivo ? (
            <>
              <p className="ayuda">{P.definitivoAyuda.texto}</p>
              <p>
                <a href="/criterios" className="boton boton-principal">
                  {P.planearNuevo.texto}
                </a>
              </p>
            </>
          ) : (
            <>
              {limiteHasta && (
                <p role="status" data-testid="limite-hora">
                  {P.limiteHora.texto
                    // atajo: en el navegador la variable de entorno no existe y vale el 5 por defecto; si se cambia en el servidor, enviar el límite en el 429.
                    .replace("{n}", String(LIMITE_TRABAJOS_POR_HORA))
                    .replace("{hora}", textoFalloEn(limiteHasta).hora)}
                </p>
              )}
              {errorReintento && <p role="alert">{P.errorReintento.texto}</p>}
              <p>
                <button type="button" className="boton boton-principal" disabled={reintentando || limiteHasta !== null} onClick={reintentar}>
                  {reintentando ? P.reintentando.texto : P.reintentar.texto}
                </button>
              </p>
            </>
          )}
        </div>
      </>
    );
  }

  // final-ac3: un trabajo completado es el final del recorrido, no otro
  // estado de espera -antes caía en la rama por defecto de más abajo y
  // seguía enseñando la barra de progreso indefinidamente, con el <h1>
  // fijo de page.tsx ("se está generando") contradiciendo el propio cuerpo
  // ("está listo"). El <h1> vive aquí, no en page.tsx, precisamente para
  // poder depender del estado: page.tsx es un Server Component y el estado
  // solo se conoce tras la consulta cliente. final-ac4: si el trabajador
  // terminó sin dejar plan_id (escritura a medias, o un trabajo completado
  // antes de esta tanda), no se fabrica un enlace roto.
  if (trabajo.estado === "completado") {
    if (!trabajo.plan_id) {
      return (
        <>
          <h1>Tu viaje ha terminado</h1>
          <div className="pila">
            <p>Tu viaje ha terminado, pero el itinerario no está disponible desde aquí ahora mismo.</p>
            <p>
              Vuelve a intentarlo recargando esta misma página en un momento; si sigue sin aparecer, genera el viaje
              de nuevo desde <a href="/criterios">/criterios</a>.
            </p>
          </div>
        </>
      );
    }
    return (
      <>
        <h1>Tu viaje está listo</h1>
        <div className="pila">
          {/* final-ac3(c): el enlace es la ACCIÓN PRINCIPAL de esta pantalla
              -mismo estilo que el CTA de la portada-, no texto corrido que
              compita en peso visual con el aviso secundario de abajo. */}
          <p>
            <a href={`/plan/${trabajo.plan_id}`} className="boton boton-principal">
              {E.verPlan.texto}
            </a>
          </p>
          {/* El aviso deja de llevar la caja con borde destacado (`.aviso`)
              que antes se comía la atención por encima del enlace: ahora es
              una nota secundaria, con el mismo estilo de ayuda que el resto
              del producto usa para texto que no es la acción a tomar. */}
          <p className="ayuda">
            El plan queda guardado en «Mis viajes», en el pie de cualquier página: no hace falta que guardes
            ninguna dirección.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <h1>{titulo}</h1>
      <div className="pila">
        {resumen}
        {avisoDireccion}
      </div>
    </>
  );
}

const MARCA: Record<Paso["estado"], string> = { hecho: "✓", "en-curso": "●", pendiente: "○", fallido: "✕" };
const ETIQUETA: Record<Paso["estado"], string> = { hecho: "hecho", "en-curso": "en curso", pendiente: "pendiente", fallido: "ha fallado" };

// El símbolo acompaña al texto de estado: nada se entiende solo por el color.
function ListaPasos({ pasos, porcentaje }: { pasos: Paso[]; porcentaje: number | null }) {
  return (
    <>
      {porcentaje !== null && <progress value={porcentaje} max={100} aria-label={E.progreso.texto} />}
      <ol className="pasos-trabajo" data-testid="pasos-trabajo">
        {pasos.map((p) => (
          <li key={p.texto} data-estado={p.estado} aria-current={p.estado === "en-curso" ? "step" : undefined}>
            <span aria-hidden="true">{MARCA[p.estado]}</span>{" "}
            {p.estado === "fallido" ? <strong>{P.pasoFallo.texto} </strong> : null}
            {p.texto} <span className="solo-lectores">({ETIQUETA[p.estado]})</span>
          </li>
        ))}
      </ol>
    </>
  );
}
