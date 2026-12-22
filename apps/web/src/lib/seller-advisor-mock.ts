import type {
  ConversationRecord,
  QuoteRecord,
  ReferencePriceRecord,
  RepresentationRequestRecord,
  RequestRecord,
  TeamMemberRecord,
  SellerAdvisorCommissionItem,
  SellerAdvisorTurnRecord,
  SellerCommissionsResponse,
  SellerConversationItemRecord,
  SellerDailySummaryRecord,
  SellerInterpretContext,
  SellerInterpretRecord,
  SellerOrderUpdateRecord,
  SellerQuoteDraftRecord,
  SellerQuoteItemRecord,
  SellerRequestItemRecord,
  SellerTaskRecord,
} from './atar-api';

/**
 * Respuestas de la ATARIA de ventas mientras el servidor no tenga
 * /assistant/seller/turn y /assistant/seller/summary (ver
 * docs/ataria-ventas.md).
 *
 * No es IA: reconoce unas pocas intenciones por palabras clave y arma la
 * respuesta con los datos reales del vendedor. Sirve para mostrar y probar la
 * experiencia; el servidor la reemplaza con Claude devolviendo el mismo
 * contrato (SellerAdvisorTurnRecord).
 */

export type SellerData = {
  openRequests: RequestRecord[];
  myQuotes: QuoteRecord[];
  conversations: ConversationRecord[];
  /** Comisiones de vendedores (null si no se pudieron leer). */
  commissions?: SellerCommissionsResponse | null;
  /** Solicitudes que cotizó desde ATARIA en esta sesión (todavía no recargadas). */
  sentRequestIds?: string[];
  /** Dueño o gerente: asigna, paga comisiones, da de alta vendedores. */
  isManager?: boolean;
  /** Equipo de la empresa (solo el gerente lo ve). */
  team?: TeamMemberRecord[] | null;
  /** Precios de referencia del catálogo. */
  prices?: ReferencePriceRecord[] | null;
  /** Vendedores que pidieron representar a la empresa (pendientes). */
  representation?: RepresentationRequestRecord[] | null;
};

const BASE = '/dashboard/proveedor';

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function quoted(data: SellerData, requestId: string) {
  return data.myQuotes.some((quote) => quote.requestId === requestId) || (data.sentRequestIds ?? []).includes(requestId);
}

function requestItem(data: SellerData, request: RequestRecord): SellerRequestItemRecord {
  const item = request.items?.[0];
  const quantity = item?.quantity ?? request.quantityRequested ?? null;
  return {
    id: request.id,
    title: request.title,
    buyerCompanyName: request.buyerCompany?.name ?? 'Cliente',
    city: request.deliveryCity ?? request.buyerCompany?.city ?? null,
    quantity: quantity ? `${quantity.toLocaleString('es-AR')} ${item?.unit ?? 'u'}` : null,
    createdAt: request.createdAt,
    quoted: quoted(data, request.id),
  };
}

function quoteItem(quote: QuoteRecord): SellerQuoteItemRecord {
  return {
    id: quote.id,
    requestId: quote.requestId,
    title: quote.request?.title ?? 'Cotización',
    buyerCompanyName: quote.request?.buyerCompany?.name ?? 'Cliente',
    status: quote.status,
    totalLabel:
      quote.amount !== null
        ? new Intl.NumberFormat('es-AR', { style: 'currency', currency: quote.currency || 'ARS', maximumFractionDigits: 0 }).format(quote.amount)
        : null,
    validUntil: quote.validUntil,
  };
}

/** Borrador de respuesta: corto, cordial y sin prometer nada que no se sabe. */
function suggestReply(conversation: ConversationRecord) {
  const name = conversation.buyerCompanyName;
  if (conversation.request) {
    return `Hola, ¿cómo están? Gracias por la consulta de «${conversation.request.title}». La estoy revisando y hoy les paso precio y plazo de entrega.`;
  }
  return `Hola, ¿cómo están en ${name}? Gracias por escribirnos. ¿Me pasan cantidades y medidas así les preparo la cotización?`;
}

function conversationItem(conversation: ConversationRecord): SellerConversationItemRecord {
  return {
    id: conversation.id,
    buyerCompanyName: conversation.buyerCompanyName,
    contextTitle: conversation.contextTitle,
    lastMessage: conversation.lastMessage?.body ?? null,
    unreadCount: conversation.unreadCount,
    suggestedReply: conversation.unreadCount > 0 ? suggestReply(conversation) : null,
  };
}

function newRequests(data: SellerData) {
  return data.openRequests.filter((request) => !quoted(data, request.id));
}

function unread(data: SellerData) {
  return data.conversations.filter((conversation) => conversation.unreadCount > 0);
}

function quotesToFollow(data: SellerData) {
  return data.myQuotes.filter((quote) => quote.status === 'SUBMITTED');
}

function ordersToUpdate(data: SellerData) {
  return data.myQuotes.filter(
    (quote) => quote.status === 'AWARDED' && quote.request?.order && ['CONFIRMED', 'IN_PRODUCTION'].includes(quote.request.order.fulfillmentStatus),
  );
}

export function buildSellerSummary(data: SellerData): SellerDailySummaryRecord {
  const tasks: SellerTaskRecord[] = [
    ...unread(data)
      .slice(0, 2)
      .map((conversation) => ({
        id: `msg-${conversation.id}`,
        kind: 'reply_message' as const,
        title: `Responder a ${conversation.buyerCompanyName}`,
        detail: conversation.lastMessage?.body ?? conversation.contextTitle,
        href: `${BASE}/mensajes`,
      })),
    ...newRequests(data)
      .slice(0, 2)
      .map((request) => ({
        id: `req-${request.id}`,
        kind: 'answer_request' as const,
        title: `Cotizar «${request.title}»`,
        detail: request.buyerCompany?.name ?? undefined,
        href: `${BASE}/solicitudes/${request.id}`,
      })),
    ...ordersToUpdate(data)
      .slice(0, 1)
      .map((quote) => ({
        id: `ord-${quote.id}`,
        kind: 'update_order' as const,
        title: `Actualizar el pedido de ${quote.request?.buyerCompany?.name ?? 'un cliente'}`,
        detail: quote.request?.title,
        href: `${BASE}/pedidos`,
      })),
  ];
  return {
    newRequests: newRequests(data).length,
    unreadMessages: unread(data).reduce((total, conversation) => total + conversation.unreadCount, 0),
    quotesToFollow: quotesToFollow(data).length,
    ordersToUpdate: ordersToUpdate(data).length,
    tasks,
  };
}

/** Lo que ATARIA dice al presentar el resumen (también se lee en voz alta). */
export function summarySpeech(firstName: string, summary: SellerDailySummaryRecord) {
  const parts = [
    summary.newRequests ? plural(summary.newRequests, 'solicitud nueva', 'solicitudes nuevas') : null,
    summary.unreadMessages ? plural(summary.unreadMessages, 'mensaje sin leer', 'mensajes sin leer') : null,
    summary.quotesToFollow ? plural(summary.quotesToFollow, 'cotización para seguir', 'cotizaciones para seguir') : null,
    summary.ordersToUpdate ? plural(summary.ordersToUpdate, 'pedido para actualizar', 'pedidos para actualizar') : null,
  ].filter(Boolean);
  const hello = firstName ? `Buen día, ${firstName}.` : 'Buen día.';
  if (!parts.length) {
    return `${hello} Está todo al día: no tenés solicitudes nuevas ni mensajes pendientes.`;
  }
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
  return `${hello} Hoy tenés ${list}. ¿Por dónde arrancamos?`;
}

const HELP_SUGGESTIONS = ['¿Qué solicitudes nuevas tengo?', 'Mensajes sin leer', 'Cotizaciones para seguir', 'Mis clientes'];

