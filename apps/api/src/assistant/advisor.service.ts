import { BadRequestException, Injectable } from '@nestjs/common';
import {
  MembershipRole,
  OrderFulfillmentStatus,
  QuoteStatus,
  RequestStatus,
} from '@prisma/client';
import * as z from 'zod';
import type { AuthUser } from '../auth/auth-user.interface';
import { resolveCompanyId } from '../common/workspace.util';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AssistantService,
  normalizeText,
  rankSupplierMatches,
} from './assistant.service';
import { AdvisorOrdersService, BuyerSeller } from './advisor-orders.service';
import {
  BuyerActionsService,
  DocumentProposal,
  RatingProposal,
  RequestEditProposal,
} from './buyer-actions.service';
import { RecordsAnswerAi } from './records-answer.ai';
import { requestFacts } from './records-facts';
import type { AssistantHistoryMessage } from './request-assistant.ai';
import { AdvisorOptionsDto } from './dto/advisor-orders.dto';
import { AdvisorRankDto, AssistantTurnDto } from './dto/assistant.dto';
import {
  LinesSchema,
  localityLabel,
  MAX_LINES,
  OrderLine,
  parseOrderLines,
  ResolvedLocation,
} from './order-lines';
import {
  findSheet,
  missingFields,
  ProductSheet,
  SheetField,
} from './product-sheets';
import type { CatalogCategoryForPrompt } from './request-assistant.ai';
import {
  AdvisorLine,
  AdvisorTurn,
  RANKINGS,
  Ranking,
  SupplierAdvisorAi,
} from './supplier-advisor.ai';
import {
  listSuppliers,
  MAX_LISTED_SUPPLIERS,
  Point,
  quoteRequestMessage,
  RankedSupplier,
  rankingOptions,
  RankingOptions,
  rankSuppliers,
  SupplierCandidate,
  SupplierSearchService,
  toRanked,
} from './supplier-search';
import { HomeBriefingService } from './home-briefing.service';

export type { OrderLine, ResolvedLocation } from './order-lines';
export { localityLabel } from './order-lines';

/** Lo que ve el comprador de cada renglon: con la ficha y lo que falta. */
export type OrderLineView = OrderLine & {
  missing: string[];
  fields: SheetField[];
};

const StateSchema = z.object({
  lines: LinesSchema.default([]),
  location: z
    .object({
      localityId: z.string().regex(/^\d{6,12}$/),
      label: z.string().max(160),
    })
    .nullable()
    .default(null),
  lastRanking: z.enum(RANKINGS).nullable().default(null),
  shownSuppliers: z
    .array(z.object({ id: z.string().max(40), name: z.string().max(200) }))
    .max(20)
    .default([]),
});

type State = z.infer<typeof StateSchema>;

const RANKING_LABEL: Record<Ranking, { one: string; many: string }> = {
  nearest: { one: 'más cercano', many: 'más cercanos' },
  cheapest: {
    one: 'con mejor precio de referencia',
    many: 'con mejor precio de referencia',
  },
  top_rated: { one: 'mejor calificado', many: 'mejor calificados' },
};

/** "los 4 más cercanos" / "el mejor calificado" / "los 2 primeros". */
function topLabel(count: number, ranking: Ranking | null) {
  if (!ranking) return count === 1 ? 'el primero' : `los ${count} primeros`;
  return count === 1
    ? `el ${RANKING_LABEL[ranking].one}`
    : `los ${count} ${RANKING_LABEL[ranking].many}`;
}

/** "tela tubular de 90 cm" o "los 5 productos de tu pedido". */
function orderLabel(lines: OrderLine[]) {
  return lines.length === 1
    ? lines[0].product
    : `los ${lines.length} productos de tu pedido`;
}

/**
 * Asesora de compra (pantalla principal del comprador): del pedido contado
 * por audio, escrito, en una foto o un PDF a una ficha por renglon que el
 * vendedor puede cotizar, y de ahi a los proveedores que mas le convienen y el
 * chat con un vendedor, con el pedido ya escrito.
 */
