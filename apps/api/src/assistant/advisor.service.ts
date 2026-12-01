import { BadRequestException, Injectable } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';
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
  Point,
  quoteRequestMessage,
  RankedSupplier,
  rankingOptions,
  RankingOptions,
  rankSuppliers,
  SupplierCandidate,
  SupplierSearchService,
} from './supplier-search';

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
    const lines = aiLines.length ? aiLines : state.lines;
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
    };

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

    const ranking =
      result.intent === 'show_ranking'
        ? (result.ranking ?? state.lastRanking)
        : null;
    const candidates = () => this.search.loadCandidates(buyerCompanyId);
    if (ranking) {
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

  private ranked(
    lines: OrderLine[],
    ranking: Ranking,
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

    const suppliers = rankSuppliers(lines, candidates, ranking, origin);
    if (suppliers.length === 0) {
      const missing =
        ranking === 'cheapest'
          ? 'cargó precios de referencia para esto'
          : ranking === 'top_rated'
            ? 'tiene calificaciones todavía'
            : 'cargó su ubicación todavía';
      return {
        ...result,
        suppliers,
        reply: `Encontré ${options.total} ${options.total === 1 ? 'proveedor' : 'proveedores'} de ${orderLabel(lines)}, pero ninguno ${missing}. Probá con otra opción.`,
      };
    }

    const where =
      ranking === 'nearest' && location ? ` a ${location.label}` : '';
    const intro =
      suppliers.length === 1
        ? `Este es el proveedor ${RANKING_LABEL[ranking].one}${where}`
        : `Estos son los ${suppliers.length} proveedores ${RANKING_LABEL[ranking].many}${where}`;
    return {
      ...result,
      suppliers,
      reply: `${intro}. Tocá Contactar vendedor en el que quieras y te preparo el mensaje con tu pedido.`,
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