/** { ARS: 1500, USD: 20 } → "$ 1.500 y US$ 20"; vacío → "$ 0". */
export function totalsLabel(totals: Record<string, number> | undefined) {
  const entries = Object.entries(totals ?? {}).filter(([, value]) => value > 0);
  if (!entries.length) return '$ 0';
  return entries
    .map(([currency, value]) =>
      new Intl.NumberFormat('es-AR', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value),
    )
    .join(' y ');
}

function hasAmount(totals: Record<string, number> | undefined) {
  return Object.values(totals ?? {}).some((value) => value > 0);
}

/** Suma de totales por moneda. */
function addTotals(target: Record<string, number>, source: Record<string, number>) {
  for (const [currency, value] of Object.entries(source)) target[currency] = (target[currency] ?? 0) + value;
  return target;
}

/** El vendedor nombrado en la pregunta ("¿cuánto le debo a Juan?"), si hay uno. */
function findSeller(q: string, sellers: SellerCommissionsResponse['bySeller']) {
  const words = new Set(q.split(/[^a-z0-9]+/).filter((word) => word.length > 2));
  return sellers.find((seller) =>
    normalize(seller.name ?? '')
      .split(/\s+/)
      .some((part) => part.length > 2 && words.has(part)),
  );
}

/** "¿Cuánto le debo a X?", "¿cuánto generó en comisiones?", "mis comisiones". */
function commissionsTurn(q: string, data: SellerData): SellerAdvisorTurnRecord {
  const commissions = data.commissions;
  if (!commissions) {
    return {
      intent: 'commissions',
      reply: 'No pude leer las comisiones en este momento. Probá de nuevo en un ratito o miralas en la sección Comisiones.',
      cards: [],
      suggestions: HELP_SUGGESTIONS,
    };
  }
  const toItem = (seller: SellerCommissionsResponse['bySeller'][number]): SellerAdvisorCommissionItem => ({
    sellerName: seller.name ?? 'Vendedor',
    pendingLabel: totalsLabel(seller.pending),
    paidLabel: totalsLabel(seller.paid),
    count: seller.count,
  });

  // Vendedor: sus propias comisiones.
  if (!commissions.canManage) {
    const { pending, paid } = commissions.totals;
    const generated = addTotals(addTotals({}, pending), paid);
    return {
      intent: 'commissions',
      reply: hasAmount(generated)
        ? `Generaste ${totalsLabel(generated)} en comisiones: ${totalsLabel(pending)} pendientes de cobro y ${totalsLabel(paid)} ya cobradas.`
        : 'Todavía no generaste comisiones. Se generan cuando un cliente acepta una cotización tuya.',
      cards: commissions.bySeller.length ? [{ kind: 'commissions', items: commissions.bySeller.map(toItem) }] : [],
      suggestions: ['Cotizaciones para seguir', '¿Qué solicitudes nuevas tengo?'],
    };
  }

  // Dueño: lo que le debe a un vendedor en particular o a todo el equipo.
  const seller = findSeller(q, commissions.bySeller);
  if (seller) {
    const generated = addTotals(addTotals({}, seller.pending), seller.paid);
    const name = seller.name ?? 'Ese vendedor';
    return {
      intent: 'commissions',
      reply: hasAmount(seller.pending)
        ? `Le debés ${totalsLabel(seller.pending)} a ${name} en comisiones pendientes. En total generó ${totalsLabel(generated)} en ${plural(seller.count, 'operación', 'operaciones')}, de los que ya le pagaste ${totalsLabel(seller.paid)}.`
        : `No le debés nada a ${name}. En total generó ${totalsLabel(generated)} en comisiones, todas pagadas.`,
      cards: [{ kind: 'commissions', items: [toItem(seller)] }],
      suggestions: ['¿Cuánto debo de comisiones en total?', 'Cotizaciones para seguir'],
    };
  }
  const { pending, paid } = commissions.totals;
  if (!commissions.bySeller.length) {
    return {
      intent: 'commissions',
      reply: 'Tus vendedores todavía no generaron comisiones. Se generan cuando un cliente acepta una cotización de un vendedor.',
      cards: [],
      suggestions: HELP_SUGGESTIONS,
    };
  }
  return {
    intent: 'commissions',
    reply: hasAmount(pending)
      ? `Les debés ${totalsLabel(pending)} en comisiones a tus vendedores y ya pagaste ${totalsLabel(paid)}. Te dejo el detalle por vendedor.`
      : `No tenés comisiones pendientes de pago. Ya les pagaste ${totalsLabel(paid)} a tus vendedores.`,
    cards: [{ kind: 'commissions', items: commissions.bySeller.map(toItem) }],
    suggestions: commissions.bySeller.slice(0, 2).map((item) => `¿Cuánto le debo a ${(item.name ?? 'mi vendedor').split(' ')[0]}?`),
  };
}

