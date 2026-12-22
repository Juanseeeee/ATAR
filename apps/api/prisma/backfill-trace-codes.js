/**
 * Numera las operaciones que nacieron antes de la trazabilidad, en orden de
 * creacion por año (ATAR-2026-000001, ...), y sus presupuestos enviados
 * (P01, P02...). Las OC se renumeran en migrate-legacy-operations.js.
 * Idempotente: solo toca lo que falta, sin cambiar las fechas.
 *
 *   node prisma/backfill-trace-codes.js           (simula)
 *   node prisma/backfill-trace-codes.js --apply   (escribe)
 */
const pad = (value, size) => String(value).padStart(size, '0');

async function backfillTraceCodes(prisma, { apply = false, log = console.log } = {}) {
  const requests = await prisma.request.findMany({
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      traceCode: true,
      createdAt: true,
      updatedAt: true,
      quotes: { select: { id: true, traceSeq: true, status: true, updatedAt: true }, orderBy: { createdAt: 'asc' } },
    },
  });
  const counters = await prisma.traceCounter.findMany();
  const last = new Map(counters.map((row) => [row.year, row.last]));
  // Los codigos ya asignados reservan su numero.
  for (const request of requests) {
    const match = request.traceCode?.match(/^ATAR-(\d{4})-(\d+)$/);
    if (match) last.set(Number(match[1]), Math.max(last.get(Number(match[1])) ?? 0, Number(match[2])));
  }

  let codes = 0;
  let quotes = 0;
  for (const request of requests) {
    if (!request.traceCode) {
      const year = request.createdAt.getFullYear();
      const next = (last.get(year) ?? 0) + 1;
      last.set(year, next);
      const code = `ATAR-${year}-${pad(next, 6)}`;
      codes += 1;
      if (apply) await prisma.request.update({ where: { id: request.id }, data: { traceCode: code, updatedAt: request.updatedAt } });
    }
    let seq = request.quotes.reduce((max, quote) => Math.max(max, quote.traceSeq ?? 0), 0);
    for (const quote of request.quotes) {
      if (quote.traceSeq !== null || quote.status === 'DRAFT') continue;
      seq += 1;
      quotes += 1;
      if (apply) await prisma.quote.update({ where: { id: quote.id }, data: { traceSeq: seq, updatedAt: quote.updatedAt } });
    }
  }
  if (apply) {
    for (const [year, value] of last) {
      await prisma.traceCounter.upsert({ where: { year }, create: { year, last: value }, update: { last: value } });
    }
  }
  log(`${apply ? 'Asignados' : 'Por asignar'}: ${codes} códigos de operación y ${quotes} de presupuesto.`);
}

module.exports = { backfillTraceCodes };

if (require.main === module) {
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  backfillTraceCodes(prisma, { apply: process.argv.includes('--apply') })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
