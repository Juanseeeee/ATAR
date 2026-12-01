import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  CompanyType,
  MembershipRole,
  NotificationType,
  OpportunityStatus,
} from '@prisma/client';
import type { AuthUser } from '../auth/auth-user.interface';
import { LocationsService } from '../locations/locations.service';
import {
  AdvisorOrdersService,
  orderChatMessage,
  orderDescription,
  orderItems,
  orderTitle,
} from './advisor-orders.service';
import { buildOrderPdf, pdfSafe } from './order-pdf';
import type { OrderLine } from './order-lines';

const LINES: OrderLine[] = [
  {
    product: 'tela tubular 90 cm',
    family: 'Tela tubular',
    category: 'Rollos y Telas',
    quantity: 1500,
    unit: 'metros',
    specs: { 'Ancho de boca': '90 cm', Gramaje: '70 g/m²' },
    notes: '',
  },
  {
    product: 'tela plana 120 cm',
    family: 'Tela plana',
    category: 'Rollos y Telas',
    quantity: 0.5,
    unit: 'toneladas',
    specs: { Ancho: '120 cm' },
    notes: 'Repetir pedido anterior',
  },
];

const buyer: AuthUser = {
  userId: 'buyer-user',
  email: 'comprador@example.com',
  memberships: [
    {
      role: MembershipRole.BUYER,
      companyId: 'buyer-1',
      companyType: CompanyType.BUYER,
    },
  ],
};

const member = (userId: string, role: MembershipRole, firstName = userId) => ({
  userId,
  role,
  user: { firstName, lastName: 'Test' },
});

describe('ficha del pedido como solicitud', () => {
  it('titulo corto con la cantidad de productos', () => {
    expect(orderTitle(LINES, 'seller')).toBe(
      'Pedido: tela tubular 90 cm y 1 producto más',
    );
    expect(orderTitle([LINES[0]], 'quotes')).toBe(
      'Cotización: tela tubular 90 cm',
    );
  });

  it('descripcion con los renglones, la entrega y lo que conto el cliente', () => {
    const text = orderDescription(
      LINES,
      'Balcarce, Buenos Aires',
      'necesito tres telas',
    );
    expect(text).toContain('Pedido armado con ATARIA (2 renglones):');
    expect(text).toContain(
      '1. 1.500 metros de tela tubular 90 cm — Ancho de boca: 90 cm; Gramaje: 70 g/m²',
    );
    expect(text).toContain('(Repetir pedido anterior)');
    expect(text).toContain('Entrega en Balcarce, Buenos Aires.');
    expect(text).toContain('Lo que contó el cliente: «necesito tres telas»');
  });

  it('un item por renglon; la cantidad no entera va en las especificaciones', () => {
    const [tubular, plana] = orderItems(LINES);
    expect(tubular).toMatchObject({
      productName: 'tela tubular 90 cm',
      category: 'Rollos y Telas',
      quantity: 1500,
      unit: 'metros',
    });
    expect(tubular.specifications).toContain('Gramaje: 70 g/m²');
    expect(plana.quantity).toBeUndefined();
    expect(plana.specifications).toContain('Cantidad: 0,5 toneladas');
  });
});

/** Lo que se guardo en la asignacion de la llamada n a upsert. */
function upsertCreate(
  prisma: { requestAssignment: { upsert: jest.Mock } },
  n: number,
) {
  const calls = prisma.requestAssignment.upsert.mock.calls as [
    { create: Record<string, unknown> },
  ][];
  return calls[n][0].create;
}