/** Un turno de la conversación, respondido con los datos del vendedor. */
export function mockSellerTurn(text: string, data: SellerData, firstName: string): SellerAdvisorTurnRecord {
  const q = normalize(text);
  const has = (...words: string[]) => words.some((word) => q.includes(word));

  // Antes que "pendiente" del resumen: "comisiones pendientes" es de plata.
  if (has('comision', 'le debo', 'les debo', 'cuanto debo', 'cuanto gano', 'cuanto genero', 'cuanto cobro')) {
    return commissionsTurn(q, data);
  }

  if (has('resumen', 'como arranco', 'que tengo hoy', 'pendiente', 'tareas')) {
    const summary = buildSellerSummary(data);
    return { intent: 'summary', reply: summarySpeech(firstName, summary), cards: [{ kind: 'summary', summary }], suggestions: HELP_SUGGESTIONS.slice(0, 3) };
  }

  if (has('respond', 'contesta', 'contestale')) {
    const target = unread(data).find((conversation) => q.includes(normalize(conversation.buyerCompanyName).split(' ')[0])) ?? unread(data)[0];
    if (!target) {
      return { intent: 'reply_message', reply: 'No tenés mensajes sin responder. ¡Bien ahí!', cards: [], suggestions: HELP_SUGGESTIONS };
    }
    return {
      intent: 'reply_message',
      reply: `Te preparé una respuesta para ${target.buyerCompanyName}. Revisala y mandala desde el chat.`,
      cards: [{ kind: 'conversations', items: [conversationItem(target)] }],
      suggestions: ['Mostrame los otros mensajes', '¿Qué solicitudes nuevas tengo?'],
    };
  }

  if (has('mensaje', 'chat', 'sin leer', 'escribio', 'escribieron')) {
    const items = (unread(data).length ? unread(data) : data.conversations).slice(0, 5).map(conversationItem);
    const count = unread(data).length;
    return {
      intent: 'list_messages',
      reply: count
        ? `Tenés ${plural(count, 'chat', 'chats')} con mensajes sin leer. Te dejo una respuesta sugerida en cada uno.`
        : items.length
          ? 'No tenés mensajes sin leer. Estas son tus últimas conversaciones.'
          : 'Todavía no tenés conversaciones con clientes.',
      cards: items.length ? [{ kind: 'conversations', items }] : [],
      suggestions: count ? [`Respondele a ${items[0].buyerCompanyName}`, '¿Qué solicitudes nuevas tengo?'] : HELP_SUGGESTIONS,
    };
  }

  const drafting = has('arma', 'hace', 'prepara', 'nueva cotizacion', 'cotiza la', 'cotizale');
  const asksRequests = has('solicitud', 'sin cotizar', 'para cotizar', 'pedidos nuevos');
  if (has('cotiza', 'presupuest', 'precio') && (drafting || !asksRequests)) {
    // "Armá una cotización para…": borrador con lo que pidió el cliente.
    if (drafting) {
      const target =
        newRequests(data).find((request) => normalize(`${request.title} ${request.buyerCompany?.name ?? ''}`).split(' ').some((word) => word.length > 3 && q.includes(word))) ??
        newRequests(data)[0];
      if (!target) {
        return { intent: 'draft_quote', reply: 'No tenés solicitudes sin cotizar en este momento.', cards: [], suggestions: HELP_SUGGESTIONS };
      }
      return {
        intent: 'draft_quote',
        reply: `Armé un borrador de cotización para «${target.title}». Completá el precio y el plazo, y mandala.`,
        cards: [
          {
            kind: 'quote_draft',
            draft: {
              requestId: target.id,
              title: target.title,
              buyerCompanyName: target.buyerCompany?.name ?? 'Cliente',
              lines: draftLines(target),
              leadTimeDays: null,
              notes: null,
            },
          },
        ],
        suggestions: ['¿Qué otras solicitudes tengo?', 'Cotizaciones para seguir'],
      };
    }
    const items = quotesToFollow(data).slice(0, 5).map(quoteItem);
    return {
      intent: 'list_quotes',
      reply: items.length
        ? `Tenés ${plural(items.length, 'cotización enviada', 'cotizaciones enviadas')} esperando respuesta del cliente.`
        : 'No tenés cotizaciones esperando respuesta.',
      cards: items.length ? [{ kind: 'quotes', items }] : [],
      suggestions: ['Armá una cotización', '¿Qué solicitudes nuevas tengo?'],
    };
  }

  if (has('cliente')) {
    const clients = new Map<string, { id: string; name: string; city?: string | null; openRequests: number; lastContactAt?: string | null }>();
    for (const request of data.openRequests) {
      const id = request.buyerCompanyId;
      const current = clients.get(id) ?? { id, name: request.buyerCompany?.name ?? 'Cliente', city: request.buyerCompany?.city ?? null, openRequests: 0, lastContactAt: null };
      current.openRequests += 1;
      clients.set(id, current);
    }
    for (const conversation of data.conversations) {
      const id = conversation.buyerCompanyId;
      const current = clients.get(id) ?? { id, name: conversation.buyerCompanyName, city: conversation.buyerCompanyCity ?? null, openRequests: 0, lastContactAt: null };
      current.lastContactAt = conversation.lastMessageAt ?? current.lastContactAt;
      clients.set(id, current);
    }
    const items = [...clients.values()].slice(0, 6);
    return {
      intent: 'list_clients',
      reply: items.length ? `Estos son los clientes con los que estás trabajando (${items.length}).` : 'Todavía no tenés clientes con actividad.',
      cards: items.length ? [{ kind: 'clients', items }] : [],
      suggestions: ['Mensajes sin leer', '¿Qué solicitudes nuevas tengo?'],
    };
  }

  if (has('solicitud', 'pedido', 'oportunidad', 'nueva', 'nuevas', 'busca', 'tela', 'bolsa', 'big bag', 'bolson', 'saco', 'hilo')) {
    const pool = newRequests(data).length ? newRequests(data) : data.openRequests;
    // Filtra por producto si lo nombró ("solicitudes de telas").
    const words = q.split(/\s+/).filter((word) => word.length > 3 && !['solicitudes', 'solicitud', 'nuevas', 'tengo', 'mostrame', 'pedidos'].includes(word));
    const filtered = words.length
      ? pool.filter((request) => words.some((word) => normalize(`${request.title} ${request.category} ${request.productName ?? ''}`).includes(word.replace(/s$/, ''))))
      : pool;
    const list = (filtered.length ? filtered : pool).slice(0, 5).map((request) => requestItem(data, request));
    const pending = list.filter((item) => !item.quoted);
    let reply: string;
    if (!list.length) {
      reply = 'No hay solicitudes abiertas para tu empresa por ahora.';
    } else if (!pending.length) {
      reply = `No tenés solicitudes nuevas sin cotizar. ${list.length === 1 ? 'Esta es la que ya cotizaste' : 'Estas son las que ya cotizaste'} y siguen abiertas.`;
    } else {
      reply = `${words.length && filtered.length && filtered.length !== pool.length ? 'Encontré' : 'Tenés'} ${plural(pending.length, 'solicitud', 'solicitudes')} para cotizar. ¿Querés que te arme la cotización de alguna?`;
    }
    return {
      intent: 'list_requests',
      reply,
      cards: list.length ? [{ kind: 'requests', items: list }] : [],
      suggestions: pending.length ? [`Armá una cotización para ${pending[0].title}`, 'Mensajes sin leer'] : ['Cotizaciones para seguir', 'Mensajes sin leer'],
    };
  }

  return {
    intent: 'help',
    reply: 'Puedo mostrarte las solicitudes nuevas, los mensajes sin leer, tus cotizaciones, clientes y comisiones, o armarte el borrador de una cotización. ¿Qué necesitás?',
    cards: [],
    suggestions: HELP_SUGGESTIONS,
  };
}

function draftLines(request: RequestRecord): SellerQuoteDraftRecord['lines'] {
  if (request.items?.length) {
    return request.items.map((item) => ({
      product: item.productName,
      quantity: item.quantity ? `${item.quantity.toLocaleString('es-AR')} ${item.unit ?? 'u'}` : 'A definir',
      unitPrice: null,
      currency: 'ARS',
      requestItemId: item.id,
    }));
  }
  const quantity = request.quantityRequested;
  return [{ product: request.productName ?? request.title, quantity: quantity ? quantity.toLocaleString('es-AR') : 'A definir', unitPrice: null, currency: 'ARS' }];
}

/** Las refs cortas que ve Claude (S1, C1, M1) y a qué id corresponde cada una. */
export type SellerRefs = {
  requests: Record<string, string>;
  quotes: Record<string, string>;
  conversations: Record<string, string>;
  clients: Record<string, string>;
  prices: Record<string, string>;
};

/** Clientes con los que trabaja (de solicitudes, cotizaciones y chats), sin repetir. */
function clientsOf(data: SellerData) {
  const clients = new Map<string, string>();
  for (const request of data.openRequests) clients.set(request.buyerCompanyId, request.buyerCompany?.name ?? 'Cliente');
  for (const quote of data.myQuotes) if (quote.request) clients.set(quote.request.buyerCompanyId, quote.request.buyerCompany?.name ?? 'Cliente');
  for (const conversation of data.conversations) if (conversation.buyerCompanyId) clients.set(conversation.buyerCompanyId, conversation.buyerCompanyName);
  return [...clients.entries()].map(([id, name]) => ({ id, name }));
}

/** Primero las que falta cotizar (el mismo orden que la lista que ve el vendedor). */
function requestsInOrder(data: SellerData) {
  const pending = newRequests(data);
  return [...pending, ...data.openRequests.filter((request) => !pending.includes(request))];
}

