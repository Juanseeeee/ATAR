import { BadRequestException } from '@nestjs/common';
import { CompanyType, MembershipRole } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { LocationsService } from '../locations/locations.service';
import { BuyerActionsService } from './buyer-actions.service';
import { AdvisorService, lineView, normalizeLine } from './advisor.service';
import { missingFields, OWN_SHEETS } from './product-sheets';
import type { AdvisorTurn } from './supplier-advisor.ai';
import {
  bestReferencePrice,
  productTokens,
  quoteRequestMessage,
  rankingOptions,
  relevantCandidates,
  rankSuppliers,
  type SupplierCandidate,
} from './supplier-search';

const BALCARCE = { latitude: -37.8464, longitude: -58.2555 };

function candidate(
  partial: Partial<SupplierCandidate> & { id: string },
): SupplierCandidate {
  return {
    name: `Proveedor ${partial.id}`,
    city: null,
    province: null,
    latitude: null,
    longitude: null,
    logoUrl: null,
    isVerified: false,
    leadTimeDays: null,
    categories: [],
    products: [],
    referencePrices: [],
    rating: null,
    sellers: ['Ana Gómez'],
    ...partial,
  };
}

const bolsa = (
  unitPrice: number,
  extra: Partial<SupplierCandidate['referencePrices'][number]> = {},
) => ({
  category: 'Bolsas PP',
  productName: 'Bolsa papa 20 kg',
  unitPrice,
  currency: 'ARS',
  unit: 'unidad',
  minQuantity: null,
  ...extra,
});

const CANDIDATES: SupplierCandidate[] = [
  // Mar del Plata (~60 km de Balcarce), con precio y buenas calificaciones.
  candidate({
    id: 'mdp',
    categories: ['Bolsas PP'],
    latitude: -37.9976,
    longitude: -57.5482,
    referencePrices: [bolsa(420)],
    rating: { average: 4.8, count: 25 },
  }),
  // Rosario (lejos), mas barato, una sola calificacion de 5.
  candidate({
    id: 'ros',
    categories: ['Bolsas PP'],
    latitude: -32.947,
    longitude: -60.6332,
    referencePrices: [bolsa(390)],
    rating: { average: 5, count: 1 },
  }),
  // Vende bolsas pero no cargo ubicacion ni precio.
  candidate({ id: 'sin-datos', categories: ['Bolsas PP'] }),
  // Solo declara el producto, no el rubro.
  candidate({
    id: 'por-producto',
    products: ['Bolsas de papa'],
    latitude: -37.32,
    longitude: -59.13,
  }),
  // No vende bolsas.
  candidate({
    id: 'telas',
    categories: ['Rollos y Telas'],
    latitude: -37.85,
    longitude: -58.26,
    referencePrices: [
      {
        ...bolsa(10),
        category: 'Rollos y Telas',
        productName: 'Tela tubular 52 mm',
      },
    ],
  }),
];

const NEED = {
  product: 'bolsas para papa de 20 kg',
  category: 'Bolsas PP',
  quantity: 5000,
};

