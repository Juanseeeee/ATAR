import { BadRequestException, ForbiddenException, HttpException } from '@nestjs/common';
import { CompanyType, MembershipRole } from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { AssistantService, normalizeTurn, rankSupplierMatches } from './assistant.service';
import type { AssistantTurn, CatalogCategoryForPrompt } from './request-assistant.ai';
import { renderCatalog } from './request-assistant.ai';

const CATALOG: CatalogCategoryForPrompt[] = [
  {
    label: 'Big Bags',
    searchKeywords: ['bolsón', 'maxisaco'],
    fields: [
      { label: 'Capacidad', required: true, options: ['500 kg', '1000 kg', '1500 kg'] },
      { label: 'Tipo de boca', required: true, options: ['Abierta', 'Faldón', 'Válvula'] },
      { label: 'Color', required: false, options: [] },
    ],
  },
  { label: 'Telas Tubulares', searchKeywords: [], fields: [{ label: 'Ancho', required: true, options: [] }] },
  { label: 'A medida', searchKeywords: [], fields: [] },
];

function turn(partial: Partial<AssistantTurn>): AssistantTurn {
  return {
    intent: 'build_request',
    reply: 'ok',
    ready_to_confirm: false,
    items: [],
    delivery: { city: null, address: null, when: null, date: null, notes: null },
    supplier_name: null,
    image_unreadable: false,
    ...partial,
  };
}

function buyer(companyId = 'buyer-1'): AuthUser {
  return {
    userId: 'user-1',
    email: 'comprador@example.com',
    memberships: [{ role: MembershipRole.BUYER, companyId, companyType: CompanyType.BUYER }],
  };
}

describe('normalizeTurn', () => {
  it('ajusta rubros, campos y opciones a la escritura del catalogo', () => {
    const { items } = normalizeTurn(
      turn({
        items: [
          {
            name: ' Big bag 1 tonelada ',
            category: 'big bags',
            quantity: 1000.4,
            unit: 'unidades',
            specs: [
              { field: 'capacidad', value: '1000 KG' },
              { field: 'Tipo de Boca', value: 'faldon' },
              { field: 'Inventado', value: 'x' },
              { field: 'Color', value: 'blanco con logo' },
            ],
            details: 'con liner',
          },
        ],
      }),
      CATALOG,
    );

    expect(items).toEqual([
      {
        name: 'Big bag 1 tonelada',
        category: 'Big Bags',
        quantity: 1000,
        unit: 'unidades',
        specs: { Capacidad: '1000 kg', 'Tipo de boca': 'Faldón', Color: 'blanco con logo' },
        details: 'con liner',
      },
    ]);
  });

  it('descarta rubros inexistentes, cantidades invalidas y productos sin nombre', () => {
    const { items } = normalizeTurn(
      turn({
        items: [
          { name: 'Tornillos', category: 'Ferreteria', quantity: -3, unit: '', specs: [{ field: 'Capacidad', value: '1000 kg' }], details: '' },
          { name: '   ', category: 'Big Bags', quantity: 10, unit: 'unidades', specs: [], details: '' },
        ],
      }),
      CATALOG,
    );

    expect(items).toEqual([{ name: 'Tornillos', category: '', quantity: null, unit: 'unidades', specs: {}, details: '' }]);
  });

  it('solo acepta fecha de entrega con formato YYYY-MM-DD', () => {
    const bad = normalizeTurn(turn({ delivery: { city: ' Rosario ', address: null, when: 'date', date: '15/12', notes: '' } }), CATALOG);
    expect(bad.delivery).toEqual({ city: 'Rosario', address: null, when: null, date: null, notes: null });

    const good = normalizeTurn(turn({ delivery: { city: null, address: null, when: 'date', date: '2026-12-15', notes: null } }), CATALOG);
    expect(good.delivery.when).toBe('date');
    expect(good.delivery.date).toBe('2026-12-15');
  });
});

describe('rankSupplierMatches', () => {
  const companies = [
    { id: '1', name: 'Plásticos del Sur S.A.' },
    { id: '2', name: 'Textil Norte' },
    { id: '3', name: 'Sur Bolsas SRL' },
    { id: '4', name: 'Big Bags Argentina' },
  ];

  it('encuentra la empresa sin importar acentos, mayusculas ni el tipo societario', () => {
    expect(rankSupplierMatches('plasticos del sur', companies).map((c) => c.id)[0]).toBe('1');
    expect(rankSupplierMatches('PLASTICOS DEL SUR SA', companies).map((c) => c.id)[0]).toBe('1');
  });

  it('no devuelve empresas que no se parecen', () => {
    expect(rankSupplierMatches('Metalurgica Oeste', companies)).toEqual([]);
  });

  it('con una sola palabra devuelve todas las que la tienen', () => {
    expect(rankSupplierMatches('sur', companies).map((c) => c.id).sort()).toEqual(['1', '3']);
  });
});

describe('renderCatalog', () => {
  it('marca los campos obligatorios y lista las opciones', () => {
    const text = renderCatalog(CATALOG);
    expect(text).toContain('Rubro: Big Bags (también: bolsón, maxisaco)');
    expect(text).toContain('- Capacidad [OBLIGATORIO] — opciones: 500 kg | 1000 kg | 1500 kg');
    expect(text).toContain('- Color [opcional]');
  });
});

