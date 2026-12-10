import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CompanyType, MembershipRole, NotificationType, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import type { AuthUser } from '../auth/auth-user.interface';
import { createInvitationToken, SELLER_INVITATION_TTL_DAYS } from '../common/invitation-token';
import { assertManager, resolveSupplierWorkspace } from '../common/workspace.util';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSellerDto } from './dto/create-seller.dto';

export type SellerInvitationResult = {
  userId: string;
  /** invited: cuenta nueva con link; added: ya tenia cuenta en ATAR y se lo sumo al equipo. */
  mode: 'invited' | 'added';
  inviteUrl: string | null;
  expiresAt: Date | null;
  emailSent: boolean;
};

/**
 * Alta de vendedores por la empresa. El vendedor ya no se registra solo: el
 * dueño lo crea con su email y le llega un link para elegir su contraseña
 * (por email si esta configurado; el dueño tambien lo puede copiar y mandar).
 */
@Injectable()
export class SellerInvitationsService {
  private readonly logger = new Logger(SellerInvitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  async createSeller(
    user: AuthUser,
    dto: CreateSellerDto,
    activeCompanyId?: string,
  ): Promise<SellerInvitationResult> {
    const workspace = assertManager(resolveSupplierWorkspace(user, activeCompanyId));
    const company = await this.prisma.company.findUnique({
      where: { id: workspace.companyId },
      select: { id: true, name: true, type: true },
    });
    if (!company) throw new NotFoundException('Empresa no encontrada.');
    if (company.type === CompanyType.BUYER) {
      throw new BadRequestException('Una empresa compradora no tiene equipo de ventas.');
    }

    const email = dto.email.trim().toLowerCase();
    const firstName = dto.firstName.trim();
    const lastName = dto.lastName.trim();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      include: { memberships: { where: { companyId: company.id } } },
    });

    if (existing) {
      if (existing.memberships.length > 0) {
        throw new ConflictException('Esa persona ya es parte de tu equipo.');
      }
      await this.prisma.membership.create({
        data: { userId: existing.id, companyId: company.id, role: MembershipRole.SELLER },
      });
      // Nunca eligio contraseña (invitacion previa sin aceptar): link nuevo.
      if (existing.status === UserStatus.INVITED) {
        return this.issueInvitation(user, existing.id, company, { email, firstName: existing.firstName });
      }
      // Ya usa ATAR (por ejemplo, vende para otra empresa): queda sumado.
      await this.notifications
        .createForUsers({
          userIds: [existing.id],
          companyId: company.id,
          type: NotificationType.REPRESENTATION_ACCEPTED,
          title: `Te sumaron al equipo de ${company.name}`,
          detail: `${company.name} te dio de alta como vendedor. Ya podés atender sus pedidos desde ATAR.`,
          href: '/dashboard/proveedor',
          metadata: { companyId: company.id },
        })
        .catch((error: unknown) =>
          this.logger.warn(`No se pudo avisar al vendedor: ${error instanceof Error ? error.message : String(error)}`),
        );
      return { userId: existing.id, mode: 'added', inviteUrl: null, expiresAt: null, emailSent: false };
    }

