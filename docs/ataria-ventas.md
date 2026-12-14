# ATARIA de ventas: contrato para el backend

> **Estado actual (dic 2026):** la conversación ya usa Claude con `POST /api/assistant/seller/interpret`. La pantalla manda los mensajes y los datos del vendedor con refs cortas (S1 = solicitud, C1 = cotización, M1 = chat). Claude devuelve la intención y sus parámetros: filtros, solicitud a cotizar, precios por renglón, plazo y respuesta al cliente (esquema en `apps/api/src/assistant/seller-advisor.ai.ts`). Las tarjetas se arman con los datos reales, con `sellerTurnFromAi` de `seller-advisor-mock.ts`. La cotización y la respuesta al cliente se mandan desde la tarjeta con un toque, usando los endpoints de siempre (`POST /quotes/request/:id` y `POST /conversations/:id/messages`), que controlan los permisos. El reconocimiento por palabras clave queda solo como respaldo cuando la IA no está disponible (404 o 503). Lo de abajo es el diseño original de `/seller/turn`.

El inicio del vendedor y del proveedor (`/dashboard/proveedor`) ahora es ATARIA como asistente de ventas, con el mismo diseño que el inicio del comprador.

El frontend ya está hecho, pero el servidor todavía no tiene los dos endpoints. Mientras no existan (responden **404**), la pantalla usa un simulador (`apps/web/src/lib/seller-advisor-mock.ts`). El simulador reconoce frases por palabras clave y responde con los datos reales del vendedor: solicitudes, cotizaciones y chats.

Cuando el backend implemente los endpoints con este contrato, la pantalla los usa sola, sin cambios en el frontend.

- Tipos: `apps/web/src/lib/atar-api.ts`, sección «ATARIA de ventas».
- Pantalla: `apps/web/src/components/assistant/seller-advisor.tsx`.
- Página: `apps/web/src/app/dashboard/proveedor/page.tsx`. El panel anterior quedó en `/dashboard/proveedor/panel`.

Los dos endpoints van en el `AssistantController` (`apps/api/src/assistant`). Usan `JwtAuthGuard` y trabajan siempre sobre la **empresa activa** del usuario (la del `WorkspaceSwitcher`), con rol `SUPPLIER` o `SELLER`.

---

## 1. `GET /api/assistant/seller/summary`

Es el resumen que ATARIA da en el **primer ingreso del día**. Se dice en voz alta si la voz está activada. Durante el resto del día queda como tarjeta «Resumen de hoy».

El frontend decide qué ingreso es el primero del día: guarda la fecha en `localStorage` con la clave `atar:seller:summary-day:<userId>`. El endpoint solo devuelve los datos.

```ts
type SellerDailySummaryRecord = {
  newRequests: number;     // solicitudes abiertas para la empresa que todavía no cotizó
  unreadMessages: number;  // suma de unreadCount de sus chats con clientes
  quotesToFollow: number;  // cotizaciones SUBMITTED esperando respuesta (o que vencen en ≤ 3 días)
  ordersToUpdate: number;  // pedidos AWARDED en CONFIRMED o IN_PRODUCTION
  tasks: SellerTaskRecord[]; // hasta 4, en el orden en que conviene resolverlas
};

type SellerTaskRecord = {
  id: string;
  kind: 'answer_request' | 'reply_message' | 'follow_quote' | 'update_order';
  title: string;   // ej. "Responder a Envapack SA"
  detail?: string; // ej. el último mensaje o el título de la solicitud
  href: string;    // pantalla donde se resuelve, ej. /dashboard/proveedor/solicitudes/<id>
};
```

**Orden sugerido de las tareas:**
1. Mensajes sin leer, del más viejo al más nuevo.
2. Solicitudes que vencen primero (`dueDate`).
3. Cotizaciones por vencer.
4. Pedidos para actualizar.

**Para el vendedor (`SELLER`):** cuenta solo lo suyo, es decir sus clientes y sus chats, no los de toda la empresa.

Si el endpoint falla con algo distinto de 404, el frontend arma el resumen igual con el simulador.

---

## 2. `POST /api/assistant/seller/turn`

Es un turno de la conversación. La estructura es la misma que `/assistant/advisor/turn` del comprador:
- Claude interpreta lo que pide el vendedor;
- el servidor busca los datos reales;
- la respuesta vuelve en forma de **tarjetas**.

**Request:**

