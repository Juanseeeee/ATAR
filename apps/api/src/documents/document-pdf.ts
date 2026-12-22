import {
  PDFDocument,
  PDFFont,
  PDFImage,
  PDFPage,
  rgb,
  StandardFonts,
} from 'pdf-lib';
import { pdfSafe } from '../assistant/order-pdf';

/**
 * Documentos comerciales en PDF: solicitud de pedido (la emite el comprador),
 * cotizacion (el proveedor) y orden de compra (el comprador, sobre la oferta
 * aceptada). Un solo diseño para los tres: encabezado con logo y datos
 * fiscales del emisor, bloque de la contraparte, tabla de renglones, totales,
 * condiciones y pie con numeracion de paginas.
 */

export type DocumentParty = {
  name: string;
  legalName?: string | null;
  taxId?: string | null;
  taxCondition?: string | null;
  address?: string | null;
  city?: string | null;
  province?: string | null;
  logoUrl?: string | null;
};

export type DocumentLine = {
  product: string;
  detail?: string | null;
  quantity?: number | null;
  unit?: string | null;
  unitPrice?: number | null;
  /** Texto en lugar del precio ("No cotizado"). */
  priceNote?: string | null;
};

export type DocumentInfoBlock = {
  title: string;
  rows: Array<[label: string, value: string | null | undefined]>;
};

export type DocumentPdfInput = {
  title: string;
  number: string;
  date: Date;
  /** Filas extra a la derecha del encabezado (validez, estado, etc.). */
  meta?: Array<[label: string, value: string | null | undefined]>;
  issuer: DocumentParty;
  counterpartLabel: string;
  counterpart: DocumentParty | null;
  /** Si no hay contraparte, este texto ocupa su lugar. */
  counterpartFallback?: string;
  infoBlocks?: DocumentInfoBlock[];
  lines: DocumentLine[];
  /** Con precios (cotizacion y orden) o solo cantidades (solicitud). */
  currency?: string | null;
  total?: number | null;
  notes?: Array<{ title: string; text: string | null | undefined }>;
  signatures?: string[];
  footerNote?: string;
  /** QR (PNG) con su explicacion, debajo del encabezado. */
  qr?: { png: Uint8Array; title: string; lines: string[] };
};

const PAGE = { width: 595.28, height: 841.89 };
const MARGIN = 44;
const CONTENT_WIDTH = PAGE.width - MARGIN * 2;
const INK = rgb(0.09, 0.11, 0.16);
const MUTED = rgb(0.42, 0.46, 0.52);
const RULE = rgb(0.85, 0.87, 0.9);
const SOFT = rgb(0.96, 0.97, 0.98);
const ACCENT = rgb(0.31, 0.27, 0.9);
const FOOTER_SPACE = 40;

export function formatDocumentDate(date: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(date);
}

/**
 * Fechas "de calendario" (fecha requerida, validez, entrega prometida): se
 * guardan como medianoche UTC, asi que se formatean en UTC para no correrse
 * un dia hacia atras en Argentina.
 */
export function formatCalendarDate(date: Date) {
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function formatMoney(
  value: number,
  currency: string | null | undefined,
) {
  const code = (currency || 'ARS').toUpperCase();
  try {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
      .format(value)
      .replace(/[\u00a0\u202f]/g, ' ');
  } catch {
    return `${code} ${value.toFixed(2)}`;
  }
}

function formatQuantity(value: number) {
  return value.toLocaleString('es-AR', { maximumFractionDigits: 2 });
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
    if (current) out.push(current);
  }
  return out;
}

