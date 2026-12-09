"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ComponentProps } from "react";

// map-ac1: carga dinámica sin SSR -maplibre-gl exige `window` y no se
// puede renderizar en el servidor (guía SSR de @vis.gl/react-maplibre).
const MapaDia = dynamic(() => import("./MapaDia").then((m) => m.MapaDia), { ssr: false });

// b9-ac2: maplibre-gl pesa mucho y compite con la foto del LCP; solo se pide
// cuando el hueco del mapa está a punto de verse. El hueco tiene el mismo
// marco y la misma altura que el mapa real, así que al cargar nada se mueve.
// Pasado un respiro tras el primer pintado se monta igualmente: los marcadores
// del mapa (visitada, orden) tienen que existir aunque nadie haga scroll, y
// para entonces el LCP ya se midió con la foto.
// Sin IntersectionObserver (jsdom, navegadores viejos) se monta al instante:
// un mapa que nunca carga es peor que uno que carga pronto.
const RESPIRO_MS = 1500;

export function MapaDiferido(props: ComponentProps<typeof MapaDia>) {
  const hueco = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");

  useEffect(() => {
    const el = hueco.current;
    if (visible || !el) return;
    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) setVisible(true);
      },
      // Margen para que ya esté pedido cuando llegue el pulgar.
      { rootMargin: "300px 0px" },
    );
    observador.observe(el);
    const temporizador = setTimeout(() => setVisible(true), RESPIRO_MS);
    return () => {
      observador.disconnect();
      clearTimeout(temporizador);
    };
  }, [visible]);

  if (visible) return <MapaDia {...props} />;
  return (
    <div ref={hueco} className="contenedor-mapa-dia" data-testid="mapa-hueco" aria-hidden="true">
      <div style={{ width: "100%", height: `${props.alto ?? 280}px` }} />
    </div>
  );
}