@Injectable()
export class AdvisorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly assistant: AssistantService,
    private readonly ai: SupplierAdvisorAi,
    private readonly search: SupplierSearchService,
    private readonly locations: LocationsService,
    private readonly orders: AdvisorOrdersService,
    private readonly records: RecordsAnswerAi,
    private readonly actions: BuyerActionsService,
    private readonly briefing: HomeBriefingService,
  ) {}

  async turn(user: AuthUser, dto: AssistantTurnDto, activeCompanyId?: string) {
    const buyerCompanyId = resolveCompanyId(
      user,
      MembershipRole.BUYER,
      activeCompanyId,
    );
    const last = dto.messages[dto.messages.length - 1];
    if (last.role !== 'user') {
      throw new BadRequestException(
        'El ultimo mensaje tiene que ser del comprador.',
      );
    }
    const parsed = StateSchema.safeParse(dto.state ?? {});
    if (!parsed.success) {
      throw new BadRequestException(
        'El estado de la conversacion tiene un formato invalido.',
      );
    }
    const state = parsed.data;
    this.assistant.consumeRateLimit(user.userId);

    const catalog = await this.assistant.getCatalog();
    let location =
      state.location ?? (await this.companyLocation(buyerCompanyId));

    const result = await this.ai.runTurn({
      catalog,
      history: dto.messages,
      state: {
        lines: state.lines.map((line) => ({
          ...toAiLine(line),
          missing: missingFields(line, findSheet(line.family, catalog)),
        })),
        buyerLocation: location?.label ?? null,
        lastRanking: state.lastRanking,
        shownSuppliers: state.shownSuppliers.map((s) => s.name),
      },
      image: dto.image,
      document: dto.document,
      today: new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(new Date()),
    });

    // Si Claude no devolvio renglones pero ya habia, se conservan (un "hola"
    // en medio de la charla no borra el pedido).
    const aiLines = normalizeLines(result.lines, catalog);
    // "Repetí el pedido de bolsas": los renglones salen del pedido anterior.
    const repeated =
      result.intent === 'repeat_order'
        ? await this.actions.previousOrder(result, buyerCompanyId)
        : null;
    const lines = repeated
      ? repeated.lines
      : aiLines.length
        ? aiLines
        : state.lines;
    if (result.location?.trim()) {
      const locality = this.locations.resolve(result.location);
      if (locality)
        location = { localityId: locality.id, label: localityLabel(locality) };
    }

    return this.buildResponse({
      result,
      lines,
      catalog,
      location,
      state,
      buyerCompanyId,
      history: dto.messages,
      user,
      activeCompanyId,
      repeated,
    });
  }

  /** Lo que hacen los botones de orden: mismo resultado que pedirlo por voz, sin Claude. */
  async rank(user: AuthUser, dto: AdvisorRankDto, activeCompanyId?: string) {
    const buyerCompanyId = resolveCompanyId(
      user,
      MembershipRole.BUYER,
      activeCompanyId,
    );
    const lines = parseOrderLines(dto.lines);
    const location = await this.chosenLocation(buyerCompanyId, dto.localityId);
    const candidates = await this.search.loadCandidates(buyerCompanyId);
    return this.ranked(lines, dto.ranking, candidates, location);
  }

  /** "Pedir cotizaciones": cuantos proveedores hay para cada forma de ordenar. */
  async options(
    user: AuthUser,
    dto: AdvisorOptionsDto,
    activeCompanyId?: string,
  ) {
    const buyerCompanyId = resolveCompanyId(
      user,
      MembershipRole.BUYER,
      activeCompanyId,
    );
    const lines = parseOrderLines(dto.lines);
    const location = await this.chosenLocation(buyerCompanyId, dto.localityId);
    const candidates = await this.search.loadCandidates(buyerCompanyId);
    const options = rankingOptions(lines, candidates, this.point(location));
    return {
      options,
      location,
      noSuppliers: options.total === 0,
      reply:
        options.total === 0
          ? `Todavía no hay proveedores en ATAR que ofrezcan ${orderLabel(lines)}. Podés publicar una solicitud abierta y te avisamos cuando alguno la responda.`
          : `Encontré ${options.total} ${options.total === 1 ? 'proveedor que trabaja' : 'proveedores que trabajan'} ${lines.length > 1 ? 'algo de ' : ''}lo que pedís. ¿Cómo querés verlos para elegir a quién pedirle cotización?`,
    };
  }

  private async chosenLocation(
    buyerCompanyId: string,
    localityId?: string,
  ): Promise<ResolvedLocation | null> {
    if (!localityId) return this.companyLocation(buyerCompanyId);
    const locality = this.locations.findById(localityId);
    if (!locality) throw new BadRequestException('Esa localidad no existe.');
    return { localityId: locality.id, label: localityLabel(locality) };
  }

  private async buildResponse(params: {
    result: AdvisorTurn;
    lines: OrderLine[];
    catalog: CatalogCategoryForPrompt[];
    location: ResolvedLocation | null;
    state: State;
    buyerCompanyId: string;
    history: AssistantHistoryMessage[];
    user: AuthUser;
    activeCompanyId?: string;
    repeated: Awaited<ReturnType<BuyerActionsService['previousOrder']>>;
  }) {
    const { result, lines, catalog, location, state, buyerCompanyId } = params;
    const views = lines.map((line) => lineView(line, catalog));
    const ready =
      views.length > 0 && views.every((v) => v.missing.length === 0);
    const base = {
      intent: result.intent,
      reply: result.reply.trim(),
      lines: views,
      ready,
      location,
      attachmentUnreadable: result.attachment_unreadable,
      ranking: null as Ranking | null,
      options: null as RankingOptions | null,
      suppliers: null as RankedSupplier[] | null,
      /** "Mandáselo a los seis y a X": quedan marcados para enviar con un toque. */
      preselected: null as string[] | null,
      needsLocation: false,
      noSuppliers: false,
      /** Ficha completa: se ofrecen "Enviar a mi vendedor" y "Pedir cotizaciones". */
      offerExits: false,
      /** "Mandáselo a mi vendedor": a quién (el comprador confirma con un botón). */
      sellerChoices: null as BuyerSeller[] | null,
      contact: null as {
        supplierId: string;
        supplierName: string;
        sellers: string[];
        message: string;
      } | null,
      supplierMatches: null as
        | { id: string; name: string; city: string | null; sellers: string[] }[]
        | null,
      /** "¿Me llegó alguna cotización?": las de un pedido ya enviado. */
      receivedQuotes: null as ReceivedQuotes | null,
      /** "Cancelá la solicitud" / "ya me llegó": queda listo para confirmar con un toque. */
      requestAction: null as RequestAction | null,
      /** "Calificá a X con 5": la calificación lista para publicar. */
      rating: null as RatingProposal | null,
      /** "Cambiá la cantidad a 40.000": el cambio listo para guardar. */
      requestEdit: null as RequestEditProposal | null,
      /** "Mandame la orden de compra": el PDF para abrir. */
      document: null as DocumentProposal | null,
    };

    if (result.intent === 'orders_status') {
      const facts = await this.briefing.buyerFacts(
        params.user,
        params.activeCompanyId,
      );
      const answer = await this.records
        .answer({
          audience: 'buyer',
          history: params.history,
          facts,
          today: new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Argentina/Buenos_Aires',
          }).format(new Date()),
        })
        .catch(() => null);
      if (answer) return { ...base, reply: answer };
    }

    if (result.intent === 'summary' || result.intent === 'orders_status') {
      const summary = await this.actions.summary(
        buyerCompanyId,
        params.user.userId,
      );
      // Si hay cotizaciones para elegir, se muestran abajo.
      const found = summary.requestHint
        ? await this.receivedQuotes(
            {
              ...result,
              intent: 'check_quotes',
              request_hint: summary.requestHint,
            },
            buyerCompanyId,
          ).catch(() => null)
        : null;
      return {
        ...base,
        receivedQuotes: found?.receivedQuotes ?? null,
        reply: summary.reply,
      };
    }
    if (result.intent === 'repeat_order') {
      const repeated = params.repeated;
      if (!repeated) {
        return {
          ...base,
          reply:
            'No encontré un pedido anterior para repetir. Contame qué necesitás y te lo armo.',
        };
      }
      const when = new Intl.DateTimeFormat('es-AR', {
        day: 'numeric',
        month: 'long',
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(repeated.createdAt);
      const count =
        lines.length === 1
          ? 'el mismo producto'
          : `los mismos ${lines.length} productos`;
      const before = repeated.supplierName
        ? ` Esa vez se lo compraste a ${repeated.supplierName}.`
        : '';
      return {
        ...base,
        offerExits: ready,
        reply: `Te armé ${count} del pedido del ${when}, «${repeated.title}».${before} Si querés cambiar algo, decímelo; si no, ¿se lo mando a tu vendedor o pedimos cotizaciones?`,
      };
    }
    if (result.intent === 'rate_supplier') {
      return {
        ...base,
        ...(await this.actions.rating(
          result,
          params.user,
          buyerCompanyId,
          params.activeCompanyId,
        )),
      };
    }
    if (result.intent === 'edit_request') {
      return {
        ...base,
        ...(await this.actions.requestEdit(result, buyerCompanyId)),
      };
    }
    if (result.intent === 'get_document') {
      return {
        ...base,
        ...(await this.actions.document(result, buyerCompanyId)),
      };
    }

    if (
      result.intent === 'cancel_request' ||
      result.intent === 'confirm_receipt'
    ) {
      return {
        ...base,
        ...(await this.requestAction(result, buyerCompanyId)),
      };
    }

    if (
      result.intent === 'check_quotes' ||
      result.intent === 'award_quote' ||
      result.intent === 'ask_about_request'
    ) {
      const found = await this.receivedQuotes(result, buyerCompanyId);
      if (result.intent === 'ask_about_request' && found.receivedQuotes) {
        // Si Claude no puede responder, queda el resumen de siempre.
        const answer = await this.answerAbout(
          found.receivedQuotes.requestId,
          buyerCompanyId,
          params.history,
        ).catch(() => null);
        return { ...base, ...found, reply: answer || found.reply };
      }
      return { ...base, ...found };
    }

    if (result.intent === 'contact_supplier') {
      return {
        ...base,
        ...(await this.contact(
          result.supplier_name,
          lines,
          location,
          state.shownSuppliers,
          buyerCompanyId,
        )),
      };
    }

    if (lines.length === 0) return base;

    if (result.intent === 'send_to_seller') {
      const sellerChoices = await this.orders.findMySeller(
        buyerCompanyId,
        result.supplier_name,
      );
      if (sellerChoices.length) return { ...base, sellerChoices };
      const all = result.supplier_name
        ? await this.orders.sellersOf(buyerCompanyId)
        : [];
      return {
        ...base,
        sellerChoices: all,
        reply: result.supplier_name
          ? all.length
            ? `No encontré a "${result.supplier_name}" entre tus vendedores. Estos son con los que ya trabajaste; si es otra empresa, pedile cotización.`
            : `Todavía no trabajaste con "${result.supplier_name}" en ATAR. Podés pedirle cotización: elegila entre los proveedores y le llega a su vendedor.`
          : 'Todavía no tenés un vendedor en ATAR. Pedí cotizaciones y te muestro los proveedores que trabajan lo que necesitás.',
      };
    }

    const candidates = () => this.search.loadCandidates(buyerCompanyId);
    if (result.intent === 'send_quotes') {
      return {
        ...base,
        ...this.quoteTargets(
          result,
          lines,
          await candidates(),
          location,
          state,
        ),
      };
    }
    if (result.intent === 'show_ranking') {
      // Sin orden elegido ("mostrame los seis"): todos, en el ultimo orden o por relevancia.
      const ranking = result.ranking ?? state.lastRanking;
      return {
        ...base,
        ...this.ranked(lines, ranking, await candidates(), location),
      };
    }

    // Con la ficha completa se ofrecen las dos salidas; las opciones de
    // busqueda aparecen cuando pide cotizaciones o quiere ver proveedores igual.
    if (result.intent === 'build_order') {
      return ready ? { ...base, offerExits: true } : base;
    }
    const offerOptions =
      result.intent === 'find_suppliers' || result.intent === 'request_quotes';
    if (!offerOptions) return base;

    const options = rankingOptions(
      lines,
      await candidates(),
      this.point(location),
    );
    if (options.total === 0) {
      return {
        ...base,
        options,
        noSuppliers: true,
        reply:
          `${base.reply} Por ahora no hay proveedores en ATAR que ofrezcan ${orderLabel(lines)}: podés publicar una solicitud abierta y te avisamos cuando alguno la responda.`.trim(),
      };
    }
    return { ...base, options };
  }

  /**
   * Las cotizaciones que le llegaron para un pedido (el ultimo, o el que
   * nombro) con el precio que ve el comprador. En "acepta la de X" queda
   * marcada para aceptarla con un toque.
   */
  private async receivedQuotes(result: AdvisorTurn, buyerCompanyId: string) {
    const requests = await this.prisma.request.findMany({
      where: {
        buyerCompanyId,
        status: { notIn: [RequestStatus.DRAFT, RequestStatus.CANCELLED] },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        title: true,
        traceCode: true,
        status: true,
        createdAt: true,
        items: { select: { productName: true } },
        _count: { select: { targetSuppliers: true } },
        quotes: {
          where: {
            status: {
              in: [
                QuoteStatus.SUBMITTED,
                QuoteStatus.AWARDED,
                QuoteStatus.REJECTED,
              ],
            },
          },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            status: true,
            amount: true,
            currency: true,
            leadTimeDays: true,
            validUntil: true,
            supplierCompany: { select: { name: true } },
            items: { select: { availability: true, unitPrice: true } },
          },
        },
      },
    });
    if (requests.length === 0) {
      return {
        reply:
          'Todavía no mandaste ningún pedido. Contame qué necesitás y te lo armo.',
      };
    }

    const hint = result.request_hint?.trim();
    const request =
      (hint &&
        rankSupplierMatches(
          hint,
          requests.map((r) => ({
            ...r,
            name: `${r.title} ${r.items.map((i) => i.productName).join(' ')} ${r.traceCode ?? ''}`,
          })),
        )[0]) ||
      requests[0];
    const totalLines = Math.max(request.items.length, 1);
    const quotes: ReceivedQuote[] = request.quotes.map((quote) => ({
      id: quote.id,
      supplierName: quote.supplierCompany.name,
      status: quote.status,
      amount: quote.amount,
      currency: quote.currency,
      leadTimeDays: quote.leadTimeDays,
      validUntil: quote.validUntil?.toISOString() ?? null,
      quotedLines: quote.items.length
        ? quote.items.filter(
            (item) =>
              item.availability !== 'UNAVAILABLE' && item.unitPrice !== null,
          ).length
        : totalLines,
      totalLines,
    }));
    const awardable =
      (request.status === RequestStatus.PUBLISHED ||
        request.status === RequestStatus.REVIEWING) &&
      quotes.some((q) => q.status === QuoteStatus.SUBMITTED);
    const view: ReceivedQuotes = {
      requestId: request.id,
      title: request.title,
      requestStatus: request.status,
      createdAt: request.createdAt.toISOString(),
      invited: request._count.targetSuppliers,
      quotes,
      awardable,
      choiceId: null,
    };
    const label = `«${request.title}»`;
    const open = quotes.filter((q) => q.status === QuoteStatus.SUBMITTED);
    const awarded = quotes.find((q) => q.status === QuoteStatus.AWARDED);

    if (awarded) {
      return {
        receivedQuotes: view,
        reply: `Para ${label} ya aceptaste la cotización de ${awarded.supplierName}${awarded.amount !== null ? ` por ${money(awarded.amount, awarded.currency)}` : ''}. Seguí el pedido desde Mis solicitudes.`,
      };
    }
    if (quotes.length === 0) {
      const asked = view.invited
        ? `Se lo pediste a ${view.invited === 1 ? '1 proveedor' : `${view.invited} proveedores`}; `
        : '';
      return {
        receivedQuotes: view,
        reply: `Todavía no te llegó ninguna cotización para ${label}. ${asked}te aviso apenas llegue una.`,
      };
    }

    // Comparables: las que cotizaron todo, si hay; si no, todas.
    const full = open.filter((q) => q.quotedLines >= totalLines);
    const pool = (full.length ? full : open).filter((q) => q.amount !== null);
    const cheapest = [...pool].sort(
      (a, b) =>
        Number(a.currency !== 'ARS') - Number(b.currency !== 'ARS') ||
        a.amount! - b.amount!,
    )[0];
    const fastest = [...open]
      .filter((q) => q.leadTimeDays !== null)
      .sort((a, b) => a.leadTimeDays! - b.leadTimeDays!)[0];
    const partial = open.filter((q) => q.quotedLines < totalLines).length;

    if (result.intent === 'award_quote') {
      if (!awardable) {
        return {
          receivedQuotes: view,
          reply: `No hay cotizaciones para aceptar en ${label} todavía.`,
        };
      }
      const named = result.supplier_name?.trim()
        ? rankSupplierMatches(
            result.supplier_name,
            open.map((q) => ({ ...q, name: q.supplierName })),
          )[0]
        : undefined;
      const choice =
        named ??
        (result.pick === 'fastest'
          ? fastest
          : result.pick === 'cheapest'
            ? cheapest
            : undefined) ??
        (open.length === 1 ? open[0] : undefined);
      if (!choice) {
        return {
          receivedQuotes: view,
          reply: result.supplier_name
            ? `No encontré una cotización de "${result.supplier_name}" para ${label}. ¿Cuál querés aceptar?`
            : '¿Cuál querés aceptar? Decime la empresa, o "la más barata".',
        };
      }
      return {
        receivedQuotes: { ...view, choiceId: choice.id },
        reply: `Te dejo lista la de ${choice.supplierName}${choice.amount !== null ? ` por ${money(choice.amount, choice.currency)}` : ''}${choice.leadTimeDays ? `, entrega en ${choice.leadTimeDays} días` : ''}. Tocá Aceptar; las demás quedan rechazadas y después emitimos la orden de compra.`,
      };
    }

    const count =
      open.length === 1 ? 'una cotización' : `${open.length} cotizaciones`;
    const best =
      open.length > 1 && cheapest
        ? ` La más barata es la de ${cheapest.supplierName}, ${money(cheapest.amount!, cheapest.currency)}${cheapest.leadTimeDays ? `, entrega en ${cheapest.leadTimeDays} días` : ''}.`
        : open.length === 1 && open[0].amount !== null
          ? ` Es de ${open[0].supplierName}, ${money(open[0].amount, open[0].currency)}${open[0].leadTimeDays ? `, entrega en ${open[0].leadTimeDays} días` : ''}.`
          : '';
    const partialText = partial
      ? ` ${partial === 1 ? 'Una no cotizó' : `${partial} no cotizaron`} todos los productos.`
      : '';
    return {
      receivedQuotes: view,
      reply: `Sí, te ${open.length === 1 ? 'llegó' : 'llegaron'} ${count} para ${label}.${best}${partialText} ¿Querés aceptar alguna? Decime cuál o tocá Aceptar.`,
    };
  }

  /**
   * "Cancelá la de las telas" / "ya me llegó el pedido": busca la solicitud y,
   * si la accion se puede hacer, la deja lista para que el comprador la
   * confirme con un boton (la hace el endpoint de siempre, con sus permisos).
   */
  private async requestAction(result: AdvisorTurn, buyerCompanyId: string) {
    const cancel = result.intent === 'cancel_request';
    const requests = await this.prisma.request.findMany({
      where: {
        buyerCompanyId,
        status: { not: RequestStatus.CANCELLED },
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
      select: {
        id: true,
        title: true,
        traceCode: true,
        status: true,
        items: { select: { productName: true } },
        order: { select: { fulfillmentStatus: true } },
        awardedQuote: {
          select: { supplierCompany: { select: { name: true } } },
        },
        quotes: {
          where: { status: QuoteStatus.SUBMITTED },
          select: { id: true },
        },
      },
    });
    const can = (r: (typeof requests)[number]) =>
      cancel
        ? CANCELLABLE.includes(r.status)
        : r.status === RequestStatus.ORDER_ISSUED &&
          (r.order?.fulfillmentStatus === OrderFulfillmentStatus.DELIVERED ||
            r.order?.fulfillmentStatus === OrderFulfillmentStatus.DISPATCHED);
    const hint = result.request_hint?.trim();
    const named = hint
      ? rankSupplierMatches(
          hint,
          requests.map((r) => ({
            ...r,
            name: `${r.title} ${r.items.map((i) => i.productName).join(' ')} ${r.traceCode ?? ''}`,
          })),
        )[0]
      : undefined;
    const doable = requests.filter(can);
    // Sin nombrarla: la unica posible, o la ultima si hay varias.
    const request = named ?? (doable.length ? doable[0] : undefined);

    if (!request) {
      return {
        reply: cancel
          ? 'No tenés solicitudes abiertas para cancelar.'
          : 'No tenés pedidos marcados como entregados para confirmar. Cuando el proveedor lo marque, te aviso.',
      };
    }
    const label = `«${request.title}»`;
    const supplierName = request.awardedQuote?.supplierCompany.name ?? null;
    if (!can(request)) {
      if (cancel) {
        return {
          reply:
            request.status === RequestStatus.COMPLETED
              ? `${label} ya está cerrada, no se puede cancelar.`
              : `${label} ya está adjudicada${supplierName ? ` a ${supplierName}` : ''}, así que no se puede cancelar desde acá. Si hay un problema, escribile al proveedor por el chat.`,
        };
      }
      const status = request.order?.fulfillmentStatus;
      return {
        reply: !request.order
          ? `${label} todavía no tiene orden de compra, no hay nada que recibir.`
          : request.status === RequestStatus.COMPLETED
            ? `Ya confirmaste la recepción de ${label}.`
            : `${supplierName ?? 'El proveedor'} todavía no marcó ${label} como entregado${status ? ` (está ${FULFILLMENT_LABEL[status]})` : ''}. Cuando lo marque, confirmás la recepción.`,
      };
    }

    const action: RequestAction = {
      kind: cancel ? 'cancel_request' : 'confirm_receipt',
      requestId: request.id,
      title: request.title,
      supplierName,
      openQuotes: request.quotes.length,
    };
    const others = action.openQuotes
      ? ` ${action.openQuotes === 1 ? 'La cotización recibida queda rechazada' : `Las ${action.openQuotes} cotizaciones recibidas quedan rechazadas`} y les aviso a los proveedores.`
      : '';
    return {
      requestAction: action,
      reply: cancel
        ? `Te dejo lista la cancelación de ${label}.${others} Tocá Cancelar solicitud para confirmar.`
        : `Te dejo lista la confirmación de que recibiste ${label}${supplierName ? ` de ${supplierName}` : ''}. Tocá Confirmar recepción y el pedido queda cerrado.`,
    };
  }

  /** "¿Qué precio por unidad me pasaron?": responde con los datos reales del pedido. */
  private async answerAbout(
    requestId: string,
    buyerCompanyId: string,
    history: AssistantHistoryMessage[],
  ) {
    const request = await this.prisma.request.findFirst({
      where: { id: requestId, buyerCompanyId },
      include: {
        items: { orderBy: { position: 'asc' } },
        order: {
          include: {
            deliveries: {
              include: { items: true },
              orderBy: { sequence: 'asc' },
            },
          },
        },
        quotes: {
          where: {
            status: {
              in: [
                QuoteStatus.SUBMITTED,
                QuoteStatus.AWARDED,
                QuoteStatus.REJECTED,
              ],
            },
          },
          orderBy: { createdAt: 'asc' },
          include: { items: true, supplierCompany: { select: { name: true } } },
        },
      },
    });
    if (!request) return null;
    return this.records.answer({
      audience: 'buyer',
      history,
      facts: requestFacts(request, request.quotes, 'buyer'),
      today: new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Argentina/Buenos_Aires',
      }).format(new Date()),
    });
  }

  private ranked(
    lines: OrderLine[],
    ranking: Ranking | null,
    candidates: SupplierCandidate[],
    location: ResolvedLocation | null,
  ) {
    const origin = this.point(location);
    const options = rankingOptions(lines, candidates, origin);
    const message = quoteRequestMessage(lines, location?.label ?? null);
    const result = {
      ranking,
      options,
      message,
      location,
      suppliers: [] as RankedSupplier[],
      needsLocation: false,
      noSuppliers: false,
      reply: '',
    };

    if (options.total === 0) {
      return {
        ...result,
        noSuppliers: true,
        reply: `Todavía no hay proveedores en ATAR que ofrezcan ${orderLabel(lines)}. Podés publicar una solicitud abierta y te avisamos cuando alguno la responda.`,
      };
    }
    if (ranking === 'nearest' && !origin) {
      return {
        ...result,
        needsLocation: true,
        reply:
          '¿En qué localidad estás o dónde recibís? Así te muestro los proveedores más cercanos.',
      };
    }

    // Se muestran todos los que venden lo pedido (hasta 10): primero los que
    // tienen el dato para ese orden y despues el resto.
    const suppliers = listSuppliers(lines, candidates, ranking, origin);
    const withData = ranking
      ? rankSuppliers(lines, candidates, ranking, origin, MAX_LISTED_SUPPLIERS)
          .length
      : suppliers.length;
    const count = suppliers.length;
    const more =
      options.total > count
        ? ` (hay ${options.total}; te muestro los ${count} que mejor encajan)`
        : '';
    const missing =
      ranking === 'cheapest'
        ? 'cargó precios de referencia para esto'
        : ranking === 'top_rated'
          ? 'tiene calificaciones'
          : 'cargó su ubicación';
    const where =
      ranking === 'nearest' && location ? ` a ${location.label}` : '';

    let intro: string;
    if (!ranking) {
      intro =
        count === 1
          ? `Este es el proveedor que trabaja ${orderLabel(lines)}`
          : `Estos son los ${count} proveedores que trabajan ${orderLabel(lines)}${more}`;
    } else if (withData === 0) {
      intro = `Ninguno ${missing} todavía, así que te muestro ${count === 1 ? 'el proveedor que encontré' : `los ${count} que encontré`}${more}`;
    } else if (withData < count) {
      intro = `Estos son los ${count} proveedores${more}: primero ${withData === 1 ? `el ${RANKING_LABEL[ranking].one}` : `los ${withData} ${RANKING_LABEL[ranking].many}`}${where}; el resto no ${missing} todavía`;
    } else {
      intro =
        count === 1
          ? `Este es el proveedor ${RANKING_LABEL[ranking].one}${where}`
          : `Estos son los ${count} proveedores ${RANKING_LABEL[ranking].many}${where}${more}`;
    }
    return {
      ...result,
      suppliers,
      reply: `${intro}. Marcá a quiénes pedirles cotización, o decime "a todos" y te los dejo listos.`,
    };
  }

  /**
   * "Mandáselo a los seis y además a Proveedor Telas": arma la lista con los
   * encontrados y las empresas que nombró (aunque no esten entre los
   * encontrados) y las deja marcadas. El comprador confirma con un toque.
   */
  private quoteTargets(
    result: AdvisorTurn,
    lines: OrderLine[],
    candidates: SupplierCandidate[],
    location: ResolvedLocation | null,
    state: State,
  ) {
    const origin = this.point(location);
    const wanted = result.ranking ?? state.lastRanking;
    const noOrigin = wanted === 'nearest' && !origin;
    const ranking = noOrigin ? null : wanted;
    const options = rankingOptions(lines, candidates, origin);
    const message = quoteRequestMessage(lines, location?.label ?? null);
    const byId = new Map(candidates.map((c) => [c.id, c]));
    const chosen: RankedSupplier[] = [];
    const add = (candidate: SupplierCandidate | undefined) => {
      if (candidate && !chosen.some((s) => s.id === candidate.id)) {
        chosen.push(toRanked(candidate, lines, origin));
      }
    };

    // Las empresas que nombro, resueltas antes para no contarlas dos veces
    // ("a los cuatro mas baratos y a X" son cinco aunque X este entre los cuatro).
    const notFound: string[] = [];
    const namedCandidates: SupplierCandidate[] = [];
    for (const rawName of result.supplier_names) {
      const name = rawName.trim();
      if (!name) continue;
      const shown = rankSupplierMatches(name, state.shownSuppliers)[0];
      const candidate =
        (shown && byId.get(shown.id)) ??
        rankSupplierMatches(name, candidates)[0];
      if (!candidate) notFound.push(name);
      else if (!namedCandidates.some((c) => c.id === candidate.id))
        namedCandidates.push(candidate);
    }
    const namedIds = new Set(namedCandidates.map((c) => c.id));

    const found = listSuppliers(lines, candidates, ranking, origin);
    if (result.all_suppliers) {
      found.forEach((supplier) => add(byId.get(supplier.id)));
      state.shownSuppliers.forEach((shown) => add(byId.get(shown.id)));
    }
    // "A los cuatro mas cercanos / con mejor precio": los primeros N en ese orden.
    const topCount =
      result.top_count && result.top_count > 0 ? result.top_count : null;
    if (topCount) {
      found
        .filter((supplier) => !namedIds.has(supplier.id))
        .slice(0, Math.min(topCount, MAX_LISTED_SUPPLIERS))
        .forEach((supplier) => add(byId.get(supplier.id)));
    }
    const allCount = chosen.length;

    const named: string[] = [];
    for (const candidate of namedCandidates) {
      if (!chosen.some((s) => s.id === candidate.id))
        named.push(candidate.name);
      add(candidate);
    }

    const suppliers = chosen.slice(0, MAX_LISTED_SUPPLIERS);
    const cut = chosen.length - suppliers.length;
    const missingText = notFound.length
      ? ` No encontré a ${notFound.map((n) => `"${n}"`).join(' ni a ')} en ATAR.`
      : '';
    const response = {
      ranking,
      options,
      message,
      location,
      suppliers,
      preselected: suppliers.map((s) => s.id),
      noSuppliers: false,
    };

    if (suppliers.length === 0) {
      return {
        ...response,
        noSuppliers: options.total === 0,
        reply:
          options.total === 0
            ? `Todavía no hay proveedores en ATAR que ofrezcan ${orderLabel(lines)}.${missingText} Podés publicar una solicitud abierta y te avisamos cuando alguno la responda.`
            : `¿A cuáles se lo mando?${missingText} Decime "a todos" o el nombre de la empresa.`,
      };
    }

    let who: string;
    if (suppliers.length === 1) who = suppliers[0].name;
    else if (allCount > 0 && named.length > 0)
      who = `los ${suppliers.length}: ${topCount ? topLabel(allCount, ranking) : `los ${allCount} que encontré`} y ${named.join(' y ')}`;
    else if (topCount && named.length === 0) who = topLabel(allCount, ranking);
    else who = `los ${suppliers.length} proveedores`;
    const cutText = cut
      ? ` Dejé afuera ${cut}: el máximo es ${MAX_LISTED_SUPPLIERS} por pedido.`
      : '';
    const shortText =
      topCount && allCount < topCount
        ? ` Solo encontré ${allCount} que ${allCount === 1 ? 'trabaja' : 'trabajan'} lo que pediste.`
        : '';
    const originText =
      topCount && noOrigin
        ? ' No sé dónde recibís, así que los elegí por cuánto se ajustan al pedido; decime tu localidad y los ordeno por distancia.'
        : '';
    return {
      ...response,
      reply: `Te dejé ${suppliers.length === 1 ? 'marcado' : 'marcados'} a ${who}. Tocá Enviar y a cada vendedor le llega tu pedido en PDF por el chat.${shortText}${originText}${missingText}${cutText}`,
    };
  }

  /**
   * "Quiero hablar con X": primero entre los que se le mostraron, despues en
   * toda la plataforma. Con una sola coincidencia se prepara el mensaje.
   */
  private async contact(
    supplierName: string | null,
    lines: OrderLine[],
    location: ResolvedLocation | null,
    shown: { id: string; name: string }[],
    buyerCompanyId: string,
  ) {
    const query = supplierName?.trim();
    if (!query) {
      return { reply: '¿Con qué empresa querés hablar?' };
    }

    const fromShown = rankSupplierMatches(query, shown);
    const matches = fromShown.length
      ? (
          await this.assistant.searchSuppliers(
            fromShown[0].name,
            buyerCompanyId,
          )
        ).filter((m) => m.id === fromShown[0].id)
      : await this.assistant.searchSuppliers(query, buyerCompanyId);

    if (matches.length === 0) {
      return {
        reply: `No encontré una empresa que se llame "${query}" con vendedores en ATAR. ¿Me decís el nombre de otra forma?`,
      };
    }
    const exact = matches.filter(
      (m) => normalizeText(m.name) === normalizeText(query),
    );
    const chosen =
      matches.length === 1 ? matches[0] : exact.length === 1 ? exact[0] : null;
    if (!chosen) {
      return {
        reply: `Encontré ${matches.length} empresas parecidas a "${query}". ¿Con cuál querés hablar?`,
        supplierMatches: matches.map((m) => ({
          id: m.id,
          name: m.name,
          city: m.city,
          sellers: m.sellers,
        })),
      };
    }

    const message = lines.length
      ? quoteRequestMessage(lines, location?.label ?? null)
      : 'Hola, quería hacerles una consulta.';
    return {
      reply: `Te preparé el mensaje para ${chosen.name}. Revisalo y tocá Enviar.`,
      contact: {
        supplierId: chosen.id,
        supplierName: chosen.name,
        sellers: chosen.sellers,
        message,
      },
    };
  }

  private async companyLocation(
    companyId: string,
  ): Promise<ResolvedLocation | null> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { localityId: true, city: true, province: true },
    });
    if (!company?.localityId || !company.city) return null;
    return {
      localityId: company.localityId,
      label: localityLabel({
        name: company.city,
        province: company.province ?? company.city,
      }),
    };
  }

  private point(location: ResolvedLocation | null): Point | null {
    const locality = location
      ? this.locations.findById(location.localityId)
      : null;
    return locality
      ? { latitude: locality.latitude, longitude: locality.longitude }
      : null;
  }
}

