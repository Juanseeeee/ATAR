import type { SupplierOrderFacts } from './order-flow';
import { withoutHiddenCategories } from './hidden-categories';
import { FALLBACK_REQUEST_CATEGORIES } from './request-catalog-fallback';

export type MembershipRole = 'ADMIN' | 'BUYER' | 'SUPPLIER' | 'SELLER';
export type CompanyType = 'BUYER' | 'SUPPLIER' | 'HYBRID';

// Rol comercial del proveedor. Fija expectativas de mínimos y flexibilidad.
export type SupplierRole = 'MANUFACTURER' | 'DISTRIBUTOR' | 'INTEGRATOR' | 'REPRESENTATIVE';

export const SUPPLIER_ROLE_LABELS: Record<SupplierRole, string> = {
  MANUFACTURER: 'Fabricante',
  DISTRIBUTOR: 'Distribuidor',
  INTEGRATOR: 'Integrador',
  REPRESENTATIVE: 'Representante',
};

/** Qué implica cada rol para el comprador (mínimos, flexibilidad, stock). */
export const SUPPLIER_ROLE_HINTS: Record<SupplierRole, string> = {
  MANUFACTURER: 'Produce a medida; más flexibilidad técnica, suele pedir cantidades mínimas mayores.',
  DISTRIBUTOR: 'Vende stock de terceros; entrega rápida, menos margen para modificar especificaciones.',
  INTEGRATOR: 'Arma soluciones completas; puede depender de subproveedores.',
  REPRESENTATIVE: 'Comercializa marcas de terceros; consultá plazos y mínimos del fabricante.',
};
export type RequestStatus =
  | 'DRAFT'
  | 'PUBLISHED'
  | 'REVIEWING'
  | 'AWARDED'
  | 'NEGOTIATING'
  | 'ORDER_ISSUED'
  | 'COMPLETED'
  | 'CANCELLED';
export type QuoteStatus = 'DRAFT' | 'SUBMITTED' | 'AWARDED' | 'REJECTED' | 'WITHDRAWN';

/** Pipeline comercial de una solicitud dentro de una empresa proveedora. */
export type OpportunityStatus =
  | 'NEW'
  | 'UNASSIGNED'
  | 'ASSIGNED'
  | 'IN_RESPONSE'
  | 'QUOTED'
  | 'NEGOTIATING'
  | 'WON'
  | 'LOST';

export type UserMembership = {
  id: string;
  role: MembershipRole;
  isPrimary: boolean;
  company: {
    id: string;
    name: string;
    type: CompanyType;
    country: string;
    city: string | null;
  };
};

export type AuthUser = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  memberships: UserMembership[];
};

export type AuthResponse = {
  accessToken: string;
  user: AuthUser;
};

export type RequestEventRecord = {
  id: string;
  type:
    | 'REQUEST_CREATED'
    | 'QUOTE_SUBMITTED'
    | 'QUOTE_UPDATED'
    | 'REQUEST_AWARDED'
    | 'NEGOTIATION_STARTED'
    | 'ORDER_ISSUED'
    | 'ORDER_UPDATED'
    | 'ORDER_CONFIRMED'
    | 'PRODUCTION_STARTED'
    | 'ORDER_DISPATCHED'
    | 'ORDER_DELIVERED';
  title: string;
  detail: string | null;
  actorRole: MembershipRole | null;
  actorCompanyName: string | null;
  createdAt: string;
};

export type OrderFulfillmentStatus =
  | 'ISSUED'
  | 'CONFIRMED'
  | 'IN_PRODUCTION'
  | 'DISPATCHED'
  | 'DELIVERED';

