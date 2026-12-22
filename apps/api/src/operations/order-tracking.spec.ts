import {
  buildOrderLines,
  computeTracking,
  deliveryValue,
  DeliveryLike,
  InvoiceLike,
} from './order-tracking';
import {
  deliveryTraceCode,
  formatTraceCode,
  invoiceLegend,
  orderTraceCode,
  quoteTraceCode,
} from './trace';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2027-03-01T12:00:00Z');

// Ejemplo de la guia: 10.000 big bags a USD 8 (neto del vendedor 7,92 con 1% ATAR sumado).
const request = {
  title: 'Big bags',
  productName: 'Big bag',
  quantityRequested: null,
  items: [
    {
      id: 'bb',
      productName: 'Big bag 1 t',
      quantity: 10000,
      unit: 'unidades',
      position: 0,
    },
  ],
};
const quote = {
  amount: 80000,
  netAmount: 79207.92,
  items: [
    {
      requestItemId: 'bb',
      availability: 'QUOTED',
      unitPrice: 8,
      netUnitPrice: 7.920792,
    },
  ],
};
const lines = buildOrderLines(request, quote);

function delivery(
  sequence: number,
  dispatched: number,
  received: number | null,
  rejected = 0,
  daysAgo = 1,
): DeliveryLike {
  return {
    id: `d${sequence}`,
    sequence,
    status:
      received === null
        ? 'IN_TRANSIT'
        : received + rejected === dispatched && rejected === 0
          ? 'RECEIVED'
          : 'RECEIVED_WITH_DIFFERENCES',
    dispatchedAt: new Date(now.getTime() - daysAgo * DAY),
    receivedAt:
      received === null ? null : new Date(now.getTime() - daysAgo * DAY),
    items: [
      {
        lineKey: 'bb',
        quantityDispatched: dispatched,
        quantityReceived: received,
        quantityRejected: rejected,
      },
    ],
  };
}

function track(
  deliveries: DeliveryLike[],
  invoices: InvoiceLike[] = [],
  extra: Partial<Parameters<typeof computeTracking>[0]> = {},
) {
  return computeTracking({
    lines,
    deliveries,
    invoices,
    fulfillmentStatus: 'DISPATCHED',
    requestStatus: 'ORDER_ISSUED',
    promisedDate: null,
    currency: 'USD',
    now,
    ...extra,
  });
}

function invoice(
  quantity: number,
  netAmount: number,
  extra: Partial<InvoiceLike> = {},
): InvoiceLike {
  return {
    id: 'i1',
    kind: 'INVOICE',
    number: '0001-00000123',
    currency: 'USD',
    netAmount,
    referencesOrder: true,
    supplierTaxId: null,
    buyerTaxId: null,
    items: [{ lineKey: 'bb', quantity, unitPrice: 8 }],
    ...extra,
  };
}

describe('codigos de trazabilidad', () => {
  it('arma la familia de codigos de la operacion', () => {
    const code = formatTraceCode(2026, 158);
    expect(code).toBe('ATAR-2026-000158');
    expect(quoteTraceCode(code, 2)).toBe('ATAR-2026-000158-P02');
    expect(orderTraceCode(code)).toBe('ATAR-2026-000158-OC01');
    expect(deliveryTraceCode(code, 3)).toBe('ATAR-2026-000158-OC01-E03');
    expect(invoiceLegend(code, '4500-12')).toContain('OC del cliente 4500-12');
  });
});

describe('buildOrderLines', () => {
  it('toma los renglones cotizados y deja afuera los no disponibles', () => {
    const result = buildOrderLines(
      {
        title: 'x',
        items: [
          { id: 'a', productName: 'A', quantity: 10, unit: 'kg', position: 0 },
          { id: 'b', productName: 'B', quantity: 5, unit: 'kg', position: 1 },
        ],
      },
      {
        amount: 100,
        items: [
          { requestItemId: 'a', availability: 'QUOTED', unitPrice: 10 },
          { requestItemId: 'b', availability: 'UNAVAILABLE', unitPrice: null },
        ],
      },
    );
    expect(result.map((line) => line.key)).toEqual(['a']);
    expect(result[0].netUnitPrice).toBe(10);
  });

  it('sin cantidad compra 1 lote por el total', () => {
    const [line] = buildOrderLines(
      {
        title: 'Servicio',
        productName: null,
        quantityRequested: null,
        items: [],
      },
      { amount: 500, netAmount: 495, items: [] },
    );
    expect(line).toMatchObject({
      key: 'main',
      ordered: 1,
      unit: 'lote',
      unitPrice: 500,
      netUnitPrice: 495,
    });
  });
});