describe('AssistantService', () => {
  function build(aiResult: AssistantTurn) {
    const prisma = {
      company: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'sup-1', name: 'Plásticos del Sur', city: 'Rosario', logoUrl: 'data:image/png;base64,xxx', memberships: [{ user: { firstName: 'Ana', lastName: 'Gómez' } }] },
          { id: 'sup-2', name: 'Textil Norte', city: null, logoUrl: null, memberships: [] },
        ]),
      },
    };
    const catalog = {
      listRequestCategories: jest.fn().mockResolvedValue([
        {
          label: 'Big Bags',
          searchKeywords: [],
          fields: [
            { label: 'Cantidad', type: 'quantity', options: [], required: true },
            { label: 'Capacidad', type: 'choices', options: ['1000 kg'], required: true },
            { label: 'Archivo', type: 'uploader', options: [], required: true },
            { label: 'Observaciones', type: 'textarea', options: [], required: false },
          ],
        },
        { label: 'Sacos', searchKeywords: [], fields: [] },
        { label: 'Telas planas', searchKeywords: [], fields: [{ label: 'Material', type: 'choices', options: ['PP'], required: true }] },
      ]),
    };
    const ai = {
      isConfigured: true,
      runTurn: jest.fn<Promise<AssistantTurn>, [{ catalog: CatalogCategoryForPrompt[] }]>().mockResolvedValue(aiResult),
    };
    const elevenLabs = { canTranscribe: true, canSpeak: false, transcribe: jest.fn().mockResolvedValue('mil big bags'), speak: jest.fn() };
    const service = new AssistantService(prisma as never, catalog as never, ai as never, elevenLabs as never);
    return { service, prisma, catalog, ai, elevenLabs };
  }

  const messages = [
    { role: 'assistant' as const, text: 'Hola, ¿qué necesitás?' },
    { role: 'user' as const, text: 'Quiero mil big bags de una tonelada' },
  ];

  it('pasa a Claude solo los rubros visibles y los campos que se pueden dictar', async () => {
    const { service, ai } = build(turn({}));
    await service.turn(buyer(), { messages });

    const { catalog } = ai.runTurn.mock.calls[0][0];
    expect(catalog.map((c) => c.label)).toEqual(['Big Bags', 'Telas planas']);
    expect(catalog[0].fields.map((f) => f.label)).toEqual(['Capacidad']);
    expect(catalog[1].fields).toEqual([]);
  });

  it('devuelve el pedido normalizado y no marca listo un pedido vacio', async () => {
    const { service } = build(turn({ ready_to_confirm: true, items: [] }));
    const result = await service.turn(buyer(), { messages });
    expect(result.readyToConfirm).toBe(false);
    expect(result.supplierMatches).toBeNull();
  });

  it('busca la empresa cuando el comprador pide hablar con un vendedor', async () => {
    const { service, prisma } = build(turn({ intent: 'contact_supplier', supplier_name: 'plasticos del sur' }));
    const result = await service.turn(buyer('buyer-9'), { messages });

    const [query] = prisma.company.findMany.mock.calls[0] as [{ where: { id?: unknown } }];
    expect(query.where.id).toEqual({ not: 'buyer-9' });
    expect(result.supplierQuery).toBe('plasticos del sur');
    expect(result.supplierMatches).toEqual([
      { id: 'sup-1', name: 'Plásticos del Sur', city: 'Rosario', logoUrl: null, sellers: ['Ana Gómez'] },
    ]);
  });

  it('rechaza un estado con formato invalido y un ultimo mensaje que no es del comprador', async () => {
    const { service } = build(turn({}));
    await expect(service.turn(buyer(), { messages, state: { items: 'nada' } })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.turn(buyer(), { messages: [messages[0]] })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('solo lo usan compradores', async () => {
    const { service } = build(turn({}));
    const supplier = {
      userId: 'u2',
      email: 'p@example.com',
      memberships: [{ role: MembershipRole.SUPPLIER, companyId: 's1', companyType: CompanyType.SUPPLIER }],
    } as AuthUser;
    await expect(service.turn(supplier, { messages })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('la voz (dictado y lectura) la usan también el dueño de la proveedora y el vendedor', async () => {
    const { service, elevenLabs } = build(turn({}));
    elevenLabs.speak.mockResolvedValue(Buffer.from('mp3'));
    const audioBase64 = Buffer.alloc(200, 1).toString('base64');
    for (const role of [MembershipRole.SUPPLIER, MembershipRole.SELLER]) {
      const user = {
        userId: `u-${role}`,
        email: 'v@example.com',
        memberships: [{ role, companyId: 's1', companyType: CompanyType.SUPPLIER }],
      } as AuthUser;
      await expect(service.transcribe(user, { audioBase64, mimeType: 'audio/webm' })).resolves.toEqual({ text: 'mil big bags' });
      await expect(service.speak(user, { text: 'Tenés 2 mensajes sin responder.' })).resolves.toMatchObject({ mimeType: 'audio/mpeg' });
    }
  });

  it('corta por limite de uso', async () => {
    const { service } = build(turn({}));
    const audioBase64 = Buffer.alloc(200, 1).toString('base64');
    for (let i = 0; i < 80; i += 1) {
      await service.transcribe(buyer(), { audioBase64, mimeType: 'audio/webm;codecs=opus' });
    }
    await expect(service.transcribe(buyer(), { audioBase64, mimeType: 'audio/webm' })).rejects.toBeInstanceOf(HttpException);
  });
});
