import type {
  ConversationRecord,
  QuoteRecord,
  RequestRecord,
  SellerAdvisorTurnRecord,
  SellerConversationItemRecord,
  SellerDailySummaryRecord,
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
  return data.myQuotes.some((quote) => quote.requestId === requestId);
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

/** Un turno de la conversación, respondido con los datos del vendedor. */
export function mockSellerTurn(text: string, data: SellerData, firstName: string): SellerAdvisorTurnRecord {
  const q = normalize(text);
  const has = (...words: string[]) => words.some((word) => q.includes(word));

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

  if (has('cotiza', 'presupuest', 'precio')) {
    // "Armá una cotización para…": borrador con lo que pidió el cliente.
    if (has('arma', 'hace', 'prepara', 'nueva cotizacion', 'cotiza la', 'cotizale')) {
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
              lines: (target.items?.length ? target.items : [{ productName: target.productName ?? target.title, quantity: target.quantityRequested ?? null, unit: null }]).map((item) => ({
                product: item.productName,
                quantity: item.quantity ? `${item.quantity.toLocaleString('es-AR')} ${item.unit ?? 'u'}` : 'A definir',
                unitPrice: null,
                currency: 'ARS',
              })),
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
    reply: 'Puedo mostrarte las solicitudes nuevas, los mensajes sin leer, tus cotizaciones y clientes, o armarte el borrador de una cotización. ¿Qué necesitás?',
    cards: [],
    suggestions: HELP_SUGGESTIONS,
  };
}
