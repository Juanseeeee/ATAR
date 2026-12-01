// Datos de prueba para ATARIA: proveedores de rafia en distintas localidades,
// con vendedor, precios de referencia y calificaciones, y dos compradores.
// Idempotente (se puede correr de nuevo). Todo lleva "(demo)" y mails @atar.test.
//
//   cd apps/api && node prisma/seed-ataria-demo.js            # crea / actualiza
//   cd apps/api && node prisma/seed-ataria-demo.js --remove   # borra estos datos
//
// Contraseña de todas las cuentas: Password123.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');

const p = new PrismaClient();
const PASSWORD = 'Password123';

const SUPPLIERS = [
  {
    name: 'Rafia del Sudeste (demo)', place: 'Mar del Plata, Buenos Aires', verified: true, leadTimeDays: 10,
    owner: ['duenio.rafiasudeste@atar.test', 'Laura', 'Méndez'], seller: ['vendedor.rafiasudeste@atar.test', 'Diego', 'Suárez'],
    categories: ['Rollos y Telas', 'Bolsas PP'], products: ['Tela tubular', 'Tela plana', 'Bolsas de rafia para papa'],
    prices: [['Rollos y Telas', 'Tela tubular 90 cm 70 g/m²', 980, 'metro', 1000], ['Rollos y Telas', 'Tela plana 150 cm 90 g/m²', 1450, 'metro', 500], ['Bolsas PP', 'Bolsa papa 20 kg', 410, 'unidad', 2000]],
    ratings: [5, 5, 4],
  },
  {
    name: 'Tejidos Tandil (demo)', place: 'Tandil, Buenos Aires', verified: true, leadTimeDays: 7,
    owner: ['duenio.tejidostandil@atar.test', 'Ricardo', 'Funes'], seller: ['vendedor.tejidostandil@atar.test', 'Sofía', 'Lagos'],
    categories: ['Rollos y Telas'], products: ['Tela tubular', 'Tela plana laminada', 'Tela con tratamiento UV'],
    prices: [['Rollos y Telas', 'Tela tubular 60 cm 70 g/m²', 890, 'metro', 2000], ['Rollos y Telas', 'Tela plana laminada 1 cara', 1600, 'metro', 1000]],
    ratings: [4, 4, 5],
  },
  {
    name: 'Envases Pampeanos (demo)', place: 'Santa Rosa, La Pampa', verified: false, leadTimeDays: 15,
    owner: ['duenio.envasespampeanos@atar.test', 'Hugo', 'Ferrari'], seller: ['vendedor.envasespampeanos@atar.test', 'Marina', 'Quiroga'],
    categories: ['Bolsas PP', 'Big Bags'], products: ['Bolsas para papa', 'Bolsas para cereal', 'Big bag 1000 kg'],
    prices: [['Bolsas PP', 'Bolsa papa 20 kg', 385, 'unidad', 5000], ['Big Bags', 'Big bag 1000 kg con válvula', 14500, 'unidad', 50]],
    ratings: [3, 4],
  },
  {
    name: 'Big Bag Rosario (demo)', place: 'Rosario, Santa Fe', verified: true, leadTimeDays: 12,
    owner: ['duenio.bigbagrosario@atar.test', 'Andrés', 'Molina'], seller: ['vendedor.bigbagrosario@atar.test', 'Paula', 'Benítez'],
    categories: ['Big Bags', 'Rollos y Telas'], products: ['Big bags', 'Tela tubular para big bag', 'Tela plana'],
    prices: [['Big Bags', 'Big bag 1000 kg', 13200, 'unidad', 100], ['Rollos y Telas', 'Tela tubular 90 cm 80 g/m²', 1050, 'metro', 1000]],
    ratings: [5, 4, 4],
  },
  {
    name: 'Polirafia Córdoba (demo)', place: 'Córdoba, Córdoba', verified: false, leadTimeDays: 20,
    owner: ['duenio.polirafia@atar.test', 'Gustavo', 'Ríos'], seller: ['vendedor.polirafia@atar.test', 'Lucía', 'Herrera'],
    categories: ['Rollos y Telas', 'Bolsas PP'], products: ['Tela tubular', 'Tela plana', 'Bolsas de rafia'],
    prices: [['Rollos y Telas', 'Tela tubular 45 cm 58 g/m²', 720, 'metro', 3000], ['Bolsas PP', 'Bolsa rafia 50 kg', 520, 'unidad', 3000]],
    ratings: [3],
  },
  {
    name: 'Sacos Mendocinos (demo)', place: 'Mendoza, Mendoza', verified: false, leadTimeDays: 10,
    owner: ['duenio.sacosmendocinos@atar.test', 'Elena', 'Videla'], seller: ['vendedor.sacosmendocinos@atar.test', 'Tomás', 'Ponce'],
    categories: ['Bolsas PP'], products: ['Bolsas para papa', 'Bolsas para cebolla', 'Bolsas microperforadas'],
    prices: [['Bolsas PP', 'Bolsa papa 20 kg microperforada', 450, 'unidad', 1000]],
    ratings: [],
  },
];

