import { formatearFechaDia } from "@/lib/plan/dias";
import type { HojaImpresion as Hoja } from "@/lib/plan/impresion";
import { IconoMapPin } from "@/lib/iconos/lucide";
import { TEXTOS_IMPRESION as T } from "@/lib/textos/impresion";
import estilos from "./imprimir.module.css";

// Fecha y hora cortas en la zona de España: el papel dice cuándo se imprimió
// para que quien lo lleve sepa si hubo cambios después (versión del plan).
function fechaImpresion(iso: string): string {
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Madrid" }).format(new Date(iso));
}

export function HojaImpresion({ hoja }: { hoja: Hoja }) {
  return (
    <article className={estilos.hoja}>
      <header className={estilos.cabecera}>
        <h1>{hoja.titulo}</h1>
        <p className={estilos.pie}>
          {T.impresoEl.texto} {fechaImpresion(hoja.impresoEn)} · {T.version.texto} {hoja.version}
        </p>
      </header>
      {hoja.dias.map((dia) => (
        <section key={dia.numero} className={estilos.dia} aria-labelledby={`dia-${dia.numero}`}>
          <h2 id={`dia-${dia.numero}`}>
            Día {dia.numero} · {formatearFechaDia(dia.fecha)}
          </h2>
          {dia.reservas.length > 0 && (
            <ul className={estilos.reservas}>
              {dia.reservas.map((r, i) => (
                <li key={i}>
                  {r.hora ? `${r.hora} ` : ""}
                  <strong>{r.tipo}</strong>
                  {r.detalle ? ` · ${r.detalle}` : ""}
                  {r.localizador ? ` · ${r.localizador}` : ""}
                </li>
              ))}
            </ul>
          )}
          {dia.paradas.length === 0 ? (
            <p className={estilos.vacio}>{T.diaSinParadas.texto}</p>
          ) : (
            <ol className={estilos.paradas}>
              {dia.paradas.map((p, i) => (
                <li key={i} className={estilos.parada}>
                  <span className={estilos.hora}>{p.hora}</span>
                  <div>
                    <strong className={estilos.nombre}>{p.nombre}</strong>
                    {p.direccion && <p className={estilos.dato}>{p.direccion}</p>}
                    <p className={estilos.dato}>
                      {T.telefono.texto}: {p.telefono ?? "—"}
                    </p>
                    {p.apertura && <p className={estilos.dato}>{p.apertura}</p>}
                    {p.nota && <p className={estilos.dato}>{p.nota}</p>}
                    {p.enlaceMaps &&
                      (p.enlaceMaps.startsWith("https://") ? (
                        <p className={estilos.dato}>
                          <IconoMapPin tamano={14} /> <a href={p.enlaceMaps}>{p.enlaceMaps}</a>
                        </p>
                      ) : (
                        <p className={estilos.dato}>
                          <IconoMapPin tamano={14} /> {p.enlaceMaps}
                        </p>
                      ))}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      ))}
    </article>
  );
}
