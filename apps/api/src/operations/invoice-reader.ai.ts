import { Injectable } from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { RequestAssistantAi } from '../assistant/request-assistant.ai';

/**
 * Lee una factura electronica, nota de credito o remito (PDF o foto) y
 * devuelve sus datos para que el proveedor los valide antes de registrarlos.
 * Nunca registra nada sola.
 */
export const InvoiceReadingSchema = z.object({
  readable: z.boolean(),
  kind: z.enum(['INVOICE', 'CREDIT_NOTE', 'REMITO', 'OTHER']),
  number: z.string().nullable(),
  issue_date: z.string().nullable(),
  cae: z.string().nullable(),
  supplier_tax_id: z.string().nullable(),
  buyer_tax_id: z.string().nullable(),
  currency: z.string().nullable(),
  net_amount: z.number().nullable(),
  tax_amount: z.number().nullable(),
  total_amount: z.number().nullable(),
  mentions_reference: z.boolean(),
  items: z.array(
    z.object({
      description: z.string(),
      quantity: z.number().nullable(),
      unit_price: z.number().nullable(),
      line_ref: z.string().nullable(),
    }),
  ),
});

export type InvoiceReading = z.infer<typeof InvoiceReadingSchema>;

const SYSTEM = `Leés comprobantes comerciales argentinos (factura electrónica A/B/C/E, nota de crédito, remito) que un proveedor sube a ATAR, un marketplace B2B, para registrarlos contra una orden de compra.

Devolvé los datos tal como figuran en el comprobante. Nunca inventes: si un dato no está o no se lee, null.
- kind: INVOICE (factura), CREDIT_NOTE (nota de crédito), REMITO, u OTHER si no es ninguno.
- number: punto de venta y número, ej. "0003-00001234". Con la letra si figura ("A 0003-00001234").
- issue_date: YYYY-MM-DD.
- cae: el CAE si figura.
- supplier_tax_id: CUIT del emisor. buyer_tax_id: CUIT del cliente. Solo dígitos y guiones como figuran.
- currency: ARS (pesos) o USD (dólares), según el comprobante.
- net_amount: importe neto gravado sin IVA (si hay no gravado/exento, sumalo; nunca incluyas IVA ni percepciones). tax_amount: IVA total. total_amount: total del comprobante.
- mentions_reference: true si el comprobante menciona alguno de los códigos de referencia que te paso (operación ATAR, orden de compra ATAR u OC del cliente).
- items: cada renglón con descripción, cantidad y precio unitario neto. line_ref: la referencia (L1, L2...) del renglón de la orden de compra al que corresponde, o null si no corresponde a ninguno.
- readable: false si la imagen o el PDF no se puede leer.`;

@Injectable()
export class InvoiceReaderAi {
  constructor(private readonly ai: RequestAssistantAi) {}

  async read(params: {
    file: { data: string; mimeType: string; name?: string };
    references: string[];
    lines: Array<{ ref: string; product: string; unit: string | null }>;
  }): Promise<InvoiceReading> {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    if (params.file.mimeType === 'application/pdf') {
      content.push({
        type: 'document',
        source: {
          type: 'base64',
          media_type: 'application/pdf',
          data: params.file.data,
        },
        ...(params.file.name ? { title: params.file.name.slice(0, 200) } : {}),
      });
    } else {
      content.push({
        type: 'image',
        source: {
          type: 'base64',
          media_type: params.file.mimeType as
            'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
          data: params.file.data,
        },
      });
    }
    content.push({
      type: 'text',
      text: `Códigos de referencia: ${params.references.join(' | ') || 'ninguno'}\nRenglones de la orden de compra:\n${params.lines
        .map(
          (line) =>
            `${line.ref}: ${line.product}${line.unit ? ` (${line.unit})` : ''}`,
        )
        .join('\n')}\n\nLeé el comprobante adjunto.`,
    });

    return this.ai.parseStructured({
      system: SYSTEM,
      cachedContext: 'Formato de salida: el esquema JSON indicado.',
      messages: [{ role: 'user', content }],
      effort: 'medium',
      schema: InvoiceReadingSchema,
    });
  }
}
