import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import RegistroSinConexion from "./RegistroSinConexion";

export const metadata: Metadata = {
  title: "Viajes",
  description: "Planificador de viajes turísticos personal y familiar",
  appleWebApp: { capable: true, title: "Viajes", statusBarStyle: "default" },
  // Next 16 solo emite mobile-web-app-capable; iOS Safari aún lee la variante con prefijo.
  other: { "apple-mobile-web-app-capable": "yes" },
};

// Sin esto, un móvil renderiza la página a un ancho de viewport virtual
// (normalmente 980px) y la reduce con zoom: todo se ve diminuto y "no
// desbordar" deja de significar nada, porque el desbordamiento ya no
// existe a esa escala falsa.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Áreas seguras: lo fijo suma env(safe-area-inset-*) para no quedar bajo el indicador de inicio.
  viewportFit: "cover",
  // Mismos colores que --background en claro y en oscuro: la barra del
  // navegador no desentona con la página.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

// guia-ac7(a): el enlace del pie tiene que existir en las cuatro páginas
// -por eso vive en el layout raíz y no en cada page.tsx- y alcanza además
// al usuario que ya está atascado a mitad de camino, que es el caso real
// que motivó este bloque.
//
// viajes-ac1: «Mis viajes» va en el mismo pie, presente en todas las
// páginas -es el «acceso visible, sin teclear ninguna dirección» que pide
// el criterio, y /viajes resuelve sin sesión con su propio panel de acceso.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <RegistroSinConexion />
        {children}
        <footer>
          <Link href="/viajes">Mis viajes</Link>
          <Link href="/guia">Guía: cómo funciona esta aplicación</Link>
          <Link href="/terminos">Términos</Link>
          <Link href="/privacidad">Privacidad</Link>
        </footer>
      </body>
    </html>
  );
}
