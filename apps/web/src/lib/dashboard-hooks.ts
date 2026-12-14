'use client';

import { useCallback, useEffect, useState } from 'react';
import { buyerOrderStep, type OrderStep, type SupplierOrderFacts } from './order-flow';
import { useRouter } from 'next/navigation';
import {
  atarApi,
  type InboxQuery,
  type QuoteRecord,
  type RequestAssignmentRecord,
  type RequestRecord,
  type SupplierMetricsRecord,
  type TeamMemberRecord,
} from '@/lib/atar-api';
import {
  canAccessDashboard,
  clearSession,
  getDefaultDashboardPath,
  loadSession,
  saveSession,
  type WebSession,
} from '@/lib/session';

export type SupplierWorkspaceCounters = {
  openRequestsCount: number;
  myQuotesCount: number;
  activeOrdersCount: number;
  unreadMessagesCount: number;
  unreadNotificationsCount: number;
  /** Cosas por pagarle a ATAR (comisiones, plan, liquidaciones). Solo dueño. */
  billingPendingCount: number;
  /** Ventas ganadas todavía abiertas: guían al proveedor paso a paso. */
  orderSteps: SupplierOrderFacts[];
};

export const SUPPLIER_COUNTERS_REFRESH_EVENT = 'atar:supplier-counters-refresh';

type SupplierWorkspaceCounterOptions = {
  accessToken?: string;
  openRequests?: RequestRecord[];
  myQuotes?: QuoteRecord[];
};

function resolveDashboardRedirect(user: WebSession['user'], allowedRole: 'BUYER' | 'SUPPLIER') {
  // Mismo criterio que AuthGuard: se evalua el lado del marketplace, asi un
  // vendedor (SELLER) puede trabajar en el dashboard de proveedor.
  if (canAccessDashboard(user, allowedRole)) {
    return null;
  }

  return getDefaultDashboardPath(user);
}

export function useBuyerDashboardData() {
  const router = useRouter();
  const [session, setSession] = useState<WebSession | null>(null);
  const [requests, setRequests] = useState<RequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const storedSession = loadSession();
    if (!storedSession) {
      router.replace('/acceso');
      return null;
    }

    // Sesión y datos en paralelo (antes era en cadena: una espera menos).
    setSession(storedSession);
    const [user, buyerRequests] = await Promise.all([
      atarApi.me(storedSession.accessToken),
      atarApi.getBuyerRequests(storedSession.accessToken).catch(() => null),
    ]);

    const nextSession = {
      accessToken: storedSession.accessToken,
      user,
    };

    saveSession(nextSession);
    setSession(nextSession);

    const redirectPath = resolveDashboardRedirect(user, 'BUYER');
    if (redirectPath) {
      router.replace(redirectPath);
      return nextSession;
    }

    setRequests(buyerRequests ?? (await atarApi.getBuyerRequests(storedSession.accessToken)));
    return nextSession;
  }, [router]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        setLoading(true);
        setError(null);
        await refresh();
      } catch (bootstrapError) {
        clearSession();
        if (!cancelled) {
          setError(
            bootstrapError instanceof Error
              ? bootstrapError.message
              : 'No se pudo cargar el dashboard comprador.',
          );
          router.replace('/acceso');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [refresh, router]);

  return {
    session,
    requests,
    loading,
    error,
    setError,
    refresh,
  };
}

