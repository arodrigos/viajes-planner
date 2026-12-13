import Link from "next/link";
import { notFound } from "next/navigation";
import { obtenerSesionServidor } from "@/lib/auth/sesionServidor";
import { clienteServicio } from "@/lib/db/cliente";
import { proyeccionImpresion, type DiaAImprimir } from "@/lib/plan/impresion";
import { opcionesTramosDeTrabajo, rolEnPlan } from "@/lib/plan/propiedad";
import { aPlanPublico } from "@/lib/plan/publico";
import { recuperarPlan } from "@/lib/plan/repositorio";
import { reservasOpcionales } from "@/lib/reservas/repositorio";
import { TEXTOS_IMPRESION as T } from "@/lib/textos/impresion";
import { BarraImpresion } from "./BarraImpresion";
import { HojaImpresion } from "./HojaImpresion";
import estilos from "./imprimir.module.css";

// Los ids de plan son texto (no UUID): se acota el alfabeto antes de tocar la base.
const ID_PLAN = /^[A-Za-z0-9_-]{1,80}$/;

// ?dia llega de la URL: cualquier cosa que no sea «todos» o un entero positivo
// se trata como un día que no existe, nunca como un error.
function leerDia(valor: string | string[] | undefined): DiaAImprimir {
  if (valor === undefined) return "todos";
  if (valor === "todos") return "todos";
  return typeof valor === "string" && /^[0-9]{1,6}$/.test(valor) ? Number(valor) : Number.NaN;
}

// El HTML lo genera el servidor con la proyección ya recortada por rol: la
// impresión no depende de JavaScript ni de lo que la copia offline guardó.
export default async function PaginaImprimir({ params, searchParams }: PageProps<"/plan/[id]/imprimir">) {
  const { id } = await params;
  if (!ID_PLAN.test(id)) notFound();

  const sesion = await obtenerSesionServidor();
  if (!sesion) {
    return (
      <main className="contenedor">
        <p role="status">{T.entraParaImprimir.texto}</p>
        <p>
          <Link href="/acceso" className="boton boton-principal">
            {T.entrar.texto}
          </Link>
        </p>
      </main>
    );
  }

  const supabase = clienteServicio();
  const rol = await rolEnPlan(supabase, id, sesion);
  if (!rol) notFound();
  const plan = await recuperarPlan(supabase, id);
  if (!plan) notFound();

  const esDueno = rol.rol === "duenyo";
  const reservas = await reservasOpcionales(supabase, id);
  const opciones = opcionesTramosDeTrabajo(rol.trabajo);
  const publico = aPlanPublico(plan, opciones.perfil, rol.trabajo.presupuesto_eur, opciones.transporte, rol.trabajo.intereses, reservas);

  const dia = leerDia((await searchParams).dia);
  const hoja = proyeccionImpresion(publico, esDueno ? "dueno" : "miembro", dia, { reservas: esDueno ? reservas : [] });
  const base = `/plan/${id}`;

  if ("estado" in hoja) {
    return (
      <main className="contenedor">
        <p role="status">{T.diaNoExiste.texto}</p>
        <p>
          <Link href={`${base}/imprimir?dia=todos`} className="boton boton-principal">
            {T.imprimirTodo.texto}
          </Link>
        </p>
        <Link href={base}>{T.volver.texto}</Link>
      </main>
    );
  }

  return (
    <main className={estilos.pagina}>
      <BarraImpresion
        modo={dia === "todos" ? "todos" : "dia"}
        hrefEsteDia={`${base}/imprimir?dia=${dia === "todos" ? 1 : dia}`}
        hrefTodo={`${base}/imprimir?dia=todos`}
        hrefVolver={base}
      />
      <HojaImpresion hoja={hoja} />
    </main>
  );
}
