'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import SellerAdvisor from '@/components/assistant/seller-advisor';
import SupplierDashboardShell from '@/components/dashboard/supplier-dashboard-shell';
import { DashboardLoader } from '@/components/ui/spinner';
import { useSupplierDashboardData } from '@/lib/dashboard-hooks';
import { getUserFirstName } from '@/lib/session';

/**
 * Inicio del vendedor y del proveedor: ATARIA, la asistente de ventas.
 * El panel con tareas, mensajes y oportunidades quedó en /dashboard/proveedor/panel.
 */
/** Un aviso de ATARIA ("Armá la cotización para X"): lo resuelve al abrir. */
function AtariaPrompt({ children }: { children: (prompt: string) => React.ReactNode }) {
  const prompt = useSearchParams().get('ataria')?.trim().slice(0, 300) ?? '';
  return <>{children(prompt)}</>;
}

export default function DashboardProveedorPage() {
  return (
    <Suspense fallback={<SupplierHome atariaPrompt="" />}>
      <AtariaPrompt>{(prompt) => <SupplierHome atariaPrompt={prompt} />}</AtariaPrompt>
    </Suspense>
  );
}

function SupplierHome({ atariaPrompt }: { atariaPrompt: string }) {
  const { session, openRequests, myQuotes, loading } = useSupplierDashboardData();

  if (loading || !session) {
    return <DashboardLoader />;
  }

  return (
    <SupplierDashboardShell fullBleed session={session}>
      <SellerAdvisor
        atariaPrompt={atariaPrompt}
        firstName={getUserFirstName(session.user)}
        myQuotes={myQuotes}
        openRequests={openRequests}
        token={session.accessToken}
        userId={session.user.id}
      />
    </SupplierDashboardShell>
  );
}