describe('mensaje y PDF del pedido', () => {
  it('el mensaje saluda al vendedor y lista los renglones', () => {
    const text = orderChatMessage(
      LINES,
      'quotes',
      'Ana Gómez',
      'Balcarce, Buenos Aires',
    );
    expect(text).toContain('Hola Ana, quiero pedir una cotización de:');
    expect(text).toContain('1. 1.500 metros de tela tubular 90 cm');
    expect(text).toContain('Entrega en Balcarce, Buenos Aires.');
    expect(text).toContain('Podés cotizar todo o solo algunos renglones');
    expect(orderChatMessage([LINES[0]], 'seller', null, null)).toMatch(
      /^Hola, te paso un pedido:/,
    );
  });

  it('el PDF se genera aunque el texto traiga caracteres que no entran en la fuente', async () => {
    expect(pdfSafe('70 g/m² ≈ ok 👍')).toBe('70 g/m² ~ ok ');
    const pdf = await buildOrderPdf({
      mode: 'quotes',
      reference: 'ABC123',
      date: new Date('2026-12-01'),
      buyerName: 'Agro Balcarce',
      buyerLocation: 'Balcarce, Buenos Aires',
      contactName: 'Martín Productor',
      supplierName: 'Rafia Sur',
      sellerName: 'Ana Gómez',
      lines: [
        ...LINES,
        ...Array.from({ length: 40 }, (_, i) => ({
          ...LINES[0],
          product: `renglón ${i} 🧵 con un nombre bastante largo para que haga salto de línea`,
        })),
      ],
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.length).toBeGreaterThan(1000);
  });
});

describe('AdvisorOrdersService', () => {
  function build(options: {
    members?: ReturnType<typeof member>[];
    lastAssignment?: { sellerUserId: string; updatedAt: Date } | null;
    lastMessage?: { senderUserId: string; createdAt: Date } | null;
    companies?: { id: string; name: string }[];
  }) {
    const prisma = {
      membership: {
        findMany: jest.fn().mockResolvedValue(options.members ?? []),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      requestAssignment: {
        findFirst: jest.fn().mockResolvedValue(options.lastAssignment ?? null),
        findMany: jest.fn().mockResolvedValue([]),
        upsert: jest.fn().mockResolvedValue({}),
      },
      conversationMessage: {
        findFirst: jest.fn().mockResolvedValue(options.lastMessage ?? null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      company: {
        findMany: jest.fn().mockResolvedValue(options.companies ?? []),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      conversation: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(
            ({ data }: { data: { supplierCompanyId: string } }) =>
              Promise.resolve({ id: `conv-${data.supplierCompanyId}` }),
          ),
      },
      user: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ firstName: 'Martín', lastName: 'Productor' }),
      },
    };
    const requests = {
      create: jest.fn().mockResolvedValue({
        id: 'req-1',
        title: 'Cotización: tela tubular 90 cm y 1 producto más',
        buyerCompany: { name: 'Agro Balcarce' },
      }),
    };
    const notifications = {
      createForCompany: jest.fn().mockResolvedValue([]),
    };
    const conversations = {
      sendMessage: jest.fn().mockResolvedValue({}),
    };
    const service = new AdvisorOrdersService(
      prisma as never,
      requests as never,
      notifications as never,
      new LocationsService(),
      conversations as never,
    );
    return { service, prisma, requests, notifications, conversations };
  }

  it('elige al vendedor que ya atendio al cliente', async () => {
    const { service } = build({
      members: [
        member('ana', MembershipRole.SELLER, 'Ana'),
        member('beto', MembershipRole.SELLER, 'Beto'),
      ],
      lastAssignment: {
        sellerUserId: 'ana',
        updatedAt: new Date('2026-10-01'),
      },
      lastMessage: { senderUserId: 'beto', createdAt: new Date('2026-11-01') },
    });
    // El mensaje es mas reciente que la ultima asignacion: lo atiende Beto.
    expect(await service.resolveSeller('sup-1', 'buyer-1')).toEqual({
      userId: 'beto',
      name: 'Beto Test',
    });
  });

  it('sin historial: el unico vendedor de la empresa, o nadie si hay varios', async () => {
    const single = build({
      members: [
        member('duenio', MembershipRole.SUPPLIER),
        member('ana', MembershipRole.SELLER, 'Ana'),
      ],
    });
    expect(
      (await single.service.resolveSeller('sup-1', 'buyer-1'))?.userId,
    ).toBe('ana');

    const many = build({
      members: [
        member('ana', MembershipRole.SELLER),
        member('beto', MembershipRole.SELLER),
      ],
    });
    expect(await many.service.resolveSeller('sup-1', 'buyer-1')).toBeNull();
  });

  it('pedir cotizaciones: una solicitud privada a los elegidos, asignada a su vendedor', async () => {
    const { service, requests, prisma, notifications, conversations } = build({
      members: [member('ana', MembershipRole.SELLER, 'Ana')],
      companies: [
        { id: 'sup-1', name: 'Rafia Sur' },
        { id: 'sup-2', name: 'Telas Norte' },
      ],
    });
    const result = await service.requestQuotes(buyer, {
      lines: LINES,
      supplierCompanyIds: ['sup-2', 'sup-1'],
      localityId: '06063010',
      buyerSaid: 'tres telas',
    });

    const [, dto] = requests.create.mock.calls[0] as [
      unknown,
      Record<string, unknown>,
    ];
    expect(dto).toMatchObject({
      privateRequest: true,
      targetSupplierCompanyIds: ['sup-2', 'sup-1'],
      category: 'Rollos y Telas',
      deliveryCity: 'Balcarce, Buenos Aires',
    });
    expect(dto.items).toHaveLength(2);
    expect(prisma.requestAssignment.upsert).toHaveBeenCalledTimes(2);
    expect(upsertCreate(prisma, 0)).toMatchObject({
      sellerUserId: 'ana',
      status: OpportunityStatus.ASSIGNED,
    });
    expect(notifications.createForCompany).toHaveBeenCalledWith(
      expect.objectContaining({
        userIds: ['ana'],
        type: NotificationType.REQUEST_ASSIGNED,
        title: 'Agro Balcarce te pidió una cotización',
        href: '/dashboard/proveedor/mensajes?c=conv-sup-2',
      }),
    );
    // A cada vendedor le queda el mensaje con el PDF en el chat de la solicitud.
    expect(conversations.sendMessage).toHaveBeenCalledTimes(2);
    const [actor, conversationId, message, sendOptions] = conversations
      .sendMessage.mock.calls[0] as [
      AuthUser,
      string,
      Record<string, unknown>,
      unknown,
    ];
    expect(actor).toBe(buyer);
    expect(conversationId).toBe('conv-sup-2');
    expect(message).toMatchObject({
      attachmentName: 'Solicitud-de-cotizacion-REQ-1.pdf',
      attachmentMimeType: 'application/pdf',
    });
    expect(message.body).toContain('Hola Ana, quiero pedir una cotización de:');
    expect(
      Buffer.from(message.attachmentBase64 as string, 'base64')
        .subarray(0, 5)
        .toString(),
    ).toBe('%PDF-');
    expect(sendOptions).toEqual({ notify: false });
    expect(result).toMatchObject({
      requestId: 'req-1',
      mode: 'quotes',
      recipients: [
        {
          supplierCompanyId: 'sup-2',
          supplierName: 'Telas Norte',
          sellerName: 'Ana Test',
          conversationId: 'conv-sup-2',
        },
        {
          supplierCompanyId: 'sup-1',
          supplierName: 'Rafia Sur',
          sellerName: 'Ana Test',
        },
      ],
    });
  });

  it('empresa con varios vendedores y sin historial: elige el cliente', async () => {
    const { service, prisma, requests } = build({
      members: [
        member('ana', MembershipRole.SELLER, 'Ana'),
        member('beto', MembershipRole.SELLER, 'Beto'),
      ],
      companies: [{ id: 'sup-1', name: 'Rafia Sur' }],
    });
    await expect(
      service.requestQuotes(buyer, {
        lines: LINES,
        supplierCompanyIds: ['sup-1'],
      }),
    ).rejects.toThrow('Elegí con qué vendedor de Rafia Sur querés hablar.');
    expect(requests.create).not.toHaveBeenCalled();

    const result = await service.requestQuotes(buyer, {
      lines: LINES,
      supplierCompanyIds: ['sup-1'],
      sellers: [{ supplierCompanyId: 'sup-1', sellerUserId: 'beto' }],
    });
    expect(upsertCreate(prisma, 0)).toMatchObject({
      sellerUserId: 'beto',
      status: OpportunityStatus.ASSIGNED,
    });
    expect(result.recipients[0].sellerName).toBe('Beto Test');
  });

  it('los vendedores de cada empresa, con el que ya atiende al cliente', async () => {
    const { service } = build({
      members: [
        member('duenio', MembershipRole.SUPPLIER, 'Laura'),
        member('ana', MembershipRole.SELLER, 'Ana'),
        member('beto', MembershipRole.SELLER, 'Beto'),
      ],
      lastMessage: { senderUserId: 'beto', createdAt: new Date('2026-11-01') },
      companies: [{ id: 'sup-1', name: 'Rafia Sur' }],
    });
    expect(await service.supplierSellers(buyer, ['sup-1'])).toEqual([
      {
        supplierCompanyId: 'sup-1',
        supplierName: 'Rafia Sur',
        sellers: [
          { userId: 'ana', name: 'Ana Test' },
          { userId: 'beto', name: 'Beto Test' },
        ],
        defaultSellerUserId: 'beto',
      },
    ]);
  });

  it('una empresa sin vendedores la atiende el dueño', async () => {
    const { service } = build({
      members: [member('duenio', MembershipRole.SUPPLIER, 'Laura')],
    });
    expect(await service.resolveSeller('sup-1', 'buyer-1')).toEqual({
      userId: 'duenio',
      name: 'Laura Test',
    });
  });

  it('enviar a mi vendedor: valida que siga en esa empresa y rechaza proveedores inexistentes', async () => {
    const { service, prisma } = build({
      companies: [{ id: 'sup-1', name: 'Rafia Sur' }],
    });
    await expect(
      service.sendToSeller(buyer, {
        lines: LINES,
        supplierCompanyId: 'sup-1',
        sellerUserId: 'ex-vendedor',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.company.findMany.mockResolvedValue([]);
    await expect(
      service.sendToSeller(buyer, {
        lines: LINES,
        supplierCompanyId: 'no-existe',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('enviar a mi vendedor: va solo a esa empresa, asignado a ese vendedor', async () => {
    const { service, requests } = build({
      members: [
        member('juan', MembershipRole.SELLER, 'Juan'),
        member('otro', MembershipRole.SELLER, 'Otro'),
      ],
      companies: [{ id: 'sup-1', name: 'Rafia Sur' }],
    });
    const result = await service.sendToSeller(buyer, {
      lines: [LINES[0]],
      supplierCompanyId: 'sup-1',
      sellerUserId: 'juan',
    });
    const [, dto] = requests.create.mock.calls[0] as [
      unknown,
      Record<string, unknown>,
    ];
    expect(dto).toMatchObject({
      title: 'Pedido: tela tubular 90 cm',
      preferredSupplierName: 'Rafia Sur',
      targetSupplierCompanyIds: ['sup-1'],
    });
    expect(result.recipients).toEqual([
      {
        supplierCompanyId: 'sup-1',
        supplierName: 'Rafia Sur',
        sellerName: 'Juan Test',
        conversationId: 'conv-sup-1',
      },
    ]);
  });

  it('mis vendedores: solo los que siguen activos, del contacto mas reciente al mas viejo', async () => {
    const { service, prisma } = build({});
    prisma.requestAssignment.findMany.mockResolvedValue([
      {
        sellerUserId: 'ana',
        supplierCompanyId: 'sup-1',
        updatedAt: new Date('2026-09-01'),
      },
      {
        sellerUserId: 'baja',
        supplierCompanyId: 'sup-1',
        updatedAt: new Date('2026-11-25'),
      },
    ]);
    prisma.conversationMessage.findMany.mockResolvedValue([
      {
        senderUserId: 'beto',
        createdAt: new Date('2026-11-10'),
        conversation: { supplierCompanyId: 'sup-2' },
      },
    ]);
    prisma.membership.findMany.mockResolvedValue([
      {
        userId: 'ana',
        companyId: 'sup-1',
        user: { firstName: 'Ana', lastName: 'Gómez' },
        company: { name: 'Rafia Sur', city: 'Balcarce' },
      },
      {
        userId: 'beto',
        companyId: 'sup-2',
        user: { firstName: 'Beto', lastName: 'Ruiz' },
        company: { name: 'Telas Norte', city: null },
      },
    ]);
    const sellers = await service.mySellers(buyer);
    expect(sellers.map((s) => s.sellerName)).toEqual([
      'Beto Ruiz',
      'Ana Gómez',
    ]);
  });
});
