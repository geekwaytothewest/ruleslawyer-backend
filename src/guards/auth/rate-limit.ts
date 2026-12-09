import { Throttle } from '@nestjs/throttler';

/**
 * Rate-limit policy.
 *
 * At the convention nearly everyone is on the venue wifi behind one (or a few)
 * NAT'd public IPs, so limits here are keyed on the authenticated user (JWT
 * `sub`), never the IP. Volumetric / per-IP protection lives at the edge (AWS
 * WAF on CloudFront, see ruleslawyer-infra network-stack) with a ceiling sized
 * for "the whole venue on one IP".
 *
 * Counters are in-memory per ECS task, so with N tasks a user can get up to
 * N x these limits if the ALB spreads their requests. The numbers are set
 * generously with that in mind; swap in a shared (Redis/Valkey) storage if
 * exact limits are ever needed.
 *
 * Library desks may share one login across several stations, so the general
 * limits are deliberately loose: they exist to stop runaway scripts and
 * retry loops, not to meter normal use.
 */

const MINUTE = 60_000;

/** Per user, per route. Overridden per route with the decorators below. */
export const DEFAULT_ROUTE_LIMIT = { limit: 300, ttl: MINUTE };

/** Per user, across every authenticated route combined. */
export const USER_TOTAL_LIMIT = { limit: 1500, ttl: MINUTE };

/**
 * Heavy operations: file imports/exports, attendee syncs, BGG syncs. These
 * kick off background jobs or build large files, so a handful per minute is
 * plenty for a real admin.
 */
export const ThrottleExpensive = () =>
  Throttle({ default: { limit: 10, ttl: MINUTE } });

/**
 * Endpoints where repeated attempts let someone guess a secret, e.g. claiming
 * a badge from its QR code + name + badge number. Blocks for 15 minutes once
 * the limit is hit, so guessing doesn't pay off.
 */
export const ThrottleGuessable = () =>
  Throttle({
    default: { limit: 10, ttl: 5 * MINUTE, blockDuration: 15 * MINUTE },
  });