/** Logo en data URI (lo que sube la empresa) o URL publica; PNG o JPG. */
async function loadLogo(
  pdf: PDFDocument,
  logoUrl?: string | null,
): Promise<PDFImage | null> {
  if (!logoUrl) return null;
  try {
    let bytes: Uint8Array | null = null;
    const dataUri = /^data:image\/[a-z+.-]+;base64,(.+)$/i.exec(logoUrl.trim());
    if (dataUri) {
      bytes = Uint8Array.from(Buffer.from(dataUri[1], 'base64'));
    } else if (/^https?:\/\//i.test(logoUrl)) {
      const response = await fetch(logoUrl, {
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) return null;
      bytes = new Uint8Array(await response.arrayBuffer());
    }
    if (!bytes || bytes.length < 8) return null;
    if (bytes[0] === 0x89 && bytes[1] === 0x50)
      return await pdf.embedPng(bytes);
    if (bytes[0] === 0xff && bytes[1] === 0xd8)
      return await pdf.embedJpg(bytes);
    return null;
  } catch {
    return null;
  }
}

function partyLines(party: DocumentParty) {
  const fiscal = [
    party.taxId ? `CUIT ${party.taxId}` : '',
    party.taxCondition ?? '',
  ]
    .filter(Boolean)
    .join(' · ');
  const place = [
    party.address,
    [party.city, party.province].filter(Boolean).join(', '),
  ]
    .filter(Boolean)
    .join(' — ');
  // Sin telefono, mail ni web: el contacto entre las partes va por ATAR.
  return {
    legal:
      party.legalName && party.legalName !== party.name ? party.legalName : '',
    fiscal,
    place,
  };
}

export async function buildDocumentPdf(
  input: DocumentPdfInput,
): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle(`${input.title} ${input.number}`);
  pdf.setAuthor(input.issuer.legalName || input.issuer.name);
  pdf.setProducer('ATAR');
  pdf.setCreator('ATAR');

  const priced = input.currency !== undefined && input.currency !== null;
  let page: PDFPage = pdf.addPage([PAGE.width, PAGE.height]);
  let y = PAGE.height - MARGIN;

  const draw = (
    value: string,
    x: number,
    atY: number,
    size: number,
    font: PDFFont = regular,
    color = INK,
  ) => page.drawText(pdfSafe(value), { x, y: atY, size, font, color });
  const drawRight = (
    value: string,
    right: number,
    atY: number,
    size: number,
    font: PDFFont = regular,
    color = INK,
  ) => {
    const safe = pdfSafe(value);
    page.drawText(safe, {
      x: right - font.widthOfTextAtSize(safe, size),
      y: atY,
      size,
      font,
      color,
    });
  };
  const newPage = () => {
    page = pdf.addPage([PAGE.width, PAGE.height]);
    y = PAGE.height - MARGIN;
  };
  const ensure = (height: number) => {
    if (y - height < MARGIN + FOOTER_SPACE) newPage();
  };

  // ------------------------------------------------------------ Encabezado
  // Franja de color arriba de todo, como en una hoja membretada.
  page.drawRectangle({
    x: 0,
    y: PAGE.height - 6,
    width: PAGE.width,
    height: 6,
    color: ACCENT,
  });

  const logo = await loadLogo(pdf, input.issuer.logoUrl);
  const leftWidth = CONTENT_WIDTH * 0.56;
  let textX = MARGIN;
  const headerTop = y;
  if (logo) {
    const scale = Math.min(54 / logo.height, 110 / logo.width);
    const w = logo.width * scale;
    const h = logo.height * scale;
    page.drawImage(logo, {
      x: MARGIN,
      y: headerTop - h + 8,
      width: w,
      height: h,
    });
    textX = MARGIN + w + 12;
  } else {
    const initials =
      pdfSafe(input.issuer.name)
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
        .toUpperCase() || 'A';
    page.drawRectangle({
      x: MARGIN,
      y: headerTop - 38,
      width: 46,
      height: 46,
      color: ACCENT,
    });
    const size = 16;
    page.drawText(initials, {
      x: MARGIN + 23 - bold.widthOfTextAtSize(initials, size) / 2,
      y: headerTop - 21,
      size,
      font: bold,
      color: rgb(1, 1, 1),
    });
    textX = MARGIN + 58;
  }

  const issuer = partyLines(input.issuer);
  const issuerWidth = leftWidth - (textX - MARGIN);
  let leftY = headerTop;
  for (const part of wrap(input.issuer.name, bold, 14, issuerWidth)) {
    draw(part, textX, leftY, 14, bold);
    leftY -= 16;
  }
  for (const row of [issuer.legal, issuer.fiscal, issuer.place].filter(
    Boolean,
  )) {
    for (const part of wrap(row, regular, 8.5, issuerWidth)) {
      draw(part, textX, leftY, 8.5, regular, MUTED);
      leftY -= 11;
    }
  }

  // Derecha: tipo de documento, numero, fecha y metadatos.
  const right = PAGE.width - MARGIN;
  let rightY = headerTop;
  for (const part of wrap(
    input.title.toUpperCase(),
    bold,
    15,
    CONTENT_WIDTH - leftWidth,
  )) {
    drawRight(part, right, rightY, 15, bold, ACCENT);
    rightY -= 18;
  }
  rightY -= 2;
  const metaRows: Array<[string, string]> = [
    ['N.°', input.number],
    ['Fecha', formatDocumentDate(input.date)],
    ...((input.meta ?? []).filter(([, value]) => value) as Array<
      [string, string]
    >),
  ];
  for (const [label, value] of metaRows) {
    const valueSafe = pdfSafe(value);
    drawRight(valueSafe, right, rightY, 9, bold);
    drawRight(
      `${label}  `,
      right - bold.widthOfTextAtSize(valueSafe, 9),
      rightY,
      9,
      regular,
      MUTED,
    );
    rightY -= 12;
  }

  y = Math.min(leftY, rightY, headerTop - 46) - 10;
  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: right, y },
    thickness: 1,
    color: RULE,
  });
  y -= 20;

  if (input.qr) {
    const image = await pdf.embedPng(input.qr.png);
    const size = 118;
    page.drawRectangle({
      x: MARGIN,
      y: y - size - 12,
      width: CONTENT_WIDTH,
      height: size + 12,
      color: SOFT,
    });
    page.drawImage(image, {
      x: MARGIN + 6,
      y: y - size - 6,
      width: size,
      height: size,
    });
    const textX = MARGIN + size + 22;
    const textWidth = CONTENT_WIDTH - size - 30;
    let qrY = y - 20;
    for (const part of wrap(input.qr.title, bold, 12, textWidth)) {
      draw(part, textX, qrY, 12, bold, ACCENT);
      qrY -= 15;
    }
    qrY -= 2;
    for (const line of input.qr.lines) {
      for (const part of wrap(line, regular, 9, textWidth)) {
        if (qrY < y - size) break;
        draw(part, textX, qrY, 9, regular, INK);
        qrY -= 12;
      }
    }
    y -= size + 30;
  }

  // ------------------------------------------- Contraparte + bloques de info
  const boxes: DocumentInfoBlock[] = [];
  if (input.counterpart) {
    const party = partyLines(input.counterpart);
    boxes.push({
      title: input.counterpartLabel,
      rows: [
        ['', input.counterpart.name],
        ['', party.legal],
        ['', party.fiscal],
        ['', party.place],
      ],
    });
  } else if (input.counterpartFallback) {
    boxes.push({
      title: input.counterpartLabel,
      rows: [['', input.counterpartFallback]],
    });
  }
  boxes.push(...(input.infoBlocks ?? []));
  const visibleBoxes = boxes
    .map((box) => ({
      ...box,
      rows: box.rows.filter(([, value]) => value && value.trim()) as Array<
        [string, string]
      >,
    }))
    .filter((box) => box.rows.length > 0);

  // De a dos columnas.
  const colGap = 18;
  const colWidth = (CONTENT_WIDTH - colGap) / 2;
  for (let i = 0; i < visibleBoxes.length; i += 2) {
    const pair = visibleBoxes.slice(i, i + 2);
    const rendered = pair.map((box, index) => {
      const lines: Array<{
        text: string;
        font: PDFFont;
        color: typeof INK;
        size: number;
      }> = [];
      box.rows.forEach(([label, value], rowIndex) => {
        const isHeadline =
          !label &&
          rowIndex === 0 &&
          box === visibleBoxes[0] &&
          Boolean(input.counterpart);
        const textValue = label ? `${label}: ${value}` : value;
        const font = isHeadline ? bold : regular;
        const size = isHeadline ? 10.5 : 9;
        for (const part of wrap(textValue, font, size, colWidth - 20)) {
          lines.push({
            text: part,
            font,
            color: isHeadline ? INK : label ? INK : MUTED,
            size,
          });
        }
      });
      return { box, lines, x: MARGIN + index * (colWidth + colGap) };
    });
    const height =
      Math.max(...rendered.map((item) => item.lines.length * 12.5)) + 34;
    ensure(height + 10);
    for (const item of rendered) {
      page.drawRectangle({
        x: item.x,
        y: y - height + 12,
        width: colWidth,
        height,
        color: SOFT,
        borderColor: RULE,
        borderWidth: 0.6,
      });
      let boxY = y - 4;
      draw(item.box.title.toUpperCase(), item.x + 10, boxY, 7.5, bold, MUTED);
      boxY -= 16;
      for (const line of item.lines) {
        draw(line.text, item.x + 10, boxY, line.size, line.font, line.color);
        boxY -= 12.5;
      }
    }
    y -= height + 8;
  }
  y -= 6;

  // --------------------------------------------------------------- Tabla
  const cols = priced
    ? [
        { key: 'n', label: '#', width: 22, align: 'left' as const },
        {
          key: 'product',
          label: 'Producto / descripción',
          width: 0,
          align: 'left' as const,
        },
        { key: 'qty', label: 'Cantidad', width: 88, align: 'right' as const },
        {
          key: 'price',
          label: 'Precio unit.',
          width: 84,
          align: 'right' as const,
        },
        { key: 'total', label: 'Subtotal', width: 90, align: 'right' as const },
      ]
    : [
        { key: 'n', label: '#', width: 22, align: 'left' as const },
        {
          key: 'product',
          label: 'Producto',
          width: 170,
          align: 'left' as const,
        },
        {
          key: 'detail',
          label: 'Especificaciones',
          width: 0,
          align: 'left' as const,
        },
        { key: 'qty', label: 'Cantidad', width: 90, align: 'right' as const },
      ];
  const fixed = cols.reduce((sum, col) => sum + col.width, 0);
  const flexIndex = cols.findIndex((col) => col.width === 0);
  cols[flexIndex] = { ...cols[flexIndex], width: CONTENT_WIDTH - fixed };
  const colX: number[] = [];
  cols.reduce((x, col) => {
    colX.push(x);
    return x + col.width;
  }, MARGIN);

  const tableHeader = () => {
    page.drawRectangle({
      x: MARGIN,
      y: y - 7,
      width: CONTENT_WIDTH,
      height: 22,
      color: INK,
    });
    cols.forEach((col, index) => {
      const label = col.label.toUpperCase();
      if (col.align === 'right') {
        drawRight(
          label,
          colX[index] + col.width - 6,
          y,
          7.5,
          bold,
          rgb(1, 1, 1),
        );
      } else {
        draw(label, colX[index] + 6, y, 7.5, bold, rgb(1, 1, 1));
      }
    });
    y -= 26;
  };
  ensure(60);
  tableHeader();

  let computedTotal = 0;
  let anyPrice = false;
  input.lines.forEach((line, index) => {
    const cells: Record<
      string,
      Array<{ text: string; font: PDFFont; size: number; color: typeof INK }>
    > = {};
    const width = (key: string) =>
      cols.find((col) => col.key === key)!.width - 12;
    cells.n = [{ text: String(index + 1), font: bold, size: 9, color: MUTED }];
    const productParts = wrap(
      line.product || '—',
      bold,
      9.5,
      width('product'),
    ).map((text) => ({
      text,
      font: bold,
      size: 9.5,
      color: INK,
    }));
    if (priced && line.detail) {
      productParts.push(
        ...wrap(line.detail, regular, 8.5, width('product')).map((text) => ({
          text,
          font: regular,
          size: 8.5,
          color: MUTED,
        })),
      );
    }
    cells.product = productParts;
    if (!priced) {
      cells.detail = wrap(
        line.detail || '—',
        regular,
        8.5,
        width('detail'),
      ).map((text) => ({
        text,
        font: regular,
        size: 8.5,
        color: INK,
      }));
    }
    const qtyText =
      typeof line.quantity === 'number'
        ? `${formatQuantity(line.quantity)} ${line.unit || 'u.'}`
        : 'A definir';
    cells.qty = wrap(qtyText, regular, 9, width('qty')).map((text) => ({
      text,
      font: regular,
      size: 9,
      color: INK,
    }));
    if (priced) {
      const hasPrice = typeof line.unitPrice === 'number' && !line.priceNote;
      const subtotal =
        hasPrice && typeof line.quantity === 'number'
          ? (line.unitPrice as number) * line.quantity
          : null;
      if (subtotal !== null) {
        computedTotal += subtotal;
        anyPrice = true;
      }
      cells.price = [
        {
          text: hasPrice
            ? formatMoney(line.unitPrice as number, input.currency)
            : line.priceNote || '—',
          font: regular,
          size: 9,
          color: hasPrice ? INK : MUTED,
        },
      ];
      cells.total = [
        {
          text: subtotal !== null ? formatMoney(subtotal, input.currency) : '—',
          font: bold,
          size: 9,
          color: subtotal !== null ? INK : MUTED,
        },
      ];
    }

    const rows = Math.max(...Object.values(cells).map((cell) => cell.length));
    const height = rows * 12 + 10;
    if (y - height < MARGIN + FOOTER_SPACE) {
      newPage();
      tableHeader();
    }
    if (index % 2 === 1) {
      page.drawRectangle({
        x: MARGIN,
        y: y - height + 14,
        width: CONTENT_WIDTH,
        height,
        color: SOFT,
      });
    }
    cols.forEach((col, colIndex) => {
      (cells[col.key] ?? []).forEach((part, partIndex) => {
        const rowY = y - partIndex * 12;
        if (col.align === 'right') {
          drawRight(
            part.text,
            colX[colIndex] + col.width - 6,
            rowY,
            part.size,
            part.font,
            part.color,
          );
        } else {
          draw(
            part.text,
            colX[colIndex] + 6,
            rowY,
            part.size,
            part.font,
            part.color,
          );
        }
      });
    });
    y -= height;
  });
  page.drawLine({
    start: { x: MARGIN, y: y + 10 },
    end: { x: right, y: y + 10 },
    thickness: 0.8,
    color: RULE,
  });

  // -------------------------------------------------------------- Totales
  if (priced) {
    const total =
      typeof input.total === 'number'
        ? input.total
        : anyPrice
          ? computedTotal
          : null;
    if (total !== null) {
      ensure(44);
      y -= 8;
      const boxWidth = 210;
      page.drawRectangle({
        x: right - boxWidth,
        y: y - 12,
        width: boxWidth,
        height: 28,
        color: rgb(0.93, 0.93, 1),
      });
      draw(
        `TOTAL ${(input.currency || 'ARS').toUpperCase()}`,
        right - boxWidth + 10,
        y - 2,
        9,
        bold,
        ACCENT,
      );
      drawRight(
        formatMoney(total, input.currency),
        right - 10,
        y - 2,
        12,
        bold,
        INK,
      );
      y -= 30;
    }
  }
  y -= 10;

  // -------------------------------------------------------- Observaciones
  for (const note of input.notes ?? []) {
    if (!note.text?.trim()) continue;
    const parts = wrap(note.text, regular, 9, CONTENT_WIDTH);
    ensure(Math.min(parts.length, 4) * 12 + 22);
    draw(note.title.toUpperCase(), MARGIN, y, 7.5, bold, MUTED);
    y -= 14;
    for (const part of parts) {
      ensure(12);
      draw(part, MARGIN, y, 9);
      y -= 12;
    }
    y -= 10;
  }

  // ---------------------------------------------------------------- Firmas
  if (input.signatures?.length) {
    ensure(70);
    y -= 34;
    const slot = CONTENT_WIDTH / input.signatures.length;
    input.signatures.forEach((label, index) => {
      const x = MARGIN + index * slot;
      page.drawLine({
        start: { x: x + 10, y },
        end: { x: x + slot - 30, y },
        thickness: 0.7,
        color: MUTED,
      });
      draw(label, x + 10, y - 12, 8, regular, MUTED);
    });
    y -= 24;
  }

  // ------------------------------------------------------------------ Pie
  const pages = pdf.getPages();
  const footer = input.footerNote ?? 'Documento generado en ATAR.';
  pages.forEach((current, index) => {
    current.drawLine({
      start: { x: MARGIN, y: MARGIN + 6 },
      end: { x: right, y: MARGIN + 6 },
      thickness: 0.5,
      color: RULE,
    });
    const left = pdfSafe(`${input.title} N.° ${input.number} · ${footer}`);
    current.drawText(left.length > 110 ? `${left.slice(0, 107)}...` : left, {
      x: MARGIN,
      y: MARGIN - 6,
      size: 7.5,
      font: regular,
      color: MUTED,
    });
    const label = `Página ${index + 1} de ${pages.length}`;
    current.drawText(pdfSafe(label), {
      x: right - regular.widthOfTextAtSize(pdfSafe(label), 7.5),
      y: MARGIN - 6,
      size: 7.5,
      font: regular,
      color: MUTED,
    });
  });

  return Buffer.from(await pdf.save());
}
