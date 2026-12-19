import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { createHash } from 'crypto';

/**
 * Global rate limiter. Runs as an APP_GUARD, i.e. before AuthGuard, so
 * req.user isn't populated yet: an authenticated caller is keyed by a hash of
 * their bearer token (one bucket per session), everyone else by IP.
 *
 * Keying by token rather than IP matters for schools: a whole staff room can
 * sit behind one NAT'd IP, and a per-IP limit would throttle every teacher
 * together during morning registration.
 *
 * Storage is in-memory (the API runs as a single instance). If it is ever
 * scaled out, swap in a Redis-backed ThrottlerStorage so limits are shared.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(req: Record<string, unknown>): Promise<string> {
    const headers = (req.headers ?? {}) as Record<string, string | undefined>;
    const auth = headers.authorization;
    if (auth?.startsWith('Bearer ') && auth.length > 20) {
      return `tok:${createHash('sha256').update(auth.slice(7)).digest('hex').slice(0, 32)}`;
    }
    return `ip:${(req.ip as string | undefined) ?? 'unknown'}`;
  }
}
