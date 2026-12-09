import type { FullResult, Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import { detectarFugas } from "./fugas";

// #241: la suite preview falla si un error, una traza o la salida de un test
// contiene credenciales. No imprime el valor, solo el test y el tipo de fuga.
export default class ReporterFugas implements Reporter {
  private fugas: string[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    const texto = [
      ...result.errors.flatMap((e) => [e.message ?? "", e.stack ?? ""]),
      ...result.stdout.map(String),
      ...result.stderr.map(String),
    ].join("\n");
    const encontradas = detectarFugas(texto);
    if (encontradas.length > 0) this.fugas.push(`${test.title}: ${encontradas.join(", ")}`);
  }

  async onEnd(): Promise<{ status: FullResult["status"] } | undefined> {
    if (this.fugas.length === 0) return undefined;
    console.error(`Fuga de credenciales en el log de la suite preview:\n${this.fugas.join("\n")}`);
    return { status: "failed" };
  }
}
