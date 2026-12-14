'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode } from 'react';
import { OrderAlertsStrip } from '@/components/orders/order-step';
import { supplierOrderStep, type OrderStep } from '@/lib/order-flow';
import { useSupplierWorkspaceCounters } from '@/lib/dashboard-hooks';
import { type WebSession } from '@/lib/session';
import { RegionButton } from '@/components/region/region-provider';
import CompanySwitcher from './company-switcher';
import SupplierAccountMenu from './supplier-account-menu';
import DashboardSidebar from './dashboard-sidebar';
import SupplierBottomNav from './supplier-bottom-nav';
import WorkspaceSwitcher from './workspace-switcher';

type SupplierDashboardShellProps = {
  children: ReactNode;
  session: WebSession | null;
  searchPlaceholder?: string;
  // Sin padding y a alto completo (para vistas que llenan todo, como el chat).
  fullBleed?: boolean;
  /** Si la página lo pasa, el buscador del header filtra su contenido. */
  searchValue?: string;
  onSearchChange?: (value: string) => void;
};

function HeaderActionIcon({ kind }: { kind: 'chat' | 'bell' }) {
  if (kind === 'chat') {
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

export default function SupplierDashboardShell({
  children,
  session,
  searchPlaceholder = 'Buscar solicitudes, clientes, productos...',
  fullBleed = false,
  searchValue,
  onSearchChange,
}: SupplierDashboardShellProps) {
  const counters = useSupplierWorkspaceCounters({
    accessToken: session?.accessToken,
  });
  const pathname = usePathname() ?? '';
  // Lo pendiente de cada venta ganada (falta la OC, confirmarla, despachar...).
  // En el detalle de esa misma venta no se repite: ahí está el paso completo.
  const orderAlerts = counters.orderSteps
    .filter((facts) => !pathname.includes(facts.requestId) && !pathname.includes(facts.quoteId))
    .map((facts) => ({ key: facts.requestId, step: supplierOrderStep(facts) }))
    .filter((item): item is { key: string; step: OrderStep } => Boolean(item.step));

  return (
    <main className="h-screen overflow-hidden bg-seller-canvas text-slate-950">
      <div className="flex h-full">
        <div className="hidden h-full w-[264px] shrink-0 lg:block">
          <DashboardSidebar
            className="sticky top-0 h-screen"
            role="supplier"
            session={session}
            supplierCounters={counters}
          />
        </div>

        <section className="min-w-0 flex-1 overflow-hidden">
          {/* Solo escritorio. En mobile no hay header: la navegación, las
              notificaciones y la cuenta viven en la barra inferior ("Más"). */}
          <header className="sticky top-0 z-30 hidden border-b border-slate-300 bg-white/90 backdrop-blur lg:block">
            <div className="flex items-center justify-between gap-3 px-4 py-3 lg:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <Link href="/dashboard/proveedor" className="flex shrink-0 items-center gap-2 lg:hidden">
                  <Image alt="ATAR" height={26} src="/logoatar.png" width={26} />
                  <span className="text-base font-bold text-slate-950">ATAR</span>
                </Link>

                <div className="hidden min-w-0 items-center gap-3 rounded-xl border border-transparent bg-seller-surface px-4 py-2.5 transition focus-within:border-indigo-300 focus-within:bg-white md:flex md:w-[360px] xl:w-[480px]">
                  <svg aria-hidden="true" className="h-4 w-4 text-slate-400" fill="none" viewBox="0 0 24 24">
                    <path
                      d="M21 21l-4.35-4.35"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                    />
                    <path
                      d="M11 19a8 8 0 100-16 8 8 0 000 16z"
                      stroke="currentColor"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                    />
                  </svg>
                  <input
                    aria-label={searchPlaceholder}
                    className="w-full bg-transparent text-sm outline-none placeholder:text-slate-400"
                    onChange={onSearchChange ? (event) => onSearchChange(event.target.value) : undefined}
                    placeholder={searchPlaceholder}
                    type="search"
                    value={onSearchChange ? searchValue ?? '' : undefined}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <CompanySwitcher className="hidden lg:block" />
                <WorkspaceSwitcher className="hidden sm:inline-flex" />
                <button
                  className="hidden h-10 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-100 px-4 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 sm:inline-flex"
                  type="button"
                >
                  Invitar a un miembro
                </button>
                <span className="hidden sm:inline-flex">
                  <RegionButton />
                </span>
                <Link
                  className="relative hidden h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 sm:inline-flex"
                  href="/dashboard/proveedor/mensajes"
                >
                  <HeaderActionIcon kind="chat" />
                  {counters.unreadMessagesCount > 0 ? (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-semibold text-white">
                      {counters.unreadMessagesCount}
                    </span>
                  ) : null}
                </Link>
                <Link
                  className="relative hidden h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50 sm:inline-flex"
                  href="/dashboard/proveedor/notificaciones"
                >
                  <HeaderActionIcon kind="bell" />
                  {counters.unreadNotificationsCount > 0 ? (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-semibold text-white">
                      {counters.unreadNotificationsCount}
                    </span>
                  ) : null}
                </Link>
                <SupplierAccountMenu session={session} />
              </div>
            </div>
          </header>

          {fullBleed ? (
            <div className="h-[calc(100dvh-68px)] overflow-hidden lg:h-[calc(100dvh-73px)]">
              {children}
            </div>
          ) : (
            <div className="h-[100dvh] overflow-y-auto overflow-x-hidden px-4 pb-24 pt-5 lg:h-[calc(100dvh-73px)] lg:px-6 lg:pb-6 lg:pt-4">
              <OrderAlertsStrip className="mb-4" steps={orderAlerts} />
              {children}
            </div>
          )}
        </section>
      </div>

      <SupplierBottomNav counters={counters} />
    </main>
  );
}