const BUYERS = [
  { email: 'productor@atar.test', first: 'Martín', last: 'Productor', company: 'Agro La Esperanza (demo)', place: 'Balcarce, Buenos Aires' },
  { email: 'cliente.nuevo@atar.test', first: 'Carolina', last: 'Nueva', company: 'Papas del Valle (demo)', place: 'Villa Dolores, Córdoba' },
];
// Compradores que solo existen para dejar calificaciones (no hace falta entrar con ellos).
const RATERS = [
  { email: 'calificador1@atar.test', first: 'Cliente', last: 'Uno', company: 'Cooperativa Uno (demo)' },
  { email: 'calificador2@atar.test', first: 'Cliente', last: 'Dos', company: 'Cooperativa Dos (demo)' },
  { email: 'calificador3@atar.test', first: 'Cliente', last: 'Tres', company: 'Cooperativa Tres (demo)' },
];

// Localidades de la lista oficial (Georef), igual que las elige el usuario en la app.
const PLACES = {
  "Mar del Plata, Buenos Aires": { city: "Mar del Plata", province: "Buenos Aires", localityId: "06357110", latitude: -37.9976, longitude: -57.5482 },
  "Tandil, Buenos Aires": { city: "Tandil", province: "Buenos Aires", localityId: "06791050", latitude: -37.3287, longitude: -59.1369 },
  "Santa Rosa, La Pampa": { city: "Santa Rosa", province: "La Pampa", localityId: "42021020", latitude: -36.6204, longitude: -64.2906 },
  "Rosario, Santa Fe": { city: "Rosario", province: "Santa Fe", localityId: "82084270", latitude: -32.947, longitude: -60.6332 },
  "Córdoba, Córdoba": { city: "Córdoba", province: "Córdoba", localityId: "14014010", latitude: -31.4167, longitude: -64.1836 },
  "Mendoza, Mendoza": { city: "Mendoza", province: "Mendoza", localityId: "50007010", latitude: -32.8986, longitude: -68.8464 },
  "Balcarce, Buenos Aires": { city: "Balcarce", province: "Buenos Aires", localityId: "06063010", latitude: -37.8464, longitude: -58.2555 },
  "Villa Dolores, Córdoba": { city: "Villa Dolores", province: "Córdoba", localityId: "14133200", latitude: -31.945, longitude: -65.1902 },
};

function locate(place) {
  const location = PLACES[place];
  if (!location) throw new Error(`No encontré la localidad ${place}`);
  return location;
}

/** Borra solo lo que crea este script (empresas "(demo)" de la lista y sus cuentas). */
async function remove() {
  const companyNames = [...SUPPLIERS.map((s) => s.name), ...BUYERS.map((b) => b.company), ...RATERS.map((r) => r.company)];
  const emails = [...SUPPLIERS.flatMap((s) => [s.owner[0], s.seller[0]]), ...BUYERS.map((b) => b.email), ...RATERS.map((r) => r.email)];
  const ids = (await p.company.findMany({ where: { name: { in: companyNames } }, select: { id: true } })).map((c) => c.id);
  // Las conversaciones no cuelgan de la empresa en el esquema: se borran aparte.
  await p.conversation.deleteMany({ where: { OR: [{ buyerCompanyId: { in: ids } }, { supplierCompanyId: { in: ids } }] } });
  const companies = await p.company.deleteMany({ where: { id: { in: ids } } });
  const users = await p.user.deleteMany({ where: { email: { in: emails } } });
  console.log(`Borradas ${companies.count} empresas y ${users.count} cuentas de prueba.`);
}

async function ensureUser(email, firstName, lastName, passwordHash) {
  return p.user.upsert({
    where: { email },
    create: { email, firstName, lastName, passwordHash, status: 'ACTIVE' },
    update: { firstName, lastName, passwordHash, status: 'ACTIVE' },
  });
}