describe('busqueda de proveedores', () => {
  it('reduce el producto a palabras utiles', () => {
    expect(productTokens('5000 Bolsas para papas de 20kg')).toEqual([
      'bolsa',
      'papa',
      '20kg',
    ]);
  });

  it('cuenta cuantos hay para cada boton y descarta los que no venden lo pedido', () => {
    expect(rankingOptions(NEED, CANDIDATES, BALCARCE)).toEqual({
      total: 4,
      nearest: { count: 3, needsLocation: false },
      cheapest: { count: 2 },
      top_rated: { count: 2 },
    });
    expect(rankingOptions(NEED, CANDIDATES, null).nearest.needsLocation).toBe(
      true,
    );
  });

  it('ordena por distancia real a la localidad del comprador', () => {
    const result = rankSuppliers(NEED, CANDIDATES, 'nearest', BALCARCE);
    expect(result.map((s) => s.id)).toEqual(['mdp', 'por-producto', 'ros']);
    expect(result[0].distanceKm).toBeGreaterThan(55);
    expect(result[0].distanceKm).toBeLessThan(75);
    expect(rankSuppliers(NEED, CANDIDATES, 'nearest', null)).toEqual([]);
  });

  it('ordena por precio de referencia y solo muestra los que lo cargaron', () => {
    const result = rankSuppliers(NEED, CANDIDATES, 'cheapest', BALCARCE);
    expect(result.map((s) => [s.id, s.referencePrice?.unitPrice])).toEqual([
      ['ros', 390],
      ['mdp', 420],
    ]);
  });

  it('una calificacion de 5 con un voto no le gana a 4,8 con 25', () => {
    expect(
      rankSuppliers(NEED, CANDIDATES, 'top_rated', null).map((s) => s.id),
    ).toEqual(['mdp', 'ros']);
  });

  it('elige el precio que aplica a la cantidad pedida y prefiere pesos', () => {
    const supplier = candidate({
      id: 'x',
      referencePrices: [
        bolsa(300, { minQuantity: 10000 }),
        bolsa(1, { currency: 'USD' }),
        bolsa(450),
        bolsa(500),
      ],
    });
    expect(bestReferencePrice(NEED, supplier)?.unitPrice).toBe(450);
    expect(
      bestReferencePrice({ ...NEED, quantity: 20000 }, supplier)?.unitPrice,
    ).toBe(300);
  });

  it('no usa el precio de otro producto del rubro', () => {
    const supplier = candidate({
      id: 'telas-2',
      categories: ['Rollos y Telas'],
      referencePrices: [
        {
          ...bolsa(890, { minQuantity: 2000 }),
          category: 'Rollos y Telas',
          productName: 'Tela tubular 60 cm 70 g/m²',
        },
        {
          ...bolsa(1600),
          category: 'Rollos y Telas',
          productName: 'Tela plana laminada 1 cara',
        },
      ],
    });
    const tubular = {
      product: 'tela tubular 90 cm',
      category: 'Rollos y Telas',
      quantity: 1500,
    };
    // La tubular pide minimo 2000 m: no hay precio para 1500, pero tampoco se muestra el de la plana.
    expect(bestReferencePrice(tubular, supplier)).toBeNull();
    expect(
      bestReferencePrice({ ...tubular, quantity: 3000 }, supplier)?.unitPrice,
    ).toBe(890);
    expect(
      bestReferencePrice({ ...tubular, product: 'tela plana' }, supplier)
        ?.unitPrice,
    ).toBe(1600);
  });

  it('arma el mensaje de pedido de cotizacion para el vendedor', () => {
    const message = quoteRequestMessage(
      {
        product: 'bolsas para papa de 20 kg',
        quantity: 5000,
        unit: 'unidades',
        specs: { Color: 'blanca' },
        notes: '',
      },
      'Balcarce, Buenos Aires',
    );
    expect(message).toContain(
      'cotización de 5.000 unidades de bolsas para papa de 20 kg',
    );
    expect(message).toContain('Especificaciones: Color: blanca.');
    expect(message).toContain('Entrega en Balcarce, Buenos Aires.');
  });
});

describe('LocationsService', () => {
  const locations = new LocationsService();

  it('encuentra localidades sin importar acentos y filtra por provincia', () => {
    expect(locations.search('balcarce')[0]).toMatchObject({
      name: 'Balcarce',
      province: 'Buenos Aires',
    });
    expect(locations.search('cordoba, cordoba')[0]).toMatchObject({
      name: 'Córdoba',
      province: 'Córdoba',
    });
    expect(locations.resolve('Rosario, Santa Fe')).toMatchObject({
      name: 'Rosario',
      province: 'Santa Fe',
    });
    expect(locations.resolve('caba')?.province).toBe(
      'Ciudad Autónoma de Buenos Aires',
    );
  });
});

