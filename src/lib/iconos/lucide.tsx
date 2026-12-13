// Iconos de Lucide (https://lucide.dev, licencia ISC) copiados en línea: así no
// se añade una dependencia por un solo trazo. Decorativos: el botón que los
// lleva ya dice lo mismo con texto.
export function IconoFileUp({ tamano = 20 }: { tamano?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M12 12v6" />
      <path d="m9 15 3-3 3 3" />
    </svg>
  );
}

// Resto de iconos de Lucide que usa la lista de reservas. `lucide-<nombre>` en la
// clase es la misma convención que la librería y la que miran las pruebas.
function Lucide({ nombre, tamano, children }: { nombre: string; tamano: number; children: React.ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`lucide lucide-${nombre}`}
      width={tamano}
      height={tamano}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function IconoPlane({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="plane" tamano={tamano}>
      <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" />
    </Lucide>
  );
}

export function IconoTrainFront({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="train-front" tamano={tamano}>
      <path d="M8 3.1V7a4 4 0 0 0 8 0V3.1" />
      <path d="m9 15-1-1" />
      <path d="m15 15 1-1" />
      <path d="M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z" />
      <path d="m8 19-2 3" />
      <path d="m16 19 2 3" />
    </Lucide>
  );
}

export function IconoBedDouble({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="bed-double" tamano={tamano}>
      <path d="M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8" />
      <path d="M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4" />
      <path d="M12 4v6" />
      <path d="M2 18h20" />
    </Lucide>
  );
}

export function IconoTicket({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="ticket" tamano={tamano}>
      <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
      <path d="M13 5v2" />
      <path d="M13 17v2" />
      <path d="M13 11v2" />
    </Lucide>
  );
}

export function IconoX({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="x" tamano={tamano}>
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </Lucide>
  );
}

export function IconoFlechaIzquierda({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="arrow-left" tamano={tamano}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </Lucide>
  );
}

export function IconoWallet({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="wallet" tamano={tamano}>
      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
    </Lucide>
  );
}

export function IconoFlechaArriba({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="arrow-up" tamano={tamano}>
      <path d="m5 12 7-7 7 7" />
      <path d="M12 19V5" />
    </Lucide>
  );
}

export function IconoUsers({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="users" tamano={tamano}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </Lucide>
  );
}

export function IconoFlechaAbajo({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="arrow-down" tamano={tamano}>
      <path d="M12 5v14" />
      <path d="m19 12-7 7-7-7" />
    </Lucide>
  );
}

export function IconoMapPinOff({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="map-pin-off" tamano={tamano}>
      <path d="M12.75 7.09a3 3 0 0 1 2.16 2.16" />
      <path d="M17.072 17.072c-1.634 2.17-3.527 3.912-4.471 4.727a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 1.432-4.568" />
      <path d="m2 2 20 20" />
      <path d="M8.475 2.818A8 8 0 0 1 20 10c0 1.183-.31 2.377-.81 3.533" />
      <path d="M9.13 9.13a3 3 0 0 0 3.74 3.74" />
    </Lucide>
  );
}

export function IconoPrinter({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="printer" tamano={tamano}>
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" />
      <rect x="6" y="14" width="12" height="8" rx="1" />
    </Lucide>
  );
}

export function IconoFileText({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="file-text" tamano={tamano}>
      <path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z" />
      <path d="M14 2v5a1 1 0 0 0 1 1h5" />
      <path d="M10 9H8" />
      <path d="M16 13H8" />
      <path d="M16 17H8" />
    </Lucide>
  );
}

export function IconoCopy({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="copy" tamano={tamano}>
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </Lucide>
  );
}

export function IconoMapPin({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="map-pin" tamano={tamano}>
      <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </Lucide>
  );
}

export function IconoTriangleAlert({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="triangle-alert" tamano={tamano}>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </Lucide>
  );
}

export function IconoClipboardList({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="clipboard-list" tamano={tamano}>
      <rect width="8" height="4" x="8" y="2" rx="1" ry="1" />
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <path d="M12 11h4" />
      <path d="M12 16h4" />
      <path d="M8 11h.01" />
      <path d="M8 16h.01" />
    </Lucide>
  );
}

export function IconoWifiOff({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="wifi-off" tamano={tamano}>
      <path d="M12 20h.01" />
      <path d="M8.5 16.429a5 5 0 0 1 7 0" />
      <path d="M5 12.859a10 10 0 0 1 5.17-2.69" />
      <path d="M19 12.859a10 10 0 0 0-2.007-1.523" />
      <path d="M2 8.82a15 15 0 0 1 4.177-2.643" />
      <path d="M22 8.82a15 15 0 0 0-11.288-3.764" />
      <path d="m2 2 20 20" />
    </Lucide>
  );
}

export function IconoCheck({ tamano = 20 }: { tamano?: number }) {
  return (
    <Lucide nombre="check" tamano={tamano}>
      <path d="M20 6 9 17l-5-5" />
    </Lucide>
  );
}