export type PurchaseOrderRecord = {
  id: string;
  requestId: string;
  orderNumber: string;
  /** Numeracion propia del comprador (la de ATAR no cambia). */
  buyerOrderNumber?: string | null;
  fulfillmentStatus: OrderFulfillmentStatus;
  issuedAt: string;
  promisedDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RequestItemRecord = {
  id: string;
  position: number;
  productName: string;
  category: string | null;
  quantity: number | null;
  unit: string | null;
  specifications: string | null;
  referenceUnitPrice: number | null;
};

export type QuoteItemAvailability = 'QUOTED' | 'UNAVAILABLE' | 'ALTERNATIVE';

export type QuoteItemRecord = {
  id: string;
  requestItemId: string;
  /** Precio unitario al cliente (neto + comisiones). */
  unitPrice: number | null;
  /** Precio unitario que cargó el vendedor. */
  netUnitPrice?: number | null;
  availability: QuoteItemAvailability;
  note: string | null;
  requestItem?: RequestItemRecord;
};

export type RequestRecord = {
  id: string;
  /** Numero unico de trazabilidad (ATAR-2026-000158). */
  traceCode?: string | null;
  title: string;
  productName?: string | null;
  description: string;
  category: string;
  items?: RequestItemRecord[];
  quantityRequested?: number | null;
  referenceUnitPrice?: number | null;
  estimatedTotalCost?: number | null;
  preferredSupplierName?: string | null;
  status: RequestStatus;
  awardedQuoteId?: string | null;
  privateRequest: boolean;
  dueDate: string | null;
  deliveryMode?: string | null;
  deliveryAddress?: string | null;
  deliveryCity?: string | null;
  deliveryProvince?: string | null;
  deliveryContactName?: string | null;
  deliveryPhone?: string | null;
  deliverySchedule?: string | null;
  deliveryNotes?: string | null;
  buyerCompanyId: string;
  buyerCompany?: {
    id: string;
    name: string;
    type: CompanyType;
    country: string;
    city: string | null;
  };
  _count?: {
    quotes: number;
  };
  awardedQuote?: QuoteRecord | null;
  order?: PurchaseOrderRecord | null;
  events?: RequestEventRecord[];
  quotes?: QuoteRecord[];
  createdAt: string;
  updatedAt: string;
};

export type QuoteRevisionRecord = {
  id: string;
  version: number;
  amount: number | null;
  currency: string;
  leadTimeDays: number | null;
  paymentTerms: string | null;
  technicalComment: string | null;
  createdAt: string;
};

export type QuoteRecord = {
  id: string;
  requestId: string;
  supplierCompanyId: string;
  amount: number | null;
  currency: string;
  leadTimeDays: number | null;
  paymentTerms: string | null;
  validUntil: string | null;
  minimumOrder: number | null;
  technicalComment: string | null;
  status: QuoteStatus;
  /** Neto del vendedor; amount es el precio al cliente (neto + comisiones). */
  netAmount?: number | null;
  platformFeePercent?: number | null;
  sellerFeePercent?: number | null;
  platformFeeAmount?: number | null;
  sellerFeeAmount?: number | null;
  sellerUserId?: string | null;
  items?: QuoteItemRecord[];
  revisions?: QuoteRevisionRecord[];
  supplierCompany?: {
    id: string;
    name: string;
    type: CompanyType;
    country: string;
    city: string | null;
    supplierProfile?: { supplierRole: SupplierRole | null } | null;
  };
  request?: RequestRecord;
  createdAt: string;
  updatedAt: string;
};

/** Empresa en la que trabaja el usuario, con su rol dentro de ella. */
export type WorkspaceRecord = {
  companyId: string;
  company: {
    id: string;
    name: string;
    type: CompanyType;
    country: string;
    city: string | null;
    logoUrl: string | null;
  };
  roles: MembershipRole[];
  isPrimary: boolean;
  isSeller: boolean;
  isManager: boolean;
  canSell: boolean;
  canBuy: boolean;
};

export type AssignmentSeller = {
  id: string;
  name: string;
  email: string;
};

/** Oportunidad: la solicitud vista desde la bandeja de la proveedora. */
export type RequestAssignmentRecord = {
  id: string;
  requestId: string;
  supplierCompanyId: string;
  status: OpportunityStatus;
  notes: string | null;
  assignedAt: string | null;
  lastSellerViewAt: string | null;
  createdAt: string;
  updatedAt: string;
  seller: AssignmentSeller | null;
  request: RequestRecord;
  quote: QuoteRecord | null;
};

export type TeamMemberRecord = {
  id: string;
  name: string;
  email: string;
  status: string;
  roles: MembershipRole[];
  isManager: boolean;
  /** Link de alta pendiente: el vendedor todavía no eligió su contraseña. */
  invitation?: { expiresAt: string; sentAt: string; expired: boolean } | null;
  assigned: number;
  pending: number;
  quoted: number;
  won: number;
  conversionRate: number;
  quotedAmount: number;
  wonAmount: number;
};

export type SupplierMetricsRecord = {
  companyId: string;
  scope: 'company' | 'seller';
  received: number;
  unassigned: number;
  assigned: number;
  inResponse: number;
  quoted: number;
  negotiating: number;
  won: number;
  lost: number;
  quotesSent: number;
  quotesAwarded: number;
  quotedAmount: number;
  soldAmount: number;
};

export type RepresentationDirection = 'SELLER_TO_COMPANY' | 'COMPANY_TO_SELLER';

export type RepresentationStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'CANCELLED';

/** Pedido para que un vendedor represente a una empresa proveedora. */
export type RepresentationRequestRecord = {
  id: string;
  companyId: string;
  sellerUserId: string;
  direction: RepresentationDirection;
  status: RepresentationStatus;
  message: string | null;
  createdAt: string;
  respondedAt: string | null;
  company: {
    id: string;
    name: string;
    type: CompanyType;
    country: string;
    city: string | null;
  };
  seller: { id: string; firstName: string; lastName: string; email: string };
  createdBy: { id: string; firstName: string; lastName: string; email: string };
};

/**
 * `incoming` es lo que hay que responder, `outgoing` lo que se mando y espera
 * respuesta. Cual es cual depende de quien mira: el vendedor recibe
 * invitaciones y la empresa recibe pedidos.
 */
export type RepresentationInboxRecord = {
  incoming: RepresentationRequestRecord[];
  outgoing: RepresentationRequestRecord[];
  history: RepresentationRequestRecord[];
};

export type RepresentationCompanyOption = {
  id: string;
  name: string;
  type: CompanyType;
  country: string;
  city: string | null;
};

export type RepresentationSellerOption = {
  id: string;
  name: string;
  email: string;
  companies: string[];
};

/** Metricas de una empresa dentro del consolidado multiempresa. */
export type SupplierMetricsByCompanyRecord = SupplierMetricsRecord & {
  company: {
    id: string;
    name: string;
    type: CompanyType | null;
    country: string;
    city: string | null;
  };
};

/**
 * Stats de todas las proveedoras que representa el vendedor: total general
 * mas el desglose por empresa para poder filtrar.
 */
export type SupplierMetricsOverviewRecord = {
  companiesCount: number;
  scope: 'company' | 'seller' | 'mixed';
  total: Omit<SupplierMetricsRecord, 'companyId' | 'scope'>;
  companies: SupplierMetricsByCompanyRecord[];
};

export type CustomerRecord = {
  companyId: string;
  name: string;
  location: string;
  quotesCount: number;
  ordersCount: number;
  requestsCount: number;
  quotedAmount: number;
  purchasedAmount: number;
  purchasedUnits: number;
  lastPurchaseAt: string | null;
  lastQuoteAt: string | null;
  lastProduct: string | null;
  lastQuotedProduct: string | null;
  sellers: { id: string; name: string }[];
  daysSinceLastPurchase: number | null;
  daysSinceLastQuote: number | null;
};

export type CustomerDetailRecord = {
  company: {
    id: string;
    name: string;
    country: string;
    city: string | null;
    type: CompanyType;
  };
  quotes: Array<{
    id: string;
    amount: number | null;
    currency: string;
    status: QuoteStatus;
    createdAt: string;
    requestId: string;
    requestTitle: string;
    category: string;
    quantity: number | null;
    order: PurchaseOrderRecord | null;
    seller: { id: string; name: string } | null;
  }>;
};

/** Anotación interna del equipo proveedor sobre un cliente. */
export type CustomerNoteRecord = {
  id: string;
  body: string;
  authorUserId: string;
  authorName: string;
  createdAt: string;
};

/** Señal comercial: recompra, seguimiento o postventa. */
export type CommercialOpportunityRecord = {
  type: 'REPURCHASE' | 'FOLLOW_UP' | 'AFTER_SALES';
  companyId: string;
  companyName: string;
  product: string | null;
  days: number | null;
  units: number;
  amount: number;
  seller: { id: string; name: string } | null;
};

export type InboxQuery = {
  status?: OpportunityStatus;
  sellerUserId?: string;
  search?: string;
  privateOnly?: boolean;
};

export type RegisterPayload = {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  /** Solo para cliente y empresa: el vendedor se suma a una empresa existente. */
  companyName?: string;
  companyType?: CompanyType;
  /** Solo para vendedor: empresa a la que pide sumarse. */
  companyId?: string;
  role: Extract<MembershipRole, 'BUYER' | 'SUPPLIER' | 'SELLER'>;
  /** CUIT de la empresa (opcional): se valida con ARCA. */
  taxId?: string;
};

export type SupplierDirectoryCompany = {
  id: string;
  name: string;
  city: string | null;
  country: string;
  type: CompanyType;
};

export type LoginPayload = {
  email: string;
  password: string;
};

export type RequestItemPayload = {
  productName: string;
  category?: string;
  quantity?: number;
  unit?: string;
  specifications?: string;
  referenceUnitPrice?: number;
};

export type CreateRequestPayload = {
  title: string;
  productName?: string;
  description: string;
  category: string;
  quantityRequested?: number;
  referenceUnitPrice?: number;
  estimatedTotalCost?: number;
  preferredSupplierName?: string;
  privateRequest?: boolean;
  targetSupplierCompanyIds?: string[];
  dueDate?: string;
  deliveryMode?: string;
  deliveryAddress?: string;
  deliveryCity?: string;
  deliveryProvince?: string;
  deliveryContactName?: string;
  deliveryPhone?: string;
  deliverySchedule?: string;
  deliveryNotes?: string;
  status?: Extract<RequestStatus, 'DRAFT' | 'PUBLISHED'>;
  /** Multi-producto: una línea por producto pedido. */
  items?: RequestItemPayload[];
};

export type CreateQuotePayload = {
  amount?: number;
  currency?: string;
  leadTimeDays?: number;
  paymentTerms?: string;
  validUntil?: string;
  minimumOrder?: number;
  technicalComment?: string;
  /** Respuesta por producto: precio unitario, disponibilidad y nota. El total
   *  se calcula en el backend (solo suma lo que tiene precio). */
  items?: {
    requestItemId: string;
    unitPrice?: number;
    availability?: QuoteItemAvailability;
    note?: string;
  }[];
};

export type AwardQuotePayload = {
  quoteId: string;
};

export type ProgressRequestPayload = {
  action: 'START_NEGOTIATION' | 'ISSUE_ORDER' | 'CONFIRM_RECEIPT';
};

export type UpsertOrderPayload = {
  /** @deprecated el numero de ATAR no cambia; usar buyerOrderNumber. */
  orderNumber?: string;
  /** Numeracion propia del comprador. */
  buyerOrderNumber?: string;
  promisedDate?: string;
  notes?: string;
};

export type UpdateFulfillmentPayload = {
  action:
    | 'CONFIRM_ORDER'
    | 'START_PRODUCTION'
    | 'MARK_DISPATCHED'
    | 'MARK_DELIVERED';
};

export type ConversationContextType = 'PRODUCT' | 'REQUEST' | 'QUOTE' | 'DIRECT';
export type NotificationType =
  | 'QUOTE_SUBMITTED'
  | 'QUOTE_UPDATED'
  | 'QUOTE_AWARDED'
  | 'QUOTE_REJECTED'
  | 'NEGOTIATION_STARTED'
  | 'ORDER_ISSUED'
  | 'ORDER_UPDATED'
  | 'FULFILLMENT_UPDATED'
  | 'NEW_MESSAGE'
  | 'REQUEST_ASSIGNED'
  | 'REQUEST_REASSIGNED'
  | 'REQUEST_UPDATED'
  | 'REPRESENTATION_REQUESTED'
  | 'REPRESENTATION_ACCEPTED'
  | 'REPRESENTATION_REJECTED'
  | 'REPRESENTATION_CANCELLED';
export type NotificationEmailStatus = 'PENDING' | 'SENT' | 'SKIPPED' | 'FAILED';
export type PushChannel = 'WEB' | 'MOBILE_EXPO';

export type ConversationMessageRecord = {
  id: string;
  body: string;
  senderRole: MembershipRole;
  senderCompanyName: string | null;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
  attachmentSize?: number | null;
  attachmentBase64?: string | null;
  /** Nota de voz: duración en segundos y transcripción automática. */
  attachmentDurationSec?: number | null;
  voiceTranscript?: string | null;
  emailNotificationQueuedAt?: string | null;
  createdAt: string;
  buyerReadAt?: string | null;
  supplierReadAt?: string | null;
};

/** Otra empresa proveedora con la que se puede abrir un chat directo. */
export type SupplierContactRecord = {
  id: string;
  name: string;
  logoUrl: string | null;
  city: string | null;
  country: string;
  supplierRole: SupplierRole | null;
  isVerified: boolean;
  /** Nombres de los vendedores de esa empresa. */
  sellers: string[];
};

export type ConversationRecord = {
  id: string;
  contextType: ConversationContextType;
  contextTitle: string;
  requestId?: string | null;
  quoteId?: string | null;
  buyerCompanyId: string;
  buyerCompanyName: string;
  buyerCompanyLogoUrl: string | null;
  buyerCompanyCity?: string | null;
  buyerCompanyCountry?: string | null;
  supplierCompanyId: string;
  supplierCompanyName: string;
  supplierCompanyLogoUrl: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
  /** De qué lado está quien consulta. En un chat directo entre proveedoras, BUYER = quien lo inició. */
  viewerRole?: MembershipRole | null;
  request?: {
    id: string;
    title: string;
    productName?: string | null;
    category: string;
    buyerCompanyId: string;
  } | null;
  quote?: {
    id: string;
    requestId: string;
    supplierCompanyId: string;
  } | null;
  lastMessage?: {
    id: string;
    body: string;
    createdAt: string;
    senderRole: MembershipRole;
    senderCompanyName: string | null;
  } | null;
  messages?: ConversationMessageRecord[];
};

export type CreateProductConversationPayload = {
  productName: string;
  supplierCompanyName: string;
};

// ---------- Asistente de pedidos (voz y foto) ----------

export type AssistantStatusRecord = {
  /** Claude configurado: se puede armar el pedido. */
  assistant: boolean;
  /** ElevenLabs Scribe: se puede dictar. */
  transcription: boolean;
  /** ElevenLabs TTS: el asistente puede hablar. */
  voice: boolean;
};

export type AssistantItemRecord = {
  name: string;
  category: string;
  quantity: number | null;
  unit: string;
  specs: Record<string, string>;
  details: string;
};

export type AssistantDeliveryRecord = {
  city: string | null;
  address: string | null;
  when: 'asap' | '15' | '30' | 'date' | null;
  date: string | null;
  notes: string | null;
};

export type AssistantSupplierMatch = {
  id: string;
  name: string;
  city: string | null;
  logoUrl: string | null;
  sellers: string[];
};

export type AssistantTurnPayload = {
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  image?: { data: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' };
  state?: { items: AssistantItemRecord[]; delivery: AssistantDeliveryRecord };
};

export type AssistantTurnRecord = {
  intent: 'build_request' | 'contact_supplier' | 'other';
  reply: string;
  readyToConfirm: boolean;
  imageUnreadable: boolean;
  items: AssistantItemRecord[];
  delivery: AssistantDeliveryRecord;
  supplierQuery: string | null;
  supplierMatches: AssistantSupplierMatch[] | null;
};

// ---------- Asesor de compra (pantalla principal del comprador) ----------

export type AdvisorRanking = 'nearest' | 'cheapest' | 'top_rated';

/** Un renglón del pedido que arma ATARIA. */
export type AdvisorLineRecord = {
  product: string;
  /** Familia de la ficha ("Tela tubular") o "". */
  family: string;
  /** Rubro del catálogo con el que se buscan proveedores, o "". */
  category: string;
  quantity: number | null;
  unit: string;
  specs: Record<string, string>;
  notes: string;
};

export type AdvisorSheetField = { label: string; required: boolean; hint?: string; options?: string[] };

/** El renglón como lo devuelve el servidor: con su ficha y los datos que faltan. */
export type AdvisorLineView = AdvisorLineRecord & { missing: string[]; fields: AdvisorSheetField[] };

export type AdvisorLocationRecord = { localityId: string; label: string };

export type AdvisorOptionsRecord = {
  total: number;
  nearest: { count: number; needsLocation: boolean };
  cheapest: { count: number };
  top_rated: { count: number };
};

export type AdvisorSupplierRecord = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  province: string | null;
  logoUrl: string | null;
  isVerified: boolean;
  leadTimeDays: number | null;
  distanceKm: number | null;
  referencePrice: {
    category: string;
    productName: string;
    unitPrice: number;
    currency: string;
    unit: string;
    minQuantity: number | null;
  } | null;
  rating: { average: number; count: number } | null;
  sellers: string[];
  /** Cuántos renglones del pedido trabaja. */
  coverage: { covered: number; total: number };
  /** Plan de posicionamiento pago (etiqueta "Destacado"). */
  featured?: { tier: number; label: string } | null;
};

export type AdvisorContactRecord = {
  supplierId: string;
  supplierName: string;
  sellers: string[];
  message: string;
};

export type AdvisorState = {
  lines: AdvisorLineView[];
  location: AdvisorLocationRecord | null;
  lastRanking: AdvisorRanking | null;
  shownSuppliers: Array<{ id: string; name: string }>;
};

export type AdvisorTurnPayload = {
  messages: Array<{ role: 'user' | 'assistant'; text: string }>;
  image?: AssistantTurnPayload['image'];
  /** PDF (pedido anterior, presupuesto, ficha técnica) en base64. */
  document?: { data: string; mediaType: 'application/pdf'; name?: string };
  state: AdvisorState;
};

export type AdvisorRankRecord = {
  ranking: AdvisorRanking;
  reply: string;
  options: AdvisorOptionsRecord;
  suppliers: AdvisorSupplierRecord[];
  needsLocation: boolean;
  noSuppliers: boolean;
  message: string;
  location: AdvisorLocationRecord | null;
};

export type AdvisorTurnRecord = {
  intent: 'build_order' | 'send_to_seller' | 'request_quotes' | 'find_suppliers' | 'show_ranking' | 'send_quotes' | 'check_quotes' | 'ask_about_request' | 'award_quote' | 'cancel_request' | 'confirm_receipt' | 'summary' | 'orders_status' | 'rate_supplier' | 'repeat_order' | 'edit_request' | 'get_document' | 'contact_supplier' | 'set_location' | 'other';
  reply: string;
  lines: AdvisorLineView[];
  /** Todos los renglones tienen los datos que el vendedor necesita. */
  ready: boolean;
  location: AdvisorLocationRecord | null;
  attachmentUnreadable: boolean;
  ranking: AdvisorRanking | null;
  options: AdvisorOptionsRecord | null;
  suppliers: AdvisorSupplierRecord[] | null;
  /** "Mandáselo a los seis y a X": proveedores que quedan marcados para enviar con un toque. */
  preselected?: string[] | null;
  needsLocation: boolean;
  noSuppliers: boolean;
  /** Ficha completa: ofrecer "Enviar a mi vendedor" y "Pedir cotizaciones". */
  offerExits: boolean;
  /** "Mandáselo a mi vendedor": vendedores para elegir (null si no lo pidió). */
  sellerChoices: AdvisorBuyerSellerRecord[] | null;
  /** Mensaje propuesto para el vendedor (cuando se mostraron proveedores). */
  message?: string;
  contact: AdvisorContactRecord | null;
  supplierMatches: Array<{ id: string; name: string; city: string | null; sellers: string[] }> | null;
  /** "¿Me llegó alguna cotización?": las de un pedido ya enviado. */
  receivedQuotes?: AdvisorReceivedQuotesRecord | null;
  /** "Cancelá la solicitud" / "ya me llegó": lista para confirmar con un toque. */
  requestAction?: AdvisorRequestActionRecord | null;
  /** "Calificá a X con 5": calificación lista para publicar. */
  rating?: AdvisorRatingRecord | null;
  /** "Cambiá la cantidad a 40.000": cambio listo para guardar. */
  requestEdit?: AdvisorRequestEditRecord | null;
  /** "Mandame la orden de compra": PDF para abrir. */
  document?: AdvisorDocumentRecord | null;
};

export type AdvisorRatingRecord = {
  supplierCompanyId: string;
  supplierName: string;
  score: number | null;
  comment: string | null;
  previous: { score: number; comment: string | null } | null;
};

export type AdvisorRequestEditRecord = {
  requestId: string;
  title: string;
  items: { requestItemId: string; product: string; from: number | null; to: number; unit: string | null }[];
  dueDate: { from: string | null; to: string } | null;
};

export type AdvisorDocumentRecord = {
  kind: DocumentPdfKind;
  id: string;
  title: string;
  label: string;
};

/** Acción sobre una solicitud que el comprador confirma con un botón. */
export type AdvisorRequestActionRecord = {
  kind: 'cancel_request' | 'confirm_receipt';
  requestId: string;
  title: string;
  supplierName: string | null;
  openQuotes: number;
};

/** Cotizaciones que le llegaron al comprador para un pedido (precio final, con comisiones). */
export type AdvisorReceivedQuotesRecord = {
  requestId: string;
  title: string;
  requestStatus: string;
  createdAt: string;
  invited: number;
  quotes: Array<{
    id: string;
    supplierName: string;
    status: QuoteRecord['status'];
    amount: number | null;
    currency: string;
    leadTimeDays: number | null;
    validUntil: string | null;
    quotedLines: number;
    totalLines: number;
  }>;
  awardable: boolean;
  /** La que pidió aceptar ("aceptá la de X"): queda marcada. */
  choiceId: string | null;
};

/** Vendedor de una empresa con el que el comprador ya trabajó. */
export type AdvisorBuyerSellerRecord = {
  sellerUserId: string;
  sellerName: string;
  supplierCompanyId: string;
  supplierName: string;
  city: string | null;
  lastContactAt: string;
};

export type AdvisorOptionsResultRecord = {
  options: AdvisorOptionsRecord;
  location: AdvisorLocationRecord | null;
  noSuppliers: boolean;
  reply: string;
};

/** El pedido ya salió: a quién le llegó y la solicitud para seguirlo. */
export type AdvisorDispatchRecord = {
  requestId: string;
  title: string;
  mode: 'seller' | 'quotes';
  recipients: Array<{
    supplierCompanyId: string;
    supplierName: string;
    sellerName: string | null;
    /** El chat con ese vendedor, donde quedó el mensaje con el PDF. */
    conversationId: string | null;
  }>;
};

/** Vendedores de una empresa, para que el comprador elija con quién hablar. */
/* ---------------------------------------------------------------------------
 * ATARIA de ventas (vendedor / proveedor).
 *
 * Contrato que tiene que implementar el servidor (ver docs/ataria-ventas.md).
 * Mientras los endpoints no existan, la pantalla responde con
 * lib/seller-advisor-mock.ts, que arma lo mismo con los datos reales del
 * vendedor (solicitudes, cotizaciones y chats).
 * ------------------------------------------------------------------------- */

/** Resumen del día que ATARIA da en el primer ingreso. */
/** Inicio de ATARIA: un pendiente del perfil, como botón (ver home-briefing.service.ts). */
export type HomeBriefingItemRecord = {
  key: string;
  value: number;
  label: string;
  singular: string;
  short: string;
  /** Lo que se le pregunta a ATARIA al tocarlo. */
  ask: string;
  tone: 'alert' | 'info' | 'good';
  detail?: string;
};

/** "Pedidos en proceso": un pedido que necesita atención y por qué. */
export type InProcessOrderRecord = {
  requestId: string;
  traceCode: string | null;
  title: string;
  counterpart: string;
  /** dispatch: orden confirmada sin despachar; receipt: remito enviado sin confirmación del cliente. */
  reason: 'dispatch' | 'receipt';
  label: string;
  days: number;
  deliveryCode: string | null;
  href: string;
};

export type HomeBriefingRecord = {
  profile: 'buyer' | 'seller' | 'company';
  items: HomeBriefingItemRecord[];
  inProcess?: InProcessOrderRecord[];
};

export type SellerDailySummaryRecord = {
  /** Solicitudes nuevas para la empresa desde el último ingreso. */
  newRequests: number;
  /** Mensajes sin leer en los chats con clientes. */
  unreadMessages: number;
  /** Cotizaciones enviadas que vencen en los próximos 3 días o esperan respuesta. */
  quotesToFollow: number;
  /** Pedidos confirmados cuyo estado hay que actualizar (preparación, despacho). */
  ordersToUpdate: number;
  /** Tareas sueltas que ATARIA detecta, en el orden en que conviene hacerlas. */
  tasks: SellerTaskRecord[];
};

export type SellerTaskRecord = {
  id: string;
  kind: 'answer_request' | 'reply_message' | 'follow_quote' | 'update_order';
  title: string;
  detail?: string;
  /** Pantalla donde se resuelve la tarea. */
  href: string;
};

export type SellerRequestItemRecord = {
  id: string;
  title: string;
  buyerCompanyName: string;
  city?: string | null;
  quantity?: string | null;
  createdAt: string;
  /** Ya le mandó cotización. */
  quoted: boolean;
};

export type SellerConversationItemRecord = {
  id: string;
  buyerCompanyName: string;
  contextTitle: string;
  lastMessage?: string | null;
  unreadCount: number;
  /** Respuesta que propone ATARIA; el vendedor la revisa antes de mandarla. */
  suggestedReply?: string | null;
};

export type SellerQuoteItemRecord = {
  id: string;
  requestId: string;
  title: string;
  buyerCompanyName: string;
  status: QuoteRecord['status'];
  totalLabel?: string | null;
  validUntil?: string | null;
};

export type SellerQuoteDraftRecord = {
  requestId: string;
  title: string;
  buyerCompanyName: string;
  lines: {
    product: string;
    quantity: string;
    unitPrice?: number | null;
    currency: string;
    /** Renglón de la solicitud: con él la cotización se manda desde la tarjeta. */
    requestItemId?: string;
    /** El vendedor dijo que este producto no lo tiene. */
    unavailable?: boolean;
    /** Al modificar una cotización: alternativa ofrecida y su nota, que se conservan. */
    alternative?: boolean;
    note?: string | null;
  }[];
  leadTimeDays?: number | null;
  notes?: string | null;
  /** Ya la había cotizado: si la manda de nuevo, se actualiza. */
  alreadyQuoted?: boolean;
  /** Condiciones que se mandan con la cotización (al modificar, se conservan las que tenía). */
  paymentTerms?: string | null;
  validUntil?: string | null;
  minimumOrder?: number | null;
  /** Modificación de una cotización enviada: qué cambia, para mostrarlo. */
  changes?: string[];
};

/** Orden de compra ganada que el vendedor avanza con un toque. */
export type SellerOrderUpdateRecord = {
  requestId: string;
  title: string;
  buyerCompanyName: string;
  current: OrderFulfillmentStatus;
  /** Pasos a hacer en orden (si salta estados, se hacen todos). */
  steps: UpdateFulfillmentPayload['action'][];
};

/** Lo que la pantalla le pasa a ATARIA de ventas: sus datos con refs cortas (S1, C1, M1). */
export type SellerInterpretContext = {
  requests: { ref: string; title: string; buyer: string; city: string | null; quoted: boolean; lines: { n: number; product: string; quantity: string | null }[] }[];
  quotes: { ref: string; title: string; buyer: string; status: string; currency: string | null; validUntil: string | null; order: string | null; lines: { n: number; product: string; price: number | null }[] }[];
  conversations: { ref: string; buyer: string; context: string; unread: number; lastMessage: string | null }[];
  sellers: string[];
  clients: { ref: string; name: string }[];
  prices: { ref: string; product: string; price: number; currency: string; unit: string }[];
  representation: string[];
  manager: boolean;
};

/** Lo que entendió ATARIA de ventas (las tarjetas se arman con los datos reales). */
export type SellerInterpretRecord = {
  intent: SellerAdvisorTurnRecord['intent'];
  reply: string;
  request_filter: 'not_quoted' | 'quoted' | 'all';
  request_refs: string[];
  quote_filter: 'waiting' | 'awarded' | 'expiring' | 'all';
  conversation_ref: string | null;
  reply_text: string | null;
  draft: {
    request_ref: string | null;
    prices: { line: number; unit_price: number | null; unavailable: boolean }[];
    currency: 'ARS' | 'USD' | null;
    lead_time_days: number | null;
    notes: string;
    payment_terms?: string | null;
    valid_until?: string | null;
    minimum_order?: number | null;
    send: boolean;
  };
  /** update_quote / advance_order: la cotización (C1) o el pedido ganado. */
  quote_ref?: string | null;
  order_action?: UpdateFulfillmentPayload['action'] | null;
  seller_name: string | null;
  /** ask_about: solicitud (S1) o cotización (C1) por la que pregunta. */
  about_ref?: string | null;
  /** ask_about, my_numbers, reviews, billing, client_note: la respuesta con los datos reales (null si no se pudo leer). */
  answer?: string | null;
  doc_kind?: 'quote' | 'order' | 'request' | null;
  client_ref?: string | null;
  note_text?: string | null;
  assign_request_ref?: string | null;
  commission_month?: string | null;
  invite?: { first_name: string; last_name: string; email: string } | null;
  representation_action?: 'list' | 'accept' | 'reject' | null;
  price?: { ref: string | null; product: string; unit_price: number | null; currency: 'ARS' | 'USD' | null } | null;
};

/** Tarjetas de las acciones de ATARIA de ventas que se confirman con un toque. */
export type SellerFollowUpRecord = { quoteId: string; requestId: string; title: string; buyerCompanyName: string; message: string };
export type SellerDocumentRecord = { kind: DocumentPdfKind; id: string; title: string; label: string };
export type SellerNoteRecord = { buyerCompanyId: string; buyerCompanyName: string; text: string };
export type SellerAssignRecord = { requestId: string; title: string; buyerCompanyName: string; sellerUserId: string; sellerName: string };
export type SellerPayCommissionsRecord = { sellerName: string; totalLabel: string; items: { id: string; title: string; buyerCompanyName: string | null; amountLabel: string; createdAt: string }[] };
export type SellerInviteRecord = { firstName: string; lastName: string; email: string };
export type SellerRepresentationRecord = { items: { id: string; sellerName: string; email: string; message: string | null; createdAt: string }[]; highlightId: string | null; action: 'accept' | 'reject' | null };
export type SellerPriceUpdateRecord = { price: ReferencePriceRecord; to: number; currency: 'ARS' | 'USD' };

/** Tarjetas que ATARIA puede mostrar debajo de su respuesta. */
export type SellerAdvisorCardRecord =
  | { kind: 'summary'; summary: SellerDailySummaryRecord }
  | { kind: 'requests'; items: SellerRequestItemRecord[] }
  | { kind: 'conversations'; items: SellerConversationItemRecord[] }
  | { kind: 'quotes'; items: SellerQuoteItemRecord[] }
  | { kind: 'quote_draft'; draft: SellerQuoteDraftRecord }
  | { kind: 'order_update'; order: SellerOrderUpdateRecord }
  | { kind: 'follow_up'; followUp: SellerFollowUpRecord }
  | { kind: 'document'; document: SellerDocumentRecord }
  | { kind: 'note'; note: SellerNoteRecord }
  | { kind: 'assign'; assign: SellerAssignRecord }
  | { kind: 'pay_commissions'; pay: SellerPayCommissionsRecord }
  | { kind: 'invite'; invite: SellerInviteRecord }
  | { kind: 'representation'; representation: SellerRepresentationRecord }
  | { kind: 'price_update'; priceUpdate: SellerPriceUpdateRecord }
  | { kind: 'clients'; items: { id: string; name: string; city?: string | null; openRequests: number; lastContactAt?: string | null }[] }
  | { kind: 'commissions'; items: SellerAdvisorCommissionItem[] };

/** Comisiones de un vendedor, para la tarjeta de ATARIA. */
export type SellerAdvisorCommissionItem = {
  sellerName: string;
  pendingLabel: string;
  paidLabel: string;
  count: number;
};

export type SellerAdvisorTurnRecord = {
  intent:
    | 'summary'
    | 'list_requests'
    | 'list_messages'
    | 'reply_message'
    | 'ask_about'
    | 'list_quotes'
    | 'draft_quote'
    | 'update_quote'
    | 'advance_order'
    | 'follow_up'
    | 'get_document'
    | 'client_note'
    | 'my_numbers'
    | 'operations'
    | 'reviews'
    | 'pay_commissions'
    | 'assign_request'
    | 'invite_seller'
    | 'representation'
    | 'update_price'
    | 'billing'
    | 'list_clients'
    | 'commissions'
    | 'help'
    | 'other';
  reply: string;
  cards: SellerAdvisorCardRecord[];
  /** Respuestas rápidas que ATARIA ofrece a continuación. */
  suggestions?: string[];
};

export type SellerAdvisorTurnPayload = {
  messages: { role: 'user' | 'assistant'; text: string }[];
  image?: { data: string; mediaType: 'image/jpeg' };
  document?: { data: string; mediaType: 'application/pdf'; name: string };
};

export type AdvisorSupplierSellersRecord = {
  supplierCompanyId: string;
  supplierName: string;
  sellers: Array<{ userId: string; name: string }>;
  /** El que ya lo atiende o el único que hay; null: tiene que elegir el comprador. */
  defaultSellerUserId: string | null;
};

export type AdvisorDispatchPayload = {
  lines: AdvisorLineRecord[];
  localityId?: string;
  buyerSaid?: string;
};

// ---------- Ubicacion, precios de referencia y calificaciones ----------

export type LocalityRecord = {
  id: string;
  name: string;
  department: string;
  province: string;
  latitude: number;
  longitude: number;
};

/** Datos fiscales y dirección que salen en los PDF de la empresa. */
export type CompanyDocumentDataRecord = {
  id: string;
  name: string;
  legalName: string | null;
  taxId: string | null;
  taxCondition: string | null;
  /** Cuándo ARCA confirmó el CUIT (null: sin verificar). */
  taxVerifiedAt?: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  logoUrl: string | null;
};

/** Datos de un CUIT según ARCA. */
export type ArcaPersonRecord = {
  taxId: string;
  legalName: string;
  personType: 'FISICA' | 'JURIDICA' | null;
  status: string | null;
  taxCondition: string;
  address: string | null;
  city: string | null;
  province: string | null;
  postalCode: string | null;
  activity: string | null;
};

export type CompanyDocumentDataPayload = Partial<
  Pick<CompanyDocumentDataRecord, 'legalName' | 'taxId' | 'taxCondition' | 'address'>
>;

export type DocumentPdfKind = 'request' | 'quote' | 'order';

export type CompanyLocationRecord = {
  id: string;
  city: string | null;
  province: string | null;
  localityId: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type ReferencePriceRecord = {
  id: string;
  companyId: string;
  category: string;
  productName: string;
  unitPrice: number;
  currency: 'ARS' | 'USD';
  unit: string;
  minQuantity: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ReferencePricePayload = {
  category: string;
  productName: string;
  unitPrice: number;
  currency?: 'ARS' | 'USD';
  unit?: string;
  minQuantity?: number | null;
  notes?: string | null;
};

export type SupplierRatingForBuyerRecord = {
  average: number | null;
  count: number;
  mine: { score: number; comment: string | null; updatedAt: string } | null;
  canRate: boolean;
};

export type ReceivedRatingsRecord = {
  average: number | null;
  count: number;
  distribution: Array<{ score: number; count: number }>;
  ratings: Array<{ id: string; score: number; comment: string | null; authorName: string; updatedAt: string }>;
};

export type ListConversationsParams = {
  contextType?: ConversationContextType;
  search?: string;
  from?: string;
  to?: string;
};

export type ListConversationMessagesParams = {
  search?: string;
  from?: string;
  to?: string;
};

export type SendConversationMessagePayload = {
  body?: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  attachmentSize?: number;
  attachmentBase64?: string;
  voiceNote?: boolean;
  attachmentDurationSec?: number;
};

/** Renglón que ATARIA detectó en el chat (sin precio). */
export type ChatQuoteDraftLine = {
  product: string;
  category: string;
  quantity: number | null;
  unit: string;
  specifications: string;
};

export type ChatQuoteDraftRecord = {
  buyerCompanyName: string;
  nothingRequested: boolean;
  summary: string;
  missing: string[];
  lines: ChatQuoteDraftLine[];
  deliveryLocation: string | null;
  conditions: string;
};

export type CreateChatQuotePayload = {
  title?: string;
  lines: {
    product: string;
    category?: string;
    quantity: number;
    unit?: string;
    specifications?: string;
    unitPrice: number;
    note?: string;
  }[];
  currency: 'ARS' | 'USD';
  leadTimeDays?: number;
  paymentTerms?: string;
  validUntil?: string;
  minimumOrder?: number;
  technicalComment?: string;
  deliveryLocation?: string;
};

export type ChatQuoteResult = {
  quoteId: string;
  requestId: string;
  amount: number | null;
  currency: string;
  title: string;
};

/** "Resolver con ATARIA": el link que abre ATARIA con el pedido del aviso (si lo tiene). */
export function notificationAtariaHref(notification: Pick<NotificationRecord, 'metadata'>) {
  const metadata = notification.metadata;
  if (!metadata || typeof metadata !== 'object') return null;
  const href = (metadata as { atariaHref?: unknown }).atariaHref;
  return typeof href === 'string' && href.startsWith('/dashboard/') ? href : null;
}

export type NotificationRecord = {
  id: string;
  userId: string;
  companyId: string;
  type: NotificationType;
  title: string;
  detail?: string | null;
  href?: string | null;
  metadata?: unknown;
  readAt?: string | null;
  emailStatus: NotificationEmailStatus;
  emailSentAt?: string | null;
  emailError?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type NotificationsResponse = {
  items: NotificationRecord[];
  unreadCount: number;
};

export type PushConfigResponse = {
  webPushEnabled: boolean;
  webPushPublicKey: string | null;
};

export type RegisterPushEndpointPayload = {
  channel: PushChannel;
  endpoint: string;
  payload?: Record<string, unknown>;
  userAgent?: string;
  deviceName?: string;
};

export type SupplierDirectoryRecord = {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  country: string;
  companyType: CompanyType;
  description: string | null;
  legalName: string | null;
  taxId: string | null;
  taxCondition: string | null;
  genericCode: string | null;
  supplierRole: SupplierRole | null;
  leadTimeDays: number | null;
  minimumOrder: number | null;
  tags: string[];
  /* Ficha ampliada. Todo opcional: la pantalla oculta lo que no este cargado.
     No hay telefono ni mail: el contacto va por el chat interno. */
  isVerified: boolean;
  logoUrl: string | null;
  about: string | null;
  foundedYear: number | null;
  employeeRange: string | null;
  certifications: string[];
  mainProducts: string[];
  capabilities: string[];
  categories: string[];
  logisticsSummary: string | null;
  financingSummary: string | null;
  /** Nivel del plan de posicionamiento (0 = sin plan). */
  featuredTier?: number;
};

/** Ficha propia de la empresa, tal como la edita su gerente. */
export type SupplierProfileRecord = {
  id: string;
  /** Mismo slug que usa el directorio: arma el link "Ver mi ficha". */
  slug: string;
  name: string;
  legalName: string | null;
  taxId: string | null;
  taxCondition: string | null;
  address?: string | null;
  city: string | null;
  country: string;
  type: CompanyType;
  logoUrl: string | null;
  supplierProfile: {
    genericCode: string | null;
    supplierRole: SupplierRole | null;
    leadTimeDays: number | null;
    minimumOrder: number | null;
    about: string | null;
    foundedYear: number | null;
    employeeRange: string | null;
    logisticsSummary: string | null;
    financingSummary: string | null;
    isVerified: boolean;
    certifications: string[];
    mainProducts: string[];
    capabilities: string[];
    categories: string[];
  } | null;
};

export type UpdateSupplierProfileInput = Partial<{
  genericCode: string;
  supplierRole: SupplierRole;
  legalName: string;
  taxId: string;
  taxCondition: string;
  address: string;
  leadTimeDays: number;
  minimumOrder: number;
  about: string;
  foundedYear: number;
  employeeRange: string;
  logisticsSummary: string;
  financingSummary: string;
  logoUrl: string;
  certifications: string[];
  mainProducts: string[];
  capabilities: string[];
  categories: string[];
}>;

export type RequestCatalogFieldType =
  | 'choices'
  | 'segmented'
  | 'input'
  | 'quantity'
  | 'uploader'
  | 'textarea';

export type RequestCatalogInputType = 'text' | 'date';

export type RequestCatalogFieldRecord = {
  id: string;
  label: string;
  type: RequestCatalogFieldType;
  options: string[];
  placeholder: string | null;
  helper: string | null;
  required: boolean;
  fullWidth: boolean;
  inputType: RequestCatalogInputType | null;
  /** Solo se pregunta si otro campo tiene alguno de estos valores. */
  showWhen?: { label: string; values: string[] } | null;
};

export type RequestCatalogCategoryRecord = {
  id: string;
  label: string;
  subtitle: string | null;
  imageSrc: string | null;
  imageClassName: string | null;
  searchKeywords: string[];
  fields: RequestCatalogFieldRecord[];
};

export type MarketplaceStatsRecord = {
  suppliersCount: number;
  buyersCount: number;
  requestsCount: number;
  ordersCount: number;
  topCategories: Array<{
    label: string;
    requestCount: number;
  }>;
};

/** El directorio no muestra los rubros ocultos entre lo que ofrece cada proveedor. */
function hideSupplierCategories(supplier: SupplierDirectoryRecord): SupplierDirectoryRecord {
  return {
    ...supplier,
    mainProducts: withoutHiddenCategories(supplier.mainProducts ?? []),
    categories: withoutHiddenCategories(supplier.categories ?? []),
  };
}

// ---- Billing / facturación de comisiones ----
export type BillingSettlementStatus = 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'VOID';
export type BillingCommissionStatus = 'PENDING' | 'CONFIRMED' | 'INVOICED' | 'PAID' | 'VOID' | 'ADJUSTED';
export type BillingPaymentStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'REFUNDED';
export type BillingPaymentMethod = 'MANUAL_TRANSFER' | 'MERCADOPAGO';
export type BillingPeriodStatus =
  | 'OPEN'
  | 'PROCESSING'
  | 'GENERATED'
  | 'ISSUED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'CLOSED'
  | 'CANCELLED';
export type BillingPayer = 'SUPPLIER' | 'BUYER';

export type BillingPaymentRecord = {
  id: string;
  settlementId: string;
  method: BillingPaymentMethod;
  status: BillingPaymentStatus;
  amount: number;
  currency: string;
  externalReference: string | null;
  receiptUrl: string | null;
  receiptName: string | null;
  receiptMimeType: string | null;
  receiptSize: number | null;
  registeredByUserId: string | null;
  confirmedByUserId: string | null;
  confirmedAt: string | null;
  paidAt: string | null;
  rejectedAt: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

export type BillingSettlementRecord = {
  id: string;
  periodId: string;
  companyId: string;
  currency: string;
  payer: BillingPayer;
  status: BillingSettlementStatus;
  documentNumber: string;
  operationsCount: number;
  baseTotal: number;
  commissionTotal: number;
  adjustmentsTotal: number;
  /** Cargos fijos del período (plan de posicionamiento). */
  chargesTotal?: number;
  grandTotal: number;
  dueAt: string | null;
  issuedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
  period?: { code: string } | null;
  payments?: BillingPaymentRecord[];
};

export type BillingCommissionRecord = {
  id: string;
  requestId: string;
  companyId: string;
  currency: string;
  payer: BillingPayer;
  status: BillingCommissionStatus;
  baseAmount: number;
  ratePercentSnapshot: number;
  commissionAmount: number;
  generatedAt: string;
  paidAt: string | null;
  request?: { id: string; title: string | null } | null;
};

export type BillingAdjustmentRecord = {
  id: string;
  settlementId: string;
  type: string;
  amount: number;
  reason: string | null;
  createdAt: string;
};

export type BillingChargeRecord = {
  id: string;
  companyId: string;
  periodCode: string;
  description: string;
  amount: number;
  currency: string;
  createdAt: string;
};

export type BillingSettlementDetail = BillingSettlementRecord & {
  charges?: BillingChargeRecord[];
  company?: { id: string; name: string; legalName: string | null; taxId: string | null } | null;
  commissions: BillingCommissionRecord[];
  adjustments: BillingAdjustmentRecord[];
  payments: BillingPaymentRecord[];
};

export type BillingPreviewGroup = {
  companyId: string;
  companyName: string;
  currency: string;
  payer: BillingPayer;
  operationsCount: number;
  baseTotal: number;
  commissionTotal: number;
  commissions: { requestId: string; generatedAt: string; baseAmount: number; commissionAmount: number }[];
  chargesTotal?: number;
  charges?: { companyId: string; description: string; amount: number; currency: string }[];
};

export type BillingPreview = {
  period: string;
  window: { startsAt: string; endsAt: string; dueAt: string };
  settlements: BillingPreviewGroup[];
  totalCommission: number;
  /** Cargos fijos (planes de posicionamiento) del período. */
  totalCharges?: number;
};

// ---- Vendedores: alta por la empresa ----

export type SellerInvitationResult = {
  userId: string;
  mode: 'invited' | 'added';
  inviteUrl: string | null;
  expiresAt: string | null;
  emailSent: boolean;
};

export type PasswordResetInfo = {
  email: string;
  firstName: string;
  expiresAt: string;
};

export type SellerInvitationInfo = {
  email: string;
  firstName: string;
  lastName: string;
  companyName: string;
  expiresAt: string;
};

// ---- Facturación de la empresa: lo pendiente de pagar a ATAR ----

export type BillingSummaryRecord = {
  canManage: boolean;
  pendingCount: number;
  unsettledCommissions: {
    id: string;
    request: { id: string; title: string } | null;
    baseAmount: number;
    ratePercent: number | null;
    amount: number;
    currency: string;
    generatedAt: string;
  }[];
  currentPlan: { planName: string; priceMonthly: number; currency: string; periodCode: string } | null;
  unsettledCharges: { id: string; description: string; amount: number; currency: string; periodCode: string }[];
  unpaidSettlements: {
    id: string;
    documentNumber: string;
    status: BillingSettlementStatus;
    grandTotal: number;
    currency: string;
    dueAt: string | null;
    periodCode: string | null;
  }[];
  upcomingTotals: Record<string, number>;
};

// ---- Monetización: comisiones en el precio y posicionamiento ----

export type FeeRatesRecord = {
  platformPercent: number;
  sellerPercent: number;
  currency: string;
  sellerUserId: string | null;
  sellerName: string | null;
};

export type CurrencyTotals = Record<string, number>;

export type SellerCommissionStatus = 'PENDING' | 'PAID' | 'VOID';

export type SellerCommissionRecord = {
  id: string;
  status: SellerCommissionStatus;
  amount: number;
  ratePercent: number;
  baseAmount: number;
  currency: string;
  paidAt: string | null;
  createdAt: string;
  seller: { id: string; name: string | null; email: string };
  request: { id: string; title: string };
  buyerCompany: { id: string; name: string } | null;
  quote: { id: string; amount: number | null; netAmount: number | null; currency: string };
};

export type SellerCommissionsResponse = {
  canManage: boolean;
  items: SellerCommissionRecord[];
  totals: { pending: CurrencyTotals; paid: CurrencyTotals };
  bySeller: { sellerUserId: string; name: string | null; pending: CurrencyTotals; paid: CurrencyTotals; count: number }[];
};

export type MonetizationOperation = {
  quoteId: string;
  quoteStatus: QuoteStatus;
  createdAt: string;
  updatedAt: string;
  request: { id: string; title: string; status: RequestStatus };
  buyerCompany: { id: string; name: string } | null;
  supplierCompany: { id: string; name: string } | null;
  seller: { id: string; name: string | null } | null;
  currency: string;
  netAmount: number | null;
  platformFeePercent: number | null;
  platformFeeAmount: number | null;
  sellerFeePercent: number | null;
  sellerFeeAmount: number | null;
  grossAmount: number | null;
  isAwarded: boolean;
  isCompleted: boolean;
  platformCommission: { id: string; status: BillingCommissionStatus; amount: number; settled: boolean } | null;
  sellerCommission: { id: string; status: SellerCommissionStatus; amount: number; paidAt: string | null } | null;
};

export type MonetizationOperationsResponse = {
  summary: {
    quotesCount: number;
    awardedCount: number;
    completedCount: number;
    quotedVolume: CurrencyTotals;
    gmv: CurrencyTotals;
    platformFeesEarned: CurrencyTotals;
    platformFeesProjected: CurrencyTotals;
    platformFeesCollected: CurrencyTotals;
    sellerFeesPending: CurrencyTotals;
    sellerFeesPaid: CurrencyTotals;
    activePlans: number;
    plansMrr: CurrencyTotals;
  };
  items: MonetizationOperation[];
};

export type FeeSettingsRecord = {
  isEnabled: boolean;
  platformFeePercent: number | null;
  platformRuleLabel: string | null;
  sellerCommissionPercent: number;
  sellerCommissionOptions: number[];
  /** Bonificacion al comprador por entrega recibida (la financia ATAR). */
  buyerBonusPercent: number;
};

// ---------------------------------------------------------------- operaciones
// Trazabilidad y cumplimiento de la orden: entregas parciales, recepcion
// (en la plataforma o por QR), facturas y comision por entrega.

export type DeliveryStatus = 'IN_TRANSIT' | 'RECEIVED' | 'RECEIVED_WITH_DIFFERENCES' | 'REJECTED';
export type OperationState = 'PENDING_APPROVAL' | 'IN_PREPARATION' | 'IN_TRANSIT' | 'PARTIAL' | 'COMPLETED';

export type OperationDocumentRecord = {
  id: string;
  kind: 'REMITO' | 'INVOICE' | 'CREDIT_NOTE' | 'RECEIPT_EVIDENCE';
  fileName: string;
  mimeType: string;
  size: number;
  deliveryId: string | null;
  uploadedVia: string | null;
  createdAt: string;
};

export type OperationLineRecord = {
  key: string;
  product: string;
  unit: string | null;
  ordered: number | null;
  dispatched: number;
  inTransit: number;
  received: number;
  rejected: number;
  missing: number;
  invoiced: number;
  pending: number;
  toDispatch: number | null;
  unitPrice: number | null;
  netUnitPrice?: number | null;
};

export type OperationDeliveryRecord = {
  id: string;
  code: string;
  sequence: number;
  status: DeliveryStatus;
  statusLabel: string;
  remitoNumber: string | null;
  notes: string | null;
  dispatchedAt: string;
  receivedAt: string | null;
  receivedByName: string | null;
  receivedByDni: string | null;
  receiptChannel: string | null;
  receiptNotes: string | null;
  receiptToken: string;
  items: Array<{
    lineKey: string;
    product: string;
    unit: string | null;
    dispatched: number;
    received: number | null;
    rejected: number | null;
  }>;
  documents: OperationDocumentRecord[];
};

export type OperationInvoiceRecord = {
  id: string;
  kind: 'INVOICE' | 'CREDIT_NOTE';
  number: string;
  issueDate: string | null;
  cae: string | null;
  currency: string;
  netAmount: number;
  taxAmount: number | null;
  totalAmount: number | null;
  referencesOrder: boolean;
  document: OperationDocumentRecord | null;
  items: Array<{ lineKey: string | null; description: string; quantity: number | null; unitPrice: number | null }>;
  createdAt: string;
};

export type OperationAlertRecord = {
  code: string;
  severity: 'info' | 'warning' | 'danger';
  message: string;
  adminOnly?: boolean;
};

export type OperationTrackingRecord = {
  requestId: string;
  title: string;
  traceCode: string | null;
  quoteCode: string | null;
  orderCode: string | null;
  orderNumber: string;
  buyerOrderNumber: string | null;
  legend: string | null;
  requestStatus: RequestStatus;
  fulfillmentStatus: OrderFulfillmentStatus;
  promisedDate: string | null;
  currency: string;
  buyer: { id: string; name: string };
  supplier: { id: string; name: string };
  viewer: { buyer: boolean; supplier: boolean; admin: boolean };
  state: OperationState;
  stateLabel: string;
  delayed: boolean;
  percent: number;
  orderedValue: number | null;
  receivedValue: number;
  invoicedNet: number;
  lines: OperationLineRecord[];
  deliveries: OperationDeliveryRecord[];
  invoices: OperationInvoiceRecord[];
  alerts: OperationAlertRecord[];
  commission?: {
    ratePercent: number | null;
    potential: number | null;
    generated: number;
    pending: number | null;
    currency: string;
  };
  bonus?: { amount: number; currency: string };
};

export type OperationFilePayload = { name: string; mimeType: string; data: string };

export type ReceiptOutcome = 'OK' | 'DIFFERENCES' | 'REJECTED';

export type ConfirmReceiptPayload = {
  outcome: ReceiptOutcome;
  items?: Array<{ lineKey: string; received: number; rejected: number }>;
  receiverName?: string;
  receiverDni?: string;
  notes?: string;
  evidence?: OperationFilePayload;
};

export type InvoiceDraftRecord = {
  kind: 'INVOICE' | 'CREDIT_NOTE';
  number: string;
  issueDate: string | null;
  cae: string | null;
  supplierTaxId: string | null;
  buyerTaxId: string | null;
  currency: string;
  netAmount: number | null;
  taxAmount: number | null;
  totalAmount: number | null;
  referencesOrder: boolean;
  items: Array<{ lineKey: string | null; description: string; quantity: number | null; unitPrice: number | null }>;
};

export type InvoiceReadRecord = { documentId: string; warning: string | null; draft: InvoiceDraftRecord };

export type RegisterInvoicePayload = {
  kind: 'INVOICE' | 'CREDIT_NOTE';
  number: string;
  issueDate?: string;
  cae?: string;
  supplierTaxId?: string;
  buyerTaxId?: string;
  currency: string;
  netAmount: number;
  taxAmount?: number;
  totalAmount?: number;
  referencesOrder?: boolean;
  documentId?: string;
  items?: Array<{ lineKey?: string | null; description: string; quantity?: number | null; unitPrice?: number | null }>;
};

export type PublicReceiptRecord = {
  code: string;
  orderCode: string | null;
  buyerOrderNumber: string | null;
  title: string;
  buyerName: string;
  supplierName: string;
  remitoNumber: string | null;
  dispatchedAt: string;
  status: DeliveryStatus;
  statusLabel: string;
  receivedAt: string | null;
  receivedByName: string | null;
  items: Array<{
    lineKey: string;
    product: string;
    unit: string | null;
    dispatched: number;
    received: number | null;
    rejected: number | null;
  }>;
};

export type OperationsOverviewRow = {
  requestId: string;
  traceCode: string | null;
  title: string;
  buyer: string;
  supplier: string;
  currency: string;
  orderValue: number;
  receivedValue: number;
  percent: number;
  state: OperationState;
  stateLabel: string;
  delayed: boolean;
  commissionPotential: number;
  commissionGenerated: number;
  buyerBonus: number;
  alerts: number;
  alertMessages: string[];
  promisedDate: string | null;
  issuedAt: string;
};

export type OperationsOverviewRecord = {
  rows: OperationsOverviewRow[];
  totals: Array<{
    currency: string;
    operations: number;
    confirmed: number;
    accepted: number;
    pending: number;
    commissionPotential: number;
    commissionGenerated: number;
    commissionPending: number;
    buyerBonus: number;
  }>;
};

export type PositioningPlanRecord = {
  id: string;
  code: string;
  name: string;
  tagline: string | null;
  tier: number;
  priceMonthly: number;
  currency: string;
  features: string[];
  isActive: boolean;
  sortOrder: number;
};

export type PositioningCurrentPlan = {
  subscriptionId: string;
  planId: string;
  planName: string;
  tier: number;
  priceMonthly: number;
  currency: string;
  startedAt: string;
};

export type PositioningOverview = {
  plans: Omit<PositioningPlanRecord, 'isActive' | 'sortOrder'>[];
  current: PositioningCurrentPlan | null;
  canManage: boolean;
  maxPromotedSlots: number;
  companyName: string | null;
};

export type PositioningAdminOverview = {
  plans: (PositioningPlanRecord & { activeCount: number })[];
  subscriptions: {
    id: string;
    companyId: string;
    companyName: string;
    city: string | null;
    planName: string;
    tier: number;
    status: 'ACTIVE' | 'CANCELLED';
    priceMonthly: number;
    currency: string;
    startedAt: string;
    cancelledAt: string | null;
  }[];
  mrr: { currency: string; amount: number }[];
  billed: { currency: string; amount: number; charges: number }[];
};

export type UpdatePositioningPlanPayload = Partial<Pick<PositioningPlanRecord, 'name' | 'tagline' | 'priceMonthly' | 'features' | 'isActive'>>;

export type BillingGenerateResult = {
  period: string;
  settlements: string[];
  settlementsCount: number;
  commissionsProcessed: number;
  skipped: number;
};

export type BillingAdminPaymentRecord = BillingPaymentRecord & {
  settlement?: {
    id: string;
    documentNumber: string;
    companyId: string;
    grandTotal: number;
    currency: string;
  } | null;
};

export type RegisterPaymentPayload = {
  amount: number;
  receiptName: string;
  receiptMimeType?: string;
  receiptSize?: number;
  receiptBase64: string;
  note?: string;
};

export type BillingReceiptFile = { name: string; mimeType: string; base64: string };

export type BillingOverviewCurrency = {
  currency: string;
  billed: number;
  collected: number;
  pending: number;
  overdue: number;
  settlements: number;
};

export type BillingOverview = {
  currencies: BillingOverviewCurrency[];
  pendingPaymentsToValidate: number;
};

export type BillingReconciliation = {
  period: string;
  periodStatus: string;
  commissionCount: number;
  settlementCount: number;
  commissionTotal: number;
  settledTotal: number;
  collectedTotal: number;
  balanced: boolean;
  issues: {
    confirmedUnsettled: { commissionId: string; requestId: string; amount: number }[];
    mismatchedSettlements: { documentNumber: string; grandTotal: number; expected: number }[];
  };
};

export type BillingReminderResult = { scanned: number; dueSoon: number; overdue: number };

// ---- Admin de plataforma: analítica de proveedores/compradores ----
export type AdminCompanyRankRow = {
  companyId: string;
  name: string;
  legalName: string | null;
  taxId: string | null;
  operationsCount: number;
  salesVolume: number;
  commissionTotal: number;
  currency: string;
};

export type AdminTransaction = {
  requestId: string;
  title: string;
  counterpartyName: string;
  products: string[];
  saleAmount: number;
  commissionAmount: number;
  currency: string;
  commissionStatus: BillingCommissionStatus;
  settlementNumber?: string | null;
  date: string;
};

export type AdminCompanyDetail = {
  company: {
    id: string;
    name: string;
    legalName: string | null;
    taxId: string | null;
    city: string | null;
    country: string;
  };
  totals: { operationsCount: number; salesVolume: number; commissionTotal: number };
  transactions: AdminTransaction[];
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? '/api';

export const ACTIVE_COMPANY_STORAGE_KEY = 'atar.activeCompanyId';

/**
 * Empresa con la que el usuario esta trabajando. Un vendedor puede representar
 * a varias proveedoras: el valor viaja en cada request como `x-company-id`
 * para que la API devuelva solo el contexto de esa empresa.
 */
let activeCompanyId: string | null = null;

export function setActiveCompanyId(companyId: string | null) {
  activeCompanyId = companyId;

  if (typeof window === 'undefined') {
    return;
  }

  if (companyId) {
    window.localStorage.setItem(ACTIVE_COMPANY_STORAGE_KEY, companyId);
  } else {
    window.localStorage.removeItem(ACTIVE_COMPANY_STORAGE_KEY);
  }
}

export function getActiveCompanyId(): string | null {
  if (activeCompanyId) {
    return activeCompanyId;
  }

  if (typeof window === 'undefined') {
    return null;
  }

  activeCompanyId = window.localStorage.getItem(ACTIVE_COMPANY_STORAGE_KEY);
  return activeCompanyId;
}

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function parseResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    const message =
      typeof payload === 'string'
        ? payload
        : payload.message || payload.error || 'No se pudo completar la solicitud.';

    throw new ApiError(Array.isArray(message) ? message.join(', ') : message, response.status);
  }

  return payload as T;
}

/**
 * Cache de lecturas en el navegador.
 *
 * - Deduplicación: si dos partes de la pantalla piden lo mismo a la vez (el
 *   menú y la página, por ejemplo), sale UNA sola llamada.
 * - Cache corto (CACHE_TTL_MS) solo para datos que cambian poco, así navegar
 *   entre secciones no vuelve a esperar a la API. Cualquier escritura
 *   (POST/PUT/PATCH/DELETE) lo vacía, para no mostrar datos viejos después de
 *   una acción. Lo que llega en tiempo real (chat, notificaciones) no se cachea.
 */
const CACHE_TTL_MS = 15_000;
const CACHEABLE_PREFIXES = [
  '/auth/me',
  '/companies/workspaces',
  '/companies/profile',
  '/companies/team',
  '/companies/metrics',
  '/companies/customers',
  '/requests/inbox',
  '/requests/open',
  '/quotes/mine',
  '/positioning',
  '/billing/fee-rates',
  '/catalog/',
  '/users/suppliers',
];
const inflightReads = new Map<string, Promise<unknown>>();
const cachedReads = new Map<string, { at: number; data: unknown }>();

/** Vacía el cache de lecturas (se llama solo ante cualquier escritura). */
export function invalidateApiCache() {
  cachedReads.clear();
}

async function request<T>(path: string, init?: RequestInit, token?: string): Promise<T> {
  const method = (init?.method ?? 'GET').toUpperCase();
  if (method !== 'GET') {
    invalidateApiCache();
    try {
      return await rawRequest<T>(path, init, token);
    } finally {
      // Lo que se haya leído mientras tanto también puede estar viejo.
      invalidateApiCache();
    }
  }

  const headers = init?.headers as Record<string, string> | undefined;
  const key = [path, token ?? '', headers?.['X-Company-Id'] ?? getActiveCompanyId() ?? ''].join('|');
  const cacheable = CACHEABLE_PREFIXES.some((prefix) => path.startsWith(prefix));
  if (cacheable) {
    const hit = cachedReads.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
      return hit.data as T;
    }
  }
  const pending = inflightReads.get(key);
  if (pending) {
    return pending as Promise<T>;
  }
  const promise = rawRequest<T>(path, init, token)
    .then((data) => {
      if (cacheable) cachedReads.set(key, { at: Date.now(), data });
      return data;
    })
    .finally(() => {
      inflightReads.delete(key);
    });
  inflightReads.set(key, promise);
  return promise;
}

async function rawRequest<T>(path: string, init?: RequestInit, token?: string): Promise<T> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(getActiveCompanyId() ? { 'X-Company-Id': getActiveCompanyId() as string } : {}),
        ...(init?.headers ?? {}),
      },
      cache: 'no-store',
    });

    return parseResponse<T>(response);
  } catch (error) {
    const hint = `No se pudo conectar a la API (${API_URL}). Asegurate de levantar @atar/api y/o configurar NEXT_PUBLIC_API_URL correctamente.`;
    throw new ApiError(error instanceof Error ? `${hint} ${error.message}` : hint, 0);
  }
}