/** Los datos del vendedor para ATARIA: cortos, con refs en vez de ids. */
export function buildSellerContext(data: SellerData): { context: SellerInterpretContext; refs: SellerRefs } {
  const refs: SellerRefs = { requests: {}, quotes: {}, conversations: {}, clients: {}, prices: {} };
  const requests = requestsInOrder(data)
    .slice(0, 40)
    .map((request, index) => {
      const ref = `S${index + 1}`;
      refs.requests[ref] = request.id;
      return {
        ref,
        title: request.title.slice(0, 200),
        buyer: (request.buyerCompany?.name ?? 'Cliente').slice(0, 200),
        city: (request.deliveryCity ?? request.buyerCompany?.city ?? null)?.slice(0, 120) ?? null,
        quoted: quoted(data, request.id),
        lines: draftLines(request)
          .slice(0, 30)
          .map((line, n) => ({ n: n + 1, product: line.product.slice(0, 200), quantity: line.quantity.slice(0, 60) })),
      };
    });
  const quotes = data.myQuotes.slice(0, 40).map((quote, index) => {
    const ref = `C${index + 1}`;
    refs.quotes[ref] = quote.id;
    return {
      ref,
      title: (quote.request?.title ?? 'Cotización').slice(0, 200),
      buyer: (quote.request?.buyerCompany?.name ?? 'Cliente').slice(0, 200),
      status: quote.status.slice(0, 20),
      currency: quote.currency || null,
      validUntil: quote.validUntil ? quote.validUntil.slice(0, 10) : null,
      order: quote.request?.order?.fulfillmentStatus ?? null,
      lines: quoteDraftLines(quote)
        .slice(0, 30)
        .map((line, n) => ({ n: n + 1, product: line.product.slice(0, 200), price: line.unitPrice ?? null })),
    };
  });
  const conversations = data.conversations.slice(0, 30).map((conversation, index) => {
    const ref = `M${index + 1}`;
    refs.conversations[ref] = conversation.id;
    return {
      ref,
      buyer: conversation.buyerCompanyName.slice(0, 200),
      context: conversation.contextTitle.slice(0, 200),
      unread: conversation.unreadCount,
      lastMessage: conversation.lastMessage?.body?.slice(0, 300) ?? null,
    };
  });
  const sellers = [...new Set([...(data.team ?? []).map((member) => member.name), ...(data.commissions?.bySeller ?? []).map((seller) => seller.name ?? '')])]
    .map((name) => name.slice(0, 120))
    .filter(Boolean)
    .slice(0, 30);
  const clients = clientsOf(data)
    .slice(0, 60)
    .map((client, index) => {
      const ref = `K${index + 1}`;
      refs.clients[ref] = client.id;
      return { ref, name: client.name.slice(0, 200) };
    });
  const prices = (data.prices ?? []).slice(0, 100).map((price, index) => {
    const ref = `P${index + 1}`;
    refs.prices[ref] = price.id;
    return { ref, product: price.productName.slice(0, 200), price: price.unitPrice, currency: price.currency, unit: price.unit.slice(0, 40) };
  });
  const representation = (data.representation ?? []).map((item) => `${item.seller.firstName} ${item.seller.lastName}`.slice(0, 120)).slice(0, 30);
  return { context: { requests, quotes, conversations, sellers, clients, prices, representation, manager: Boolean(data.isManager) }, refs };
}

function money(value: number, currency: string) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
}

/** Renglones de una cotización enviada, con el precio que cargó el vendedor (neto). */
function quoteDraftLines(quote: QuoteRecord): SellerQuoteDraftRecord['lines'] {
  const byItem = new Map((quote.items ?? []).map((item) => [item.requestItemId, item]));
  const requestItems = quote.request?.items?.length ? quote.request.items : (quote.items ?? []).map((item) => item.requestItem).filter((item) => item !== undefined);
  return requestItems.map((item) => {
    const quoted = byItem.get(item.id);
    const price = quoted?.netUnitPrice ?? null;
    return {
      product: item.productName,
      quantity: item.quantity ? `${item.quantity.toLocaleString('es-AR')} ${item.unit ?? 'u'}` : 'A definir',
      unitPrice: quoted?.availability === 'UNAVAILABLE' ? null : price,
      currency: quote.currency || 'ARS',
      requestItemId: item.id,
      unavailable: quoted?.availability === 'UNAVAILABLE',
      alternative: quoted?.availability === 'ALTERNATIVE',
      note: quoted?.note ?? null,
    };
  });
}

/** La cotización como está hoy, lista para modificar y volver a mandar. */
function draftFromQuote(quote: QuoteRecord): SellerQuoteDraftRecord {
  return {
    requestId: quote.requestId,
    title: quote.request?.title ?? 'Cotización',
    buyerCompanyName: quote.request?.buyerCompany?.name ?? 'Cliente',
    lines: quoteDraftLines(quote),
    leadTimeDays: quote.leadTimeDays,
    notes: quote.technicalComment,
    paymentTerms: quote.paymentTerms,
    validUntil: quote.validUntil ? quote.validUntil.slice(0, 10) : null,
    minimumOrder: quote.minimumOrder,
    alreadyQuoted: true,
  };
}

function dateLabel(value: string) {
  const [year, month, day] = value.slice(0, 10).split('-');
  return day && month && year ? `${day}/${month}/${year}` : value;
}

/** Aplica lo que dictó el vendedor sobre un borrador y devuelve qué cambió. */
function applyDictated(draft: SellerQuoteDraftRecord, said: SellerInterpretRecord['draft']) {
  const changes: string[] = [];
  const currency = said.currency ?? draft.lines[0]?.currency ?? 'ARS';
  const lines = draft.lines.map((line, index) => {
    const price = said.prices.find((item) => item.line === index + 1);
    const next = { ...line, currency };
    if (price?.unavailable) {
      if (!line.unavailable) changes.push(`${line.product}: no lo tenemos`);
      return { ...next, unitPrice: null, unavailable: true, alternative: false };
    }
    if (price?.unit_price != null) {
      if (price.unit_price !== line.unitPrice) changes.push(`${line.product} a ${money(price.unit_price, currency)}`);
      return { ...next, unitPrice: price.unit_price, unavailable: false };
    }
    return next;
  });
  if (draft.lines[0] && currency !== draft.lines[0].currency) changes.push(`moneda: ${currency}`);
  const leadTimeDays = said.lead_time_days ?? draft.leadTimeDays ?? null;
  if (said.lead_time_days != null && said.lead_time_days !== draft.leadTimeDays) changes.push(`entrega en ${said.lead_time_days} días`);
  const paymentTerms = said.payment_terms?.trim() || draft.paymentTerms || null;
  if (said.payment_terms?.trim() && said.payment_terms.trim() !== draft.paymentTerms) changes.push(`pago: ${said.payment_terms.trim()}`);
  const validDate = said.valid_until && /^\d{4}-\d{2}-\d{2}$/.test(said.valid_until) ? said.valid_until : null;
  const validUntil = validDate ?? draft.validUntil ?? null;
  if (validDate && validDate !== draft.validUntil) changes.push(`vale hasta el ${dateLabel(validDate)}`);
  const minimumOrder = said.minimum_order ?? draft.minimumOrder ?? null;
  if (said.minimum_order != null && said.minimum_order !== draft.minimumOrder) changes.push(`pedido mínimo: ${said.minimum_order.toLocaleString('es-AR')}`);
  const notes = said.notes.trim() || draft.notes || null;
  if (said.notes.trim() && said.notes.trim() !== draft.notes) changes.push(`comentario: ${said.notes.trim()}`);
  return { draft: { ...draft, lines, leadTimeDays, paymentTerms, validUntil, minimumOrder, notes }, changes };
}

const QUOTE_OPEN = ['PUBLISHED', 'REVIEWING'];

