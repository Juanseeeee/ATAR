'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/auth/auth-provider';
import { useWorkspace } from '@/components/auth/workspace-provider';
import CompanyLogo from '@/components/dashboard/company-logo';
import { getPrimaryCompanyName, getUserFullName } from '@/lib/session';
import WorkspaceSwitcher from '@/components/dashboard/workspace-switcher';
import type { SupplierWorkspaceCounters } from '@/lib/dashboard-hooks';
import { isPlatformAdmin } from '@/lib/session';
import { POSITIONING_HREF, SUPPLIER_NAV_ITEMS, supplierNavBadge, type SupplierNavItem } from '@/lib/supplier-nav';

type IconName =
  | 'home'
  | 'file'
  | 'box'
  | 'tag'
  | 'grid'
  | 'factory'
  | 'users'
  | 'star'
  | 'chart'
  | 'wallet'
  | 'mail'
  | 'bell'
  | 'gear'
  | 'menu'
  | 'close'
  | 'chev-right'
  | 'logout'
  | 'pin';

function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  const p = {
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  const paths: Record<IconName, React.ReactNode> = {
    home: <path d="M12 3.5l1.9 4.9 4.9 1.9-4.9 1.9L12 17.1l-1.9-4.9-4.9-1.9 4.9-1.9zM18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8zM5.5 3.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5L3.4 5.6l1.5-.6z" {...p} />,
    file: (
      <>
        <path d="M14 2H7a2 2 0 00-2 2v16a2 2 0 002 2h10a2 2 0 002-2V8l-5-6z" {...p} />
        <path d="M14 2v6h6" {...p} />
      </>
    ),
    box: (
      <>
        <path d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z" {...p} />
        <path d="M3.3 7.3L12 12l8.7-4.7M12 22V12" {...p} />
      </>
    ),
    tag: (
      <>
        <path d="M20.59 13.41L12 22l-9-9V4h9l8.59 8.59a2 2 0 010 2.82z" {...p} />
        <path d="M7 7h.01" {...p} strokeWidth={3} />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" {...p} />
        <rect x="14" y="3" width="7" height="7" rx="1.5" {...p} />
        <rect x="3" y="14" width="7" height="7" rx="1.5" {...p} />
        <rect x="14" y="14" width="7" height="7" rx="1.5" {...p} />
      </>
    ),
    factory: <path d="M3 21V10l7 4V10l7 4V3h4v18H3z" {...p} />,
    users: (
      <>
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" {...p} />
        <path d="M9 11a4 4 0 100-8 4 4 0 000 8zM23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" {...p} />
      </>
    ),
    star: <path d="M12 3l2.8 5.68L21 9.59l-4.5 4.39 1.06 6.21L12 17.27l-5.56 2.92 1.06-6.21L3 9.59l6.2-.91L12 3z" {...p} />,
    chart: <path d="M18 20V10M12 20V4M6 20v-6M3 20h18" {...p} />,
    wallet: (
      <>
        <path d="M3 7a2 2 0 012-2h12a2 2 0 012 2v1" {...p} />
        <path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2v-6a2 2 0 00-2-2H5" {...p} />
        <path d="M16 13h.01" {...p} strokeWidth={3} />
      </>
    ),
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" {...p} />
        <path d="M4 7l8 6 8-6" {...p} />
      </>
    ),
    bell: (
      <>
        <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" {...p} />
        <path d="M13.73 21a2 2 0 01-3.46 0" {...p} />
      </>
    ),
    gear: (
      <>
        <circle cx="12" cy="12" r="3" {...p} />
        <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.2.61.76 1.05 1.42 1.05H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" {...p} />
      </>
    ),
    menu: <path d="M4 6h16M4 12h16M4 18h16" {...p} />,
    close: <path d="M18 6L6 18M6 6l12 12" {...p} />,
    'chev-right': <path d="M9 18l6-6-6-6" {...p} />,
    pin: (
      <>
        <path d="M12 21s-7-6.2-7-11.5A7 7 0 0112 2.5a7 7 0 017 7C19 14.8 12 21 12 21z" {...p} />
        <circle cx="12" cy="9.5" r="2.5" {...p} />
      </>
    ),
    logout: (
      <>
        <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" {...p} />
        <path d="M16 17l5-5-5-5M21 12H9" {...p} />
      </>
    ),
  };
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24">
      {paths[name]}
    </svg>
  );
}

