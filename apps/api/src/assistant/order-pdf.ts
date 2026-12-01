import { PDFDocument, PDFFont, PDFPage, rgb, StandardFonts } from 'pdf-lib';
import type { OrderLine } from './order-lines';

/**
 * El pedido que arma ATARIA como PDF: lo que el comprador le manda por el chat
 * a cada vendedor ("Pedido" a su vendedor, "Solicitud de cotización" a los
 * proveedores). Es la misma ficha por renglón que ve en pantalla, lista para
 * reenviar a administración o imprimir.
 */

export type OrderPdfInput = {
  mode: 'seller' | 'quotes';
  reference: string;
  date: Date;
  buyerName: string;
  buyerLocation: string | null;
  contactName: string;
  supplierName: string;
  sellerName: string | null;
  lines: OrderLine[];
};

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 48;
const INK = rgb(0.09, 0.11, 0.16);
const MUTED = rgb(0.4, 0.44, 0.5);
const RULE = rgb(0.82, 0.84, 0.88);
const ACCENT = rgb(0.31, 0.27, 0.9);

// Las fuentes estándar de PDF solo codifican WinAnsi: lo que no entra se
// reemplaza para que un emoji o un símbolo raro no rompa el documento.
const REPLACEMENTS: Record<string, string> = {
  '≈': '~',
  '×': 'x',
  '−': '-',
  ' ': ' ',
};
const WIN_ANSI_EXTRA = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');

export function pdfSafe(text: string) {
  return [...text.replace(/\r/g, '').replace(/\t/g, ' ')]
    .map((char) => {
      if (REPLACEMENTS[char] !== undefined) return REPLACEMENTS[char];
      const code = char.codePointAt(0) ?? 0;
      if (
        char === '\n' ||
        (code >= 0x20 && code <= 0x7e) ||
        (code >= 0xa1 && code <= 0xff)
      ) {
        return char;
      }
      return WIN_ANSI_EXTRA.has(char) ? char : '';
    })
    .join('');
}

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const out: string[] = [];
  for (const paragraph of pdfSafe(text).split('\n')) {
    let current = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        current = candidate;
        continue;
      }
      if (current) out.push(current);
      // Una palabra más ancha que la columna se corta a la fuerza.
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > width && rest.length > 1) {
        let cut = rest.length - 1;
        while (
          cut > 1 &&
          font.widthOfTextAtSize(rest.slice(0, cut), size) > width
        )
          cut--;
        out.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      current = rest;
    }
    out.push(current);
  }
  return out;
}

function quantityText(line: OrderLine) {
  if (line.quantity === null) return 'A definir';
  return `${line.quantity.toLocaleString('es-AR')} ${line.unit || 'unidades'}`;
}

function detailText(line: OrderLine) {
  const specs = Object.entries(line.specs)
    .filter(([, value]) => value.trim())
    .map(([field, value]) => `${field}: ${value}`);
  return [...specs, line.notes?.trim() ? `Nota: ${line.notes.trim()}` : '']
    .filter(Boolean)
    .join('\n');
}

export function orderPdfFileName(mode: 'seller' | 'quotes', reference: string) {
  return `${mode === 'seller' ? 'Pedido' : 'Solicitud-de-cotizacion'}-${reference}.pdf`;
}

