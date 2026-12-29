import { BadRequestException, Injectable } from '@nestjs/common';
import { PushSubscription } from '@prisma/client';
import * as webPush from 'web-push';
import { RuleslawyerLogger } from '../../utils/ruleslawyer.logger';
import { Context } from '../prisma/context';
import { isPushEndpoint } from './push-endpoint';

/** The browsers one user can get notifications on; the oldest make way. */
export const MAX_SUBSCRIPTIONS_PER_USER = 10;

// How many messages to send at a time.
const BATCH_SIZE = 50;

const SEND_OPTIONS = {
  // Keep trying to reach a phone that is off for a day, in seconds.
  TTL: 24 * 60 * 60,
  // Deliver now, even to a phone that is saving power.
  urgency: 'high',
  // Give up on a push service that doesn't answer, in milliseconds.
  timeout: 10_000,
} as const;

/** What the frontend's service worker (public/sw.js) shows. */
type PushMessage = {
  title: string;
  body: string;
  /** Where clicking it goes, relative to the dashboard. */
  path: string;
  /** A message replaces an earlier one with the same tag. */
  tag: string;
};

@Injectable()
export class PushService {
  private readonly logger = new RuleslawyerLogger(PushService.name);
  private readonly vapidDetails = this.loadVapidDetails();

  /** The key browsers subscribe with, or null when push isn't set up. */
  get publicKey(): string | null {
    return this.vapidDetails?.publicKey ?? null;
  }

  /** Send the user's notifications to a browser, and no longer anyone else's. */
  async subscribe(
    userId: number,
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    ctx: Context,
  ) {
    const { endpoint, keys } = subscription;
    if (!isPushEndpoint(endpoint)) {
      throw new BadRequestException('endpoint is not a known push service');
    }

    const data = { userId, p256dh: keys.p256dh, auth: keys.auth };
    await ctx.prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, ...data },
      update: data,
    });

    const extra = await ctx.prisma.pushSubscription.findMany({
      where: { userId, endpoint: { not: endpoint } },
      select: { id: true },
      orderBy: { id: 'desc' },
      skip: MAX_SUBSCRIPTIONS_PER_USER - 1,
    });
    if (extra.length > 0) {
      await this.remove(
        extra.map(({ id }) => id),
        ctx,
      );
    }
  }

  /** Stop sending the user's notifications to a browser. */
  async unsubscribe(userId: number, endpoint: string, ctx: Context) {
    await ctx.prisma.pushSubscription.deleteMany({
      where: { userId, endpoint },
    });
  }

  /**
   * Tell a certified draw's winners what they won, on every browser they turned
   * notifications on in. Winners whose badge isn't linked to an account can't be
   * reached. Never rejects: failures are only logged.
   */
  async notifyPrizeWinners(drawId: number, ctx: Context): Promise<void> {
    if (!this.vapidDetails) {
      return;
    }

    try {
      const wins = await ctx.prisma.drawWin.findMany({
        where: {
          drawId,
          // Uncertified wins are provisional, so nobody may hear of them.
          draw: { certifiedAt: { not: null }, voidedAt: null },
          attendee: { user: { pushSubscriptions: { some: {} } } },
        },
        select: {
          id: true,
          copy: { select: { game: { select: { name: true } } } },
          attendee: {
            select: {
              convention: { select: { name: true } },
              user: { select: { pushSubscriptions: true } },
            },
          },
        },
      });

      const messages = wins.flatMap(({ id, copy, attendee }) =>
        (attendee.user?.pushSubscriptions ?? []).map((subscription) => ({
          subscription,
          message: {
            title: 'You won a prize!',
            body: `${copy.game.name} at ${attendee.convention.name}`,
            path: 'prizes',
            tag: `prize-${id}`,
          },
        })),
      );

      let sent = 0;
      const gone: number[] = [];
      for (let i = 0; i < messages.length; i += BATCH_SIZE) {
        await Promise.all(
          messages
            .slice(i, i + BATCH_SIZE)
            .map(async ({ subscription, message }) => {
              const result = await this.send(subscription, message);
              if (result === 'sent') {
                sent++;
              } else if (result === 'gone') {
                gone.push(subscription.id);
              }
            }),
        );
      }

      if (gone.length > 0) {
        await this.remove(gone, ctx);
      }
      this.logger.log(
        `Notified winners of drawId=${drawId}: ${wins.length} reachable winners, ${sent} of ${messages.length} messages sent, ${gone.length} subscriptions gone`,
      );
    } catch (ex) {
      this.logger.error(
        `Failed to notify winners of drawId=${drawId}, ex=${ex}`,
      );
    }
  }

  private async send(
    { id, endpoint, p256dh, auth }: PushSubscription,
    message: PushMessage,
  ): Promise<'sent' | 'gone' | 'failed'> {
    try {
      await webPush.sendNotification(
        { endpoint, keys: { p256dh, auth } },
        JSON.stringify(message),
        { ...SEND_OPTIONS, vapidDetails: this.vapidDetails },
      );
      return 'sent';
    } catch (ex) {
      // The push service's word for a subscription that has ended.
      if (ex?.statusCode === 404 || ex?.statusCode === 410) {
        return 'gone';
      }
      this.logger.warn(
        `Failed to push to subscriptionId=${id}, status=${ex?.statusCode}, ex=${ex?.message}`,
      );
      return 'failed';
    }
  }

  private async remove(ids: number[], ctx: Context) {
    await ctx.prisma.pushSubscription.deleteMany({
      where: { id: { in: ids } },
    });
  }

  /** Push is off, rather than failing at startup, until its keys are set. */
  private loadVapidDetails() {
    const subject = process.env.VAPID_SUBJECT;
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;

    if (!subject || !publicKey || !privateKey) {
      return undefined;
    }
    try {
      // Only for its checks; the details go along with each message.
      webPush.setVapidDetails(subject, publicKey, privateKey);
    } catch (ex) {
      this.logger.error(
        `Push notifications are off: bad VAPID settings, ex=${ex?.message}`,
      );
      return undefined;
    }
    return { subject, publicKey, privateKey };
  }
}
