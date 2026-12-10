import { createHash, randomBytes } from 'crypto';

/** Vigencia del link de invitacion de un vendedor. */
export const SELLER_INVITATION_TTL_DAYS = 7;

/** Token para el link (va solo en la URL; en la base se guarda el hash). */
export function createInvitationToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashInvitationToken(token) };
}

export function hashInvitationToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}