/** "Bajale el precio a la de Escobar", "cambiale el plazo a 15 días": la cotización enviada, modificada. */
function updateTurn(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs): SellerAdvisorTurnRecord {
  const id = ai.quote_ref ? refs.quotes[ai.quote_ref] : undefined;
  const open = data.myQuotes.filter((quote) => quote.status === 'SUBMITTED');
  const quote = data.myQuotes.find((item) => item.id === id) ?? (open.length === 1 ? open[0] : undefined);
  if (!quote) {
    const items = open.slice(0, 8).map(quoteItem);
    return {
      intent: 'update_quote',
      reply: items.length ? '¿Qué cotización querés cambiar? Decime el cliente o el producto, y qué le cambio.' : 'No tenés cotizaciones enviadas esperando respuesta para modificar.',
      cards: items.length ? [{ kind: 'quotes', items }] : [],
      suggestions: HELP_SUGGESTIONS,
    };
  }
  const buyer = quote.request?.buyerCompany?.name ?? 'el cliente';
  if (quote.status !== 'SUBMITTED' || !QUOTE_OPEN.includes(quote.request?.status ?? '')) {
    const why =
      quote.status === 'AWARDED'
        ? `${buyer} ya la aceptó, así que no se puede modificar. Si hay que cambiar algo, hablalo con el cliente por el chat.`
        : quote.status === 'REJECTED'
          ? `Esa cotización ya quedó rechazada (el cliente eligió otra o canceló la solicitud), no se puede modificar.`
          : `La solicitud de ${buyer} ya está cerrada, no se puede modificar la cotización.`;
    return { intent: 'update_quote', reply: why, cards: [{ kind: 'quotes', items: [quoteItem(quote)] }], suggestions: ['Cotizaciones para seguir'] };
  }
  const { draft, changes } = applyDictated(draftFromQuote(quote), ai.draft);
  const reply = changes.length
    ? `Te dejo la cotización para ${buyer} con los cambios: ${changes.join(', ')}. Lo demás queda igual. Revisala y tocá Actualizar cotización.`
    : `Te dejo la cotización para ${buyer} como está. Decime qué le cambio, o cambialo acá y tocá Actualizar cotización.`;
  return { intent: 'update_quote', reply, cards: [{ kind: 'quote_draft', draft: { ...draft, changes } }], suggestions: [] };
}

const FULFILLMENT_STEPS: { action: SellerOrderUpdateRecord['steps'][number]; from: string; to: string; label: string }[] = [
  { action: 'CONFIRM_ORDER', from: 'ISSUED', to: 'CONFIRMED', label: 'confirmado' },
  { action: 'START_PRODUCTION', from: 'CONFIRMED', to: 'IN_PRODUCTION', label: 'en producción' },
  { action: 'MARK_DISPATCHED', from: 'IN_PRODUCTION', to: 'DISPATCHED', label: 'despachado' },
  { action: 'MARK_DELIVERED', from: 'DISPATCHED', to: 'DELIVERED', label: 'entregado' },
];

export function fulfillmentLabel(status: string) {
  if (status === 'ISSUED') return 'con la orden sin confirmar';
  return FULFILLMENT_STEPS.find((step) => step.to === status)?.label ?? status;
}

/** "Marcá despachado el pedido de Escobar": la orden, lista para avanzar con un toque. */
function orderTurn(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs): SellerAdvisorTurnRecord {
  const id = ai.quote_ref ? refs.quotes[ai.quote_ref] : undefined;
  const active = data.myQuotes.filter((quote) => quote.status === 'AWARDED' && quote.request?.order && quote.request.order.fulfillmentStatus !== 'DELIVERED');
  const quote = data.myQuotes.find((item) => item.id === id) ?? (active.length === 1 ? active[0] : undefined);
  if (!quote) {
    const items = active.slice(0, 8).map(quoteItem);
    return {
      intent: 'advance_order',
      reply: items.length ? '¿Qué pedido querés actualizar? Decime el cliente o el producto.' : 'No tenés órdenes de compra en curso para actualizar.',
      cards: items.length ? [{ kind: 'quotes', items }] : [],
      suggestions: HELP_SUGGESTIONS,
    };
  }
  const buyer = quote.request?.buyerCompany?.name ?? 'el cliente';
  const order = quote.request?.order;
  if (quote.status !== 'AWARDED') {
    return { intent: 'advance_order', reply: `Ese pedido todavía no es tuyo: ${buyer} no aceptó la cotización.`, cards: [{ kind: 'quotes', items: [quoteItem(quote)] }], suggestions: ['Cotizaciones para seguir'] };
  }
  if (!order || quote.request?.status !== 'ORDER_ISSUED') {
    return {
      intent: 'advance_order',
      reply: quote.request?.status === 'COMPLETED' ? `Ese pedido ya está cerrado: ${buyer} confirmó la recepción.` : `Todavía falta que ${buyer} emita la orden de compra. Te aviso apenas llegue.`,
      cards: [{ kind: 'quotes', items: [quoteItem(quote)] }],
      suggestions: ['Cotizaciones para seguir'],
    };
  }
  const current = order.fulfillmentStatus;
  const from = FULFILLMENT_STEPS.findIndex((step) => step.from === current);
  const target = ai.order_action ? FULFILLMENT_STEPS.findIndex((step) => step.action === ai.order_action) : from;
  if (from === -1) {
    return { intent: 'advance_order', reply: `El pedido de ${buyer} ya está entregado. Falta que el cliente confirme la recepción.`, cards: [], suggestions: HELP_SUGGESTIONS };
  }
  if (target < from) {
    return { intent: 'advance_order', reply: `El pedido de ${buyer} ya está ${fulfillmentLabel(current)}.`, cards: [], suggestions: HELP_SUGGESTIONS };
  }
  const steps = FULFILLMENT_STEPS.slice(from, target + 1);
  const card: SellerOrderUpdateRecord = {
    requestId: quote.requestId,
    title: quote.request?.title ?? 'Pedido',
    buyerCompanyName: buyer,
    current,
    steps: steps.map((step) => step.action),
  };
  const last = steps[steps.length - 1];
  const skipped = steps.length > 1 ? ` (antes lo paso por ${steps.slice(0, -1).map((step) => step.label).join(' y ')}, porque estaba ${fulfillmentLabel(current)})` : '';
  return {
    intent: 'advance_order',
    reply: `Te dejo el pedido de ${buyer} listo para marcarlo ${last.label}${skipped}. Tocá Confirmar y le aviso al cliente.`,
    cards: [{ kind: 'order_update', order: card }],
    suggestions: [],
  };
}

/** Borrador con lo que dictó el vendedor (precios por renglón, plazo, condiciones). */
function draftTurn(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs): SellerAdvisorTurnRecord {
  const byRef = ai.draft.request_ref ? refs.requests[ai.draft.request_ref] : undefined;
  const pending = newRequests(data);
  const target = data.openRequests.find((request) => request.id === byRef) ?? (pending.length === 1 ? pending[0] : undefined);
  if (!target) {
    const list = pending.slice(0, 8).map((request) => requestItem(data, request));
    return {
      intent: 'draft_quote',
      reply: list.length
        ? '¿Cuál querés cotizar? Decime cuál y los precios, por ejemplo: "la primera a 900 el metro, 10 días".'
        : 'No tenés solicitudes sin cotizar en este momento.',
      cards: list.length ? [{ kind: 'requests', items: list }] : [],
      suggestions: HELP_SUGGESTIONS,
    };
  }
  // Si ya la cotizó, parte de lo que mandó (así no se pierden las condiciones).
  const sent = data.myQuotes.find((quote) => quote.requestId === target.id && quote.status === 'SUBMITTED');
  const base: SellerQuoteDraftRecord = sent
    ? draftFromQuote(sent)
    : {
        requestId: target.id,
        title: target.title,
        buyerCompanyName: target.buyerCompany?.name ?? 'Cliente',
        lines: draftLines(target),
        leadTimeDays: null,
        notes: null,
        alreadyQuoted: quoted(data, target.id),
      };
  const { draft } = applyDictated(base, ai.draft);
  const lines = draft.lines;
  const priced = lines.filter((line) => line.unitPrice);
  const missing = lines.filter((line) => !line.unitPrice && !line.unavailable);
  const buyer = draft.buyerCompanyName;
  let reply: string;
  if (!priced.length && missing.length) {
    reply = `Armé la cotización para ${buyer}. Decime el precio${lines.length > 1 ? ' de cada producto' : ''} y el plazo, o completalos acá, y tocá Enviar.`;
  } else if (missing.length) {
    reply = `Armé la cotización para ${buyer}. Falta el precio de ${missing.map((line) => line.product).join(' y ')}: decímelo o completalo acá y tocá Enviar.`;
  } else {
    const prices = priced.map((line) => `${line.product} a ${money(line.unitPrice!, line.currency)}`).join(', ');
    const lead = draft.leadTimeDays ? `, entrega en ${draft.leadTimeDays} días` : '';
    reply = `Listo, armé la cotización para ${buyer}: ${prices || 'sin productos disponibles'}${lead}. Revisala y tocá Enviar.`;
  }
  if (draft.alreadyQuoted) reply += ' Ya la habías cotizado: si la mandás, se actualiza.';
  return { intent: 'draft_quote', reply, cards: [{ kind: 'quote_draft', draft }], suggestions: [] };
}

