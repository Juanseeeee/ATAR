'use client';

import { ASSISTANT_OPEN_EVENT } from './assistant-fab';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useWorkspace } from '@/components/auth/workspace-provider';
import { type SupplierWorkspaceCounters } from '@/lib/dashboard-hooks';
import {
  clearSession,
  getPrimaryCompanyName,
  getUserFullName,
  isPlatformAdmin,
  isSellerAccount,
  type WebSession,
} from '@/lib/session';

type DashboardSidebarProps = {
  role: 'buyer' | 'supplier';
  session: WebSession | null;
  className?: string;
  onNavigate?: () => void;
  supplierCounters?: SupplierWorkspaceCounters;
};

type SidebarIconName =
  | 'home'
  | 'file'
  | 'tag'
  | 'box'
  | 'users'
  | 'chat'
  | 'bell'
  | 'heart'
  | 'gear'
  | 'grid'
  | 'factory'
  | 'star'
  | 'chart'
  | 'wallet'
  | 'mail'
  | 'pin';

type SidebarItem = {
  label: string;
  href?: string;
  icon: SidebarIconName;
  badge?: number;
  /** Encabezado del grupo. Se repite en cada item del mismo bloque. */
  section?: string;
  /** Administracion de la empresa: un vendedor no lo ve. */
  managerOnly?: boolean;
};

// Comprador: asistente + mensajes con vendedores. Panel, Cotizaciones, Pedidos
// y Favoritos quedan ocultos del menú (las rutas siguen existiendo).
const buyerItems: ReadonlyArray<SidebarItem> = [
  { label: 'Asistente', href: '/dashboard/comprador', icon: 'home' },
  { label: 'Mensajes', href: '/dashboard/comprador/mensajes', icon: 'chat', badge: 3 },
  { label: 'Proveedores', href: '/dashboard/comprador/proveedores', icon: 'users' },
  { label: 'Mis solicitudes', href: '/dashboard/comprador/solicitudes', icon: 'file' },
  { label: 'Notificaciones', href: '/dashboard/comprador/notificaciones', icon: 'bell', badge: 3 },
  { label: 'Configuración', href: '/dashboard/comprador/configuracion', icon: 'gear' },
];

/**
 * El menu del proveedor esta agrupado por para que sirve cada cosa. El
 * producto ahora es "un vendedor + sus clientes": Pedidos,
 * Equipo, Estadisticas y Mis empresas quedan fuera del menu (las rutas
 * siguen existiendo). Lo marcado como `managerOnly` es administracion de la
 * empresa y un vendedor no lo ve.
 */
const supplierItems: ReadonlyArray<SidebarItem> = [
  { label: 'Inicio', href: '/dashboard/proveedor', icon: 'home' },

  { section: 'Mi trabajo', label: 'Solicitudes', href: '/dashboard/proveedor/solicitudes', icon: 'file' },
  { section: 'Mi trabajo', label: 'Cotizaciones', href: '/dashboard/proveedor/cotizaciones', icon: 'tag' },
  { section: 'Mi trabajo', label: 'Clientes', href: '/dashboard/proveedor/clientes', icon: 'users' },
  { section: 'Mi trabajo', label: 'Mensajes', href: '/dashboard/proveedor/mensajes', icon: 'mail' },
  { section: 'Mi trabajo', label: 'Comisiones', href: '/dashboard/proveedor/comisiones', icon: 'chart' },

  { section: 'Empresa', label: 'Vendedores', href: '/dashboard/proveedor/vendedores', icon: 'users', managerOnly: true },
  { section: 'Empresa', label: 'Facturación', href: '/dashboard/proveedor/facturacion', icon: 'wallet', managerOnly: true },
  { section: 'Empresa', label: 'Precios y zona', href: '/dashboard/proveedor/precios', icon: 'pin' },
  { section: 'Empresa', label: 'Calificaciones', href: '/dashboard/proveedor/resenas', icon: 'star' },
  { section: 'Empresa', label: 'Configuración', href: '/dashboard/proveedor/configuracion', icon: 'gear', managerOnly: true },

  { section: 'Mi cuenta', label: 'Notificaciones', href: '/dashboard/proveedor/notificaciones', icon: 'bell' },
];

