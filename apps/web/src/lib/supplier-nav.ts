import type { SupplierWorkspaceCounters } from './dashboard-hooks';
import { supplierOrderStep } from './order-flow';

export type SupplierNavIcon = 'home' | 'file' | 'tag' | 'box' | 'users' | 'mail' | 'chart' | 'wallet' | 'pin' | 'star' | 'gear' | 'bell';

export type SupplierNavItem = {
  label: string;
  href: string;
  icon: SupplierNavIcon;
  /** Encabezado del grupo. Se repite en cada ítem del mismo bloque. */
  section?: string;
  /** Administración de la empresa: un vendedor no lo ve. */
  managerOnly?: boolean;
};

/**
 * Menú del proveedor, único para escritorio y celular (antes eran dos listas
 * y la del celular quedó desactualizada). El producto es "un vendedor + sus
 * clientes": Equipo y Estadísticas quedan fuera del menú aunque las rutas
 * sigan existiendo. Pedidos volvió: ahí se sigue cada venta hasta la entrega.
 */
export const SUPPLIER_NAV_ITEMS: ReadonlyArray<SupplierNavItem> = [
  { label: 'Inicio', href: '/dashboard/proveedor', icon: 'home' },

  { section: 'Mi trabajo', label: 'Solicitudes', href: '/dashboard/proveedor/solicitudes', icon: 'file' },
  { section: 'Mi trabajo', label: 'Cotizaciones', href: '/dashboard/proveedor/cotizaciones', icon: 'tag' },
  { section: 'Mi trabajo', label: 'Pedidos', href: '/dashboard/proveedor/pedidos', icon: 'box' },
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

/** Planes de posicionamiento ("Ver planes"): va después del último ítem. */
export const POSITIONING_HREF = '/dashboard/proveedor/posicionamiento';

/** Numerito de cada ítem según los contadores del proveedor. */
export function supplierNavBadge(href: string, counters?: SupplierWorkspaceCounters): number | undefined {
  if (!counters) return undefined;
  switch (href) {
    case '/dashboard/proveedor/solicitudes':
      return counters.openRequestsCount;
    case '/dashboard/proveedor/cotizaciones':
      return counters.myQuotesCount;
    case '/dashboard/proveedor/pedidos':
      // Solo lo que le toca hacer al proveedor (confirmar, despachar...).
      return (counters.orderSteps ?? []).filter((facts) => supplierOrderStep(facts)?.tone === 'action').length;
    case '/dashboard/proveedor/mensajes':
      return counters.unreadMessagesCount;
    case '/dashboard/proveedor/facturacion':
      return counters.billingPendingCount;
    case '/dashboard/proveedor/notificaciones':
      return counters.unreadNotificationsCount;
    default:
      return undefined;
  }
}