describe('pedidos de varios renglones', () => {
  const TUBULAR = {
    product: 'tela tubular 90 cm',
    category: 'Rollos y Telas',
    quantity: 1500,
  };

  it('primero los proveedores que cubren mas renglones', () => {
    const both = candidate({
      id: 'ambos',
      categories: ['Bolsas PP', 'Rollos y Telas'],
    });
    const ordered = relevantCandidates([NEED, TUBULAR], [...CANDIDATES, both]);
    expect(ordered[0].id).toBe('ambos');
    expect(ordered.map((c) => c.id)).toContain('telas');
    const cheapest = rankSuppliers(
      [TUBULAR, NEED],
      CANDIDATES,
      'cheapest',
      null,
    );
    expect(cheapest.find((s) => s.id === 'telas')).toMatchObject({
      coverage: { covered: 1, total: 2 },
      referencePrice: { productName: 'Tela tubular 52 mm' },
    });
  });

  it('arma un mensaje numerado con un renglon por producto', () => {
    const message = quoteRequestMessage(
      [
        {
          product: 'tela tubular',
          quantity: 1500,
          unit: 'metros',
          specs: { 'Ancho de boca': '90 cm', Gramaje: '70 g/m²' },
          notes: '',
        },
        {
          product: 'tela plana laminada',
          quantity: 800,
          unit: 'kg',
          specs: { Ancho: '150 cm', Laminado: '1 cara' },
          notes: 'Repetir pedido anterior',
        },
      ],
      'Balcarce, Buenos Aires',
    );
    expect(message).toContain('Hola, quiero pedir una cotización de:');
    expect(message).toContain(
      '1. 1.500 metros de tela tubular — Ancho de boca: 90 cm; Gramaje: 70 g/m²',
    );
    expect(message).toContain(
      '2. 800 kg de tela plana laminada — Ancho: 150 cm; Laminado: 1 cara (Repetir pedido anterior)',
    );
    expect(message).toContain('Entrega en Balcarce, Buenos Aires.');
  });

  it('en telas pide ancho, gramaje y si son metros o kilos', () => {
    const tubular = OWN_SHEETS.find((s) => s.label === 'Tela tubular')!;
    expect(
      missingFields(
        { quantity: 1500, unit: '', specs: { 'Ancho de boca': '90 cm' } },
        tubular,
      ),
    ).toEqual(['Unidad', 'Gramaje']);
    expect(
      missingFields(
        {
          quantity: 1500,
          unit: 'metros',
          specs: { 'Ancho de boca': '90 cm', Gramaje: '70 g/m²' },
        },
        tubular,
      ),
    ).toEqual([]);
    // En los rubros del catalogo solo se exige la cantidad.
    expect(
      missingFields({ quantity: null, unit: '', specs: {} }, null),
    ).toEqual(['Cantidad']);
  });
});