function SidebarIcon({ name }: { name: SidebarIconName }) {
  if (name === 'home') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path
          d="M3 10.5L12 3l9 7.5V21a2 2 0 01-2 2H5a2 2 0 01-2-2v-10.5z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M9 23V13h6v10"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (name === 'file') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path
          d="M14 2H7a2 2 0 00-2 2v16a2 2 0 002 2h10a2 2 0 002-2V8l-5-6z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M14 2v6h6"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (name === 'tag') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path
          d="M20.59 13.41L12 22l-9-9V4h9l8.59 8.59a2 2 0 010 2.82z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M7 7h.01"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="3"
        />
      </svg>
    );
  }

  if (name === 'box') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path
          d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M3.3 7.3L12 12l8.7-4.7"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M12 22V12"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (name === 'users') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path
          d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M9 11a4 4 0 100-8 4 4 0 000 8z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M23 21v-2a4 4 0 00-3-3.87"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M16 3.13a4 4 0 010 7.75"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (name === 'chat') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path
          d="M21 15a4 4 0 01-4 4H8l-5 3V7a4 4 0 014-4h10a4 4 0 014 4v8z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (name === 'bell') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path
          d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
        <path
          d="M13.73 21a2 2 0 01-3.46 0"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (name === 'heart') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path
          d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 000-7.78z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
    );
  }

  if (name === 'grid') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path d="M10 3H3v7h7V3z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M21 3h-7v7h7V3z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M21 14h-7v7h7v-7z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M10 14H3v7h7v-7z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  }

  if (name === 'factory') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path d="M3 21V10l7 4V10l7 4V3h4v18H3z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  }

  if (name === 'star') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path d="M12 3l2.8 5.68L21 9.59l-4.5 4.39 1.06 6.21L12 17.27l-5.56 2.92 1.06-6.21L3 9.59l6.2-.91L12 3z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  }

  if (name === 'chart') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path d="M18 20V10" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M12 20V4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M6 20v-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M3 20h18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  }

  if (name === 'mail') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path d="M4 6h16v12H4z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M4 8l8 6 8-6" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  }

  if (name === 'pin') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0112 2.5a7 7 0 017 7C19 14.8 12 21 12 21z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <circle cx="12" cy="9.5" r="2.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  }

  if (name === 'wallet') {
    return (
      <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
        <path d="M3 7a2 2 0 012-2h12a2 2 0 012 2v1" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2v-6a2 2 0 00-2-2H5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M16 13h.01" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" />
      </svg>
    );
  }

  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" viewBox="0 0 24 24">
      <path
        d="M12 20h9"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
      <path
        d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
      />
    </svg>
  );
}

