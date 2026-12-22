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
  const params = useSearchParams();
  const query = params.get('q')?.trim() ?? '';
  // Un aviso de ATARIA ("¿Qué cotizaciones me llegaron para X?"): lo resuelve al abrir.
  const ataria = params.get('ataria')?.trim().slice(0, 300) ?? '';
  return <BuyerAdvisor atariaPrompt={ataria} initialQuery={query} />;
}

export default function BuyerHomePage() {
  return (
    <Suspense fallback={<BuyerAdvisor initialQuery="" />}>
      <AdvisorWithQuery />
    </Suspense>
  );
}
