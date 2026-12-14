import { Injectable, Logger } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.interface';
import { MonetizationService } from '../billing/monetization.service';
import { ConversationsService } from '../conversations/conversations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { QuotesService } from '../quotes/quotes.service';
import { RequestsService } from '../requests/requests.service';

export type SupplierCounters = {
  openRequestsCount: number;
  myQuotesCount: number;
  activeOrdersCount: number;
  unreadMessagesCount: number;
  unreadNotificationsCount: number;
  billingPendingCount: number;
  /**
   * Operaciones ganadas que siguen abiertas, para guiar al proveedor (falta
   * la OC, confirmarla, despachar, etc.). La web arma el texto de cada paso.
   */
  orderSteps: SupplierOrderStep[];
};

export type SupplierOrderStep = {
  requestId: string;
  quoteId: string;
  title: string;
  buyerName: string | null;
  requestStatus: string;
  fulfillmentStatus: string | null;
};

/**
 * Los numeritos del menu del proveedor en UNA sola llamada. Antes el
 * navegador hacia 6 pedidos (cada uno con su validacion de sesion y sus idas
 * y vueltas a la base); aca se calculan en paralelo del lado del servidor.
 */
@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);

  constructor(
    private readonly requests: RequestsService,
    private readonly quotes: QuotesService,
    private readonly conversations: ConversationsService,
    private readonly notifications: NotificationsService,
    private readonly monetization: MonetizationService,
  ) {}

  private async safe<T>(
    label: string,
    task: () => Promise<T>,
    fallback: T,
  ): Promise<T> {
    try {
      return await task();
    } catch (error) {
      this.logger.debug(
        `Contador ${label} no disponible: ${error instanceof Error ? error.message : String(error)}`,
      );
      return fallback;
    }
  }

  async supplierCounters(
    user: AuthUser,
    activeCompanyId?: string,
  ): Promise<SupplierCounters> {
    const [open, quotes, conversations, notifications, billing] =
      await Promise.all([
        this.safe(
          'requests',
          () => this.requests.findOpen(user, activeCompanyId),
          [] as unknown[],
        ),
        this.safe(
          'quotes',
          () => this.quotes.findMine(user, activeCompanyId),
          [] as Awaited<ReturnType<QuotesService['findMine']>>,
        ),
        this.safe(
          'conversations',
          () => this.conversations.list(user, {}, activeCompanyId),
          [] as Awaited<ReturnType<ConversationsService['list']>>,
        ),
        this.safe(
          'notifications',
          () => this.notifications.list(user, { limit: 1 }),
          null,
        ),
        this.safe(
          'billing',
          () => this.monetization.billingSummary(user, activeCompanyId),
          null,
        ),
      ]);
    return {
      openRequestsCount: open.length,
      myQuotesCount: quotes.length,
      activeOrdersCount: quotes.filter((quote) =>
        Boolean((quote as { request?: { order?: unknown } }).request?.order),
      ).length,
      unreadMessagesCount: conversations.reduce(
        (total, conversation) =>
          total + ((conversation as { unreadCount?: number }).unreadCount ?? 0),
        0,
      ),
      unreadNotificationsCount: notifications?.unreadCount ?? 0,
      billingPendingCount: billing?.pendingCount ?? 0,
      orderSteps: quotes
        .filter(
          (quote) =>
            quote.status === 'AWARDED' &&
            quote.request &&
            !['COMPLETED', 'CANCELLED'].includes(quote.request.status),
        )
        .map((quote) => ({
          requestId: quote.requestId,
          quoteId: quote.id,
          title: quote.request.productName ?? quote.request.title,
          buyerName: quote.request.buyerCompany?.name ?? null,
          requestStatus: quote.request.status,
          fulfillmentStatus: quote.request.order?.fulfillmentStatus ?? null,
        })),
    };
  }
}