export function useSupplierDashboardData() {
  const router = useRouter();
  const [session, setSession] = useState<WebSession | null>(null);
  const [openRequests, setOpenRequests] = useState<RequestRecord[]>([]);
  const [myQuotes, setMyQuotes] = useState<QuoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const storedSession = loadSession();
    if (!storedSession) {
      router.replace('/acceso');
      return null;
    }

    // Sesión y datos en paralelo (antes era en cadena: una espera menos).
    setSession(storedSession);
    const [user, prefetchedRequests, prefetchedQuotes] = await Promise.all([
      atarApi.me(storedSession.accessToken),
      atarApi.getOpenRequests(storedSession.accessToken).catch(() => null),
      atarApi.getSupplierQuotes(storedSession.accessToken).catch(() => null),
    ]);

    const nextSession = {
      accessToken: storedSession.accessToken,
      user,
    };

    saveSession(nextSession);
    setSession(nextSession);
    const redirectPath = resolveDashboardRedirect(user, 'SUPPLIER');
    if (redirectPath) {
      router.replace(redirectPath);
      return nextSession;
    }

    // Si alguna falló, se reintenta para mostrar el error real.
    const [requests, quotes] = await Promise.all([
      prefetchedRequests ?? atarApi.getOpenRequests(storedSession.accessToken),
      prefetchedQuotes ?? atarApi.getSupplierQuotes(storedSession.accessToken),
    ]);
    setOpenRequests(requests);
    setMyQuotes(quotes);
    return nextSession;
  }, [router]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        setLoading(true);
        setError(null);
        await refresh();
      } catch (bootstrapError) {
        clearSession();
        if (!cancelled) {
          setError(
            bootstrapError instanceof Error
              ? bootstrapError.message
              : 'No se pudo cargar el dashboard proveedor.',
          );
          router.replace('/acceso');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [refresh, router]);

  return {
    session,
    openRequests,
    myQuotes,
    loading,
    error,
    setError,
    refresh,
  };
}

/**
 * Bandeja comercial del proveedor: oportunidades con estado y vendedor
 * asignado. El backend ya filtra segun el rol (el vendedor solo ve su cartera).
 */
export function useSupplierInbox(query?: InboxQuery) {
  const router = useRouter();
  const [session, setSession] = useState<WebSession | null>(null);
  const [assignments, setAssignments] = useState<RequestAssignmentRecord[]>([]);
  const [team, setTeam] = useState<TeamMemberRecord[]>([]);
  const [metrics, setMetrics] = useState<SupplierMetricsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const queryKey = JSON.stringify(query ?? {});

  const refresh = useCallback(async () => {
    const storedSession = loadSession();
    if (!storedSession) {
      router.replace('/acceso');
      return null;
    }

    // Todo en paralelo: sesión, bandeja, métricas y equipo (antes eran tres
    // esperas en cadena). El equipo solo existe para gerentes: un vendedor
    // recibe 403 y sigue con la lista vacía.
    setSession(storedSession);
    const parsedQuery = JSON.parse(queryKey) as InboxQuery;
    const [user, inbox, metricsResult, teamResult] = await Promise.all([
      atarApi.me(storedSession.accessToken),
      atarApi.getSupplierInbox(parsedQuery, storedSession.accessToken),
      atarApi.getSupplierMetrics(storedSession.accessToken),
      atarApi.getSupplierTeam(storedSession.accessToken).catch(() => [] as TeamMemberRecord[]),
    ]);
    const nextSession = { accessToken: storedSession.accessToken, user };
    saveSession(nextSession);
    setSession(nextSession);

    setAssignments(inbox);
    setMetrics(metricsResult);
    setTeam(teamResult);

    return nextSession;
  }, [queryKey, router]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        setLoading(true);
        setError(null);
        await refresh();
      } catch (bootstrapError) {
        if (!cancelled) {
          setError(
            bootstrapError instanceof Error
              ? bootstrapError.message
              : 'No se pudo cargar la bandeja comercial.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, [refresh]);

  return { session, assignments, team, metrics, loading, error, refresh };
}

export function useSupplierWorkspaceCounters({
  accessToken,
  openRequests,
  myQuotes,
}: SupplierWorkspaceCounterOptions) {
  const [counters, setCounters] = useState<SupplierWorkspaceCounters>({
    openRequestsCount: openRequests?.length ?? 0,
    myQuotesCount: myQuotes?.length ?? 0,
    activeOrdersCount:
      myQuotes?.filter((quote) => quote.request?.order).length ?? 0,
    unreadMessagesCount: 0,
    unreadNotificationsCount: 0,
    billingPendingCount: 0,
    orderSteps: [],
  });

  useEffect(() => {
    setCounters((current) => ({
      ...current,
      openRequestsCount: openRequests?.length ?? current.openRequestsCount,
      myQuotesCount: myQuotes?.length ?? current.myQuotesCount,
      activeOrdersCount:
        myQuotes?.filter((quote) => quote.request?.order).length ?? current.activeOrdersCount,
    }));
  }, [myQuotes, openRequests]);

  const refreshCounters = useCallback(async () => {
    if (!accessToken) {
      return;
    }

    try {
      // Una sola llamada: la API calcula todos los contadores en paralelo
      // (antes eran 5-6 pedidos desde el navegador en cada pantalla).
      const result = await atarApi.getSupplierCounters(accessToken);
      setCounters({
        ...result,
        orderSteps: result.orderSteps ?? [],
        openRequestsCount: openRequests?.length ?? result.openRequestsCount,
        myQuotesCount: myQuotes?.length ?? result.myQuotesCount,
        activeOrdersCount:
          myQuotes?.filter((quote) => quote.request?.order).length ?? result.activeOrdersCount,
      });
    } catch {
      setCounters((current) => ({
        ...current,
        openRequestsCount: openRequests?.length ?? current.openRequestsCount,
        myQuotesCount: myQuotes?.length ?? current.myQuotesCount,
        activeOrdersCount:
          myQuotes?.filter((quote) => quote.request?.order).length ?? current.activeOrdersCount,
      }));
    }
  }, [accessToken, myQuotes, openRequests]);

  useEffect(() => {
    void refreshCounters();
  }, [refreshCounters]);

  useEffect(() => {
    function handleRefresh() {
      void refreshCounters();
    }

    window.addEventListener(SUPPLIER_COUNTERS_REFRESH_EVENT, handleRefresh);
    return () => {
      window.removeEventListener(SUPPLIER_COUNTERS_REFRESH_EVENT, handleRefresh);
    };
  }, [refreshCounters]);

  return counters;
}

/**
 * Contador real de notificaciones sin leer del comprador (antes el badge
 * mostraba un "1" fijo). Se refresca al montar y cuando otra parte de la app
 * dispara el evento de refresco de contadores.
 */
export function useBuyerNotificationCount(accessToken?: string | null) {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!accessToken) {
      return;
    }
    try {
      const res = await atarApi.getNotifications({ limit: 1 }, accessToken);
      setCount(res.unreadCount ?? 0);
    } catch {
      // Silencioso: el badge simplemente no se actualiza.
    }
  }, [accessToken]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    function handleRefresh() {
      void refresh();
    }
    window.addEventListener(SUPPLIER_COUNTERS_REFRESH_EVENT, handleRefresh);
    return () => window.removeEventListener(SUPPLIER_COUNTERS_REFRESH_EVENT, handleRefresh);
  }, [refresh]);

  return count;
}