export default function SupplierBottomNav({ counters }: { counters?: SupplierWorkspaceCounters }) {
  const pathname = usePathname();
  const router = useRouter();
  const { signOut, session } = useAuth();
  // El menú queda "abierto en" la ruta donde se abrió: al navegar se cierra
  // solo, sin un efecto que resetee el estado.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt !== null && openAt === pathname;
  const setOpen = (value: boolean) => setOpenAt(value ? (pathname ?? '') : null);
  // En mobile no hay header: la cuenta y el cambio de empresa viven en este menú.
  const { activeWorkspace, workspaces, hasMultipleWorkspaces, selectWorkspace, isManager } = useWorkspace();
  const userName = session ? getUserFullName(session.user) : 'Mi cuenta';
  const companyName = activeWorkspace?.company.name ?? (session ? getPrimaryCompanyName(session.user) : 'Mi empresa');
  // Mismo menú que en escritorio (lib/supplier-nav).
  const drawerItems: SupplierNavItem[] = [
    ...SUPPLIER_NAV_ITEMS.filter((item) => !item.managerOnly || isManager),
    ...(session && isPlatformAdmin(session.user)
      ? [{ section: 'ATAR', label: 'Panel de ATAR', href: '/dashboard/admin', icon: 'wallet' as const }]
      : []),
  ];
  // El botón "Más" avisa si adentro hay algo pendiente (facturación, avisos).
  const pendingInDrawer = drawerItems.some(
    (item) =>
      !['/dashboard/proveedor/solicitudes', '/dashboard/proveedor/cotizaciones', '/dashboard/proveedor/mensajes'].includes(item.href) &&
      (supplierNavBadge(item.href, counters) ?? 0) > 0,
  );
  const unreadMessages = counters?.unreadMessagesCount ?? 0;

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenAt(null);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const isActive = (href: string) =>
    href === '/dashboard/proveedor' ? pathname === href : pathname?.startsWith(href);

  const tabs: { label: string; href: string; icon: IconName }[] = [
    { label: 'Asistente', href: '/dashboard/proveedor', icon: 'home' },
    { label: 'Solicitudes', href: '/dashboard/proveedor/solicitudes', icon: 'file' },
    { label: 'Cotizaciones', href: '/dashboard/proveedor/cotizaciones', icon: 'tag' },
  ];

  function handleLogout() {
    setOpen(false);
    signOut();
    router.replace('/acceso');
  }

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-300 bg-white/95 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-md items-stretch justify-around px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2">
          {tabs.slice(0, 1).map((tab) => {
            const active = isActive(tab.href);
            return (
              <Link key={tab.href} data-tour={`nav-${tab.href.split('/')[3] ?? 'inicio'}`} href={tab.href} className="flex flex-1 flex-col items-center gap-1 py-1">
                <span className={active ? 'text-indigo-600' : 'text-slate-400'}>
                  <Icon name={tab.icon} className="h-6 w-6" />
                </span>
                <span className={`text-[10px] font-semibold ${active ? 'text-indigo-600' : 'text-slate-500'}`}>
                  {tab.label}
                </span>
              </Link>
            );
          })}

          {/* Mensajes */}
          {(() => {
            const active = isActive('/dashboard/proveedor/mensajes');
            return (
              <Link href="/dashboard/proveedor/mensajes" className="flex flex-1 flex-col items-center gap-1 py-1">
                <span className={`relative ${active ? 'text-indigo-600' : 'text-slate-400'}`}>
                  <Icon name="mail" className="h-6 w-6" />
                  {unreadMessages > 0 ? (
                    <span className="absolute -right-2 -top-1 min-w-[18px] rounded-full bg-rose-500 px-1 text-center text-[10px] font-bold leading-[18px] text-white">
                      {unreadMessages > 99 ? '99+' : unreadMessages}
                    </span>
                  ) : null}
                </span>
                <span className={`text-[10px] font-semibold ${active ? 'text-indigo-600' : 'text-slate-500'}`}>
                  Mensajes
                </span>
              </Link>
            );
          })()}

          {tabs.slice(1).map((tab) => {
            const active = isActive(tab.href);
            return (
              <Link key={tab.href} data-tour={`nav-${tab.href.split('/')[3] ?? 'inicio'}`} href={tab.href} className="flex flex-1 flex-col items-center gap-1 py-1">
                <span className={active ? 'text-indigo-600' : 'text-slate-400'}>
                  <Icon name={tab.icon} className="h-6 w-6" />
                </span>
                <span className={`text-[10px] font-semibold ${active ? 'text-indigo-600' : 'text-slate-500'}`}>
                  {tab.label}
                </span>
              </Link>
            );
          })}

          <button type="button" data-tour="nav-more" onClick={() => setOpen(true)} className="flex flex-1 flex-col items-center gap-1 py-1">
            <span className="relative text-slate-400">
              <Icon name="menu" className="h-6 w-6" />
              {pendingInDrawer ? (
                <span aria-label="Hay novedades en el menú" className="absolute -right-1 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
              ) : null}
            </span>
            <span className="text-[10px] font-semibold text-slate-500">Más</span>
          </button>
        </div>
      </nav>

      {open ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-3xl bg-white pb-[max(16px,env(safe-area-inset-bottom))] shadow-[0_-20px_60px_rgba(2,6,23,0.28)]">
            <div className="sticky top-0 flex items-center justify-between border-b border-slate-300 bg-white px-5 py-4">
              <p className="text-base font-bold text-slate-950">Menú</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 text-slate-500"
              >
                <Icon name="close" className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3 px-5 pt-4">
              <CompanyLogo
                className="h-11 w-11"
                logoUrl={activeWorkspace?.company.logoUrl}
                name={companyName}
                rounded="rounded-full"
                textClassName="text-[13px]"
                tone="bg-indigo-100 text-indigo-600"
              />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-slate-950">{userName}</p>
                <p className="truncate text-[12px] text-slate-500">{companyName}</p>
              </div>
            </div>

            {hasMultipleWorkspaces ? (
              <div className="mx-4 mt-3 rounded-2xl border border-slate-300 p-1.5">
                <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">Representás a</p>
                {workspaces.map((workspace) => {
                  const current = workspace.companyId === activeWorkspace?.companyId;
                  return (
                    <button
                      key={workspace.companyId}
                      aria-pressed={current}
                      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left ${current ? 'bg-indigo-100' : 'active:bg-slate-50'}`}
                      onClick={() => {
                        setOpen(false);
                        if (!current) {
                          selectWorkspace(workspace.companyId);
                        }
                      }}
                      type="button"
                    >
                      <CompanyLogo
                        className="h-7 w-7"
                        logoUrl={workspace.company.logoUrl}
                        name={workspace.company.name}
                        rounded="rounded-lg"
                        textClassName="text-[10px]"
                        tone={current ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-slate-950">{workspace.company.name}</span>
                        <span className="block text-[11px] text-slate-500">{workspace.isManager ? 'Administrador' : 'Vendedor'}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {/* Perfil híbrido: alternar Compro/Vendo desde mobile (null si no es híbrido). */}
            <div className="px-4 pt-3 empty:hidden">
              <WorkspaceSwitcher className="w-full justify-center" />
            </div>

            <div className="p-2">
              {drawerItems.map((item, index) => {
                const active = isActive(item.href);
                const badge = supplierNavBadge(item.href, counters) ?? 0;
                const startsSection = item.section && item.section !== drawerItems[index - 1]?.section;
                return (
                  <div key={item.href}>
                    {startsSection ? (
                      <p className="px-4 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{item.section}</p>
                    ) : null}
                    <Link
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 ${
                        active ? 'bg-indigo-100' : 'active:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <span className={active ? 'text-indigo-600' : 'text-slate-500'}>
                          <Icon name={item.icon} className="h-5 w-5" />
                        </span>
                        <span className={`text-[15px] font-semibold ${active ? 'text-indigo-600' : 'text-slate-800'}`}>
                          {item.label}
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        {badge > 0 ? (
                          <span className="min-w-[22px] rounded-full bg-rose-500 px-1.5 text-center text-[11px] font-bold leading-[22px] text-white">
                            {badge > 99 ? '99+' : badge}
                          </span>
                        ) : null}
                        <span className="text-slate-300">
                          <Icon name="chev-right" className="h-4 w-4" />
                        </span>
                      </span>
                    </Link>
                  </div>
                );
              })}

              {/* Planes de posicionamiento, igual que en escritorio: después de la última opción. */}
              <Link
                className="mx-2 mt-3 block overflow-hidden rounded-2xl border border-amber-300 bg-[linear-gradient(135deg,#fef3c7_0%,#fffbeb_60%,#ffffff_100%)] p-4"
                href={POSITIONING_HREF}
                onClick={() => setOpen(false)}
              >
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-950">
                  <Icon name="star" className="h-3 w-3" />
                  Destacado
                </span>
                <p className="mt-2 text-[14px] font-semibold leading-snug text-slate-900">¿Querés aparecer entre las primeras opciones?</p>
                <p className="mt-1 text-[12px] leading-snug text-slate-600">Sumá más clientes: tu empresa arriba en ATARIA y en el directorio.</p>
                <span className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-xl bg-amber-400 text-[13px] font-bold text-amber-950">
                  Ver planes
                </span>
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                className="mt-1 flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left active:bg-rose-50"
              >
                <span className="text-rose-500">
                  <Icon name="logout" className="h-5 w-5" />
                </span>
                <span className="text-[15px] font-semibold text-rose-600">Cerrar sesión</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
