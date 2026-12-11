import type { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

/** Escapa texto para meterlo en el HTML de un email. */
export function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );
}

/**
 * Email transaccional por Resend. Devuelve false (sin tirar error) si no hay
 * RESEND_API_KEY / EMAIL_FROM configurados o si Resend lo rechaza.
 */
export async function sendTransactionalEmail(
  config: ConfigService,
  logger: Logger,
  email: { to: string; subject: string; html: string; text: string },
): Promise<boolean> {
  const apiKey = config.get<string>('RESEND_API_KEY');
  const from = config.get<string>('EMAIL_FROM');
  if (!apiKey || !from) return false;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [email.to],
        subject: email.subject,
        html: email.html,
        text: email.text,
      }),
    });
    if (!response.ok) {
      logger.warn(
        `No se pudo enviar el email "${email.subject}": ${(await response.text()).slice(0, 300)}`,
      );
      return false;
    }
    return true;
  } catch (error) {
    logger.warn(
      `No se pudo enviar el email "${email.subject}": ${error instanceof Error ? error.message : String(error)}`,
    );
    return false;
  }
}

/** URL pública de la web (para armar links en emails). */
export function webAppUrl(config: ConfigService) {
  return (config.get<string>('APP_WEB_URL') ?? 'http://localhost:3000').replace(
    /\/$/,
    '',
  );
}