export type ReceivedQuote = {
  id: string;
  supplierName: string;
  status: QuoteStatus;
  /** Precio final para el comprador (ya incluye las comisiones). */
  amount: number | null;
  currency: string;
  leadTimeDays: number | null;
  validUntil: string | null;
  quotedLines: number;
  totalLines: number;
};

export type ReceivedQuotes = {
  requestId: string;
  title: string;
  requestStatus: RequestStatus;
  createdAt: string;
  /** Proveedores a los que se lo pidio (0 si fue una solicitud abierta). */
  invited: number;
  quotes: ReceivedQuote[];
  /** Todavia se puede aceptar una. */
  awardable: boolean;
  /** La que pidio aceptar ("acepta la de X"): queda marcada. */
  choiceId: string | null;
};

/** Accion sobre una solicitud que el comprador confirma con un boton. */
export type RequestAction = {
  kind: 'cancel_request' | 'confirm_receipt';
  requestId: string;
  title: string;
  /** Proveedor adjudicado (confirm_receipt). */
  supplierName: string | null;
  /** Cotizaciones que quedan rechazadas si cancela. */
  openQuotes: number;
};

const CANCELLABLE: RequestStatus[] = [
  RequestStatus.DRAFT,
  RequestStatus.PUBLISHED,
  RequestStatus.REVIEWING,
];

