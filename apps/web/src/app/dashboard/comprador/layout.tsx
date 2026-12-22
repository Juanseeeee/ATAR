'use client';

import { usePathname } from 'next/navigation';
import AuthGuard from '@/components/auth/auth-guard';
import { useAuth } from '@/components/auth/auth-provider';
import AssistantFab from '@/components/dashboard/assistant-fab';
import BuyerBottomNav from '@/components/dashboard/buyer-bottom-nav';
import BuyerMarketplaceHeader from '@/components/dashboard/buyer-marketplace-header';
import BuyerNewRequestCta from '@/components/dashboard/buyer-new-request-cta';
import BuyerSidebar from '@/components/dashboard/buyer-sidebar';
import { OrderAlertsStrip } from '@/components/orders/order-step';
import TourProvider from '@/components/tour/tour-provider';
import { useBuyerNotificationCount, useBuyerOrderAlerts, useBuyerUnreadMessages } from '@/lib/dashboard-hooks';

export default function BuyerDashboardLayout({ children }: { children: React.ReactNode }) {
  const { session } = useAuth();
  const notificationCount = useBuyerNotificationCount(session?.accessToken);
  const pathname = usePathname();
  const messageCount = useBuyerUnreadMessages(session?.accessToken, pathname);
  // Compras con algo pendiente. En el detalle de esa misma compra no se
  // repite: ahí está el paso completo con su botón.
  const orderAlerts = useBuyerOrderAlerts(session?.accessToken, pathname).filter(
    (alert) => !pathname?.includes(alert.key) && !(alert.quoteId && pathname?.includes(alert.quoteId)),
  );
  const isBuyerHome = pathname === '/dashboard/comprador';
  const isBuyerPanel = pathname?.startsWith('/dashboard/comprador/panel');
  const isBuyerMessages = pathname === '/dashboard/comprador/mensajes';
  const isBuyerWizard = pathname?.startsWith('/dashboard/comprador/solicitudes/nueva');
  const isBuyerRequestDetail =
    pathname?.startsWith('/dashboard/comprador/solicitudes/') && !pathname?.startsWith('/dashboard/comprador/solicitudes/nueva');
  // La ficha del proveedor trae el chat en un rail lateral: necesita el ancho
  // completo, igual que el detalle de solicitud.
  const isBuyerSupplierDetail =
    Boolean(pathname?.startsWith('/dashboard/comprador/proveedores/')) &&
    pathname !== '/dashboard/comprador/proveedores';
  // El detalle de cotizacion trae su propia barra lateral y usa todo el ancho.
  const isBuyerQuoteDetail = Boolean(pathname?.startsWith('/dashboard/comprador/cotizaciones/'));
  const isFullBleed = isBuyerHome || isBuyerPanel;
  // El bottom nav mobile se muestra en las páginas "de navegación", no en las
  // que ya tienen su propia UI inferior (wizard) o layout full-height (chat).
  const showBottomNav = !isBuyerMessages && !isBuyerWizard && !isBuyerRequestDetail;

  return (
    <AuthGuard allowedRole="BUYER">
      <TourProvider>
      {/* Escritorio: menú lateral fijo + columna con la barra superior y el
          contenido. En mobile el menú lateral no se muestra (barra inferior). */}
      <div
        className={`flex text-slate-950 ${
          isBuyerWizard ? 'bg-[linear-gradient(180deg,#f7f9ff_0%,#eef2fe_100%)]' : 'bg-[#e9edf5]'
        } ${isBuyerMessages ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'}`}
      >
        <BuyerSidebar messageCount={messageCount} notificationCount={notificationCount} requestsBadge={orderAlerts.length} />
        <div className={`flex min-w-0 flex-1 flex-col ${isBuyerMessages ? 'h-[100dvh] overflow-hidden' : ''}`}>
          <BuyerMarketplaceHeader messageCount={messageCount} notificationCount={notificationCount} session={session} />
          {!isBuyerMessages && !isBuyerWizard && orderAlerts.length > 0 ? (
            <div className="w-full px-3 pt-3 lg:px-4 xl:px-6">
              <OrderAlertsStrip steps={orderAlerts} />
            </div>
          ) : null}
          {isFullBleed ? (
            <div className={showBottomNav ? 'pb-[76px] lg:pb-0' : undefined}>{children}</div>
          ) : isBuyerMessages ? (
            <main className="min-h-0 flex-1 overflow-hidden">{children}</main>
          ) : (
            <main
              // Todas las secciones usan el ancho completo de la columna, con el
              // mismo margen lateral que la barra superior.
              className={
                isBuyerWizard || isBuyerRequestDetail
                  ? 'w-full px-3 py-3 lg:px-4 xl:px-6'
                  : isBuyerSupplierDetail || isBuyerQuoteDetail
                    ? // Con barra inferior en mobile: que no tape los botones del final.
                      'w-full px-3 pt-3 pb-24 lg:px-4 lg:pb-3 xl:px-6'
                  : 'w-full px-4 pt-4 pb-24 lg:pb-4 xl:px-6'
              }
            >
              {children}
            </main>
          )}
        </div>
        {showBottomNav ? <BuyerBottomNav messageCount={messageCount} notificationCount={notificationCount} /> : null}
        {/* En Configuración taparía los interruptores de preferencias. */}
        {!isBuyerWizard && !isBuyerMessages && !isBuyerHome && !pathname?.startsWith('/dashboard/comprador/configuracion') ? <BuyerNewRequestCta /> : null}
        {/* En el inicio el asistente ya es la pantalla entera. */}
        {!isBuyerWizard && !isBuyerHome ? <AssistantFab /> : null}
      </div>
      </TourProvider>
    </AuthGuard>
  );
}