describe('computeTracking (ejemplo de la guia)', () => {
  it('despues de la segunda entrega: 70% y entrega parcial', () => {
    const result = track(
      [delivery(1, 3000, 3000), delivery(2, 4000, 4000)],
      [invoice(7000, 56000)],
    );
    expect(result.state).toBe('PARTIAL');
    expect(result.percent).toBe(70);
    expect(result.lines[0]).toMatchObject({
      ordered: 10000,
      dispatched: 7000,
      received: 7000,
      invoiced: 7000,
      pending: 3000,
      toDispatch: 3000,
    });
    expect(result.receivedValue).toBe(56000);
    expect(result.alerts).toEqual([]);
  });

  it('completa con la tercera entrega', () => {
    const result = track([
      delivery(1, 3000, 3000),
      delivery(2, 4000, 4000),
      delivery(3, 3000, 3000),
    ]);
    expect(result.state).toBe('COMPLETED');
    expect(result.percent).toBe(100);
  });

  it('lo que esta en camino no cuenta como recibido pero si descuenta lo por despachar', () => {
    const result = track([delivery(1, 3000, 3000), delivery(2, 4000, null)]);
    expect(result.lines[0]).toMatchObject({
      received: 3000,
      inTransit: 4000,
      pending: 7000,
      toDispatch: 3000,
    });
  });

  it('marca faltantes, rechazos y recepciones demoradas', () => {
    const result = track([
      delivery(1, 3000, 2800, 100),
      delivery(2, 1000, null, 0, 4),
    ]);
    const codes = result.alerts.map((alert) => alert.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'DELIVERY_REJECTED',
        'DELIVERY_SHORT',
        'RECEIPT_PENDING',
      ]),
    );
    // Lo rechazado vuelve al saldo.
    expect(result.lines[0].pending).toBe(7200);
  });

  it('alerta factura por mas de lo entregado, precio distinto, CUIT y referencia', () => {
    const result = track(
      [delivery(1, 3000, 3000)],
      [
        invoice(4000, 40000, {
          items: [{ lineKey: 'bb', quantity: 4000, unitPrice: 10 }],
          referencesOrder: false,
          supplierTaxId: '30-11111111-1',
        }),
      ],
      {
        supplierTaxId: '30-22222222-2',
      },
    );
    const codes = result.alerts.map((alert) => alert.code);
    expect(codes).toEqual(
      expect.arrayContaining([
        'INVOICED_OVER_RECEIVED',
        'INVOICE_PRICE',
        'INVOICE_SUPPLIER_TAX',
        'INVOICE_NO_REFERENCE',
      ]),
    );
  });

  it('no alerta por un flete facturado aparte', () => {
    const result = track(
      [delivery(1, 3000, 3000)],
      [
        invoice(3000, 24500, {
          items: [
            { lineKey: 'bb', quantity: 3000, unitPrice: 8 },
            { lineKey: null, quantity: 1, unitPrice: 500 },
          ],
        }),
      ],
    );
    const codes = result.alerts.map((alert) => alert.code);
    expect(codes).not.toContain('INVOICE_PRICE');
    expect(codes).not.toContain('INVOICE_AMOUNT');
  });

  it('sin precios por renglon compara el neto', () => {
    const result = track(
      [delivery(1, 3000, 3000)],
      [
        invoice(3000, 30000, {
          items: [{ lineKey: 'bb', quantity: 3000, unitPrice: null }],
        }),
      ],
    );
    expect(result.alerts.map((alert) => alert.code)).toContain(
      'INVOICE_AMOUNT',
    );
  });

  it('pide la factura de lo recibido hace mas de 5 dias', () => {
    const result = track([delivery(1, 3000, 3000, 0, 6)]);
    expect(result.alerts.map((alert) => alert.code)).toContain(
      'MISSING_INVOICE',
    );
  });

  it('la nota de credito resta lo facturado y solo ATAR ve el aviso de comision', () => {
    const result = track(
      [delivery(1, 3000, 3000)],
      [
        invoice(3000, 24000),
        invoice(500, 4000, { id: 'nc', kind: 'CREDIT_NOTE', number: 'NC-1' }),
      ],
    );
    expect(result.lines[0].invoiced).toBe(2500);
    expect(result.invoicedNet).toBe(20000);
    expect(
      result.alerts.find((alert) => alert.code === 'CREDIT_NOTE')?.adminOnly,
    ).toBe(true);
  });

  it('demorada si paso la fecha prometida con saldo', () => {
    const result = track([delivery(1, 3000, 3000)], [], {
      promisedDate: new Date(now.getTime() - DAY),
    });
    expect(result.delayed).toBe(true);
    expect(result.alerts.map((alert) => alert.code)).toContain('ORDER_OVERDUE');
  });
});

describe('deliveryValue', () => {
  it('valoriza lo aceptado al neto del vendedor (base de la comision)', () => {
    const value = deliveryValue(
      lines,
      [{ lineKey: 'bb', quantity: 3000 }],
      'netUnitPrice',
    );
    expect(Math.round(value)).toBe(23762);
    // 1% de ATAR sobre el neto de la primera entrega.
    expect(Math.round(value) / 100).toBeCloseTo(237.62, 1);
  });
});