const DAY = 24 * 60 * 60 * 1000;

/** Enviadas que vencen en los próximos 7 días (las más próximas primero). */
function expiringQuotes(data: SellerData) {
  const now = Date.now();
  return data.myQuotes
    .filter((quote) => quote.status === 'SUBMITTED' && quote.validUntil)
    .filter((quote) => {
      const until = new Date(quote.validUntil!).getTime();
      return until >= now - DAY && until <= now + 7 * DAY;
    })
    .sort((a, b) => new Date(a.validUntil!).getTime() - new Date(b.validUntil!).getTime());
}

function findQuote(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs) {
  const id = ai.quote_ref ? refs.quotes[ai.quote_ref] : undefined;
  return data.myQuotes.find((quote) => quote.id === id);
}

/** El miembro del equipo que nombró ("Juan", "Ana Gómez"). */
function findMember(name: string | null | undefined, team: TeamMemberRecord[]) {
  const words = normalize(name ?? '').split(/[^a-z0-9]+/).filter((word) => word.length > 2);
  if (!words.length) return undefined;
  return team.find((member) => {
    const parts = normalize(member.name).split(/\s+/);
    return words.every((word) => parts.some((part) => part.startsWith(word)));
  }) ?? team.find((member) => normalize(member.name).split(/\s+/).some((part) => words.includes(part)));
}

const MANAGER_ONLY = 'Eso lo puede hacer solo el dueño o gerente de la empresa.';

/** "Recordale a Escobar que la oferta vence el viernes": mensaje listo para mandar por el chat. */
function followUpTurn(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs): SellerAdvisorTurnRecord {
  const waiting = data.myQuotes.filter((quote) => quote.status === 'SUBMITTED');
  const quote = findQuote(ai, data, refs) ?? (waiting.length === 1 ? waiting[0] : undefined);
  if (!quote) {
    const items = (expiringQuotes(data).length ? expiringQuotes(data) : waiting).slice(0, 8).map(quoteItem);
    return {
      intent: 'follow_up',
      reply: items.length ? '¿A qué cliente le escribo? Decime cuál de estas cotizaciones.' : 'No tenés cotizaciones esperando respuesta para hacerles seguimiento.',
      cards: items.length ? [{ kind: 'quotes', items }] : [],
      suggestions: HELP_SUGGESTIONS,
    };
  }
  const buyer = quote.request?.buyerCompany?.name ?? 'el cliente';
  const title = quote.request?.title ?? 'la cotización';
  const until = quote.validUntil ? ` La oferta vale hasta el ${new Date(quote.validUntil).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', timeZone: 'UTC' })}.` : '';
  const message = ai.reply_text?.trim() || `Hola, ¿cómo están? Les escribo por la cotización de «${title}».${until} ¿Pudieron verla? Quedo atento por cualquier duda o ajuste.`;
  return {
    intent: 'follow_up',
    reply: `Te dejé el mensaje para ${buyer}. Revisalo y tocá Enviar: le llega por el chat de la cotización.`,
    cards: [{ kind: 'follow_up', followUp: { quoteId: quote.id, requestId: quote.requestId, title, buyerCompanyName: buyer, message } }],
    suggestions: ['¿Qué cotizaciones vencen esta semana?'],
  };
}

/** "Pasame el PDF de la cotización de Escobar": el documento para abrir. */
function documentTurn(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs): SellerAdvisorTurnRecord {
  const quote = findQuote(ai, data, refs);
  const requestId = ai.draft.request_ref ? refs.requests[ai.draft.request_ref] : undefined;
  const request = data.openRequests.find((item) => item.id === requestId);
  const kind = ai.doc_kind ?? (quote ? (quote.request?.order ? 'order' : 'quote') : request ? 'request' : null);
  if (kind === 'order' && quote && !quote.request?.order) {
    return { intent: 'get_document', reply: `${quote.request?.buyerCompany?.name ?? 'El cliente'} todavía no emitió la orden de compra.`, cards: [], suggestions: HELP_SUGGESTIONS };
  }
  if ((kind === 'quote' || kind === 'order') && quote) {
    const buyer = quote.request?.buyerCompany?.name ?? 'el cliente';
    return {
      intent: 'get_document',
      reply: `Te dejo ${kind === 'order' ? 'la orden de compra' : 'la cotización'} de ${buyer} para abrir o descargar en PDF.`,
      cards: [{ kind: 'document', document: { kind, id: kind === 'order' ? quote.requestId : quote.id, title: quote.request?.title ?? 'Pedido', label: kind === 'order' ? `Orden de compra${quote.request?.order?.orderNumber ? ` ${quote.request.order.orderNumber}` : ''}` : `Cotización para ${buyer}` } }],
      suggestions: [],
    };
  }
  const target = request ?? (quote?.request as RequestRecord | undefined);
  if (target) {
    return {
      intent: 'get_document',
      reply: `Te dejo la solicitud de ${target.buyerCompany?.name ?? 'el cliente'} en PDF.`,
      cards: [{ kind: 'document', document: { kind: 'request', id: target.id, title: target.title, label: 'Solicitud de pedido' } }],
      suggestions: [],
    };
  }
  return { intent: 'get_document', reply: '¿De qué cliente o pedido querés el PDF?', cards: [], suggestions: HELP_SUGGESTIONS };
}

/** "Anotá que Agro Sur compra fuerte en marzo" (la lectura la responde el servidor). */
function noteTurn(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs): SellerAdvisorTurnRecord {
  const id = ai.client_ref ? refs.clients[ai.client_ref] : undefined;
  const client = clientsOf(data).find((item) => item.id === id);
  if (!client) {
    return { intent: 'client_note', reply: '¿De qué cliente? Decime el nombre de la empresa.', cards: [], suggestions: ['Mis clientes'] };
  }
  if (!ai.note_text?.trim()) {
    return {
      intent: 'client_note',
      reply: ai.answer?.trim() || `No pude leer lo que tenés anotado de ${client.name}. Miralo en Clientes.`,
      cards: [],
      suggestions: [`Anotá algo de ${client.name}`],
    };
  }
  return {
    intent: 'client_note',
    reply: `Te dejo la nota para ${client.name}. Revisala y tocá Guardar.`,
    cards: [{ kind: 'note', note: { buyerCompanyId: client.id, buyerCompanyName: client.name, text: ai.note_text.trim() } }],
    suggestions: [],
  };
}

