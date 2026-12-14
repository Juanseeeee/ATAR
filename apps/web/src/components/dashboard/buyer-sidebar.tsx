'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode } from 'react';

type IconName = 'plus' | 'home' | 'panel' | 'users' | 'file' | 'tag' | 'box' | 'chat' | 'heart' | 'bell' | 'gear' | 'logout' | 'dots';

function Icon({ name, className = 'h-[19px] w-[19px]' }: { name: IconName; className?: string }) {
  const paths: Record<IconName, ReactNode> = {
    plus: <path d="M12 5v14M5 12h14" />,
    home: (
      <>
        <path d="M12 3.5l1.9 4.9 4.9 1.9-4.9 1.9L12 17.1l-1.9-4.9-4.9-1.9 4.9-1.9zM18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8zM5.5 3.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5L3.4 5.6l1.5-.6z" />
      </>
    ),
    panel: (
      <>
        <rect height="18" rx="3" width="18" x="3" y="3" />
        <path d="M8 16v-4M12 16V8M16 16v-6" />
      </>
    ),
    users: (
      <>
        <path d="M4 21V8l8-5 8 5v13" />
        <path d="M9 21v-6h6v6M9 10h.01M15 10h.01" />
      </>
    ),
    file: (
      <>
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
        <path d="M14 3v5h5M9 13h6M9 17h4" />
      </>
    ),
    tag: (
      <>
        <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
        <path d="M7.5 7.5h.01" />
      </>
    ),
    box: (
      <>
        <path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z" />
        <path d="M3.3 7.3 12 12l8.7-4.7M12 22V12" />
      </>
    ),
    chat: <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />,
    heart: <path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z" />,
    bell: (
      <>
        <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.7 21a2 2 0 0 1-3.4 0" />
      </>
    ),
    gear: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1" />
      </>
    ),
    logout: <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />,
    dots: <path d="M12 6h.01M12 12h.01M12 18h.01" />,
  };

  return (
    <svg
      aria-hidden="true"
      className={`${className} shrink-0`}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={1.9}
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}

type NavItem = {
  label: string;
  href: string;
  icon: IconName;
  /** Destino de los recorridos de ATARIA (data-tour). */
  tour?: string;
  exact?: boolean;
  badge?: number;
};

type NavGroup = { title?: string; items: NavItem[] };

/**
 * Menú lateral del comprador (solo escritorio; en el celular está la barra
 * inferior). Entre 1024 y 1280 px queda como una columna de íconos para no
 * quitarle ancho al contenido; desde 1280 px muestra los textos.
 */
export default function BuyerSidebar({
  notificationCount = 0,
  messageCount = 0,
  requestsBadge = 0,
}: {
  notificationCount?: number;
  messageCount?: number;
  /** Compras con algo pendiente (emitir OC, confirmar recepción). */
  requestsBadge?: number;
}) {
  const pathname = usePathname() ?? '';
  // Producto reducido a "compradores + vendedores": Panel, Cotizaciones,
  // Pedidos y Favoritos se ocultan del menú (las rutas siguen existiendo).
  const groups: NavGroup[] = [
    {
      items: [
        { label: 'Mensajes', href: '/dashboard/comprador/mensajes', icon: 'chat', tour: 'nav-mensajes', badge: messageCount },
        { label: 'Proveedores', href: '/dashboard/comprador/proveedores', icon: 'users', tour: 'nav-proveedores' },
        { label: 'Mis solicitudes', href: '/dashboard/comprador/solicitudes', icon: 'file', tour: 'nav-solicitudes', badge: requestsBadge },
      ],
    },
    {
      title: 'Cuenta',
      items: [
        {
          label: 'Notificaciones',
          href: '/dashboard/comprador/notificaciones',
          icon: 'bell',
          badge: notificationCount,
        },
        { label: 'Configuración', href: '/dashboard/comprador/configuracion', icon: 'gear' },
      ],
    },
  ];

  function isActive(item: NavItem) {
    if (item.exact) return pathname === item.href;
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  }

  const isAssistant = pathname === '/dashboard/comprador';

  return (
    <aside className="sticky top-0 z-40 hidden h-[100dvh] w-[76px] shrink-0 flex-col border-r border-slate-300 bg-white px-3 py-4 lg:flex xl:w-[248px] xl:px-4">
      <Link className="mb-4 flex items-center justify-center gap-2.5 px-1 xl:justify-start xl:px-2" href="/dashboard/comprador">
        <Image alt="ATAR" height={28} src="/logoatar.png" width={28} />
        <span className="hidden text-[18px] font-extrabold tracking-[-0.02em] text-slate-950 xl:inline">ATAR</span>
      </Link>

      {/* ATARIA es la puerta principal del comprador. */}
      <Link
        aria-current={isAssistant ? 'page' : undefined}
        aria-label="Asistente"
        className={`mb-3 flex h-11 items-center justify-center gap-2 rounded-xl bg-[#1847ff] text-white shadow-[0_6px_16px_rgba(24,71,255,0.28)] transition hover:bg-[#0f3ff5] xl:justify-start xl:px-4 ${
          isAssistant ? 'ring-2 ring-[#1847ff]/30 ring-offset-2' : ''
        }`}
        data-tour="nav-inicio"
        href="/dashboard/comprador"
        title="Asistente"
      >
        {/* globals.css: el color de los <a> va en un hijo. */}
        <span className="inline-flex items-center gap-2.5 text-white">
          <Icon className="h-[19px] w-[19px]" name="home" />
          <span className="hidden text-[14.5px] font-bold xl:inline">Asistente / Inicio</span>
        </span>
      </Link>

      <nav aria-label="Menú del comprador" className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        {groups.map((group, groupIndex) => (
          <div key={group.title ?? groupIndex} className={groupIndex > 0 ? 'mt-2 border-t border-slate-200 pt-2 xl:border-0 xl:pt-0' : ''}>
            {group.title ? (
              <p className="hidden px-3 pb-1.5 pt-3 text-[11.5px] font-semibold text-slate-500 xl:block">{group.title}</p>
            ) : null}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const active = isActive(item);
                const badge = item.badge && item.badge > 0 ? Math.min(item.badge, 99) : null;
                return (
                  <li key={item.href}>
                    <Link
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex h-10 items-center justify-center rounded-[10px] px-3 transition xl:justify-start ${
                        active ? 'bg-[#eef3ff] shadow-[inset_3px_0_0_#1f5bff]' : 'hover:bg-slate-100'
                      }`}
                      data-tour={item.tour}
                      href={item.href}
                      title={item.label}
                    >
                      <span
                        className={`flex w-full items-center justify-center gap-3 text-[14px] xl:justify-start ${
                          active ? 'font-bold text-[#1238d6]' : 'font-medium text-slate-600 group-hover:text-slate-950'
                        }`}
                      >
                        <Icon name={item.icon} />
                        <span className="hidden xl:inline">{item.label}</span>
                        {badge ? (
                          <span className="absolute right-1.5 top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#1f5bff] px-1 text-[10.5px] font-bold text-white xl:static xl:ml-auto xl:h-[22px] xl:min-w-[22px] xl:px-1.5 xl:text-[12px]">
                            {badge}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

    </aside>
  );
}