async function ensureCompany(name, type, data) {
  const existing = await p.company.findFirst({ where: { name } });
  if (existing) return p.company.update({ where: { id: existing.id }, data: { type, ...data } });
  return p.company.create({ data: { name, type, country: 'AR', ...data } });
}

async function ensureMembership(userId, companyId, role, isPrimary = true) {
  const found = await p.membership.findFirst({ where: { userId, companyId, role } });
  if (!found) await p.membership.create({ data: { userId, companyId, role, isPrimary } });
}

(async () => {
  if (process.argv.includes('--remove')) {
    await remove();
    await p.$disconnect();
    return;
  }
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  const buyers = [];
  for (const b of [...BUYERS, ...RATERS]) {
    const user = await ensureUser(b.email, b.first, b.last, passwordHash);
    const company = await ensureCompany(b.company, 'BUYER', b.place ? locate(b.place) : {});
    await ensureMembership(user.id, company.id, 'BUYER');
    buyers.push({ ...b, userId: user.id, companyId: company.id });
  }
  const raters = buyers.filter((b) => RATERS.some((r) => r.email === b.email));
  const productor = buyers.find((b) => b.email === 'productor@atar.test');

  for (const s of SUPPLIERS) {
    const company = await ensureCompany(s.name, 'SUPPLIER', locate(s.place));
    const profile = {
      isVerified: s.verified, leadTimeDays: s.leadTimeDays, categories: s.categories, mainProducts: s.products,
      about: `Fabricante de productos de rafia de polipropileno. Datos de prueba para ATARIA.`,
    };
    await p.supplierProfile.upsert({ where: { companyId: company.id }, create: { companyId: company.id, ...profile }, update: profile });

    const owner = await ensureUser(s.owner[0], s.owner[1], s.owner[2], passwordHash);
    await ensureMembership(owner.id, company.id, 'SUPPLIER');
    const seller = await ensureUser(s.seller[0], s.seller[1], s.seller[2], passwordHash);
    await ensureMembership(seller.id, company.id, 'SELLER');

    await p.supplierReferencePrice.deleteMany({ where: { companyId: company.id } });
    await p.supplierReferencePrice.createMany({
      data: s.prices.map(([category, productName, unitPrice, unit, minQuantity]) => ({ companyId: company.id, category, productName, unitPrice, unit, minQuantity, currency: 'ARS' })),
    });

    await p.supplierRating.deleteMany({ where: { supplierCompanyId: company.id, userId: { in: raters.map((r) => r.userId) } } });
    for (const [index, score] of s.ratings.entries()) {
      const rater = raters[index];
      await p.supplierRating.create({ data: { supplierCompanyId: company.id, buyerCompanyId: rater.companyId, userId: rater.userId, authorName: `${rater.first} ${rater.last}`, score, comment: score >= 4 ? 'Cumplió con los plazos y la calidad.' : 'Bien, aunque se demoró la entrega.' } });
    }

    // El productor ya trabaja con el vendedor de Rafia del Sudeste: es "su vendedor".
    if (s.name === 'Rafia del Sudeste (demo)') {
      const conv = await p.conversation.findFirst({ where: { buyerCompanyId: productor.companyId, supplierCompanyId: company.id, contextTitle: 'Consulta general' } });
      if (!conv) {
        await p.conversation.create({
          data: {
            contextType: 'PRODUCT', contextTitle: 'Consulta general', buyerCompanyId: productor.companyId, supplierCompanyId: company.id, lastMessageAt: new Date(),
            messages: { create: [
              { senderUserId: productor.userId, senderRole: 'BUYER', senderCompanyName: productor.company, body: 'Hola Diego, ¿tienen tela tubular de 90 para esta temporada?' },
              { senderUserId: seller.id, senderRole: 'SELLER', senderCompanyName: s.name, body: 'Hola Martín, sí, tenemos stock. Pasame cantidades cuando quieras y te cotizo.' },
            ] },
          },
        });
      }
    }
    console.log(`✓ ${s.name} · ${s.place} · vendedor ${s.seller[0]}`);
  }
  console.log(`✓ compradores: ${BUYERS.map((b) => b.email).join(', ')}`);
  await p.$disconnect();
})().catch(async (e) => { console.error('ERROR', e.message); await p.$disconnect(); process.exit(1); });
