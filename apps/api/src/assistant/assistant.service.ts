import { BadRequestException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { CompanyType, MembershipRole } from '@prisma/client';
import * as z from 'zod';
import type { AuthUser } from '../auth/auth-user.interface';
import { CatalogService } from '../catalog/catalog.service';
import { resolveCompanyId } from '../common/workspace.util';
import { PrismaService } from '../prisma/prisma.service';
import { AssistantSpeakDto, AssistantTranscribeDto, AssistantTurnDto } from './dto/assistant.dto';
import { ElevenLabsClient } from './elevenlabs.client';
import {
  AssistantDelivery,
  AssistantDeliverySchema,
  AssistantItem,
  AssistantItemSchema,
  AssistantTurn,
  CatalogCategoryForPrompt,
  RequestAssistantAi,
} from './request-assistant.ai';

/** Rubros ocultos en la web (apps/web/src/lib/hidden-categories.ts): no se ofrecen. */
const HIDDEN_CATEGORIES = ['Polipropileno', 'Polietileno', 'Polímeros', 'Sacos'];

const RATE_LIMIT = { calls: 80, windowMs: 10 * 60 * 1000 };
const CATALOG_TTL_MS = 5 * 60 * 1000;

const EMPTY_DELIVERY: AssistantDelivery = { city: null, address: null, when: null, date: null, notes: null };

const StateSchema = z.object({
  items: z.array(AssistantItemSchema).max(50).default([]),
  delivery: AssistantDeliverySchema.default(EMPTY_DELIVERY),
});

export type NormalizedItem = {
  name: string;
  category: string;
  quantity: number | null;
  unit: string;
  specs: Record<string, string>;
  details: string;
};

export type SupplierMatch = {
  id: string;
  name: string;
  city: string | null;
  logoUrl: string | null;
  sellers: string[];
};

@Injectable()
export class AssistantService {
  private readonly calls = new Map<string, number[]>();
  private catalogCache: { at: number; value: CatalogCategoryForPrompt[] } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly ai: RequestAssistantAi,
    private readonly elevenLabs: ElevenLabsClient,
  ) {}

  status() {
    return {
      assistant: this.ai.isConfigured,
      transcription: this.elevenLabs.canTranscribe,
      voice: this.elevenLabs.canSpeak,
    };
  }

  async transcribe(user: AuthUser, dto: AssistantTranscribeDto, activeCompanyId?: string) {
    resolveCompanyId(user, MembershipRole.BUYER, activeCompanyId);
    this.consumeRateLimit(user.userId);
    const audio = Buffer.from(dto.audioBase64, 'base64');
    if (audio.length < 100) {
      throw new BadRequestException('El audio esta vacio.');
    }
    return { text: await this.elevenLabs.transcribe(audio, dto.mimeType.split(';')[0]) };
  }

  async speak(user: AuthUser, dto: AssistantSpeakDto, activeCompanyId?: string) {
    resolveCompanyId(user, MembershipRole.BUYER, activeCompanyId);
    this.consumeRateLimit(user.userId);
    const audio = await this.elevenLabs.speak(dto.text.trim());
    return { audioBase64: audio.toString('base64'), mimeType: 'audio/mpeg' };
  }

  async turn(user: AuthUser, dto: AssistantTurnDto, activeCompanyId?: string) {
    const buyerCompanyId = resolveCompanyId(user, MembershipRole.BUYER, activeCompanyId);
    const last = dto.messages[dto.messages.length - 1];
    if (last.role !== 'user') {
      throw new BadRequestException('El ultimo mensaje tiene que ser del comprador.');
    }
    const state = StateSchema.safeParse(dto.state ?? {});
    if (!state.success) {
      throw new BadRequestException('El pedido en curso tiene un formato invalido.');
    }
    this.consumeRateLimit(user.userId);

    const catalog = await this.getCatalog();
    const result = await this.ai.runTurn({
      catalog,
      history: dto.messages,
      state: state.data,
      image: dto.image,
      today: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date()),
    });

    const normalized = normalizeTurn(result, catalog);
    const supplierQuery = result.intent === 'contact_supplier' ? result.supplier_name?.trim() || null : null;
    const supplierMatches = supplierQuery ? await this.searchSuppliers(supplierQuery, buyerCompanyId) : null;

    return {
      intent: result.intent,
      reply: result.reply.trim(),
      readyToConfirm: result.ready_to_confirm && normalized.items.length > 0,
      imageUnreadable: result.image_unreadable,
      items: normalized.items,
      delivery: normalized.delivery,
      supplierQuery,
      supplierMatches,
    };
  }

  /**
   * Empresas proveedoras con algun proveedor o vendedor activo cuyo nombre se
   * parece a lo que dijo el comprador. Se compara sin acentos ni mayusculas
   * ("plasticos del sur" encuentra "Plásticos del Sur S.A.").
   */
  async searchSuppliers(query: string, excludeCompanyId?: string): Promise<SupplierMatch[]> {
    const companies = await this.prisma.company.findMany({
      where: {
        type: { in: [CompanyType.SUPPLIER, CompanyType.HYBRID] },
        ...(excludeCompanyId ? { id: { not: excludeCompanyId } } : {}),
        memberships: {
          some: { role: { in: [MembershipRole.SUPPLIER, MembershipRole.SELLER] }, user: { status: 'ACTIVE' } },
        },
      },
      select: {
        id: true,
        name: true,
        city: true,
        logoUrl: true,
        memberships: {
          where: { role: MembershipRole.SELLER, user: { status: 'ACTIVE' } },
          select: { user: { select: { firstName: true, lastName: true } } },
        },
      },
      take: 2000,
    });

    return rankSupplierMatches(query, companies)
      .slice(0, 5)
      .map((company) => ({
        id: company.id,
        name: company.name,
        city: company.city,
        // Los logos son data-URIs grandes: solo se devuelven URLs.
        logoUrl: company.logoUrl && !company.logoUrl.startsWith('data:') ? company.logoUrl : null,
        sellers: company.memberships.map((m) => `${m.user.firstName} ${m.user.lastName}`.trim()).filter(Boolean),
      }));
  }

  async getCatalog(): Promise<CatalogCategoryForPrompt[]> {
    if (this.catalogCache && Date.now() - this.catalogCache.at < CATALOG_TTL_MS) {
      return this.catalogCache.value;
    }
    const categories = await this.catalog.listRequestCategories();
    const hidden = new Set(HIDDEN_CATEGORIES.map(normalizeText));
    const value = categories
      .filter((category) => !hidden.has(normalizeText(category.label)))
      .map((category) => ({
        label: category.label,
        searchKeywords: category.searchKeywords,
        // Igual que specFieldsFor en la web: sin cantidad (va aparte), sin
        // adjuntos (no se pueden dictar), sin observaciones (van en details) y
        // sin el material de las telas (siempre PP).
        fields: category.fields
          .filter(
            (field) =>
              field.type !== 'quantity' &&
              field.type !== 'uploader' &&
              !/^observaciones$/i.test(field.label) &&
              !(/tela/i.test(category.label) && /^material$/i.test(field.label)),
          )
          .map((field) => ({ label: field.label, required: field.required, options: field.options })),
      }));
    this.catalogCache = { at: Date.now(), value };
    return value;
  }

  consumeRateLimit(userId: string) {
    const now = Date.now();
    const recent = (this.calls.get(userId) ?? []).filter((at) => now - at < RATE_LIMIT.windowMs);
    if (recent.length >= RATE_LIMIT.calls) {
      throw new HttpException('Usaste mucho el asistente en poco tiempo. Proba en unos minutos.', HttpStatus.TOO_MANY_REQUESTS);
    }
    recent.push(now);
    this.calls.set(userId, recent);
  }
}

