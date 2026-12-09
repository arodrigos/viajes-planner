"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { guardarBorrador } from "@/lib/criterios/borrador";
import type { CriteriosViaje } from "@/lib/criterios/tipos";
import { pasosDelTrabajo, type Paso } from "@/lib/cola/pasos";
import { conDestino, TEXTOS_ESPERA as E } from "@/lib/textos/espera";

interface EstadoTrabajo {
  estado: string;
  etapa: string | null;
  porcentaje: number;
  motivo: string | null;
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

const INTERVALO_MS = 3000;

function formatearFecha(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "short" }).format(new Date(iso));
}

// vista-ac1: el usuario ve el NOMBRE de la etapa en curso, no una barra
// genérica -es lo que pidió el dueño del producto a cambio de aceptar más espera-, y cada
// estado que no es éxito se explica con su motivo y, cuando lo hay, con su
// hora de reanudación, en vez de seguir girando en silencio.
export function PantallaProgreso({ id }: { id: string }) {
  const [completado, setCompletado] = useState(false);
  return (
    <>
      <Espera id={id} alCompletar={() => setCompletado(true)} />
      {/* Región viva siempre montada: un aviso que aparece junto con su contenido no se anuncia. */}
      <p role="status" aria-live="polite" className="ayuda" data-testid="anuncio-listo">
        {completado ? E.listo.texto : ""}
      </p>
    </>
  );
}

function Espera({ id, alCompletar }: { id: string; alCompletar: () => void }) {
  const router = useRouter();
  const [trabajo, setTrabajo] = useState<EstadoTrabajo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sesionCaducada, setSesionCaducada] = useState(false);

  useEffect(() => {
    let cancelado = false;

    async function consultar() {
      try {
        const respuesta = await fetch(`/api/trabajos/${id}`);
        if (!respuesta.ok) {
          if (cancelado) return;
          // acceso-ac6(d): el middleware renueva la sesión en cada
          // navegación, pero esta pantalla vive minutos u horas sin
          // recargar -si aun así el token muere, decirlo en vez de repetir
          // el genérico "no se ha podido consultar", que no explica nada.
          if (respuesta.status === 401) setSesionCaducada(true);
          // usabilidad-ac8(c): el mensaje no puede reducirse al código HTTP
          // ni a "Error:" -el usuario no sabe qué significa un 500- y tiene
          // que ofrecer una salida real, no solo constatar el fallo.
          else setError(E.errorConsulta.texto);
          return;
        }
        const datos: EstadoTrabajo = await respuesta.json();
        if (!cancelado) {
          setTrabajo(datos);
          if (datos.estado === "completado") alCompletar();
        }
      } catch {
        if (!cancelado)
          setError(E.errorConsulta.texto);
      }
    }

    consultar();
    const intervalo = setInterval(() => {
      if (sesionCaducada) return;
      if (trabajo && ["completado", "fallido", "caducado"].includes(trabajo.estado)) return;
      consultar();
    }, INTERVALO_MS);

    return () => {
      cancelado = true;
      clearInterval(intervalo);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- el intervalo comprueba el estado más reciente por closure, no hace falta reiniciarlo en cada respuesta
  }, [id]);

  if (sesionCaducada) {
    return (
      <>
        <h1>Tu sesión ha caducado</h1>
        <div className="pila" role="alert">
          <p>Tu sesión ha caducado.</p>
          <p>
            Puedes volver a entrar desde <a href="/criterios">/criterios</a>; el trabajo sigue su curso y esta misma
            dirección te lo mostrará cuando vuelvas.
          </p>
        </div>
      </>
    );
  }
  if (error)
    return (
      <>
        <h1>No se ha podido consultar tu viaje</h1>
        <p role="alert">{error}</p>
      </>
    );
  if (!trabajo)
    return (
      <>
        <h1>Tu viaje</h1>
        <p role="status">{E.cargando.texto}</p>
      </>
    );

  if (trabajo.estado === "caducado") {
    return (
      <>
        <h1>El trabajo ha caducado</h1>
        <div className="pila">
          <p>El trabajo ha caducado.</p>
          <p>{trabajo.motivo}</p>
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
          <p>{trabajo.motivo}</p>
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
    return (
      <>
        <h1>No se ha podido generar tu viaje</h1>
        <div className="pila">
          <ListaPasos pasos={pasos} porcentaje={null} />
          <p role="alert">{E.fallo.texto}</p>
          <p>
            <a href="/criterios" className="boton boton-principal">
              {E.volverAIntentarlo.texto}
            </a>
          </p>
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
            <span aria-hidden="true">{MARCA[p.estado]}</span> {p.texto} <span className="solo-lectores">({ETIQUETA[p.estado]})</span>
          </li>
        ))}
      </ol>
    </>
  );
}
