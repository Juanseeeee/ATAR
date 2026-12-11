import {
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  createInvitationToken,
  hashInvitationToken,
} from '../common/invitation-token';
import {
  escapeHtml,
  sendTransactionalEmail,
  webAppUrl,
} from '../common/transactional-email';
import { PrismaService } from '../prisma/prisma.service';
import { invalidateAuthUser } from './auth-user-cache';
import { AuthService } from './auth.service';

/** Vigencia del link de recuperación. */
export const PASSWORD_RESET_TTL_MINUTES = 60;
/** Un pedido por email cada este tiempo (evita spamear la casilla de alguien). */
const EMAIL_COOLDOWN_MS = 60 * 1000;
/** Tope de pedidos por IP en la ventana. */
const IP_MAX_REQUESTS = 10;
const IP_WINDOW_MS = 15 * 60 * 1000;

/**
 * "Olvidé mi contraseña": manda un link de un solo uso por email. La
 * respuesta es siempre la misma exista o no la cuenta, para no revelar qué
 * emails están registrados.
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);
  private readonly lastRequestByEmail = new Map<string, number>();
  private readonly requestsByIp = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly auth: AuthService,
  ) {}

  requestReset(rawEmail: string, ip?: string): void {
    const email = rawEmail.trim().toLowerCase();
    if (!this.allow(email, ip)) return;

    // El trabajo real va en segundo plano: la respuesta tarda lo mismo
    // exista o no la cuenta.
    void this.issue(email).catch((error: unknown) =>
      this.logger.warn(
        `No se pudo generar el link de recuperación: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
  }

  /** Datos para la pantalla de "elegí tu nueva contraseña". */
  async getReset(token: string) {
    const reset = await this.findOpen(token);
    return {
      email: reset.user.email,
      firstName: reset.user.firstName,
      expiresAt: reset.expiresAt,
    };
  }

  /** Cambia la contraseña, invalida el link e inicia sesión. */
  async resetPassword(token: string, password: string) {
    const reset = await this.findOpen(token);
    const passwordHash = await bcrypt.hash(password, 10);
    const now = new Date();
    const wasInvited = reset.user.status === UserStatus.INVITED;

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: reset.userId },
        // Un vendedor invitado que nunca eligió contraseña queda activado.
        data: {
          passwordHash,
          ...(wasInvited ? { status: UserStatus.ACTIVE } : {}),
        },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: reset.id },
        data: { usedAt: now },
      }),
      // Cualquier otro link pendiente deja de valer.
      this.prisma.passwordResetToken.updateMany({
        where: { userId: reset.userId, usedAt: null },
        data: { usedAt: now },
      }),
      ...(wasInvited
        ? [
            this.prisma.sellerInvitation.updateMany({
              where: {
                userId: reset.userId,
                acceptedAt: null,
                revokedAt: null,
              },
              data: { acceptedAt: now },
            }),
          ]
        : []),
    ]);
    invalidateAuthUser(reset.userId);
    return this.auth.sessionForEmail(reset.user.email);
  }

  private async issue(email: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, firstName: true, status: true },
    });
    if (!user || user.status === UserStatus.DISABLED) return;

    const { token, tokenHash } = createInvitationToken();
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000,
    );
    await this.prisma.$transaction([
      // Solo vale el último link pedido.
      this.prisma.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      }),
      this.prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt },
      }),
    ]);

    const resetUrl = `${webAppUrl(this.config)}/acceso/restablecer/${token}`;
    const sent = await this.sendEmail(user, resetUrl);
    if (!sent && process.env.NODE_ENV !== 'production') {
      // Sin Resend configurado (desarrollo): el link queda en la consola.
      this.logger.log(`Link de recuperación para ${user.email}: ${resetUrl}`);
    }
  }

  private async findOpen(token: string) {
    const reset = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashInvitationToken(token) },
      include: {
        user: { select: { email: true, firstName: true, status: true } },
      },
    });
    if (!reset || reset.user.status === UserStatus.DISABLED) {
      throw new NotFoundException(
        'Este link no es válido. Pedí uno nuevo desde "¿Olvidaste tu contraseña?".',
      );
    }
    if (reset.usedAt) {
      throw new GoneException(
        'Este link ya se usó o fue reemplazado por uno más nuevo. Pedí uno nuevo si lo necesitás.',
      );
    }
    if (reset.expiresAt.getTime() < Date.now()) {
      throw new GoneException(
        'Este link venció. Pedí uno nuevo desde "¿Olvidaste tu contraseña?".',
      );
    }
    return reset;
  }

  /** Límites en memoria (por instancia): suficiente para frenar abuso básico. */
  private allow(email: string, ip?: string) {
    const now = Date.now();
    const last = this.lastRequestByEmail.get(email);
    if (last && now - last < EMAIL_COOLDOWN_MS) return false;

    if (ip) {
      const recent = (this.requestsByIp.get(ip) ?? []).filter(
        (t) => now - t < IP_WINDOW_MS,
      );
      if (recent.length >= IP_MAX_REQUESTS) return false;
      recent.push(now);
      this.requestsByIp.set(ip, recent);
    }
    this.lastRequestByEmail.set(email, now);

    if (this.lastRequestByEmail.size > 5000) this.lastRequestByEmail.clear();
    if (this.requestsByIp.size > 5000) this.requestsByIp.clear();
    return true;
  }

  private sendEmail(
    user: { email: string; firstName: string },
    resetUrl: string,
  ) {
    const subject = 'Restablecé tu contraseña de ATAR';
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#0f172a;">
        <h2 style="margin:0 0 12px;font-size:22px;">${subject}</h2>
        <p style="font-size:15px;line-height:1.7;">Hola ${escapeHtml(user.firstName)},</p>
        <p style="font-size:15px;line-height:1.7;">Recibimos un pedido para cambiar la contraseña de tu cuenta. Tocá el botón para elegir una nueva.</p>
        <a href="${resetUrl}" style="display:inline-block;background:#4f46ff;color:#fff;text-decoration:none;padding:12px 18px;border-radius:12px;font-weight:600;">Elegir nueva contraseña</a>
        <p style="font-size:12px;color:#64748b;margin-top:20px;">El link vence en ${PASSWORD_RESET_TTL_MINUTES} minutos y sirve una sola vez. Si no lo pediste, ignorá este email: tu contraseña no cambia.</p>
      </div>`;
    return sendTransactionalEmail(this.config, this.logger, {
      to: user.email,
      subject,
      html,
      text: `Hola ${user.firstName},\n\nPara elegir una nueva contraseña entrá a: ${resetUrl}\n\nEl link vence en ${PASSWORD_RESET_TTL_MINUTES} minutos. Si no lo pediste, ignorá este email.`,
    });
  }
}
