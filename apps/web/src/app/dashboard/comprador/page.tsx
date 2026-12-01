'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import BuyerAdvisor from '@/components/assistant/buyer-advisor';

/**
 * Inicio del comprador: el chat con ATARIA, la asesora de compras. El inicio
 * anterior (buscador y categorías) sigue en /dashboard/comprador/inicio-clasico.
 *
 * El buscador de la barra superior manda acá con `?q=`: eso se le pasa a
 * ATARIA como primer mensaje.
 */
function AdvisorWithQuery() {
  const query = useSearchParams().get('q')?.trim() ?? '';
  return <BuyerAdvisor initialQuery={query} />;
}

export default function BuyerHomePage() {
  return (
    <Suspense fallback={<BuyerAdvisor initialQuery="" />}>
      <AdvisorWithQuery />
    </Suspense>
  );
}