// ---------------------------------------------------------------------------
// Funciones puras (testeadas en assistant.service.spec.ts)
// ---------------------------------------------------------------------------

export function normalizeText(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/**
 * Ajusta lo que devolvio Claude al catalogo real: rubros y campos con su
 * nombre exacto (o se descartan), opciones con su escritura canonica,
 * cantidades enteras positivas y textos acotados a lo que acepta la API de
 * solicitudes.
 */
export function normalizeTurn(turn: AssistantTurn, catalog: CatalogCategoryForPrompt[]) {
  const byLabel = new Map(catalog.map((category) => [normalizeText(category.label), category]));

  const items: NormalizedItem[] = turn.items
    .filter((item) => item.name.trim())
    .slice(0, 50)
    .map((item: AssistantItem) => {
      const category = byLabel.get(normalizeText(item.category));
      const specs: Record<string, string> = {};
      for (const spec of item.specs) {
        const field = category?.fields.find((f) => normalizeText(f.label) === normalizeText(spec.field));
        const value = spec.value.trim();
        if (!field || !value) continue;
        const option = field.options.find((o) => normalizeText(o) === normalizeText(value));
        specs[field.label] = (option ?? value).slice(0, 300);
      }
      const quantity = item.quantity !== null && Number.isFinite(item.quantity) && item.quantity > 0 ? Math.round(item.quantity) : null;
      return {
        name: item.name.trim().slice(0, 120),
        category: category?.label ?? '',
        quantity: quantity && quantity > 0 ? quantity : null,
        unit: item.unit.trim().slice(0, 40) || 'unidades',
        specs,
        details: item.details.trim().slice(0, 1000),
      };
    });

  const clean = (value: string | null, max: number) => (value?.trim() ? value.trim().slice(0, max) : null);
  const date = turn.delivery.date && /^\d{4}-\d{2}-\d{2}$/.test(turn.delivery.date) ? turn.delivery.date : null;
  const delivery: AssistantDelivery = {
    city: clean(turn.delivery.city, 120),
    address: clean(turn.delivery.address, 250),
    when: turn.delivery.when === 'date' && !date ? null : turn.delivery.when,
    date: turn.delivery.when === 'date' ? date : null,
    notes: clean(turn.delivery.notes, 500),
  };

  return { items, delivery };
}

const NAME_STOPWORDS = new Set(['sa', 'srl', 'sas', 'sacif', 'saic', 'empresa', 'de', 'del', 'la', 'las', 'los', 'el', 'y', 'the', 'inc']);

function nameTokens(value: string) {
  return normalizeText(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !NAME_STOPWORDS.has(word));
}

/** Ordena empresas por parecido con lo pedido; descarta las que no se parecen. */
export function rankSupplierMatches<T extends { name: string }>(query: string, companies: T[]): T[] {
  const normalizedQuery = normalizeText(query).replace(/[^a-z0-9]+/g, ' ').trim();
  const queryTokens = nameTokens(query);
  if (!normalizedQuery) return [];

  return companies
    .map((company) => {
      const name = normalizeText(company.name).replace(/[^a-z0-9]+/g, ' ').trim();
      const tokens = nameTokens(company.name);
      let score = 0;
      if (name === normalizedQuery) score = 1000;
      else if (name.includes(normalizedQuery) || (name.length >= 4 && normalizedQuery.includes(name))) score = 500;
      else {
        const hits = queryTokens.filter((token) => tokens.some((word) => word === token || word.startsWith(token) || token.startsWith(word)));
        // Hace falta que coincida la mayoria de las palabras significativas del pedido.
        if (hits.length > 0 && hits.length * 2 >= queryTokens.length) score = hits.length * 100 - tokens.length;
      }
      return { company, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.company.name.localeCompare(b.company.name))
    .map((entry) => entry.company);
}