describe('AdvisorService', () => {
  const buyer: AuthUser = {
    userId: 'user-1',
    email: 'comprador@example.com',
    memberships: [
      {
        role: MembershipRole.BUYER,
        companyId: 'buyer-1',
        companyType: CompanyType.BUYER,
      },
    ],
  };

  const BOLSA_LINE = {
    product: 'bolsas para papa de 20 kg',
    family: 'bolsas pp',
    quantity: 5000,
    unit: 'unidades',
    specs: [],
    notes: '',
  };

  function aiTurn(partial: Partial<AdvisorTurn>): AdvisorTurn {
    return {
      intent: 'build_order',
      reply: 'Perfecto. ¿Cómo querés verlos?',
      lines: [BOLSA_LINE],
      ranking: null,
      supplier_name: null,
      all_suppliers: false,
      top_count: null,
      supplier_names: [],
      request_hint: null,
      pick: null,
      location: null,
      rating_score: null,
      rating_comment: null,
      edit_item_hint: null,
      edit_quantity: null,
      edit_due_date: null,
      doc_kind: null,
      attachment_unreadable: false,
      ...partial,
    };
  }

  const MY_SELLERS = [
    {
      sellerUserId: 'seller-1',
      sellerName: 'Juan Pérez',
      supplierCompanyId: 'mdp',
      supplierName: 'Proveedor mdp',
      city: 'Mar del Plata',
      lastContactAt: '2026-11-20T10:00:00.000Z',
    },
  ];

  const CATALOG = [
    { label: 'Bolsas PP', searchKeywords: [], fields: [] },
    { label: 'Rollos y Telas', searchKeywords: [], fields: [] },
  ];

  const REQUESTS = [
    {
      id: 'req-telas',
      title: 'Telas tubulares',
      status: 'REVIEWING',
      items: [{ productName: 'Tela tubular 60 cm' }],
      order: null,
      awardedQuote: null,
      quotes: [{ id: 'q1' }, { id: 'q2' }],
    },
    {
      id: 'req-bigbag',
      title: 'Big bags',
      status: 'ORDER_ISSUED',
      items: [{ productName: 'Big bag 1000 kg' }],
      order: { fulfillmentStatus: 'DELIVERED' },
      awardedQuote: { supplierCompany: { name: 'Rafias del Sur' } },
      quotes: [],
    },
    {
      id: 'req-bolsas',
      title: 'Bolsas de papa',
      status: 'ORDER_ISSUED',
      items: [{ productName: 'Bolsa 20 kg' }],
      order: { fulfillmentStatus: 'IN_PRODUCTION' },
      awardedQuote: { supplierCompany: { name: 'Plasticos Norte' } },
      quotes: [],
    },
  ];

  function build(
    result: AdvisorTurn,
    companyLocation: {
      localityId: string | null;
      city: string | null;
      province: string | null;
    } | null = null,
  ) {
    const prisma = {
      company: { findUnique: jest.fn().mockResolvedValue(companyLocation) },
      request: { findMany: jest.fn().mockResolvedValue(REQUESTS) },
      quote: { findMany: jest.fn().mockResolvedValue([]) },
      notification: { count: jest.fn().mockResolvedValue(0) },
    };
    const records = { answer: jest.fn().mockResolvedValue('respuesta') };
    const supplierData = {
      ratingForBuyer: jest
        .fn()
        .mockResolvedValue({ canRate: true, mine: null }),
    };
    const assistant = {
      consumeRateLimit: jest.fn(),
      getCatalog: jest.fn().mockResolvedValue(CATALOG),
      searchSuppliers: jest.fn().mockResolvedValue([
        {
          id: 'mdp',
          name: 'Proveedor mdp',
          city: null,
          logoUrl: null,
          sellers: ['Ana Gómez'],
        },
      ]),
    };
    const ai = { runTurn: jest.fn().mockResolvedValue(result) };
    const search = { loadCandidates: jest.fn().mockResolvedValue(CANDIDATES) };
    const orders = {
      findMySeller: jest.fn().mockResolvedValue(MY_SELLERS),
      sellersOf: jest.fn().mockResolvedValue(MY_SELLERS),
    };
    const service = new AdvisorService(
      prisma as never,
      assistant as never,
      ai as never,
      search as never,
      new LocationsService(),
      orders as never,
      records as never,
      new BuyerActionsService(prisma as never, supplierData as never),
      {} as never,
    );
    return { service, ai, search, orders, prisma };
  }

  const messages = [
    {
      role: 'user' as const,
      text: 'Necesito cotizar 5000 bolsas para papas de 20kg',
    },
  ];

  it('con la ficha completa ofrece mandarlo al vendedor o pedir cotizaciones', async () => {
    const { service, search } = build(aiTurn({}));
    const result = await service.turn(buyer, { messages });
    expect(result.lines[0]).toMatchObject({
      family: 'Bolsas PP',
      category: 'Bolsas PP',
      missing: [],
    });
    expect(result.ready).toBe(true);
    expect(result.offerExits).toBe(true);
    expect(result.options).toBeNull();
    expect(search.loadCandidates).not.toHaveBeenCalled();
  });

  it('"pedí cotizaciones" muestra las tres formas de ver proveedores', async () => {
    const { service } = build(aiTurn({ intent: 'request_quotes' }));
    const result = await service.turn(buyer, { messages });
    expect(result.options?.total).toBe(4);
    expect(result.options?.nearest.needsLocation).toBe(true);
    expect(result.suppliers).toBeNull();
  });

  it('"mandáselo a mi vendedor" ofrece sus vendedores sin enviar nada', async () => {
    const { service, orders } = build(
      aiTurn({ intent: 'send_to_seller', supplier_name: 'Juan' }),
    );
    const result = await service.turn(buyer, { messages });
    expect(orders.findMySeller).toHaveBeenCalledWith('buyer-1', 'Juan');
    expect(result.sellerChoices).toEqual(MY_SELLERS);

    orders.findMySeller.mockResolvedValue([]);
    orders.sellersOf.mockResolvedValue([]);
    const none = await service.turn(buyer, { messages });
    expect(none.sellerChoices).toEqual([]);
    expect(none.reply).toContain('Todavía no trabajaste con "Juan"');
  });

  it('el endpoint de opciones cuenta proveedores sin pasar por Claude', async () => {
    const { service, ai } = build(aiTurn({}));
    const result = await service.options(buyer, {
      lines: [
        { product: 'bolsas para papa', category: 'Bolsas PP', quantity: 5000 },
      ],
    });
    expect(ai.runTurn).not.toHaveBeenCalled();
    expect(result.options.total).toBe(4);
    expect(result.reply).toContain('Encontré 4 proveedores');
  });

  it('si a una tela le faltan datos, pregunta antes de buscar proveedores', async () => {
    const { service, search } = build(
      aiTurn({
        reply:
          'Los 90 cm son de ancho de boca? La cantidad, en metros o en kilos?',
        lines: [
          {
            product: 'tela tubular 90 cm',
            family: 'Tela tubular',
            quantity: 1500,
            unit: '',
            specs: [{ field: 'ancho de boca', value: '90 cm' }],
            notes: '',
          },
        ],
      }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.ready).toBe(false);
    expect(result.lines[0].missing).toEqual(['Unidad', 'Gramaje']);
    expect(result.lines[0].specs).toEqual({ 'Ancho de boca': '90 cm' });
    expect(result.lines[0].fields.map((f) => f.label)).toContain('Gramaje');
    expect(result.options).toBeNull();
    expect(search.loadCandidates).not.toHaveBeenCalled();
  });

  it('el comprador puede pedir ver proveedores aunque falten datos', async () => {
    const { service } = build(
      aiTurn({
        intent: 'find_suppliers',
        lines: [
          {
            product: 'tela tubular',
            family: 'Tela tubular',
            quantity: null,
            unit: '',
            specs: [],
            notes: '',
          },
        ],
      }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.ready).toBe(false);
    expect(result.options?.total).toBe(1);
  });

  it('le pasa a Claude los datos que faltan y el PDF adjunto', async () => {
    const { service, ai } = build(aiTurn({}));
    await service.turn(buyer, {
      messages,
      document: {
        data: 'x'.repeat(200),
        mediaType: 'application/pdf',
        name: 'pedido.pdf',
      },
      state: {
        lines: [
          {
            product: 'tela plana',
            family: 'Tela plana',
            category: 'Rollos y Telas',
            quantity: 800,
            unit: 'kg',
            specs: { Ancho: '150 cm' },
          },
        ],
      },
    });
    const params = (
      ai.runTurn.mock.calls[0] as [
        {
          document: { name: string };
          state: { lines: { missing: string[] }[] };
        },
      ]
    )[0];
    expect(params.document.name).toBe('pedido.pdf');
    expect(params.state.lines[0].missing).toEqual(['Gramaje']);
  });

  it('conserva los renglones si Claude responde sin ellos', async () => {
    const { service } = build(aiTurn({ intent: 'other', lines: [] }));
    const result = await service.turn(buyer, {
      messages,
      state: {
        lines: [{ product: 'bolsas', family: 'Bolsas PP', quantity: 10 }],
      },
    });
    expect(result.lines.map((l) => l.product)).toEqual(['bolsas']);
  });

  it('pide la localidad para "mas cercanos" y despues usa la que dijo el comprador', async () => {
    const first = build(aiTurn({ intent: 'show_ranking', ranking: 'nearest' }));
    const asked = await first.service.turn(buyer, { messages });
    expect(asked.needsLocation).toBe(true);
    expect(asked.suppliers).toEqual([]);

    const second = build(
      aiTurn({
        intent: 'show_ranking',
        ranking: 'nearest',
        location: 'Balcarce, Buenos Aires',
      }),
    );
    const shown = await second.service.turn(buyer, { messages });
    expect(shown.location?.label).toBe('Balcarce, Buenos Aires');
    expect(shown.suppliers?.map((s) => s.id)).toEqual([
      'mdp',
      'por-producto',
      'ros',
      // Sin ubicacion cargada: igual se muestra, al final.
      'sin-datos',
    ]);
    expect(shown.reply).toContain('más cercanos a Balcarce, Buenos Aires');
    expect(shown.reply).toContain('el resto no cargó su ubicación');
  });

  it('"mostrame todos" sin orden muestra todos los que venden lo pedido', async () => {
    const { service } = build(
      aiTurn({ intent: 'show_ranking', ranking: null }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.suppliers?.map((s) => s.id).sort()).toEqual([
      'mdp',
      'por-producto',
      'ros',
      'sin-datos',
    ]);
    expect(result.reply).toContain('Estos son los 4 proveedores');
  });

  it('"a todos y ademas a Proveedor Telas": los deja marcados en un solo paso', async () => {
    const { service } = build(
      aiTurn({
        intent: 'send_quotes',
        all_suppliers: true,
        supplier_names: ['proveedor telas', 'Empresa Inexistente'],
      }),
    );
    const result = await service.turn(buyer, {
      messages,
      state: { lastRanking: 'top_rated' },
    });
    const ids = result.suppliers?.map((s) => s.id) ?? [];
    expect(ids.slice(0, 2)).toEqual(['mdp', 'ros']);
    expect([...ids].sort()).toEqual([
      'mdp',
      'por-producto',
      'ros',
      'sin-datos',
      'telas',
    ]);
    expect(ids[ids.length - 1]).toBe('telas');
    expect(result.preselected).toEqual(ids);
    expect(result.reply).toContain(
      'los 5: los 4 que encontré y Proveedor telas',
    );
    expect(result.reply).toContain('No encontré a "Empresa Inexistente"');
  });

  it('"a los 2 mejor calificados y a Proveedor Telas" marca los tres', async () => {
    const { service } = build(
      aiTurn({
        intent: 'send_quotes',
        ranking: 'top_rated',
        top_count: 2,
        supplier_names: ['proveedor telas'],
      }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.preselected).toEqual(['mdp', 'ros', 'telas']);
    expect(result.reply).toContain(
      'los 3: los 2 mejor calificados y Proveedor telas',
    );
  });

  it('si la empresa nombrada ya esta entre los N, suma el siguiente', async () => {
    const { service } = build(
      aiTurn({
        intent: 'send_quotes',
        ranking: 'top_rated',
        top_count: 2,
        supplier_names: ['Proveedor mdp'],
      }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.preselected).toHaveLength(3);
    expect(result.preselected?.[0]).toBe('ros');
    expect(result.preselected).toContain('mdp');
  });

  it('"a los 3 mas baratos" sin nombrar empresas', async () => {
    const { service } = build(
      aiTurn({ intent: 'send_quotes', ranking: 'cheapest', top_count: 3 }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.preselected).toHaveLength(3);
    expect(result.reply).toContain('los 3 con mejor precio de referencia');
  });

  it('"mandaselo al segundo" marca solo esa empresa de la lista mostrada', async () => {
    const { service } = build(
      aiTurn({ intent: 'send_quotes', supplier_names: ['Proveedor ros'] }),
    );
    const result = await service.turn(buyer, {
      messages,
      state: {
        shownSuppliers: [
          { id: 'mdp', name: 'Proveedor mdp' },
          { id: 'ros', name: 'Proveedor ros' },
        ],
      },
    });
    expect(result.preselected).toEqual(['ros']);
    expect(result.reply).toContain('Te dejé marcado a Proveedor ros');
  });

  it('prepara el mensaje para el vendedor de la empresa elegida de la lista', async () => {
    const { service } = build(
      aiTurn({ intent: 'contact_supplier', supplier_name: 'Proveedor mdp' }),
    );
    const result = await service.turn(buyer, {
      messages,
      state: {
        shownSuppliers: [
          { id: 'mdp', name: 'Proveedor mdp' },
          { id: 'ros', name: 'Proveedor ros' },
        ],
      },
    });
    expect(result.contact).toMatchObject({
      supplierId: 'mdp',
      sellers: ['Ana Gómez'],
    });
    expect(result.contact?.message).toContain(
      '5.000 unidades de bolsas para papa de 20 kg',
    );
  });

  it('avisa cuando nadie vende lo pedido', async () => {
    const { service } = build(
      aiTurn({
        intent: 'request_quotes',
        lines: [{ ...BOLSA_LINE, product: 'tornillos', family: '' }],
      }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.noSuppliers).toBe(true);
    expect(result.reply).toContain('no hay proveedores en ATAR');
  });

  it('los botones ordenan sin pasar por Claude', async () => {
    const { service, ai } = build(aiTurn({}), {
      localityId: '06063010',
      city: 'Balcarce',
      province: 'Buenos Aires',
    });
    const result = await service.rank(buyer, {
      lines: [
        { product: 'bolsas para papa', category: 'Bolsas PP', quantity: 5000 },
      ],
      ranking: 'nearest',
    });
    expect(ai.runTurn).not.toHaveBeenCalled();
    expect(result.suppliers[0].id).toBe('mdp');
    await expect(
      service.rank(buyer, { lines: [{ product: '' }], ranking: 'cheapest' }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('"cancelá la de telas" la deja lista para confirmar, sin cancelar', async () => {
    const { service } = build(
      aiTurn({ intent: 'cancel_request', request_hint: 'telas' }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.requestAction).toEqual({
      kind: 'cancel_request',
      requestId: 'req-telas',
      title: 'Telas tubulares',
      supplierName: null,
      openQuotes: 2,
    });
    expect(result.reply).toContain(
      '2 cotizaciones recibidas quedan rechazadas',
    );
  });

  it('no ofrece cancelar una solicitud ya adjudicada', async () => {
    const { service } = build(
      aiTurn({ intent: 'cancel_request', request_hint: 'big bags' }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.requestAction).toBeNull();
    expect(result.reply).toContain('ya está adjudicada a Rafias del Sur');
  });

  it('"ya me llegó" confirma la recepción del pedido entregado', async () => {
    const { service } = build(aiTurn({ intent: 'confirm_receipt' }));
    const result = await service.turn(buyer, { messages });
    expect(result.requestAction).toMatchObject({
      kind: 'confirm_receipt',
      requestId: 'req-bigbag',
      supplierName: 'Rafias del Sur',
    });
  });

  it('no confirma la recepción de un pedido que no se entregó', async () => {
    const { service } = build(
      aiTurn({ intent: 'confirm_receipt', request_hint: 'bolsas de papa' }),
    );
    const result = await service.turn(buyer, { messages });
    expect(result.requestAction).toBeNull();
    expect(result.reply).toContain('todavía no marcó');
    expect(result.reply).toContain('en producción');
  });

  it('"repetí el pedido de big bags" copia los renglones del pedido anterior', async () => {
    const { service, prisma } = build(
      aiTurn({ intent: 'repeat_order', request_hint: 'big bags', lines: [] }),
    );
    prisma.request.findMany.mockResolvedValue([
      {
        id: 'old',
        title: 'Big bags',
        createdAt: new Date('2026-10-10T12:00:00Z'),
        items: [
          {
            productName: 'Big bag 1000 kg',
            category: 'Bolsas PP',
            quantity: 200,
            unit: 'unidades',
            specifications:
              'Familia: Bolsas PP\nMedida: 90x90x120; Gramaje: 160 g/m²\nCon valvula de descarga',
          },
        ],
        awardedQuote: { supplierCompany: { name: 'Rafias del Sur' } },
      },
    ]);
    const result = await service.turn(buyer, { messages });
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]).toMatchObject({
      product: 'Big bag 1000 kg',
      family: 'Bolsas PP',
      quantity: 200,
      specs: { Medida: '90x90x120', Gramaje: '160 g/m²' },
      notes: 'Con valvula de descarga',
    });
    expect(result.reply).toContain('Rafias del Sur');
  });

  it('"cambiá la cantidad" no se ofrece si la solicitud ya tiene cotizaciones', async () => {
    const { service, prisma } = build(
      aiTurn({ intent: 'edit_request', edit_quantity: 8000 }),
    );
    prisma.request.findMany.mockResolvedValue([
      {
        id: 'r1',
        title: 'Bolsas de papa',
        createdAt: new Date(),
        dueDate: null,
        items: [
          { id: 'i1', productName: 'Bolsa 20 kg', quantity: 5000, unit: 'u' },
        ],
        _count: { quotes: 2 },
      },
    ]);
    const blocked = await service.turn(buyer, { messages });
    expect(blocked.requestEdit).toBeNull();
    expect(blocked.reply).toContain('ya recibió cotizaciones');

    prisma.request.findMany.mockResolvedValue([
      {
        id: 'r1',
        title: 'Bolsas de papa',
        createdAt: new Date(),
        dueDate: null,
        items: [
          { id: 'i1', productName: 'Bolsa 20 kg', quantity: 5000, unit: 'u' },
        ],
        _count: { quotes: 0 },
      },
    ]);
    const ok = await service.turn(buyer, { messages });
    expect(ok.requestEdit).toEqual({
      requestId: 'r1',
      title: 'Bolsas de papa',
      items: [
        {
          requestItemId: 'i1',
          product: 'Bolsa 20 kg',
          from: 5000,
          to: 8000,
          unit: 'u',
        },
      ],
      dueDate: null,
    });
  });

  it('"calificá a Rafias del Sur con 5" deja la calificación lista', async () => {
    const { service, prisma } = build(
      aiTurn({
        intent: 'rate_supplier',
        supplier_name: 'rafias del sur',
        rating_score: 5,
      }),
    );
    prisma.quote.findMany.mockResolvedValue([
      {
        status: 'AWARDED',
        supplierCompany: { id: 'rds', name: 'Rafias del Sur' },
        request: { title: 'Big bags', createdAt: new Date(), items: [] },
      },
      {
        status: 'REJECTED',
        supplierCompany: { id: 'pn', name: 'Plasticos Norte' },
        request: { title: 'Big bags', createdAt: new Date(), items: [] },
      },
    ]);
    const result = await service.turn(buyer, { messages });
    expect(result.rating).toMatchObject({ supplierCompanyId: 'rds', score: 5 });
  });

  it('"¿qué novedades tengo?" junta lo pendiente', async () => {
    const { service, prisma } = build(aiTurn({ intent: 'summary' }));
    prisma.request.findMany
      .mockResolvedValueOnce(REQUESTS)
      .mockResolvedValueOnce([]);
    const result = await service.turn(buyer, { messages });
    expect(result.reply).toContain('falta que confirmes la recepción');
    expect(result.reply).toContain('cotizaciones');
  });

  it('normaliza los campos con los nombres de la ficha y conserva los demas', () => {
    const line = normalizeLine(
      {
        product: ' Tela tubular ',
        family: 'tela TUBULAR',
        quantity: 1500,
        unit: 'metros',
        specs: [
          { field: 'gramaje', value: '70 g/m²' },
          { field: 'laminado', value: 'si' },
          { field: 'Logo', value: 'sí' },
        ],
        notes: '',
      },
      CATALOG,
    );
    expect(line).toEqual({
      product: 'Tela tubular',
      family: 'Tela tubular',
      category: 'Rollos y Telas',
      quantity: 1500,
      unit: 'metros',
      specs: { Gramaje: '70 g/m²', Laminado: 'Sí', Logo: 'sí' },
      notes: '',
    });
    expect(lineView(line!, CATALOG).missing).toEqual(['Ancho de boca']);
  });
});
