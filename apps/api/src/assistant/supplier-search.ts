import { Injectable } from '@nestjs/common';
import { CompanyType, MembershipRole } from '@prisma/client';
import { slugifyCompanyName } from '../common/slug.util';
import { distanceKm } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';
import type { Ranking } from './supplier-advisor.ai';
import {
  applyPositioning,
  featuredLabel,
  tierTieBreak,
} from '../positioning/positioning-rank';

/**
 * Busqueda y orden de proveedores para el asesor de compra. Todo con datos
 * reales de la plataforma: rubros de la ficha, precios de referencia que carga
 * el vendedor, ubicacion (localidad con coordenadas) y calificaciones.
 */

export const RESULTS_PER_RANKING = 5;

/** Cuantos proveedores se muestran en la lista del asesor (y el tope para pedir cotizacion). */
export const MAX_LISTED_SUPPLIERS = 10;

export type SearchNeed = {
  product: string;
  category: string;
  quantity: number | null;
};

/** Un renglon o el pedido completo (varios renglones). */
export type SearchInput = SearchNeed | SearchNeed[];

export type Point = { latitude: number; longitude: number };

export type SupplierCandidate = {
  id: string;
  name: string;
  city: string | null;
  province: string | null;
  latitude: number | null;
  longitude: number | null;
  logoUrl: string | null;
  isVerified: boolean;
  leadTimeDays: number | null;
  categories: string[];
  products: string[];
  referencePrices: {
    category: string;
    productName: string;
    unitPrice: number;
    currency: string;
    unit: string;
    minQuantity: number | null;
  }[];
  rating: { average: number; count: number } | null;
  sellers: string[];
  /** Plan de posicionamiento activo: 0 sin plan, 1 Visible, 2 Destacado, 3 Lider. */
  featuredTier?: number;
};

export type ReferencePriceMatch = SupplierCandidate['referencePrices'][number];

export type RankedSupplier = {
  id: string;
  name: string;
  slug: string;
  city: string | null;
  province: string | null;
  logoUrl: string | null;
  isVerified: boolean;
  leadTimeDays: number | null;
  distanceKm: number | null;
  referencePrice: ReferencePriceMatch | null;
  rating: { average: number; count: number } | null;
  sellers: string[];
  /** Cuantos renglones del pedido trabaja (por rubro o producto). */
  coverage: { covered: number; total: number };
  /** "Destacado" si tiene un plan de posicionamiento pago; si no, null. */
  featured: { tier: number; label: string } | null;
};

export type RankingOptions = {
  /** Proveedores que venden lo pedido. */
  total: number;
  nearest: { count: number; needsLocation: boolean };
  cheapest: { count: number };
  top_rated: { count: number };
};

@Injectable()
export class SupplierSearchService {
  constructor(private readonly prisma: PrismaService) {}

