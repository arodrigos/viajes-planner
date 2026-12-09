// @vitest-environment jsdom
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TarjetaParada } from "@/app/plan/[id]/TarjetaParada";
import type { ParadaPublica } from "@/app/plan/[id]/tiposVista";
import type { Gasto } from "@/lib/gastos/tipos";
import type { PresupuestoPublico } from "@/lib/presupuesto/texto";
import type { Reserva } from "@/lib/reservas/tipos";
import { SeccionGastos } from "../SeccionGastos";
import { SeccionReservas } from "../SeccionReservas";

// b7-ac7: lo que escribe una persona (o trae un fichero) se pinta como texto.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const HOSTIL = "<img src=x onerror=alert(1)>";

describe("texto hostil (b7-ac7)", () => {
  it("el concepto de un gasto sale como texto, sin crear un img", async () => {
    const gasto: Gasto = { id: "33333333-3333-4333-8333-333333333333", importe_centimos: 1000, categoria: "comida", fecha: "2027-03-05", concepto: HOSTIL, actualizado_cliente: "2027-01-01T00:00:00.000Z" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([gasto]), { status: 200 })));
    const presupuesto: PresupuestoPublico = { total_eur: 1200, total_estimado_eur: 1200, total_de_fuente_eur: 0, alojamiento_eur: 600, traslados_eur: 0, actividades_eur: 600, por_dia: [{ fecha: "2027-03-05", total_eur: 200 }] };
    const { container } = render(<SeccionGastos planId="plan-1" fechas={["2027-03-05"]} hoy="2026-01-01" presupuesto={presupuesto} />);
    screen.getByText("Gastos").click();
    expect(await screen.findByText(new RegExp(HOSTIL.replace(/[()]/g, "\\$&")))).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
  });

  it("el nombre de una reserva importada de un .ics sale como texto, sin crear un img", async () => {
    const reserva: Reserva = { id: "r1", tipo: "entrada", nombre: HOSTIL, notas: HOSTIL, fecha_inicio: "2027-03-05" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([reserva]), { status: 200 })));
    const { container } = render(<SeccionReservas planId="plan-1" fechas={["2027-03-05"]} />);
    screen.getByText("Reservas").click();
    expect(await screen.findAllByText(new RegExp(HOSTIL.replace(/[()]/g, "\\$&")))).not.toHaveLength(0);
    expect(container.querySelector("img")).toBeNull();
  });

  it("el nombre y la nota de una parada salen como texto, sin crear un img", () => {
    const parada: ParadaPublica = {
      id: "p1",
      franja_id: "manana",
      nombre: HOSTIL,
      descripcion: HOSTIL,
      procedencia: { fuente: "propuesto-sin-verificar" },
      motivo: HOSTIL,
      propia: true,
      nota: HOSTIL,
      alternativas: [],
    };
    const { container } = render(
      <ul>
        <TarjetaParada
          planId="plan-1"
          parada={parada}
          franjaId="manana"
          ciudad="Lisboa"
          tarjetaRef={() => undefined}
          activa={false}
          solicitudAlternativas={0}
          solicitudGoogle={0}
          hoy="2026-10-08"
          esHoy={false}
          esSiguiente={false}
          visitaEnCurso={false}
          cambiando={null}
          onUsarAlternativa={async () => true}
          onAlternarVisita={() => undefined}
        />
      </ul>,
    );
    expect(container.textContent).toContain(HOSTIL);
    expect(container.querySelector("img")).toBeNull();
  });

  it("ningún componente de src/app inyecta HTML crudo", () => {
    const hallados: string[] = [];
    const recorrer = (dir: string) => {
      for (const nombre of readdirSync(dir)) {
        const ruta = join(dir, nombre);
        if (statSync(ruta).isDirectory()) {
          if (nombre !== "__tests__") recorrer(ruta);
        } else if (/\.tsx?$/.test(nombre) && !/\.(test|e2e)\./.test(nombre) && readFileSync(ruta, "utf8").includes("dangerouslySetInnerHTML")) {
          hallados.push(ruta);
        }
      }
    };
    recorrer(join(process.cwd(), "src/app"));
    expect(hallados).toEqual([]);
  });
});