/** "Ya le pagué a Juan lo de noviembre": sus comisiones pendientes, para marcarlas pagadas. */
function payTurn(ai: SellerInterpretRecord, data: SellerData): SellerAdvisorTurnRecord {
  const commissions = data.commissions;
  if (!commissions?.canManage) return { intent: 'pay_commissions', reply: MANAGER_ONLY, cards: [], suggestions: HELP_SUGGESTIONS };
  const seller = findSeller(normalize(ai.seller_name ?? ''), commissions.bySeller);
  if (!seller) {
    return {
      intent: 'pay_commissions',
      reply: `¿A qué vendedor le pagaste? ${commissions.bySeller.length ? `Tenés a ${commissions.bySeller.map((item) => item.name ?? 'Vendedor').join(', ')}.` : ''}`.trim(),
      cards: [],
      suggestions: HELP_SUGGESTIONS,
    };
  }
  const month = ai.commission_month && /^\d{4}-\d{2}$/.test(ai.commission_month) ? ai.commission_month : null;
  const pending = commissions.items.filter(
    (item) => item.status === 'PENDING' && item.seller.id === seller.sellerUserId && (!month || item.createdAt.slice(0, 7) === month),
  );
  const name = seller.name ?? 'ese vendedor';
  if (!pending.length) {
    return { intent: 'pay_commissions', reply: `No le debés comisiones a ${name}${month ? ' de ese mes' : ''}.`, cards: [], suggestions: HELP_SUGGESTIONS };
  }
  const totals: Record<string, number> = {};
  for (const item of pending) totals[item.currency] = (totals[item.currency] ?? 0) + item.amount;
  const totalLabel = totalsLabel(totals);
  return {
    intent: 'pay_commissions',
    reply: `Te dejo ${plural(pending.length, 'comisión', 'comisiones')} de ${name} por ${totalLabel} para marcar como pagadas. Revisalas y tocá Confirmar.`,
    cards: [
      {
        kind: 'pay_commissions',
        pay: {
          sellerName: name,
          totalLabel,
          items: pending.map((item) => ({ id: item.id, title: item.request.title, buyerCompanyName: item.buyerCompany?.name ?? null, amountLabel: money(item.amount, item.currency), createdAt: item.createdAt })),
        },
      },
    ],
    suggestions: [],
  };
}

/** "Pasale la de Agro Sur a Juan": la asignación lista para confirmar. */
function assignTurn(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs): SellerAdvisorTurnRecord {
  if (!data.isManager) return { intent: 'assign_request', reply: MANAGER_ONLY, cards: [], suggestions: HELP_SUGGESTIONS };
  const id = ai.assign_request_ref ? refs.requests[ai.assign_request_ref] : undefined;
  const request = data.openRequests.find((item) => item.id === id);
  if (!request) return { intent: 'assign_request', reply: '¿Qué solicitud querés asignar? Decime el cliente o el producto.', cards: [], suggestions: ['¿Qué solicitudes tengo sin cotizar?'] };
  const team = (data.team ?? []).filter((member) => member.status === 'ACTIVE');
  const member = findMember(ai.seller_name, team);
  if (!member) {
    return {
      intent: 'assign_request',
      reply: `¿A quién se la asigno? ${team.length ? `En tu equipo están ${team.map((item) => item.name).join(', ')}.` : 'Todavía no tenés vendedores: podés darlos de alta desde acá.'}`,
      cards: [],
      suggestions: [],
    };
  }
  return {
    intent: 'assign_request',
    reply: `Te dejo «${request.title}» lista para asignarle a ${member.name}. Tocá Asignar y le aviso.`,
    cards: [{ kind: 'assign', assign: { requestId: request.id, title: request.title, buyerCompanyName: request.buyerCompany?.name ?? 'Cliente', sellerUserId: member.id, sellerName: member.name } }],
    suggestions: [],
  };
}

/** "Dá de alta a Juan Pérez, juan@…": el formulario completo, listo para invitar. */
function inviteTurn(ai: SellerInterpretRecord, data: SellerData): SellerAdvisorTurnRecord {
  if (!data.isManager) return { intent: 'invite_seller', reply: MANAGER_ONLY, cards: [], suggestions: HELP_SUGGESTIONS };
  const invite = { firstName: ai.invite?.first_name?.trim() ?? '', lastName: ai.invite?.last_name?.trim() ?? '', email: ai.invite?.email?.trim().toLowerCase() ?? '' };
  const missing = [!invite.firstName && 'el nombre', !invite.lastName && 'el apellido', !invite.email && 'el email'].filter(Boolean);
  return {
    intent: 'invite_seller',
    reply: missing.length
      ? `Te dejo el alta lista; falta ${missing.join(' y ')}. Completalo acá o decímelo, y tocá Invitar.`
      : `Te dejo lista el alta de ${invite.firstName} ${invite.lastName}. Al tocar Invitar le llega un link a ${invite.email} para elegir su contraseña.`,
    cards: [{ kind: 'invite', invite }],
    suggestions: [],
  };
}

/** "¿Quién pidió representarnos?" / "aceptá a Carla". */
function representationTurn(ai: SellerInterpretRecord, data: SellerData): SellerAdvisorTurnRecord {
  if (!data.isManager) return { intent: 'representation', reply: MANAGER_ONLY, cards: [], suggestions: HELP_SUGGESTIONS };
  const items = (data.representation ?? []).map((item) => ({
    id: item.id,
    sellerName: `${item.seller.firstName} ${item.seller.lastName}`.trim(),
    email: item.seller.email,
    message: item.message,
    createdAt: item.createdAt,
  }));
  if (!items.length) return { intent: 'representation', reply: 'No tenés pedidos de representación pendientes.', cards: [], suggestions: HELP_SUGGESTIONS };
  const words = normalize(ai.seller_name ?? '').split(/[^a-z0-9]+/).filter((word) => word.length > 2);
  const named = words.length ? items.find((item) => words.every((word) => normalize(item.sellerName).includes(word))) : undefined;
  const action = ai.representation_action === 'accept' || ai.representation_action === 'reject' ? ai.representation_action : null;
  const highlight = named ?? (action && items.length === 1 ? items[0] : undefined);
  const reply = highlight && action
    ? `Te dejo lista la respuesta para ${highlight.sellerName}: tocá ${action === 'accept' ? 'Aceptar' : 'Rechazar'} para confirmar.`
    : `Tenés ${plural(items.length, 'pedido', 'pedidos')} de vendedores que quieren representar a tu empresa. Aceptalos o rechazalos acá.`;
  return { intent: 'representation', reply, cards: [{ kind: 'representation', representation: { items, highlightId: highlight?.id ?? null, action } }], suggestions: [] };
}

/** "Subí la tela tubular a 1.200": el precio de referencia, listo para actualizar. */
function priceTurn(ai: SellerInterpretRecord, data: SellerData, refs: SellerRefs): SellerAdvisorTurnRecord {
  const prices = data.prices ?? [];
  const id = ai.price?.ref ? refs.prices[ai.price.ref] : undefined;
  const words = normalize(ai.price?.product ?? '').split(/[^a-z0-9]+/).filter((word) => word.length > 1);
  const price =
    prices.find((item) => item.id === id) ??
    (words.length ? prices.find((item) => words.every((word) => normalize(item.productName).includes(word))) : undefined);
  if (!price) {
    return {
      intent: 'update_price',
      reply: ai.price?.product
        ? `No tenés "${ai.price.product}" en tus precios de referencia. Cargalo desde Precios y después lo actualizás hablando.`
        : '¿Qué precio querés cambiar? Decime el producto y el precio nuevo.',
      cards: [],
      suggestions: [],
    };
  }
  if (!ai.price?.unit_price || ai.price.unit_price <= 0) {
    return { intent: 'update_price', reply: `${price.productName} está a ${money(price.unitPrice, price.currency)} por ${price.unit}. ¿A cuánto lo paso?`, cards: [], suggestions: [] };
  }
  const currency = ai.price.currency ?? price.currency;
  return {
    intent: 'update_price',
    reply: `Te dejo ${price.productName} a ${money(ai.price.unit_price, currency)} por ${price.unit} (antes ${money(price.unitPrice, price.currency)}). Tocá Actualizar para confirmar.`,
    cards: [{ kind: 'price_update', priceUpdate: { price, to: ai.price.unit_price, currency } }],
    suggestions: [],
  };
}

/** Respuestas que arma el servidor con los datos (números, reseñas, facturación). */
function answerTurn(ai: SellerInterpretRecord, fallback: string): SellerAdvisorTurnRecord {
  return { intent: ai.intent, reply: ai.answer?.trim() || fallback, cards: [], suggestions: HELP_SUGGESTIONS };
}

