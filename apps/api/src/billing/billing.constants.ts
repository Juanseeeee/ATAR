import { MembershipRole } from '@prisma/client';

/**
 * Roles que administran una empresa (dueño/gerente). Son los destinatarios de
 * las notificaciones de facturación: un vendedor (SELLER) no gestiona el cobro.
 */
export const BILLING_MANAGER_ROLES: MembershipRole[] = [
  MembershipRole.ADMIN,
  MembershipRole.SUPPLIER,
  MembershipRole.BUYER,
];

/** La facturación de la empresa vive en el panel del proveedor (el pagador). */
export const BILLING_COMPANY_HREF = '/dashboard/proveedor/facturacion';

/** Días antes del vencimiento en los que se avisa "por vencer". */
export const BILLING_DUE_SOON_DAYS = 3;

/** Liquidación vencida: recordatorio al proveedor cada tantos días. */
export const BILLING_OVERDUE_REMINDER_DAYS = 7;
/** Liquidación vencida hace estos días: aviso a los administradores de ATAR. */
export const BILLING_OVERDUE_ADMIN_DAYS = 15;
/** Liquidación vencida hace estos días: la empresa no puede enviar cotizaciones nuevas. */
export const BILLING_BLOCK_QUOTES_DAYS = 30;

/** Mensaje cuando una empresa está bloqueada por deuda. */
export const BILLING_BLOCKED_MESSAGE =
  'Tu empresa tiene una liquidación de ATAR vencida hace más de 30 días. Hasta regularizar el pago no podés enviar cotizaciones nuevas. Podés pagarla desde Facturación.';
