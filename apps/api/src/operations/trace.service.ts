import { Injectable, Logger } from '@nestjs/common';
import { Prisma, QuoteStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { formatTraceCode } from './trace';

/**
 * Asigna el numero unico de trazabilidad (ATAR-AAAA-NNNNNN) a cada consulta y
 * el correlativo de cada presupuesto (P01, P02...). Una vez asignados no
 * cambian. Es idempotente: se llama al crear y tambien al leer, por si la
 * operacion nacio antes de existir la numeracion.
 */
@Injectable()
export class TraceService {
  private readonly logger = new Logger(TraceService.name);

  constructor(private readonly prisma: PrismaService) {}

  private async nextCode(year: number) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const counter = await this.prisma.traceCounter.upsert({
          where: { year },
          create: { year, last: 1 },
          update: { last: { increment: 1 } },
        });
        return formatTraceCode(year, counter.last);
      } catch (error) {
        // Dos altas a la vez el primer dia del año: reintenta con el contador ya creado.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        )
          continue;
        throw error;
      }
    }
    throw new Error('No se pudo generar el número de trazabilidad.');
  }

  /** Devuelve el codigo de la operacion (y numera los presupuestos enviados). */
  async ensure(requestId: string): Promise<string | null> {
    const request = await this.prisma.request.findUnique({
      where: { id: requestId },
      select: {
        traceCode: true,
        createdAt: true,
        quotes: {
          select: { id: true, traceSeq: true, status: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!request) return null;

    let code = request.traceCode;
    if (!code) {
      const candidate = await this.nextCode(request.createdAt.getFullYear());
      const updated = await this.prisma.request.updateMany({
        where: { id: requestId, traceCode: null },
        data: { traceCode: candidate },
      });
      code = updated.count
        ? candidate
        : ((
            await this.prisma.request.findUnique({
              where: { id: requestId },
              select: { traceCode: true },
            })
          )?.traceCode ?? null);
    }

    let last = request.quotes.reduce(
      (max, quote) => Math.max(max, quote.traceSeq ?? 0),
      0,
    );
    for (const quote of request.quotes) {
      if (quote.traceSeq !== null || quote.status === QuoteStatus.DRAFT)
        continue;
      last += 1;
      await this.prisma.quote.updateMany({
        where: { id: quote.id, traceSeq: null },
        data: { traceSeq: last },
      });
    }
    return code;
  }

  /** Best-effort: la numeracion nunca debe frenar la operacion comercial. */
  async ensureQuietly(requestId: string) {
    try {
      return await this.ensure(requestId);
    } catch (error) {
      this.logger.warn(
        `No se pudo asignar la trazabilidad de ${requestId}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }
}
