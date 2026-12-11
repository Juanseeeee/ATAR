'use client';

import SellerAdvisor from '@/components/assistant/seller-advisor';
import SupplierDashboardShell from '@/components/dashboard/supplier-dashboard-shell';
import { DashboardLoader } from '@/components/ui/spinner';
import { useSupplierDashboardData } from '@/lib/dashboard-hooks';
import { getUserFirstName } from '@/lib/session';

/**
 * Inicio del vendedor y del proveedor: ATARIA, la asistente de ventas.
 * El panel con tareas, mensajes y oportunidades quedó en /dashboard/proveedor/panel.
 */
export default function DashboardProveedorPage() {
  const { session, openRequests, myQuotes, loading } = useSupplierDashboardData();

  if (loading || !session) {
    return <DashboardLoader />;
  }

  return (
    <SupplierDashboardShell fullBleed session={session}>
      <SellerAdvisor
        firstName={getUserFirstName(session.user)}
        myQuotes={myQuotes}
        openRequests={openRequests}
        token={session.accessToken}
        userId={session.user.id}
      />
    </SupplierDashboardShell>
  );
}
