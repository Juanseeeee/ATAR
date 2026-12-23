import { invalidateAuthUser } from './auth-user-cache';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CompanyType, MembershipRole, UserStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { hashInvitationToken } from '../common/invitation-token';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { CompanyTaxService } from '../arca/company-tax.service';
import { formatCuit, isValidCuit } from '../arca/cuit';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    private readonly companyTax: CompanyTaxService,
  ) {}

  /** Invitacion valida (no aceptada, no revocada, no vencida) o error. */
  private async findOpenInvitation(token: string) {
    const invitation = await this.prisma.sellerInvitation.findUnique({
      where: { tokenHash: hashInvitationToken(token) },
      include: {
        user: { select: { id: true, email: true, firstName: true, lastName: true, status: true } },
        company: { select: { name: true } },
      },
    });
    if (!invitation || invitation.revokedAt) {
      throw new NotFoundException('Este link de invitación no es válido. Pedile uno nuevo a tu empresa.');
    }
    if (invitation.acceptedAt) {
      throw new GoneException('Esta invitación ya se usó. Ingresá con tu email y contraseña.');
    }
    if (invitation.expiresAt.getTime() < Date.now()) {
      throw new GoneException('Este link venció. Pedile a tu empresa que te mande uno nuevo.');
    }
    return invitation;
  }

  /** Datos para la pantalla "Creá tu contraseña" (sin exponer nada más). */
  async getInvitation(token: string) {
    const invitation = await this.findOpenInvitation(token);
    return {
      email: invitation.user.email,
      firstName: invitation.user.firstName,
      lastName: invitation.user.lastName,
      companyName: invitation.company.name,
      expiresAt: invitation.expiresAt,
    };
  }

  /** El vendedor elige su contraseña: activa la cuenta e inicia sesión. */
  async acceptInvitation(token: string, password: string) {
    const invitation = await this.findOpenInvitation(token);
    const passwordHash = await bcrypt.hash(password, 10);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: invitation.userId },
        data: { passwordHash, status: UserStatus.ACTIVE },
      }),
      this.prisma.sellerInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      }),
    ]);
    invalidateAuthUser(invitation.userId);
    const user = await this.usersService.findByEmail(invitation.user.email);
    return this.buildAuthResponse(user);
  }

  async register(dto: RegisterDto) {
    // El rol ADMIN es el dueño/operador de la plataforma ATAR y da acceso al
    // panel de facturación y a todos los endpoints de administración. NUNCA se
    // puede obtener por registro público: se asigna fuera de banda (script
    // `prisma:grant-admin`). Sin esta guarda, cualquiera podría auto-asignárselo.
    if (dto.role === MembershipRole.ADMIN) {
      throw new ForbiddenException('El rol de administrador no se puede elegir al registrarse.');
    }

    const existingUser = await this.usersService.findByEmail(dto.email);
    if (existingUser) {
      throw new ConflictException('Ya existe un usuario registrado con ese email.');
    }

    const taxId = dto.taxId?.trim() ? dto.taxId.trim() : undefined;
    if (taxId && !isValidCuit(taxId)) {
      throw new BadRequestException('El CUIT no es válido. Revisá los 11 números.');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    // El vendedor ya no se registra solo: lo da de alta su empresa desde
    // Vendedores y entra con el link de invitacion (acceptInvitation).
    if (dto.role === MembershipRole.SELLER) {
      throw new ForbiddenException(
        'Los vendedores los da de alta su empresa. Pedile a tu empresa que te invite desde ATAR.',
      );
    }

    const user = await this.usersService.createWithCompany({
      email: dto.email,
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
      companyName: dto.companyName,
      companyType: dto.companyType as CompanyType,
      role: dto.role as MembershipRole,
    });

    if (taxId) {
      const membership = await this.prisma.membership.findFirst({
        where: { userId: user.id },
        select: { companyId: true },
      });
      if (membership) {
        await this.prisma.company.update({
          where: { id: membership.companyId },
          data: { taxId: formatCuit(taxId) },
        });
        // Con ARCA configurada completa razón social, IVA y domicilio (sin demorar el alta).
        void this.companyTax.verifyOnRegister(membership.companyId, taxId);
      }
    }

    return this.buildAuthResponse(user);
  }

  async login(dto: LoginDto) {
    const user = await this.usersService.findByEmail(dto.email);
    if (!user) {
      throw new UnauthorizedException('Credenciales invalidas.');
    }

    const passwordMatches = await bcrypt.compare(dto.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedException('Credenciales invalidas.');
    }

    return this.buildAuthResponse(user);
  }

  async me(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw new UnauthorizedException('Usuario no encontrado.');
    }

    return this.serializeUser(user);
  }

  /** Sesión (token + usuario) para alguien ya verificado por otro medio, p. ej. un link de recuperación. */
  async sessionForEmail(email: string) {
    return this.buildAuthResponse(await this.usersService.findByEmail(email));
  }

  private async buildAuthResponse(user: Awaited<ReturnType<UsersService['findByEmail']>>) {
    if (!user) {
      throw new UnauthorizedException('Usuario no encontrado.');
    }

    const serializedUser = this.serializeUser(user);
    const accessToken = await this.jwtService.signAsync({
      sub: serializedUser.id,
      email: serializedUser.email,
      memberships: serializedUser.memberships.map((membership) => ({
        role: membership.role,
        companyId: membership.company.id,
        companyType: membership.company.type,
      })),
    });

    return {
      accessToken,
      user: serializedUser,
    };
  }

  private serializeUser(user: NonNullable<Awaited<ReturnType<UsersService['findByEmail']>>>) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      status: user.status,
      memberships: user.memberships.map((membership) => ({
        id: membership.id,
        role: membership.role,
        isPrimary: membership.isPrimary,
        company: {
          id: membership.company.id,
          name: membership.company.name,
          type: membership.company.type,
          country: membership.company.country,
          city: membership.company.city,
        },
      })),
    };
  }
}