```ts
type SellerAdvisorTurnPayload = {
  messages: { role: 'user' | 'assistant'; text: string }[]; // los últimos 40 mensajes
  image?: { data: string; mediaType: 'image/jpeg' };          // base64 (todavía no se envía)
  document?: { data: string; mediaType: 'application/pdf'; name: string };
};
```

**Response:**

```ts
type SellerAdvisorTurnRecord = {
  intent:
    | 'summary' | 'list_requests' | 'list_messages' | 'reply_message'
    | 'list_quotes' | 'draft_quote' | 'list_clients' | 'help' | 'other';
  reply: string;                    // lo que dice ATARIA (también se lee en voz alta)
  cards: SellerAdvisorCardRecord[]; // tarjetas debajo de la respuesta
  suggestions?: string[];           // respuestas rápidas (botones)
};

type SellerAdvisorCardRecord =
  | { kind: 'summary'; summary: SellerDailySummaryRecord }
  | { kind: 'requests'; items: SellerRequestItemRecord[] }
  | { kind: 'conversations'; items: SellerConversationItemRecord[] }
  | { kind: 'quotes'; items: SellerQuoteItemRecord[] }
  | { kind: 'quote_draft'; draft: SellerQuoteDraftRecord }
  | { kind: 'clients'; items: { id; name; city?; openRequests; lastContactAt? }[] };
```

Las definiciones completas de cada `*Record` están en `atar-api.ts`.

### Intenciones que tiene que entender

Cada intención lleva un ejemplo de lo que diría el vendedor:

| Intención | Ejemplo | Qué hace el servidor | Tarjeta |
|---|---|---|---|
| `summary` | «¿Qué tengo hoy?», «resumen» | Lo mismo que `/seller/summary` | `summary` |
| `list_requests` | «Mostrame las solicitudes de telas», «¿hay pedidos nuevos de Rosario?» | Filtra por producto/categoría, zona, cliente y fecha. Prioriza las no cotizadas | `requests` (hasta 5) |
| `list_messages` | «¿Quién me escribió?», «mensajes sin leer» | Chats con `unreadCount > 0`. Para cada uno, Claude propone `suggestedReply` | `conversations` |
| `reply_message` | «Respondele a Envapack que mañana le paso precio» | Arma la respuesta con lo que dijo el vendedor. **No la envía**: la propone | `conversations` (1, con `suggestedReply`) |
| `list_quotes` | «¿Qué cotizaciones tengo pendientes?», «¿cuáles vencen esta semana?» | Cotizaciones por estado y vencimiento | `quotes` |
| `draft_quote` | «Armá la cotización de las bolsas de Agro Sur a 120 pesos, 15 días» | Completa precio unitario y plazo si los dijo, o usa los precios de referencia (`/proveedor/precios`). **No la envía** | `quote_draft` |
| `list_clients` | «¿Cómo viene Agro Sur?», «mis clientes» | Clientes con solicitudes abiertas, último contacto y pedidos | `clients` |
| `help` / `other` | Cualquier otra cosa | Explica lo que puede hacer | sin tarjetas + `suggestions` |

### Reglas

- **ATARIA nunca envía nada sola.** Las respuestas a clientes y las cotizaciones vuelven como **propuesta**. El vendedor las revisa y las manda desde el chat o la solicitud, con los botones «Abrir chat» y «Revisar y enviar».
- **Datos reales:** Claude solo interpreta la frase. Los números, nombres y estados salen de la base, igual que en `supplier-search.ts`.
- **Permisos:** el vendedor (`SELLER`) ve solo sus clientes y chats. La empresa (`SUPPLIER`) ve todo.
- **Tono:** español rioplatense, corto y cordial, como el ATARIA del comprador (`supplier-advisor.ai.ts`).
- **Voz:** el frontend ya usa `/assistant/transcribe` y `/assistant/speak`, que no dependen del rol.

### Sugerencias de prompt para Claude

Usar *tool use*, con una herramienta por intención (`list_requests`, `draft_quote`, etc.) y sus filtros como parámetros. Así Claude elige qué buscar y el servidor ejecuta la consulta con Prisma.

La respuesta final se arma en el servidor con este contrato; no se le pide JSON libre a Claude.

---

## Cómo probarlo

1. Entrar como vendedor o proveedor. Usuarios de prueba: `juan.perez@atar.test` o `proveedor.envapack@atar.test`, contraseña `Password123`.
2. En el inicio, tocar un número del resumen o escribir «¿qué solicitudes nuevas tengo?».
3. Mientras los endpoints den 404, responde el simulador. Cuando existan, las respuestas vienen del servidor.
