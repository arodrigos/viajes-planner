// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FotoPlan } from "../FotoPlan";

describe("FotoPlan (fsd-ac1, fsd-ac3)", () => {
  it("con navigator.onLine true, un error de carga pinta el hueco accesible y avisa al padre", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    const alFallar = vi.fn();
    const { container } = render(<FotoPlan src="https://upload.wikimedia.org/x.jpg" alt="Museo" className="foto-parada" alFallar={alFallar} />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    const hueco = screen.getByRole("img", { name: "Foto no disponible sin conexión" });
    expect(hueco.getAttribute("data-foto-estado")).toBe("no-disponible");
    expect(container.querySelector("img")).toBeNull();
    expect(alFallar).toHaveBeenCalledTimes(1);
  });

  it("sin error, la imagen se queda como estaba", () => {
    const { container } = render(<FotoPlan src="https://upload.wikimedia.org/x.jpg" alt="Museo" className="foto-parada" />);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("Museo");
    expect(container.querySelector("[data-foto-estado]")).toBeNull();
  });

  // b9-ac3: la foto candidata a LCP no puede ir en diferido ni con prioridad baja.
  it("la foto prioritaria va en carga inmediata y con fetchpriority alta; el resto, en diferido", () => {
    const { container } = render(
      <>
        <FotoPlan src="https://upload.wikimedia.org/a.jpg" alt="A" className="foto-parada" width={88} height={88} prioritaria />
        <FotoPlan src="https://upload.wikimedia.org/b.jpg" alt="B" className="foto-parada" width={88} height={88} />
      </>,
    );
    const [a, b] = Array.from(container.querySelectorAll("img"));
    expect(a.getAttribute("loading")).toBe("eager");
    expect(a.getAttribute("fetchpriority")).toBe("high");
    expect(b.getAttribute("loading")).toBe("lazy");
    expect(b.hasAttribute("fetchpriority")).toBe(false);
    expect(b.getAttribute("width")).toBe("88");
  });
});
