import type {
  ConversationRecord,
  QuoteRecord,
  RequestRecord,
  SellerAdvisorCommissionItem,
  SellerAdvisorTurnRecord,
  SellerCommissionsResponse,
  SellerConversationItemRecord,
  SellerDailySummaryRecord,
  SellerInterpretContext,
  SellerInterpretRecord,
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
export type SellerRefs = { requests: Record<string, string>; quotes: Record<string, string>; conversations: Record<string, string> };

/** Primero las que falta cotizar (el mismo orden que la lista que ve el vendedor). */
function requestsInOrder(data: SellerData) {
  const pending = newRequests(data);
  return [...pending, ...data.openRequests.filter((request) => !pending.includes(request))];
}

/** Los datos del vendedor para ATARIA: cortos, con refs en vez de ids. */
export function buildSellerContext(data: SellerData): { context: SellerInterpretContext; refs: SellerRefs } {
  const refs: SellerRefs = { requests: {}, quotes: {}, conversations: {} };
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
  const sellers = (data.commissions?.bySeller ?? []).map((seller) => (seller.name ?? '').slice(0, 120)).filter(Boolean).slice(0, 30);
  return { context: { requests, quotes, conversations, sellers }, refs };
}

function money(value: number, currency: string) {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(value);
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
  const lines = draftLines(target).map((line, index) => {
    const said = ai.draft.prices.find((price) => price.line === index + 1);
    return {
      ...line,
      currency: ai.draft.currency,
      unitPrice: said?.unavailable ? null : (said?.unit_price ?? null),
      unavailable: said?.unavailable ?? false,
    };
  });
  const draft: SellerQuoteDraftRecord = {
    requestId: target.id,
    title: target.title,
    buyerCompanyName: target.buyerCompany?.name ?? 'Cliente',
    lines,
    leadTimeDays: ai.draft.lead_time_days,
    notes: ai.draft.notes || null,
    alreadyQuoted: quoted(data, target.id),
  };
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
        reply: ai.reply.trim() || 'Puedo mostrarte las solicitudes sin cotizar, armarte y mandar cotizaciones, responder mensajes y ver tus comisiones. ¿Qué necesitás?',
        cards: [],
        suggestions: HELP_SUGGESTIONS,
      };
  }
}