/** Baja un PDF de la API (documentos) como Blob, con su nombre de archivo. */
async function fetchPdf(path: string, method: 'GET' | 'POST', token: string, fallbackName: string) {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(getActiveCompanyId() ? { 'X-Company-Id': getActiveCompanyId() as string } : {}),
    },
    cache: 'no-store',
  });
  if (!response.ok) {
    await parseResponse(response);
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
  return { blob: await response.blob(), fileName };
}

function buildQuery(params?: Record<string, string | undefined>) {
  if (!params) {
    return '';
  }

  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) {
      searchParams.set(key, value);
    }
  }

  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

export const atarApi = {
  login(payload: LoginPayload) {
    return request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  register(payload: RegisterPayload) {
    return request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  me(token: string) {
    return request<AuthUser>('/auth/me', undefined, token);
  },
  getSuppliers(token: string) {
    return request<SupplierDirectoryRecord[]>('/users/suppliers', undefined, token).then((list) => list.map(hideSupplierCategories));
  },
  getMarketplaceSuppliers() {
    return request<SupplierDirectoryRecord[]>('/catalog/suppliers').then((list) => list.map(hideSupplierCategories));
  },
  getMarketplaceStats() {
    return request<MarketplaceStatsRecord>('/catalog/stats');
  },
  getRequestCategories() {
    // El catálogo de rubros (nombres, preguntas de especificaciones e íconos)
    // vive en el frontend: lib/request-catalog-fallback. Así se ve igual en
    // cualquier entorno, sin depender de lo que tenga cargado cada base. Ya
    // viene sin los rubros ocultos (ver hidden-categories).
    return Promise.resolve<RequestCatalogCategoryRecord[]>(FALLBACK_REQUEST_CATEGORIES);
  },
  getMarketplaceSupplierBySlug(slug: string) {
    return request<SupplierDirectoryRecord>(`/catalog/suppliers/${slug}`).then(hideSupplierCategories);
  },
  getBuyerRequests(token: string) {
    return request<RequestRecord[]>('/requests/mine', undefined, token);
  },
  createRequest(payload: CreateRequestPayload, token: string) {
    return request<RequestRecord>('/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  updateRequest(requestId: string, payload: CreateRequestPayload, token: string) {
    return request<RequestRecord>(`/requests/${requestId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }, token);
  },
  getRequestDetail(requestId: string, token: string) {
    return request<RequestRecord>(`/requests/${requestId}`, undefined, token);
  },
  deleteRequest(requestId: string, token: string) {
    return request<{ id: string; deleted: boolean }>(`/requests/${requestId}`, {
      method: 'DELETE',
    }, token);
  },
  /** Ajuste puntual (cantidades o fecha de entrega) de una solicitud abierta. */
  adjustRequest(
    requestId: string,
    payload: { dueDate?: string; items?: { requestItemId: string; quantity: number }[] },
    token: string,
  ) {
    return request<RequestRecord>(`/requests/${requestId}/adjust`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  cancelRequest(requestId: string, token: string) {
    return request<RequestRecord>(`/requests/${requestId}/cancel`, {
      method: 'POST',
    }, token);
  },
  getRequestQuotes(requestId: string, token: string) {
    return request<QuoteRecord[]>(`/requests/${requestId}/quotes`, undefined, token);
  },
  awardQuote(requestId: string, payload: AwardQuotePayload, token: string) {
    return request<RequestRecord>(`/requests/${requestId}/award`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  progressRequest(requestId: string, payload: ProgressRequestPayload, token: string) {
    return request<RequestRecord>(`/requests/${requestId}/progress`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  upsertOrder(requestId: string, payload: UpsertOrderPayload, token: string) {
    return request<RequestRecord>(`/requests/${requestId}/order`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  updateFulfillment(requestId: string, payload: UpdateFulfillmentPayload, token: string) {
    return request<RequestRecord>(`/requests/${requestId}/order/fulfillment`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  getOpenRequests(token: string) {
    return request<RequestRecord[]>('/requests/open', undefined, token);
  },

  /* ---------- Capa comercial del proveedor ---------- */

  getWorkspaces(token: string) {
    return request<WorkspaceRecord[]>('/companies/workspaces', undefined, token);
  },
  getSupplierInbox(query: InboxQuery | undefined, token: string) {
    const search = buildQuery({
      status: query?.status,
      sellerUserId: query?.sellerUserId,
      search: query?.search?.trim() || undefined,
      privateOnly: query?.privateOnly ? 'true' : undefined,
    });

    return request<RequestAssignmentRecord[]>(`/requests/inbox${search}`, undefined, token);
  },
  getRequestAssignment(requestId: string, token: string) {
    return request<RequestAssignmentRecord>(`/requests/${requestId}/assignment`, undefined, token);
  },
  assignRequest(
    requestId: string,
    payload: { sellerUserId: string | null; notes?: string },
    token: string,
  ) {
    return request<RequestAssignmentRecord>(`/requests/${requestId}/assign`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  /**
   * Equipo de la empresa activa. `companyId` permite pedir el equipo de otra
   * de las empresas del usuario sin cambiar el workspace (filtro de stats).
   */
  getSupplierTeam(token: string, companyId?: string) {
    return request<TeamMemberRecord[]>(
      '/companies/team',
      companyId ? { headers: { 'X-Company-Id': companyId } } : undefined,
      token,
    );
  },
  /** Publico: lo usa el registro de vendedores para elegir su empresa. */
  getSupplierDirectory(search: string | undefined) {
    return request<SupplierDirectoryCompany[]>(
      `/public/companies/suppliers${buildQuery({ search: search?.trim() || undefined })}`,
    );
  },
  approveTeamMember(userId: string, token: string) {
    return request<{ userId: string; status: string }>(`/companies/team/${userId}/approve`, {
      method: 'POST',
    }, token);
  },
  /** El dueño da de alta a un vendedor con su email. */
  createSeller(payload: { email: string; firstName: string; lastName: string }, token: string) {
    return request<SellerInvitationResult>('/companies/team/sellers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  resendSellerInvitation(userId: string, token: string) {
    return request<SellerInvitationResult>(`/companies/team/${userId}/invitation`, { method: 'POST' }, token);
  },
  /** Público: datos del link de invitación del vendedor. */
  getSellerInvitation(invitationToken: string) {
    return request<SellerInvitationInfo>(`/auth/invitations/${encodeURIComponent(invitationToken)}`);
  },
  /** Público: el vendedor elige su contraseña y queda logueado. */
  acceptSellerInvitation(invitationToken: string, password: string) {
    return request<AuthResponse>(`/auth/invitations/${encodeURIComponent(invitationToken)}/accept`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },
  /** Público: pide el link de "olvidé mi contraseña" (responde igual exista o no la cuenta). */
  requestPasswordReset(email: string) {
    return request<{ ok: boolean }>('/auth/password/forgot', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },
  /** Público: datos del link de recuperación (o error si venció / ya se usó). */
  getPasswordReset(resetToken: string) {
    return request<PasswordResetInfo>(`/auth/password/reset/${encodeURIComponent(resetToken)}`);
  },
  /** Público: guarda la nueva contraseña y deja la sesión iniciada. */
  resetPassword(resetToken: string, password: string) {
    return request<AuthResponse>(`/auth/password/reset/${encodeURIComponent(resetToken)}`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },
  /** Todos los numeritos del menú del proveedor en una sola llamada. */
  getSupplierCounters(token: string) {
    return request<{
      openRequestsCount: number;
      myQuotesCount: number;
      activeOrdersCount: number;
      unreadMessagesCount: number;
      unreadNotificationsCount: number;
      billingPendingCount: number;
      orderSteps?: SupplierOrderFacts[];
    }>('/dashboard/supplier-counters', undefined, token);
  },
  getBillingSummary(token: string) {
    return request<BillingSummaryRecord>('/billing/me/summary', undefined, token);
  },
  removeTeamMember(userId: string, token: string) {
    return request<{ userId: string; removed: boolean }>(`/companies/team/${userId}`, {
      method: 'DELETE',
    }, token);
  },
  /** Ficha publica de la empresa activa, para editarla. */
  getOwnSupplierProfile(token: string) {
    return request<SupplierProfileRecord>('/companies/profile', undefined, token);
  },
  updateOwnSupplierProfile(payload: UpdateSupplierProfileInput, token: string) {
    return request<unknown>('/companies/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },
  getSupplierMetrics(token: string) {
    return request<SupplierMetricsRecord>('/companies/metrics', undefined, token);
  },
  /* ---------- Representacion: vendedor <-> empresa ---------- */

  /** Perfil del vendedor: invitaciones recibidas y pedidos que mando. */
  getSellerRepresentation(token: string) {
    return request<RepresentationInboxRecord>('/representation/seller', undefined, token);
  },
  /** Equipo de la empresa activa: pedidos recibidos e invitaciones enviadas. */
  getCompanyRepresentation(token: string) {
    return request<RepresentationInboxRecord>('/representation/company', undefined, token);
  },
  getRepresentableCompanies(search: string | undefined, token: string) {
    return request<RepresentationCompanyOption[]>(
      `/representation/companies${buildQuery({ search: search?.trim() || undefined })}`,
      undefined,
      token,
    );
  },
  searchSellersToInvite(search: string, token: string) {
    return request<RepresentationSellerOption[]>(
      `/representation/sellers${buildQuery({ search: search.trim() })}`,
      undefined,
      token,
    );
  },
  requestRepresentation(payload: { companyId: string; message?: string }, token: string) {
    return request<RepresentationRequestRecord>('/representation/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  inviteSeller(
    payload: { sellerUserId?: string; email?: string; message?: string },
    token: string,
  ) {
    return request<RepresentationRequestRecord>('/representation/invitations', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  respondRepresentation(
    requestId: string,
    action: 'accept' | 'reject' | 'cancel',
    token: string,
  ) {
    return request<RepresentationRequestRecord>(`/representation/requests/${requestId}/${action}`, {
      method: 'POST',
    }, token);
  },

  /** Consolidado de todas las empresas del vendedor (stats generales). */
  getSupplierMetricsOverview(token: string) {
    return request<SupplierMetricsOverviewRecord>('/companies/metrics/overview', undefined, token);
  },
  getSupplierCustomers(token: string) {
    return request<CustomerRecord[]>('/companies/customers', undefined, token);
  },
  getSupplierCustomerDetail(buyerCompanyId: string, token: string) {
    return request<CustomerDetailRecord>(`/companies/customers/${buyerCompanyId}`, undefined, token);
  },
  getCustomerNotes(buyerCompanyId: string, token: string) {
    return request<CustomerNoteRecord[]>(`/companies/customers/${buyerCompanyId}/notes`, undefined, token);
  },
  addCustomerNote(buyerCompanyId: string, body: string, token: string) {
    return request<CustomerNoteRecord>(`/companies/customers/${buyerCompanyId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }, token);
  },
  deleteCustomerNote(buyerCompanyId: string, noteId: string, token: string) {
    return request<{ deleted: boolean }>(`/companies/customers/${buyerCompanyId}/notes/${noteId}`, { method: 'DELETE' }, token);
  },
  getCommercialOpportunities(token: string) {
    return request<CommercialOpportunityRecord[]>('/companies/opportunities', undefined, token);
  },
  getOrCreateRequestConversation(requestId: string, token: string) {
    return request<ConversationRecord>(`/conversations/request/${requestId}`, {
      method: 'POST',
    }, token);
  },
  getSupplierQuotes(token: string) {
    return request<QuoteRecord[]>('/quotes/mine', undefined, token);
  },
  getBuyerQuotes(token: string) {
    return request<QuoteRecord[]>('/quotes/buyer/mine', undefined, token);
  },
  getNotifications(
    params: {
      unreadOnly?: boolean;
      limit?: number;
    } | undefined,
    token: string,
  ) {
    return request<NotificationsResponse>(
      `/notifications${buildQuery(
        params
          ? {
              unreadOnly: typeof params.unreadOnly === 'boolean' ? String(params.unreadOnly) : undefined,
              limit: typeof params.limit === 'number' ? String(params.limit) : undefined,
            }
          : undefined,
      )}`,
      undefined,
      token,
    );
  },
  markNotificationRead(notificationId: string, token: string) {
    return request<NotificationRecord>(`/notifications/${notificationId}/read`, {
      method: 'POST',
    }, token);
  },
  markAllNotificationsRead(token: string) {
    return request<NotificationsResponse>('/notifications/read-all', {
      method: 'POST',
    }, token);
  },
  getPushConfig(token: string) {
    return request<PushConfigResponse>('/notifications/push/config', undefined, token);
  },
  registerPushEndpoint(payload: RegisterPushEndpointPayload, token: string) {
    return request<{ id: string }>(`/notifications/push/register`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  removePushEndpoint(endpoint: string, token: string) {
    return request<{ ok: true }>(`/notifications/push/remove`, {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    }, token);
  },
  getQuoteDetail(quoteId: string, token: string) {
    return request<QuoteRecord>(`/quotes/${quoteId}`, undefined, token);
  },
  getConversations(params: ListConversationsParams | undefined, token: string) {
    return request<ConversationRecord[]>(
      `/conversations${buildQuery(
        params
          ? {
              contextType: params.contextType,
              search: params.search,
              from: params.from,
              to: params.to,
            }
          : undefined,
      )}`,
      undefined,
      token,
    );
  },
  getConversation(conversationId: string, params: ListConversationMessagesParams | undefined, token: string) {
    return request<ConversationRecord>(
      `/conversations/${conversationId}${buildQuery(
        params
          ? {
              search: params.search,
              from: params.from,
              to: params.to,
            }
          : undefined,
      )}`,
      undefined,
      token,
    );
  },
  getConversationContacts(token: string) {
    return request<SupplierContactRecord[]>('/conversations/contacts', undefined, token);
  },
  getOrCreateDirectConversation(companyId: string, token: string) {
    return request<ConversationRecord>('/conversations/direct', {
      method: 'POST',
      body: JSON.stringify({ companyId }),
    }, token);
  },
  getOrCreateProductConversation(payload: CreateProductConversationPayload, token: string) {
    return request<ConversationRecord>('/conversations/product', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  /** El comprador abre (o retoma) una consulta general con una empresa proveedora. */
  getOrCreateSupplierInquiry(companyId: string, token: string) {
    return request<ConversationRecord>('/conversations/supplier', {
      method: 'POST',
      body: JSON.stringify({ companyId }),
    }, token);
  },
  getAssistantStatus(token: string) {
    return request<AssistantStatusRecord>('/assistant/status', undefined, token);
  },
  assistantTurn(payload: AssistantTurnPayload, token: string) {
    return request<AssistantTurnRecord>('/assistant/turn', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  assistantTranscribe(payload: { audioBase64: string; mimeType: string }, token: string) {
    return request<{ text: string }>('/assistant/transcribe', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  assistantSpeak(text: string, token: string) {
    return request<{ audioBase64: string; mimeType: string }>('/assistant/speak', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }, token);
  },
  advisorTurn(payload: AdvisorTurnPayload, token: string) {
    return request<AdvisorTurnRecord>('/assistant/advisor/turn', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  advisorRank(payload: { lines: AdvisorLineRecord[]; ranking: AdvisorRanking; localityId?: string }, token: string) {
    return request<AdvisorRankRecord>('/assistant/advisor/rank', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  advisorOptions(payload: { lines: AdvisorLineRecord[]; localityId?: string }, token: string) {
    return request<AdvisorOptionsResultRecord>('/assistant/advisor/options', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  advisorMySellers(token: string) {
    return request<AdvisorBuyerSellerRecord[]>('/assistant/advisor/my-sellers', undefined, token);
  },
  advisorSendToSeller(payload: AdvisorDispatchPayload & { supplierCompanyId: string; sellerUserId?: string }, token: string) {
    return request<AdvisorDispatchRecord>('/assistant/advisor/send-to-seller', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  /** ATARIA de ventas: resumen del día (ver docs/ataria-ventas.md). */
  /** Inicio de ATARIA: pendientes del comprador o del proveedor/vendedor. */
  getHomeBriefing(side: 'buyer' | 'supplier', token: string) {
    return request<HomeBriefingRecord>(`/assistant/home/${side}`, undefined, token);
  },
  sellerAdvisorSummary(token: string) {
    return request<SellerDailySummaryRecord>('/assistant/seller/summary', undefined, token);
  },
  /** ATARIA de ventas: Claude interpreta lo que pide el vendedor sobre sus datos. */
  sellerAdvisorInterpret(
    payload: { messages: { role: 'user' | 'assistant'; text: string }[]; context: SellerInterpretContext; refIds?: Record<string, string> },
    token: string,
  ) {
    return request<SellerInterpretRecord>('/assistant/seller/interpret', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  /** ATARIA de ventas: un turno de la conversación (ver docs/ataria-ventas.md). */
  sellerAdvisorTurn(payload: SellerAdvisorTurnPayload, token: string) {
    return request<SellerAdvisorTurnRecord>('/assistant/seller/turn', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  advisorSupplierSellers(supplierCompanyIds: string[], token: string) {
    return request<AdvisorSupplierSellersRecord[]>('/assistant/advisor/supplier-sellers', {
      method: 'POST',
      body: JSON.stringify({ supplierCompanyIds }),
    }, token);
  },
  advisorRequestQuotes(
    payload: AdvisorDispatchPayload & {
      supplierCompanyIds: string[];
      sellers?: Array<{ supplierCompanyId: string; sellerUserId: string }>;
    },
    token: string,
  ) {
    return request<AdvisorDispatchRecord>('/assistant/advisor/request-quotes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  searchLocalities(query: string) {
    return request<LocalityRecord[]>(`/locations/search${buildQuery({ q: query })}`);
  },
  /** ¿Está configurada la consulta a ARCA? */
  getArcaStatus(token: string) {
    return request<{ configured: boolean }>('/arca/status', undefined, token);
  },
  /** Verifica el CUIT con ARCA y guarda razón social, IVA y domicilio fiscal. */
  verifyCompanyTax(side: 'buyer' | 'supplier', taxId: string, token: string) {
    return request<{ company: CompanyDocumentDataRecord; person: ArcaPersonRecord }>(`/arca/verify-company?side=${side}`, {
      method: 'POST',
      body: JSON.stringify({ taxId }),
    }, token);
  },
  getDocumentData(side: 'buyer' | 'supplier', token: string) {
    return request<CompanyDocumentDataRecord>(`/companies/document-data?side=${side}`, undefined, token);
  },
  updateDocumentData(side: 'buyer' | 'supplier', payload: CompanyDocumentDataPayload, token: string) {
    return request<CompanyDocumentDataRecord>(`/companies/document-data?side=${side}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },
  /**
   * PDF de solicitud de pedido, cotización u orden de compra. `id` es el de
   * la solicitud (request/order) o el de la cotización (quote).
   */
  getDocumentPdf(kind: DocumentPdfKind, id: string, token: string) {
    const path = { request: 'requests', quote: 'quotes', order: 'orders' }[kind];
    return fetchPdf(`/documents/${path}/${encodeURIComponent(id)}`, 'GET', token, `${path}-${id}.pdf`);
  },
  /** El comprador emite la orden de compra; devuelve su PDF. */
  issueOrder(requestId: string, token: string) {
    invalidateApiCache();
    return fetchPdf(
      `/documents/orders/${encodeURIComponent(requestId)}/issue`,
      'POST',
      token,
      `orden-de-compra-${requestId}.pdf`,
    );
  },
  getCompanyLocation(side: 'buyer' | 'supplier', token: string) {
    return request<CompanyLocationRecord>(`/companies/location?side=${side}`, undefined, token);
  },
  setCompanyLocation(side: 'buyer' | 'supplier', localityId: string, token: string) {
    return request<CompanyLocationRecord>(`/companies/location?side=${side}`, {
      method: 'PUT',
      body: JSON.stringify({ localityId }),
    }, token);
  },
  listReferencePrices(token: string) {
    return request<ReferencePriceRecord[]>('/companies/reference-prices', undefined, token);
  },
  createReferencePrice(payload: ReferencePricePayload, token: string) {
    return request<ReferencePriceRecord>('/companies/reference-prices', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  updateReferencePrice(id: string, payload: ReferencePricePayload, token: string) {
    return request<ReferencePriceRecord>(`/companies/reference-prices/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },
  deleteReferencePrice(id: string, token: string) {
    return request<{ ok: true }>(`/companies/reference-prices/${id}`, { method: 'DELETE' }, token);
  },
  getSupplierRating(supplierCompanyId: string, token: string) {
    return request<SupplierRatingForBuyerRecord>(`/companies/${supplierCompanyId}/rating`, undefined, token);
  },
  rateSupplier(supplierCompanyId: string, payload: { score: number; comment?: string | null }, token: string) {
    return request<SupplierRatingForBuyerRecord>(`/companies/${supplierCompanyId}/rating`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }, token);
  },
  getReceivedRatings(token: string) {
    return request<ReceivedRatingsRecord>('/companies/ratings', undefined, token);
  },
  getOrCreateQuoteConversation(quoteId: string, token: string) {
    return request<ConversationRecord>(`/conversations/quote/${quoteId}`, {
      method: 'POST',
    }, token);
  },
  sendConversationMessage(conversationId: string, payload: SendConversationMessagePayload, token: string) {
    return request<ConversationRecord>(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  /** ATARIA lee el chat y propone los renglones de una cotización. */
  chatQuoteDraft(conversationId: string, token: string) {
    return request<ChatQuoteDraftRecord>(`/conversations/${conversationId}/quote-draft`, { method: 'POST' }, token);
  },
  /** El vendedor envía una cotización al cliente del chat. */
  createChatQuote(conversationId: string, payload: CreateChatQuotePayload, token: string) {
    return request<ChatQuoteResult>(`/conversations/${conversationId}/quote`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },
  markConversationRead(conversationId: string, token: string) {
    return request<{ conversationId: string; readAt: string }>(`/conversations/${conversationId}/read`, {
      method: 'POST',
    }, token);
  },
  createQuote(requestId: string, payload: CreateQuotePayload, token: string) {
    return request<QuoteRecord>(`/quotes/request/${requestId}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }, token);
  },

  // ---- Billing: empresa (cada empresa ve y paga solo lo suyo) ----
  getMySettlements(token: string) {
    return request<BillingSettlementRecord[]>('/billing/me/settlements', undefined, token);
  },
  getMySettlement(settlementId: string, token: string) {
    return request<BillingSettlementDetail>(`/billing/me/settlements/${settlementId}`, undefined, token);
  },
  payMySettlement(settlementId: string, payload: RegisterPaymentPayload, token: string) {
    return request<BillingPaymentRecord>(
      `/billing/me/settlements/${settlementId}/pay`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    );
  },

  // ---- Billing: administración de ATAR (solo admin de plataforma) ----
  previewBillingPeriod(code: string, token: string) {
    return request<BillingPreview>(`/billing/admin/periods/${code}/preview`, undefined, token);
  },
  generateBillingPeriod(code: string, token: string) {
    return request<BillingGenerateResult>(
      `/billing/admin/periods/${code}/generate`,
      { method: 'POST' },
      token,
    );
  },
  issueBillingPeriod(code: string, token: string) {
    return request<{ period: string; issued: number }>(
      `/billing/admin/periods/${code}/issue`,
      { method: 'POST' },
      token,
    );
  },
  listBillingPayments(status: BillingPaymentStatus | undefined, token: string) {
    return request<BillingAdminPaymentRecord[]>(
      `/billing/admin/payments${buildQuery(status ? { status } : undefined)}`,
      undefined,
      token,
    );
  },
  getBillingPaymentReceipt(scope: 'admin' | 'me', paymentId: string, token: string) {
    return request<BillingReceiptFile>(`/billing/${scope}/payments/${paymentId}/receipt`, undefined, token);
  },
  confirmBillingPayment(paymentId: string, token: string) {
    return request<BillingPaymentRecord>(
      `/billing/admin/payments/${paymentId}/confirm`,
      { method: 'POST' },
      token,
    );
  },
  rejectBillingPayment(paymentId: string, reason: string, token: string) {
    return request<BillingPaymentRecord>(
      `/billing/admin/payments/${paymentId}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      token,
    );
  },
  getBillingOverview(token: string) {
    return request<BillingOverview>('/billing/admin/overview', undefined, token);
  },
  getBillingReconciliation(code: string, token: string) {
    return request<BillingReconciliation>(`/billing/admin/reconciliation/${code}`, undefined, token);
  },
  runBillingReminders(token: string) {
    return request<BillingReminderResult>('/billing/admin/reminders/run', { method: 'POST' }, token);
  },
  // ---- Monetización ----
  getFeeRates(params: { requestId?: string; currency?: string }, token: string) {
    return request<FeeRatesRecord>(`/billing/fee-rates${buildQuery(params)}`, undefined, token);
  },
  getSellerCommissions(token: string) {
    return request<SellerCommissionsResponse>('/billing/seller-commissions', undefined, token);
  },
  markSellerCommissionPaid(id: string, token: string) {
    return request<SellerCommissionRecord>(`/billing/seller-commissions/${id}/paid`, { method: 'POST' }, token);
  },
  getMonetizationOperations(params: { from?: string; to?: string; supplierCompanyId?: string }, token: string) {
    return request<MonetizationOperationsResponse>(`/billing/admin/operations${buildQuery(params)}`, undefined, token);
  },
  getFeeSettings(token: string) {
    return request<FeeSettingsRecord>('/billing/admin/fee-settings', undefined, token);
  },
  updateFeeSettings(sellerCommissionPercent: number, token: string) {
    return request<FeeSettingsRecord>(
      '/billing/admin/fee-settings',
      { method: 'PATCH', body: JSON.stringify({ sellerCommissionPercent }) },
      token,
    );
  },
  updateBuyerBonus(buyerBonusPercent: number, token: string) {
    return request<FeeSettingsRecord>(
      '/billing/admin/fee-settings',
      { method: 'PATCH', body: JSON.stringify({ buyerBonusPercent }) },
      token,
    );
  },

  // ------------------------------------------------------------- operaciones
  getOperationTracking(requestId: string, token: string) {
    return request<OperationTrackingRecord>(`/operations/${encodeURIComponent(requestId)}/tracking`, undefined, token);
  },
  createDelivery(
    requestId: string,
    payload: {
      items: Array<{ lineKey: string; quantity: number }>;
      remitoNumber?: string;
      notes?: string;
      remito?: OperationFilePayload;
    },
    token: string,
  ) {
    return request<{ deliveryId: string; tracking: OperationTrackingRecord }>(
      `/operations/${encodeURIComponent(requestId)}/deliveries`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    );
  },
  attachRemito(deliveryId: string, file: OperationFilePayload, token: string) {
    return request<OperationTrackingRecord>(
      `/operations/deliveries/${encodeURIComponent(deliveryId)}/remito`,
      { method: 'POST', body: JSON.stringify({ file }) },
      token,
    );
  },
  confirmDelivery(deliveryId: string, payload: ConfirmReceiptPayload, token: string) {
    return request<OperationTrackingRecord>(
      `/operations/deliveries/${encodeURIComponent(deliveryId)}/receipt`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    );
  },
  closeOrderWithBalance(requestId: string, reason: string, token: string) {
    return request<OperationTrackingRecord>(
      `/operations/${encodeURIComponent(requestId)}/close`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      token,
    );
  },
  readInvoice(requestId: string, kind: 'INVOICE' | 'CREDIT_NOTE', file: OperationFilePayload, token: string) {
    return request<InvoiceReadRecord>(
      `/operations/${encodeURIComponent(requestId)}/invoices/read`,
      { method: 'POST', body: JSON.stringify({ kind, file }) },
      token,
    );
  },
  registerInvoice(requestId: string, payload: RegisterInvoicePayload, token: string) {
    return request<OperationTrackingRecord>(
      `/operations/${encodeURIComponent(requestId)}/invoices`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    );
  },
  deleteInvoice(invoiceId: string, token: string) {
    return request<OperationTrackingRecord>(
      `/operations/invoices/${encodeURIComponent(invoiceId)}`,
      { method: 'DELETE' },
      token,
    );
  },
  getOperationFile(documentId: string, token: string) {
    return fetchPdf(`/operations/documents/${encodeURIComponent(documentId)}`, 'GET', token, `archivo-${documentId}`);
  },
  getDeliveryPdf(deliveryId: string, token: string) {
    return fetchPdf(`/operations/deliveries/${encodeURIComponent(deliveryId)}/pdf`, 'GET', token, `despacho-${deliveryId}.pdf`);
  },
  getPublicReceipt(receiptToken: string) {
    return request<PublicReceiptRecord>(`/public/receipts/${encodeURIComponent(receiptToken)}`);
  },
  confirmPublicReceipt(receiptToken: string, payload: ConfirmReceiptPayload) {
    return request<PublicReceiptRecord>(`/public/receipts/${encodeURIComponent(receiptToken)}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getOperationsOverview(token: string) {
    return request<OperationsOverviewRecord>('/admin/operations', undefined, token);
  },
  runOperationsFollowUp(token: string) {
    return request<{ sent: number; details: string[] }>('/admin/operations/follow-up/run', { method: 'POST' }, token);
  },
  getPositioning(token: string) {
    return request<PositioningOverview>('/positioning', undefined, token);
  },
  subscribePositioning(planId: string, token: string) {
    return request<PositioningOverview>('/positioning/subscribe', { method: 'POST', body: JSON.stringify({ planId }) }, token);
  },
  cancelPositioning(token: string) {
    return request<PositioningOverview>('/positioning/cancel', { method: 'POST' }, token);
  },
  suggestPositioning(planId: string | undefined, token: string) {
    return request<{ notified: boolean }>('/positioning/suggest', { method: 'POST', body: JSON.stringify(planId ? { planId } : {}) }, token);
  },
  getPositioningAdmin(token: string) {
    return request<PositioningAdminOverview>('/positioning/admin', undefined, token);
  },
  updatePositioningPlan(planId: string, payload: UpdatePositioningPlanPayload, token: string) {
    return request<PositioningPlanRecord>(`/positioning/admin/plans/${planId}`, { method: 'PATCH', body: JSON.stringify(payload) }, token);
  },
  getAdminSuppliers(token: string) {
    return request<AdminCompanyRankRow[]>('/admin/suppliers', undefined, token);
  },
  getAdminSupplierDetail(companyId: string, token: string) {
    return request<AdminCompanyDetail>(`/admin/suppliers/${companyId}`, undefined, token);
  },
  getAdminBuyers(token: string) {
    return request<AdminCompanyRankRow[]>('/admin/buyers', undefined, token);
  },
  getAdminBuyerDetail(companyId: string, token: string) {
    return request<AdminCompanyDetail>(`/admin/buyers/${companyId}`, undefined, token);
  },
};

/**
 * Descarga un export CSV de facturación. No usa `request()` porque la respuesta
 * es un archivo, no JSON: baja el blob con el header de autorización.
 */
export async function downloadBillingCsv(
  kind: 'settlements' | 'commissions',
  period: string | undefined,
  token: string,
): Promise<Blob> {
  const query = period ? `?period=${encodeURIComponent(period)}` : '';
  const response = await fetch(`${API_URL}/billing/admin/export/${kind}.csv${query}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new ApiError('No se pudo exportar el CSV.', response.status);
  }
  return response.blob();
}

export const appConfig = {
  apiUrl: API_URL,
};