    // Cuenta nueva sin contraseña usable: entra recien cuando acepta el link.
    const unusableHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
    const created = await this.prisma.user.create({
      data: {
        email,
        firstName,
        lastName,
        passwordHash: unusableHash,
        status: UserStatus.INVITED,
        memberships: {
          create: { companyId: company.id, role: MembershipRole.SELLER, isPrimary: true },
        },
      },
    });
    return this.issueInvitation(user, created.id, company, { email, firstName });
  }

  /** Genera un link nuevo (el anterior deja de valer). */
  async resendInvitation(user: AuthUser, sellerUserId: string, activeCompanyId?: string) {
    const workspace = assertManager(resolveSupplierWorkspace(user, activeCompanyId));
    const membership = await this.prisma.membership.findFirst({
      where: { userId: sellerUserId, companyId: workspace.companyId },
      include: { user: true, company: { select: { id: true, name: true } } },
    });
    if (!membership) throw new NotFoundException('Ese usuario no pertenece a tu empresa.');
    if (membership.user.status !== UserStatus.INVITED) {
      throw new BadRequestException('Ese vendedor ya activó su cuenta.');
    }
    return this.issueInvitation(user, sellerUserId, membership.company, {
      email: membership.user.email,
      firstName: membership.user.firstName,
    });
  }

  /** Invitaciones pendientes de la empresa, por usuario (para la lista de vendedores). */
  async pendingByUser(companyId: string) {
    const invitations = await this.prisma.sellerInvitation.findMany({
      where: { companyId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { userId: true, expiresAt: true, createdAt: true },
    });
    const byUser = new Map<string, { expiresAt: Date; sentAt: Date; expired: boolean }>();
    for (const invitation of invitations) {
      if (byUser.has(invitation.userId)) continue;
      byUser.set(invitation.userId, {
        expiresAt: invitation.expiresAt,
        sentAt: invitation.createdAt,
        expired: invitation.expiresAt.getTime() < Date.now(),
      });
    }
    return byUser;
  }

  /** Al quitar a un vendedor, sus links pendientes dejan de valer. */
  revokeForMember(companyId: string, userId: string) {
    return this.prisma.sellerInvitation.updateMany({
      where: { companyId, userId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueInvitation(
    user: AuthUser,
    sellerUserId: string,
    company: { id: string; name: string },
    recipient: { email: string; firstName: string },
  ): Promise<SellerInvitationResult> {
    const { token, tokenHash } = createInvitationToken();
    const expiresAt = new Date(Date.now() + SELLER_INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
    await this.prisma.$transaction([
      this.prisma.sellerInvitation.updateMany({
        where: { userId: sellerUserId, companyId: company.id, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.prisma.sellerInvitation.create({
        data: {
          userId: sellerUserId,
          companyId: company.id,
          tokenHash,
          expiresAt,
          createdByUserId: user.userId,
        },
      }),
    ]);
    const inviteUrl = `${this.webUrl()}/acceso/invitacion/${token}`;
    const emailSent = await this.sendInvitationEmail(recipient, company.name, inviteUrl);
    return { userId: sellerUserId, mode: 'invited', inviteUrl, expiresAt, emailSent };
  }

  private webUrl() {
    return (this.config.get<string>('APP_WEB_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
  }

  private async sendInvitationEmail(
    recipient: { email: string; firstName: string },
    companyName: string,
    inviteUrl: string,
  ) {
    const apiKey = this.config.get<string>('RESEND_API_KEY');
    const emailFrom = this.config.get<string>('EMAIL_FROM');
    if (!apiKey || !emailFrom) return false;

    const escape = (value: string) =>
      value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
    const title = `${companyName} te invitó a vender en ATAR`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#0f172a;">
        <h2 style="margin:0 0 12px;font-size:22px;">${escape(title)}</h2>
        <p style="font-size:15px;line-height:1.7;">Hola ${escape(recipient.firstName)},</p>
        <p style="font-size:15px;line-height:1.7;">${escape(companyName)} te dio de alta como vendedor. Elegí tu contraseña para empezar a atender a sus clientes.</p>
        <a href="${inviteUrl}" style="display:inline-block;background:#4f46ff;color:#fff;text-decoration:none;padding:12px 18px;border-radius:12px;font-weight:600;">Crear mi contraseña</a>
        <p style="font-size:12px;color:#64748b;margin-top:20px;">El link vence en ${SELLER_INVITATION_TTL_DAYS} días.</p>
      </div>`;
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: emailFrom,
          to: [recipient.email],
          subject: title,
          html,
          text: `${title}\n\nElegí tu contraseña: ${inviteUrl}\n\nEl link vence en ${SELLER_INVITATION_TTL_DAYS} días.`,
        }),
      });
      if (!response.ok) {
        this.logger.warn(`No se pudo enviar la invitación: ${(await response.text()).slice(0, 300)}`);
        return false;
      }
      return true;
    } catch (error) {
      this.logger.warn(`No se pudo enviar la invitación: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
}
