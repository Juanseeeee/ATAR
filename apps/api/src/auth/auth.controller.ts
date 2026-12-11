import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { ForgotPasswordDto, ResetPasswordDto } from './dto/password-reset.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PasswordResetService } from './password-reset.service';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  @Post('register')
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Post('login')
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  /** Invitacion de vendedor (link que le manda su empresa). Publico. */
  @Get('invitations/:token')
  invitation(@Param('token') token: string) {
    return this.authService.getInvitation(token);
  }

  @Post('invitations/:token/accept')
  acceptInvitation(@Param('token') token: string, @Body() dto: AcceptInvitationDto) {
    return this.authService.acceptInvitation(token, dto.password);
  }

  /** Olvidé mi contraseña: responde siempre igual, exista o no la cuenta. Público. */
  @Post('password/forgot')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    const forwarded = req.headers['x-forwarded-for'];
    const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() || req.ip;
    this.passwordReset.requestReset(dto.email, ip);
    return { ok: true };
  }

  @Get('password/reset/:token')
  passwordResetInfo(@Param('token') token: string) {
    return this.passwordReset.getReset(token);
  }

  @Post('password/reset/:token')
  @HttpCode(200)
  resetPassword(@Param('token') token: string, @Body() dto: ResetPasswordDto) {
    return this.passwordReset.resetPassword(token, dto.password);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  me(@CurrentUser() user: { userId: string }) {
    return this.authService.me(user.userId);
  }
}