export async function buildOrderPdf(input: OrderPdfInput): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const title = input.mode === 'seller' ? 'Pedido' : 'Solicitud de cotización';
  pdf.setTitle(`${title} ${input.reference}`);
  pdf.setProducer('ATAR');
  pdf.setCreator('ATARIA');

  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN;
  const contentWidth = PAGE.width - MARGIN * 2;

  const text = (
    value: string,
    x: number,
    size: number,
    font = regular,
    color = INK,
  ) => {
    page.drawText(pdfSafe(value), { x, y, size, font, color });
  };

  // Encabezado
  text('ATAR', MARGIN, 10, bold, ACCENT);
  const dateText = new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(input.date);
  const right = `N.° ${input.reference} · ${dateText}`;
  page.drawText(pdfSafe(right), {
    x: PAGE.width - MARGIN - regular.widthOfTextAtSize(pdfSafe(right), 9),
    y,
    size: 9,
    font: regular,
    color: MUTED,
  });
  y -= 30;
  text(title, MARGIN, 22, bold);
  y -= 16;
  text(
    'Armado con ATARIA, la asistente de compras de ATAR',
    MARGIN,
    9,
    regular,
    MUTED,
  );
  y -= 26;

  // De / Para
  const half = contentWidth / 2;
  const block = (label: string, rows: string[], x: number, startY: number) => {
    let rowY = startY;
    page.drawText(pdfSafe(label.toUpperCase()), {
      x,
      y: rowY,
      size: 8,
      font: bold,
      color: MUTED,
    });
    rowY -= 14;
    rows.forEach((row, index) => {
      for (const part of wrap(
        row,
        index === 0 ? bold : regular,
        10,
        half - 16,
      )) {
        page.drawText(part, {
          x,
          y: rowY,
          size: 10,
          font: index === 0 ? bold : regular,
          color: INK,
        });
        rowY -= 13;
      }
    });
    return rowY;
  };
  const fromY = block(
    'De',
    [
      input.buyerName,
      `Contacto: ${input.contactName}`,
      input.buyerLocation ? `Entrega en ${input.buyerLocation}` : '',
    ].filter(Boolean),
    MARGIN,
    y,
  );
  const toY = block(
    'Para',
    [
      input.supplierName,
      input.sellerName ? `Atención: ${input.sellerName}` : '',
    ].filter(Boolean),
    MARGIN + half,
    y,
  );
  y = Math.min(fromY, toY) - 14;

  // Tabla de renglones
  const cols = {
    n: MARGIN,
    product: MARGIN + 22,
    detail: MARGIN + 190,
    qty: MARGIN + contentWidth - 96,
  };
  const widths = {
    product: cols.detail - cols.product - 10,
    detail: cols.qty - cols.detail - 10,
    qty: 96,
  };

  const header = () => {
    page.drawRectangle({
      x: MARGIN,
      y: y - 6,
      width: contentWidth,
      height: 20,
      color: rgb(0.95, 0.96, 0.98),
    });
    page.drawText('#', { x: cols.n + 4, y, size: 8, font: bold, color: MUTED });
    page.drawText('PRODUCTO', {
      x: cols.product,
      y,
      size: 8,
      font: bold,
      color: MUTED,
    });
    page.drawText('DETALLE', {
      x: cols.detail,
      y,
      size: 8,
      font: bold,
      color: MUTED,
    });
    page.drawText('CANTIDAD', {
      x: cols.qty,
      y,
      size: 8,
      font: bold,
      color: MUTED,
    });
    y -= 24;
  };
  header();

  input.lines.forEach((line, index) => {
    const productName = wrap(line.product, bold, 10, widths.product);
    const product = [...productName];
    if (
      line.family &&
      !line.product.toLowerCase().startsWith(line.family.toLowerCase())
    ) {
      product.push(...wrap(line.family, regular, 8.5, widths.product));
    }
    const detail = wrap(detailText(line) || '—', regular, 9, widths.detail);
    const qty = wrap(quantityText(line), bold, 10, widths.qty);
    const rows = Math.max(product.length, detail.length, qty.length);
    const height = rows * 13 + 10;

    if (y - height < MARGIN + 40) {
      page = pdf.addPage([PAGE.width, PAGE.height]);
      y = PAGE.height - MARGIN;
      header();
    }

    page.drawText(String(index + 1), {
      x: cols.n + 4,
      y,
      size: 10,
      font: bold,
      color: MUTED,
    });
    product.forEach((part, i) => {
      const isFamily = i >= productName.length;
      page.drawText(part, {
        x: cols.product,
        y: y - i * 13,
        size: isFamily ? 8.5 : 10,
        font: isFamily ? regular : bold,
        color: isFamily ? MUTED : INK,
      });
    });
    detail.forEach((part, i) =>
      page.drawText(part, {
        x: cols.detail,
        y: y - i * 13,
        size: 9,
        font: regular,
        color: INK,
      }),
    );
    qty.forEach((part, i) =>
      page.drawText(part, {
        x: cols.qty,
        y: y - i * 13,
        size: 10,
        font: bold,
        color: INK,
      }),
    );
    y -= height;
    page.drawLine({
      start: { x: MARGIN, y: y + 8 },
      end: { x: MARGIN + contentWidth, y: y + 8 },
      thickness: 0.6,
      color: RULE,
    });
  });

  // Cierre: qué se espera del vendedor
  y -= 12;
  if (y < MARGIN + 60) {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - MARGIN;
  }
  const closing =
    input.mode === 'seller'
      ? 'Para confirmar el pedido, respondé desde ATAR con precio y plazo de entrega. El cliente lo acepta y queda como orden de compra.'
      : 'Podés cotizar todos los renglones o solo los que fabriques. Respondé desde ATAR con precio y plazo; el cliente compara las ofertas y acepta una.';
  for (const part of wrap(closing, regular, 9.5, contentWidth)) {
    page.drawText(part, {
      x: MARGIN,
      y,
      size: 9.5,
      font: regular,
      color: MUTED,
    });
    y -= 13;
  }

  return Buffer.from(await pdf.save());
}
