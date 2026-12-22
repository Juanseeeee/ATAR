/**
 * Numera las operaciones que nacieron antes de la trazabilidad, en orden de
 * creacion por año (ATAR-2026-000001, ...), y sus presupuestos enviados
 * (P01, P02...). Las OC ya emitidas conservan su numero. Idempotente: solo
 * toca lo que falta.
 *
 *   node prisma/backfill-trace-codes.js           (simula)
 *   node prisma/backfill-trace-codes.js --apply   (escribe)
 */
const { PrismaClient } = require('@prisma/client');

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient();
const pad = (value, size) => String(value).padStart(size, '0');

async function main() {
  const requests = await prisma.request.findMany({
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      traceCode: true,
      createdAt: true,
      quotes: { select: { id: true, traceSeq: true, status: true }, orderBy: { createdAt: 'asc' } },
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
      if (apply) await prisma.request.update({ where: { id: request.id }, data: { traceCode: code } });
    }
    let seq = request.quotes.reduce((max, quote) => Math.max(max, quote.traceSeq ?? 0), 0);
    for (const quote of request.quotes) {
      if (quote.traceSeq !== null || quote.status === 'DRAFT') continue;
      seq += 1;
      quotes += 1;
      if (apply) await prisma.quote.update({ where: { id: quote.id }, data: { traceSeq: seq } });
    }
  }
  if (apply) {
    for (const [year, value] of last) {
      await prisma.traceCounter.upsert({ where: { year }, create: { year, last: value }, update: { last: value } });
    }
  }
  console.log(`${apply ? 'Asignados' : 'Por asignar'}: ${codes} códigos de operación y ${quotes} de presupuesto.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
