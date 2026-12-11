import type { AuthUser } from './auth-user.interface';

/**
 * Cache corto de la sesion validada (usuario + membresias).
 *
 * Cada request autenticado leia el usuario de la base: con la base lejos de
 * la API eso suma ~100-200 ms a TODO. Se guarda unos segundos: lo bastante
 * corto para que un alta/baja de empresa se vea casi enseguida, y ademas se
 * invalida explicitamente cuando cambian las membresias.
 */
const TTL_MS = 20_000;
const MAX_ENTRIES = 5_000;
const cache = new Map<string, { user: AuthUser; expiresAt: number }>();

export function getCachedAuthUser(userId: string): AuthUser | null {
  const entry = cache.get(userId);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    cache.delete(userId);
    return null;
  }
  return entry.user;
}

export function setCachedAuthUser(user: AuthUser) {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(user.userId, { user, expiresAt: Date.now() + TTL_MS });
}

/** Llamar cuando cambian las membresias o el estado del usuario. */
export function invalidateAuthUser(userId: string) {
  cache.delete(userId);
}