const FULFILLMENT_LABEL: Record<OrderFulfillmentStatus, string> = {
  ISSUED: 'esperando que confirme la orden',
  CONFIRMED: 'con la orden confirmada',
  IN_PRODUCTION: 'en producción',
  DISPATCHED: 'despachado, en camino',
  DELIVERED: 'entregado',
};

function money(value: number, currency: string) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency: currency || 'ARS',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value);
}

function toAiLine(line: OrderLine): AdvisorLine {
  return {
    product: line.product,
    family: line.family,
    quantity: line.quantity,
    unit: line.unit,
    specs: Object.entries(line.specs).map(([field, value]) => ({
      field,
      value,
    })),
    notes: line.notes,
  };
}

/** El renglon con su ficha (para mostrarla y editarla) y los datos que faltan. */
export function lineView(
  line: OrderLine,
  catalog: CatalogCategoryForPrompt[],
): OrderLineView {
  const sheet = findSheet(line.family, catalog);
  return {
    ...line,
    missing: missingFields(line, sheet),
    fields: sheet ? sheetFieldsForView(sheet) : [],
  };
}

function sheetFieldsForView(sheet: ProductSheet): SheetField[] {
  return sheet.fields.map((field) => ({
    ...field,
    required: field.required && sheet.strict,
  }));
}

