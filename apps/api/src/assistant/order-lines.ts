import { BadRequestException } from '@nestjs/common';
import * as z from 'zod';
import type { Locality } from '../locations/locations.service';

/**
 * Los renglones del pedido que arma ATARIA, como viajan entre la web y la API.
 * Los usan el asesor (advisor.service) y las salidas del pedido
 * (advisor-orders.service).
 */

/** Un renglon del pedido, ya ajustado a su ficha. */
export type OrderLine = {
  product: string;
  /** Familia de la ficha ("Tela tubular") o "". */
  family: string;
  /** Rubro del catalogo con el que se buscan proveedores, o "". */
  category: string;
  quantity: number | null;
  unit: string;
  specs: Record<string, string>;
  notes: string;
};

export type ResolvedLocation = { localityId: string; label: string };

export const MAX_LINES = 30;

export const LineSchema = z.object({
  product: z.string().trim().min(1).max(160),
  family: z.string().max(80).default(''),
  category: z.string().max(80).default(''),
  quantity: z.number().positive().nullable().default(null),
  unit: z.string().max(40).default(''),
  specs: z.record(z.string().max(80), z.string().max(300)).default({}),
  notes: z.string().max(1000).default(''),
});

export const LinesSchema = z.array(LineSchema).max(MAX_LINES);

/** Valida los renglones que manda la web (al menos uno). */
export function parseOrderLines(raw: unknown): OrderLine[] {
  const parsed = LinesSchema.min(1).safeParse(raw);
  if (!parsed.success) {
    throw new BadRequestException('Falta saber que productos buscas.');
  }
  return parsed.data;
}

export function localityLabel(locality: Pick<Locality, 'name' | 'province'>) {
  return locality.name === locality.province
    ? locality.name
    : `${locality.name}, ${locality.province}`;
}
