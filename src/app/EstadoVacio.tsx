import type { ComponentType, ReactNode } from "react";

// Estado vacío: dice qué aparecerá aquí y, si hay, da la acción directa.
// Sin acción, quien lo usa pone debajo sus propios botones.
export function EstadoVacio({
  icono: Icono,
  titulo,
  texto,
  accion,
  ilustracion,
  testId,
}: {
  icono: ComponentType<{ tamano?: number }>;
  titulo: string;
  texto: string;
  accion?: { texto: string; href?: string; alPulsar?: () => void };
  ilustracion?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="estado-vacio" data-testid={testId}>
      {ilustracion ?? <Icono tamano={32} />}
      <p className="estado-vacio-titulo">{titulo}</p>
      <p className="ayuda">{texto}</p>
      {accion?.href && <a className="boton" href={accion.href}>{accion.texto}</a>}
      {accion && !accion.href && <button type="button" className="boton" onClick={accion.alPulsar}>{accion.texto}</button>}
    </div>
  );
}