/** Ajusta lo que devolvio Claude: familia, rubro y campos con el nombre de la ficha. */
export function normalizeLines(
  lines: AdvisorLine[],
  catalog: CatalogCategoryForPrompt[],
): OrderLine[] {
  return lines
    .slice(0, MAX_LINES)
    .map((line) => normalizeLine(line, catalog))
    .filter((line): line is OrderLine => line !== null);
}

export function normalizeLine(
  line: AdvisorLine,
  catalog: CatalogCategoryForPrompt[],
): OrderLine | null {
  const product = line.product.trim().slice(0, 160);
  if (!product) return null;
  const sheet = findSheet(line.family, catalog);
  const specs: Record<string, string> = {};
  for (const spec of line.specs.slice(0, 30)) {
    const value = spec.value.trim();
    const name = spec.field.trim();
    if (!value || !name) continue;
    const field = sheet?.fields.find(
      (f) => normalizeText(f.label) === normalizeText(name),
    );
    const option = field?.options?.find(
      (o) => normalizeText(o) === normalizeText(value),
    );
    specs[(field?.label ?? name).slice(0, 80)] = (option ?? value).slice(
      0,
      300,
    );
  }
  const quantity =
    line.quantity !== null &&
    Number.isFinite(line.quantity) &&
    line.quantity > 0
      ? Math.round(line.quantity * 100) / 100
      : null;
  const unit = line.unit.trim().slice(0, 40);
  return {
    product,
    family: sheet?.label ?? '',
    category: sheet?.category ?? '',
    quantity,
    // Las fichas propias exigen la unidad (metros o kilos); las demas, "unidades" por defecto.
    unit: unit || (sheet?.strict ? '' : 'unidades'),
    specs,
    notes: line.notes.trim().slice(0, 1000),
  };
}