  /** Proveedoras con algun vendedor o dueño activo, menos la del comprador. */
  async loadCandidates(excludeCompanyId: string): Promise<SupplierCandidate[]> {
    const activeMember = {
      role: { in: [MembershipRole.SUPPLIER, MembershipRole.SELLER] },
      user: { status: 'ACTIVE' as const },
    };
    const [companies, ratings] = await Promise.all([
      this.prisma.company.findMany({
        where: {
          type: { in: [CompanyType.SUPPLIER, CompanyType.HYBRID] },
          id: { not: excludeCompanyId },
          memberships: { some: activeMember },
        },
        select: {
          id: true,
          name: true,
          city: true,
          province: true,
          latitude: true,
          longitude: true,
          logoUrl: true,
          supplierProfile: {
            select: {
              isVerified: true,
              leadTimeDays: true,
              categories: true,
              mainProducts: true,
              capabilities: true,
            },
          },
          referencePrices: {
            select: {
              category: true,
              productName: true,
              unitPrice: true,
              currency: true,
              unit: true,
              minQuantity: true,
            },
          },
          memberships: {
            where: activeMember,
            select: {
              role: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
          positioningSubscriptions: {
            where: { status: 'ACTIVE' },
            select: { plan: { select: { tier: true } } },
          },
        },
        take: 3000,
      }),
      this.prisma.supplierRating.groupBy({
        by: ['supplierCompanyId'],
        _avg: { score: true },
        _count: { _all: true },
      }),
    ]);

    const ratingBy = new Map(
      ratings.map((r) => [
        r.supplierCompanyId,
        {
          average: Math.round((r._avg.score ?? 0) * 10) / 10,
          count: r._count._all,
        },
      ]),
    );

    return companies.map((company) => {
      // Primero los vendedores; si no tiene, el dueño de la cuenta atiende.
      const sellers = company.memberships.filter(
        (m) => m.role === MembershipRole.SELLER,
      );
      const people = (sellers.length ? sellers : company.memberships).map((m) =>
        `${m.user.firstName} ${m.user.lastName}`.trim(),
      );
      return {
        id: company.id,
        name: company.name,
        city: company.city,
        province: company.province,
        latitude: company.latitude,
        longitude: company.longitude,
        // Los logos guardados como data-URI son enormes: solo se devuelven URLs.
        logoUrl:
          company.logoUrl && !company.logoUrl.startsWith('data:')
            ? company.logoUrl
            : null,
        isVerified: company.supplierProfile?.isVerified ?? false,
        leadTimeDays: company.supplierProfile?.leadTimeDays ?? null,
        categories: company.supplierProfile?.categories ?? [],
        products: [
          ...(company.supplierProfile?.mainProducts ?? []),
          ...(company.supplierProfile?.capabilities ?? []),
        ],
        referencePrices: company.referencePrices,
        rating: ratingBy.get(company.id) ?? null,
        sellers: Array.from(new Set(people.filter(Boolean))),
        featuredTier: Math.max(
          0,
          ...company.positioningSubscriptions.map((sub) => sub.plan.tier),
        ),
      };
    });
  }
}

// ---------------------------------------------------------------------------
// Funciones puras (testeadas en supplier-search.spec.ts)
// ---------------------------------------------------------------------------

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

const PRODUCT_STOPWORDS = new Set([
  'para',
  'con',
  'sin',
  'de',
  'del',
  'la',
  'las',
  'los',
  'el',
  'un',
  'una',
  'unos',
  'unas',
  'por',
  'kg',
  'kilos',
  'cm',
  'mm',
  'metros',
  'unidades',
  'tipo',
  'color',
  'blanco',
  'blanca',
  'negro',
  'negra',
  'cotizar',
  'necesito',
  'quiero',
]);

/** Palabras significativas, en singular aproximado ("bolsas" -> "bolsa"). */
export function productTokens(value: string) {
  return normalize(value)
    .split(/[^a-z0-9]+/)
    .filter(
      (word) =>
        word.length >= 3 && !PRODUCT_STOPWORDS.has(word) && !/^\d+$/.test(word),
    )
    .map((word) =>
      word.length > 4 && word.endsWith('es')
        ? word.slice(0, -2)
        : word.length > 3 && word.endsWith('s')
          ? word.slice(0, -1)
          : word,
    );
}

function tokenHits(needTokens: string[], text: string) {
  const words = productTokens(text);
  return needTokens.filter((token) =>
    words.some(
      (word) =>
        word === token || word.startsWith(token) || token.startsWith(word),
    ),
  ).length;
}

/**
 * Que tan bien vende el proveedor lo pedido. 0 = no lo vende (se descarta).
 * El rubro declarado pesa mas que una palabra suelta en sus productos.
 */
export function relevance(need: SearchNeed, candidate: SupplierCandidate) {
  const category = normalize(need.category);
  const tokens = productTokens(need.product);
  const categoryMatch =
    Boolean(category) &&
    (candidate.categories.some((c) => normalize(c) === category) ||
      candidate.referencePrices.some(
        (p) => normalize(p.category) === category,
      ));
  const hits = Math.max(
    0,
    ...[
      ...candidate.products,
      ...candidate.referencePrices.map((p) => p.productName),
    ].map((text) => tokenHits(tokens, text)),
  );
  return (categoryMatch ? 10 : 0) + hits;
}

/**
 * El precio de referencia que aplica a lo pedido: del mismo rubro o con el
 * mismo producto, valido para la cantidad pedida, el mas parecido y despues el
 * mas barato. Los precios en pesos van antes que en dolares.
 */
export function bestReferencePrice(
  need: SearchNeed,
  candidate: SupplierCandidate,
): ReferencePriceMatch | null {
  const category = normalize(need.category);
  const tokens = productTokens(need.product);
  const options = candidate.referencePrices
    .map((price) => ({
      price,
      hits: tokenHits(tokens, price.productName),
      sameCategory: Boolean(category) && normalize(price.category) === category,
    }))
    .filter((entry) => entry.sameCategory || entry.hits > 0);
  // Si publico precio de ese producto (aunque no aplique a esta cantidad), no
  // se muestra el de otro producto del rubro: la tela plana no es precio de
  // la tubular.
  const bestHits = Math.max(0, ...options.map((entry) => entry.hits));
  const valid = options
    .filter((entry) => entry.hits === bestHits)
    .filter(
      (entry) =>
        need.quantity === null ||
        entry.price.minQuantity === null ||
        entry.price.minQuantity <= need.quantity,
    )
    .sort(
      (a, b) =>
        b.hits - a.hits ||
        Number(a.price.currency !== 'ARS') -
          Number(b.price.currency !== 'ARS') ||
        a.price.unitPrice - b.price.unitPrice,
    );
  return valid[0]?.price ?? null;
}

/** Promedio "suavizado": 5 estrellas con 1 voto no le gana a 4,8 con 30. */
export function ratingScore(rating: { average: number; count: number }) {
  const prior = 3.5;
  const weight = 3;
  return (
    (rating.average * rating.count + prior * weight) / (rating.count + weight)
  );
}

function hasPoint(
  candidate: SupplierCandidate,
): candidate is SupplierCandidate & Point {
  return candidate.latitude !== null && candidate.longitude !== null;
}

function asLines(input: SearchInput): SearchNeed[] {
  return Array.isArray(input) ? input : [input];
}

/** Cuantos renglones trabaja el proveedor y que tan bien (suma de relevancias). */
export function orderRelevance(
  input: SearchInput,
  candidate: SupplierCandidate,
) {
  const scores = asLines(input).map((line) => relevance(line, candidate));
  return {
    covered: scores.filter((score) => score > 0).length,
    score: scores.reduce((sum, score) => sum + score, 0),
  };
}

/** El precio de referencia del primer renglon que el proveedor tiene publicado. */
export function bestOrderPrice(
  input: SearchInput,
  candidate: SupplierCandidate,
): ReferencePriceMatch | null {
  for (const line of asLines(input)) {
    const price = bestReferencePrice(line, candidate);
    if (price) return price;
  }
  return null;
}

export function toRanked(
  candidate: SupplierCandidate,
  input: SearchInput,
  origin: Point | null,
): RankedSupplier {
  const lines = asLines(input);
  return {
    id: candidate.id,
    name: candidate.name,
    slug: slugifyCompanyName(candidate.name),
    city: candidate.city,
    province: candidate.province,
    logoUrl: candidate.logoUrl,
    isVerified: candidate.isVerified,
    leadTimeDays: candidate.leadTimeDays,
    distanceKm:
      origin && hasPoint(candidate)
        ? Math.round(distanceKm(origin, candidate))
        : null,
    referencePrice: bestOrderPrice(lines, candidate),
    rating: candidate.rating,
    sellers: candidate.sellers,
    coverage: {
      covered: orderRelevance(lines, candidate).covered,
      total: lines.length,
    },
    featured: tierOf(candidate)
      ? { tier: tierOf(candidate), label: featuredLabel(tierOf(candidate))! }
      : null,
  };
}

const tierOf = (candidate: { featuredTier?: number }) =>
  candidate.featuredTier ?? 0;
const rankedTier = (supplier: RankedSupplier) => supplier.featured?.tier ?? 0;

/**
 * Los proveedores que venden algo de lo pedido: primero los que cubren mas
 * renglones, despues los mas relevantes.
 */
export function relevantCandidates(
  input: SearchInput,
  candidates: SupplierCandidate[],
) {
  return candidates
    .map((candidate) => ({ candidate, ...orderRelevance(input, candidate) }))
    .filter((entry) => entry.covered > 0)
    .sort(
      (a, b) =>
        b.covered - a.covered ||
        b.score - a.score ||
        Number(b.candidate.isVerified) - Number(a.candidate.isVerified) ||
        tierTieBreak(tierOf(a.candidate), tierOf(b.candidate)),
    )
    .map((entry) => entry.candidate);
}

/** Cuantos hay para cada forma de ordenar (lo que muestran los botones). */
export function rankingOptions(
  need: SearchInput,
  candidates: SupplierCandidate[],
  origin: Point | null,
): RankingOptions {
  const relevant = relevantCandidates(need, candidates);
  return {
    total: relevant.length,
    nearest: {
      count: relevant.filter(hasPoint).length,
      needsLocation: origin === null,
    },
    cheapest: {
      count: relevant.filter((c) => bestOrderPrice(need, c)).length,
    },
    top_rated: {
      count: relevant.filter((c) => c.rating && c.rating.count > 0).length,
    },
  };
}

/**
 * Los 5 mejores segun lo que eligio el comprador. Solo entran los que tienen
 * el dato: sin ubicacion no se puede decir que esta cerca, sin precio de
 * referencia no se puede decir que es barato.
 */
export function rankSuppliers(
  need: SearchInput,
  candidates: SupplierCandidate[],
  ranking: Ranking,
  origin: Point | null,
  limit = RESULTS_PER_RANKING,
): RankedSupplier[] {
  const relevant = relevantCandidates(need, candidates);

  if (ranking === 'nearest') {
    if (!origin) return [];
    const sorted = relevant
      .filter(hasPoint)
      .map((candidate) => toRanked(candidate, need, origin))
      .sort(
        (a, b) =>
          (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) ||
          tierTieBreak(rankedTier(a), rankedTier(b)),
      );
    return applyPositioning(sorted, rankedTier).slice(0, limit);
  }

  if (ranking === 'cheapest') {
    const sorted = relevant
      .map((candidate) => toRanked(candidate, need, origin))
      .filter((supplier) => supplier.referencePrice)
      .sort(
        (a, b) =>
          Number(a.referencePrice!.currency !== 'ARS') -
            Number(b.referencePrice!.currency !== 'ARS') ||
          a.referencePrice!.unitPrice - b.referencePrice!.unitPrice ||
          tierTieBreak(rankedTier(a), rankedTier(b)),
      );
    return applyPositioning(sorted, rankedTier).slice(0, limit);
  }

  const sorted = relevant
    .filter((candidate) => candidate.rating && candidate.rating.count > 0)
    .map((candidate) => toRanked(candidate, need, origin))
    .sort(
      (a, b) =>
        ratingScore(b.rating!) - ratingScore(a.rating!) ||
        b.rating!.count - a.rating!.count ||
        tierTieBreak(rankedTier(a), rankedTier(b)),
    );
  return applyPositioning(sorted, rankedTier).slice(0, limit);
}

/**
 * La lista que ve el comprador: primero los que tienen el dato para ordenar
 * (en ese orden) y despues el resto de los que venden lo pedido, para que
 * "mostrame los 6" muestre los 6 aunque alguno no haya cargado ubicacion,
 * precio o calificaciones. Sin orden elegido, por relevancia.
 */
export function listSuppliers(
  need: SearchInput,
  candidates: SupplierCandidate[],
  ranking: Ranking | null,
  origin: Point | null,
  limit = MAX_LISTED_SUPPLIERS,
): RankedSupplier[] {
  const first = ranking
    ? rankSuppliers(need, candidates, ranking, origin, limit)
    : [];
  const taken = new Set(first.map((supplier) => supplier.id));
  const rest = applyPositioning(
    relevantCandidates(need, candidates)
      .filter((candidate) => !taken.has(candidate.id))
      .map((candidate) => toRanked(candidate, need, origin)),
    rankedTier,
  );
  return [...first, ...rest].slice(0, limit);
}

export type QuoteLine = {
  product: string;
  quantity: number | null;
  unit: string;
  specs: Record<string, string>;
  notes: string;
};

function amountOf(line: QuoteLine) {
  return line.quantity !== null
    ? `${line.quantity.toLocaleString('es-AR')} ${line.unit || 'unidades'} de `
    : '';
}

function specsOf(line: QuoteLine) {
  return Object.entries(line.specs)
    .filter(([, value]) => value.trim())
    .map(([field, value]) => `${field}: ${value}`)
    .join('; ');
}

/** Mensaje que se le propone al comprador para mandarle al vendedor. */
export function quoteRequestMessage(
  input: QuoteLine | QuoteLine[],
  location: string | null,
) {
  const order = Array.isArray(input) ? input : [input];
  const lines: string[] = [];
  if (order.length === 1) {
    const [line] = order;
    lines.push(
      `Hola, quiero pedir una cotización de ${amountOf(line)}${line.product}.`,
    );
    const specs = specsOf(line);
    if (specs) lines.push(`Especificaciones: ${specs}.`);
    if (line.notes) lines.push(line.notes);
  } else {
    lines.push('Hola, quiero pedir una cotización de:');
    order.forEach((line, index) => {
      const specs = specsOf(line);
      const notes = line.notes ? ` (${line.notes})` : '';
      lines.push(
        `${index + 1}. ${amountOf(line)}${line.product}${specs ? ` — ${specs}` : ''}${notes}`,
      );
    });
  }
  if (location) lines.push(`Entrega en ${location}.`);
  lines.push(
    '¿Me pasás precio, plazo de entrega y condiciones de pago? Gracias.',
  );
  return lines.join('\n');
}