/**
 * Mensajes sin leer del cliente (de los proveedores), para avisar en el menú
 * lateral, la barra inferior y el inicio. Se actualiza al cambiar de pantalla
 * (así baja al leerlos) y cada 30 segundos.
 */
export function useBuyerUnreadMessages(accessToken?: string | null, pathname?: string | null) {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    if (!accessToken) {
      return;
    }
    try {
      const conversations = await atarApi.getConversations(undefined, accessToken);
      setCount(
        conversations
          .filter((conversation) => conversation.contextType !== 'DIRECT')
          .reduce((total, conversation) => total + conversation.unreadCount, 0),
      );
    } catch {
      // Silencioso: el aviso simplemente no se actualiza.
    }
  }, [accessToken]);

  useEffect(() => {
    void refresh();
  }, [refresh, pathname]);

  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), 30_000);
    function handleRefresh() {
      void refresh();
    }
    window.addEventListener(SUPPLIER_COUNTERS_REFRESH_EVENT, handleRefresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(SUPPLIER_COUNTERS_REFRESH_EVENT, handleRefresh);
    };
  }, [refresh]);

  return count;
}

/**
 * Lo pendiente de las compras del comprador (emitir la OC, confirmar la
 * recepción...). Alimenta la franja de alertas y el numerito del menú.
 */
export function useBuyerOrderAlerts(accessToken?: string | null, pathname?: string | null) {
  const [alerts, setAlerts] = useState<Array<{ key: string; quoteId: string | null; step: OrderStep }>>([]);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    const load = () =>
      atarApi
        .getBuyerRequests(accessToken)
        .then((requests) => {
          if (cancelled) return;
          setAlerts(
            requests.flatMap((request) => {
              const step = buyerOrderStep(request);
              return step?.alert ? [{ key: request.id, quoteId: request.awardedQuoteId ?? null, step }] : [];
            }),
          );
        })
        // Silencioso: las alertas simplemente no se actualizan.
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [accessToken, pathname]);

  return alerts;
}