export default function DashboardSidebar({
  role,
  session,
  className,
  onNavigate,
  supplierCounters,
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { isManager, activeWorkspace } = useWorkspace();

  const baseItems =
    role === 'buyer'
      ? buyerItems
      : supplierItems
          // Administrar la empresa (equipo, produccion, resenas, configuracion)
          // no es trabajo del vendedor: se lo saca del menu en vez de dejarle
          // pantallas donde no puede hacer nada.
          .filter((item) => !item.managerOnly || isManager)
          // "Mis empresas" es el perfil del vendedor: representar a otra
          // empresa no aplica a la cuenta de una proveedora ni de un comprador.
          .filter(
            (item) =>
              item.href !== '/dashboard/proveedor/empresas' ||
              (session ? isSellerAccount(session.user) : false),
          )
          .map((item) => {
          if (!supplierCounters) {
            return item;
          }

          if (item.href === '/dashboard/proveedor/solicitudes') {
            return { ...item, badge: supplierCounters.openRequestsCount };
          }

          if (item.href === '/dashboard/proveedor/cotizaciones') {
            return { ...item, badge: supplierCounters.myQuotesCount };
          }

          if (item.href === '/dashboard/proveedor/pedidos') {
            return { ...item, badge: supplierCounters.activeOrdersCount };
          }

          if (item.href === '/dashboard/proveedor/mensajes') {
            return { ...item, badge: supplierCounters.unreadMessagesCount };
          }

          if (item.href === '/dashboard/proveedor/facturacion') {
            return { ...item, badge: supplierCounters.billingPendingCount };
          }

          if (item.href === '/dashboard/proveedor/notificaciones') {
            return { ...item, badge: supplierCounters.unreadNotificationsCount };
          }

          return item;
        });

  // Los administradores de ATAR (rol ADMIN) tienen su propio panel de
  // facturación. Se agrega al final para que puedan entrar desde cualquier
  // dashboard; el resto de los usuarios no lo ve.
  const items: ReadonlyArray<SidebarItem> =
    session && isPlatformAdmin(session.user)
      ? [...baseItems, { section: 'ATAR', label: 'Panel de ATAR', href: '/dashboard/admin', icon: 'wallet' }]
      : baseItems;

  // Identidad de la persona; la empresa activa va como contexto debajo.
  const userName = session ? getUserFullName(session.user) : 'Mi cuenta';
  const companyName =
    activeWorkspace?.company.name ?? (session ? getPrimaryCompanyName(session.user) : 'Mi empresa');
  const initials =
    userName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase())
      .join('') || 'MC';

  function handleLogout() {
    clearSession();
    router.push('/acceso');
  }

  // Sidebar oscuro del panel de ventas. Los colores salen del tema (variables
  // --nav-*): verde para el vendedor, violeta para la empresa.
  if (role !== 'buyer') {
    return (
      <aside
        className={`flex h-full flex-col text-white [background:var(--nav-bg)] ${className ?? ''}`}
      >
        <div className="px-5 pb-4 pt-5">
          <div className="flex items-center gap-3">
            <Image alt="ATAR" height={30} src="/logoatarblanco.png" width={30} />
            <p className="text-xl font-bold tracking-tight text-white">ATAR</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3 text-[13px] [scrollbar-color:rgba(255,255,255,0.15)_transparent] [scrollbar-width:thin]">
          {items.map((item, index) => {
            // El encabezado se dibuja al abrir cada grupo, no en cada item.
            const startsSection = item.section && item.section !== items[index - 1]?.section;
            const isActive = item.href
              ? pathname === item.href ||
                (item.href !== `/${pathname?.split('/').slice(1, 3).join('/')}` &&
                  pathname?.startsWith(`${item.href}/`))
              : false;

            const content = (
              <>
                <span className="flex items-center gap-3">
                  <span className={`${isActive ? 'text-[var(--nav-active-icon)]' : 'text-seller-300 group-hover:text-white'}`}>
                    <SidebarIcon name={item.icon} />
                  </span>
                  <span className={`${isActive ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 ? (
                  <span
                    className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                      isActive ? 'bg-[var(--nav-badge-active-bg)] text-[var(--nav-badge-active-fg)]' : 'bg-[var(--nav-badge-bg)] text-[var(--nav-badge-fg)]'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </>
            );

            const classes = `group flex w-full items-center justify-between rounded-xl px-3 py-2.5 transition ${
              isActive
                ? 'text-[var(--nav-active-fg)] shadow-[0_6px_16px_rgba(2,6,23,0.35)] [background:var(--nav-active-bg)]'
                : item.href
                  ? 'text-white/85 hover:bg-white/10 hover:text-white'
                  : 'cursor-default text-white/35'
            }`;

            const heading = startsSection ? (
              <p className="mx-3 mb-1 mt-4 border-t border-white/15 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-seller-300">
                {item.section}
              </p>
            ) : null;

            if (!item.href) {
              return (
                <div key={item.label}>
                  {heading}
                  <button className={classes} disabled type="button">
                    {content}
                  </button>
                </div>
              );
            }

            return (
              <div key={item.href}>
                {heading}
                <Link className={classes} data-tour={`nav-${item.href.split('/')[3] ?? 'inicio'}`} href={item.href} onClick={() => onNavigate?.()}>
                  {content}
                </Link>
              </div>
            );
          })}

          {/* Llamado comercial: planes de posicionamiento. Va dentro del menú,
              después de la última opción (no fijo, para no tapar el sidebar). Lo ven el dueño
              (contrata) y los vendedores (le avisan a su empresa). */}
          <Link
            className="group mt-4 block overflow-hidden rounded-2xl border border-amber-300/40 bg-[linear-gradient(135deg,rgba(251,191,36,0.22)_0%,rgba(245,158,11,0.10)_55%,rgba(255,255,255,0.04)_100%)] p-3.5 transition hover:border-amber-300/70"
            data-tour="nav-posicionamiento"
            href="/dashboard/proveedor/posicionamiento"
            onClick={() => onNavigate?.()}
          >
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-950">
              <svg aria-hidden="true" className="h-3 w-3" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 3l2.8 5.68L21 9.59l-4.5 4.39 1.06 6.21L12 17.27l-5.56 2.92 1.06-6.21L3 9.59l6.2-.91L12 3z" />
              </svg>
              Destacado
            </span>
            <p className="mt-2 text-[13px] font-semibold leading-snug text-white">
              ¿Querés aparecer entre las primeras opciones?
            </p>
            <p className="mt-1 text-[11px] leading-snug text-white/75">
              Sumá más clientes: tu empresa arriba en ATARIA y en el directorio.
            </p>
            <span className="mt-3 inline-flex h-8 w-full items-center justify-center rounded-xl bg-amber-300 text-xs font-bold text-amber-950 transition group-hover:bg-amber-200">
              Ver planes
            </span>
          </Link>
        </nav>

        <div className="space-y-3 px-3 pb-4">
          <div className="rounded-2xl border border-white/15 bg-seller-900 p-3.5">
            <div className="flex items-center gap-3">
              <div className="relative h-10 w-10 overflow-hidden rounded-2xl bg-white">
                <Image alt="Asistente ATAR" fill sizes="40px" src="/botatar.png" className="object-contain p-1" />
              </div>
              <div>
                <p className="text-xs font-semibold text-white">¿Necesitás ayuda?</p>
                <p className="mt-0.5 text-[11px] text-white/75">Hablá con el Asistente ATAR</p>
              </div>
            </div>
            <button className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-xl bg-white text-xs font-semibold text-seller-700 transition hover:bg-seller-50" onClick={() => window.dispatchEvent(new Event(ASSISTANT_OPEN_EVENT))} type="button">
              Iniciar chat
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside className={`flex h-full flex-col border-r border-slate-300 bg-white ${className ?? ''}`}>
      <div className="px-6 pb-4 pt-5">
        <div className="flex items-center gap-3">
          <Image alt="ATAR" height={28} src="/logoatar.png" width={28} />
          <p className="text-lg font-semibold tracking-tight text-slate-950">ATAR</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-4 pb-3 text-sm">
        {items.map((item) => {
          const isActive = item.href
            ? pathname === item.href ||
              (item.href !== `/${pathname?.split('/').slice(1, 3).join('/')}` &&
                pathname?.startsWith(`${item.href}/`))
            : false;

          const badge = 'badge' in item ? item.badge : undefined;
          const icon = 'icon' in item ? item.icon : null;

          return (
            <Link
              key={item.href ?? item.label}
              className={`group flex items-center justify-between rounded-lg px-3 py-2 transition ${
                isActive
                  ? 'bg-[linear-gradient(90deg,rgb(var(--accent-rgb)/0.16)_0%,rgb(var(--accent-rgb)/0.10)_60%,rgba(255,255,255,0)_100%)] text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
              href={item.href ?? '/dashboard/comprador'}
              onClick={() => onNavigate?.()}
            >
              <span className="flex items-center gap-3">
                <span className={`${isActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-500'}`}>
                  {icon ? <SidebarIcon name={icon} /> : null}
                </span>
                <span className={`${isActive ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
              </span>
              {typeof badge === 'number' && badge > 0 ? (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[11px] font-semibold text-white">
                  {badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="px-4 pb-4">
        <div className="mt-3 rounded-2xl border border-slate-300 bg-white p-3">
          <p className="text-xs font-semibold text-slate-950">¿Necesitás ayuda?</p>
          <p className="mt-1 text-xs text-slate-500">Hablá con el Asistente ATAR</p>
          <button className="mt-2 inline-flex h-9 w-full items-center justify-center rounded-xl border border-indigo-200 bg-indigo-100 text-xs font-semibold text-indigo-700 hover:bg-indigo-100" onClick={() => window.dispatchEvent(new Event(ASSISTANT_OPEN_EVENT))} type="button">
            Iniciar chat
          </button>
        </div>

        <div className="mt-3 flex items-center justify-between rounded-2xl border border-slate-300 bg-white px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-700">
              {initials}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-950">{userName}</p>
              <p className="mt-0.5 truncate text-[11px] text-slate-500">{companyName}</p>
            </div>
          </div>
          <button className="text-xs font-semibold text-slate-500 hover:text-slate-700" onClick={handleLogout} type="button">
            Salir
          </button>
        </div>
      </div>
    </aside>
  );
}