/** Respuesta y tarjetas a partir de lo que entendió Claude, con los datos reales. */
export function sellerTurnFromAi(ai: SellerInterpretRecord, data: SellerData, firstName: string, refs: SellerRefs): SellerAdvisorTurnRecord {
  switch (ai.intent) {
    case 'summary':
      return mockSellerTurn('resumen', data, firstName);
    case 'list_messages':
      return mockSellerTurn('mensajes sin leer', data, firstName);
    case 'list_clients':
      return mockSellerTurn('mis clientes', data, firstName);
    case 'commissions':
      return commissionsTurn(normalize(ai.seller_name ?? ''), data);
    case 'draft_quote':
      return draftTurn(ai, data, refs);
    case 'update_quote':
      return updateTurn(ai, data, refs);
    case 'advance_order':
      return orderTurn(ai, data, refs);
    case 'follow_up':
      return followUpTurn(ai, data, refs);
    case 'get_document':
      return documentTurn(ai, data, refs);
    case 'client_note':
      return noteTurn(ai, data, refs);
    case 'pay_commissions':
      return payTurn(ai, data);
    case 'assign_request':
      return assignTurn(ai, data, refs);
    case 'invite_seller':
      return inviteTurn(ai, data);
    case 'representation':
      return representationTurn(ai, data);
    case 'update_price':
      return priceTurn(ai, data, refs);
    case 'my_numbers':
      return answerTurn(ai, 'No pude leer tus números ahora. Miralos en Reportes.');
    case 'operations':
      return answerTurn(ai, 'No pude leer tus pedidos ahora. Miralos en Pedidos.');
    case 'reviews':
      return answerTurn(ai, 'No pude leer tus calificaciones ahora. Miralas en Reseñas.');
    case 'billing':
      return answerTurn(ai, 'No pude leer la facturación ahora. Mirala en Facturación.');
    case 'ask_about': {
      // La respuesta la arma el servidor con los datos completos; abajo, la tarjeta de lo que habló.
      const ref = ai.about_ref ?? '';
      const quote = refs.quotes[ref] ? data.myQuotes.find((item) => item.id === refs.quotes[ref]) : undefined;
      const request = refs.requests[ref] ? data.openRequests.find((item) => item.id === refs.requests[ref]) : undefined;
      const cards: SellerAdvisorTurnRecord['cards'] = quote
        ? [{ kind: 'quotes', items: [quoteItem(quote)] }]
        : request
          ? [{ kind: 'requests', items: [requestItem(data, request)] }]
          : [];
      return {
        intent: 'ask_about',
        reply: ai.answer?.trim() || (ref ? 'No pude leer esos datos ahora. Abrí la tarjeta para ver el detalle completo.' : '¿De qué solicitud o cotización me hablás? Decime el cliente o el producto.'),
        cards,
        suggestions: ['¿Qué solicitudes tengo sin cotizar?', '¿Qué cotizaciones tengo esperando respuesta?'],
      };
    }
    case 'reply_message': {
      const id = ai.conversation_ref ? refs.conversations[ai.conversation_ref] : undefined;
      const target = data.conversations.find((conversation) => conversation.id === id) ?? (unread(data).length === 1 ? unread(data)[0] : undefined);
      if (!target) return mockSellerTurn('mensajes sin leer', data, firstName);
      return {
        intent: 'reply_message',
        reply: `Te dejé la respuesta para ${target.buyerCompanyName}. Revisala y tocá Enviar.`,
        cards: [{ kind: 'conversations', items: [{ ...conversationItem(target), suggestedReply: ai.reply_text?.trim() || suggestReply(target) }] }],
        suggestions: ['Mensajes sin leer', '¿Qué solicitudes tengo sin cotizar?'],
      };
    }
    case 'list_quotes': {
      if (ai.quote_filter === 'expiring') {
        const expiring = expiringQuotes(data);
        return {
          intent: 'list_quotes',
          reply: expiring.length
            ? `Tenés ${plural(expiring.length, 'cotización que vence', 'cotizaciones que vencen')} en los próximos 7 días. ¿Le escribo a alguno para hacer seguimiento?`
            : 'No tenés cotizaciones que venzan en los próximos 7 días.',
          cards: expiring.length ? [{ kind: 'quotes', items: expiring.slice(0, 8).map(quoteItem) }] : [],
          suggestions: expiring.length ? [`Escribile a ${expiring[0].request?.buyerCompany?.name ?? 'ese cliente'} por la cotización`] : HELP_SUGGESTIONS,
        };
      }
      const status = ai.quote_filter === 'waiting' ? 'SUBMITTED' : ai.quote_filter === 'awarded' ? 'AWARDED' : null;
      const all = status ? data.myQuotes.filter((quote) => quote.status === status) : data.myQuotes;
      const items = all.slice(0, 8).map(quoteItem);
      const what = status === 'SUBMITTED' ? 'esperando respuesta del cliente' : status === 'AWARDED' ? 'aceptadas' : 'enviadas';
      const pending = newRequests(data).length;
      return {
        intent: 'list_quotes',
        reply: items.length
          ? `Tenés ${plural(all.length, 'cotización', 'cotizaciones')} ${what}.`
          : `No tenés cotizaciones ${what}.${pending ? ` Eso sí: tenés ${plural(pending, 'solicitud', 'solicitudes')} sin cotizar.` : ''}`,
        cards: items.length ? [{ kind: 'quotes', items }] : [],
        suggestions: pending ? ['¿Qué solicitudes tengo sin cotizar?', 'Mensajes sin leer'] : HELP_SUGGESTIONS,
      };
    }
    case 'list_requests': {
      const ordered = requestsInOrder(data);
      const picked = ai.request_refs.map((ref) => refs.requests[ref]).filter(Boolean);
      const pool = picked.length
        ? ordered.filter((request) => picked.includes(request.id))
        : ai.request_filter === 'not_quoted'
          ? newRequests(data)
          : ai.request_filter === 'quoted'
            ? ordered.filter((request) => quoted(data, request.id))
            : ordered;
      const items = pool.slice(0, 8).map((request) => requestItem(data, request));
      const pending = items.filter((item) => !item.quoted);
      let reply: string;
      if (!items.length) {
        reply =
          ai.request_filter === 'quoted'
            ? 'Todavía no cotizaste ninguna de las solicitudes abiertas.'
            : ai.request_filter === 'not_quoted' && data.openRequests.length
              ? 'No tenés solicitudes sin cotizar: ya respondiste todas. ¡Bien ahí!'
              : 'No hay solicitudes abiertas para tu empresa por ahora.';
      } else if (!pending.length) {
        reply = `${items.length === 1 ? 'Esta es la que ya cotizaste' : `Estas son las ${items.length} que ya cotizaste`} y siguen abiertas.`;
      } else {
        reply = `Tenés ${plural(pending.length, 'solicitud', 'solicitudes')} sin cotizar. Decime los precios de alguna y te armo la cotización, o tocá Armar borrador.`;
      }
      return {
        intent: 'list_requests',
        reply,
        cards: items.length ? [{ kind: 'requests', items }] : [],
        suggestions: pending.length ? [`Cotizá ${pending[0].title}`, 'Mensajes sin leer'] : ['Cotizaciones para seguir', 'Mensajes sin leer'],
      };
    }
    default:
      return {
        intent: ai.intent,
        reply: ai.reply.trim() || 'Puedo mostrarte las solicitudes sin cotizar, armarte y mandar cotizaciones, cambiar una que ya mandaste, actualizar el estado de tus pedidos, responder mensajes y ver tus comisiones. ¿Qué necesitás?',
        cards: [],
        suggestions: HELP_SUGGESTIONS,
      };
  }
}
