import * as webPush from 'web-push';
import { createMockContext } from '../prisma/context';
import { PushService } from './push.service';

// With the real web-push, as the database tests mock it.
describe('PushService', () => {
  const env = process.env;

  afterEach(() => {
    process.env = env;
  });

  const configure = (publicKey: string, privateKey: string) => {
    process.env = {
      ...env,
      VAPID_SUBJECT: 'https://test.dev',
      VAPID_PUBLIC_KEY: publicKey,
      VAPID_PRIVATE_KEY: privateKey,
    };
    return new PushService();
  };

  it('gives out the public key when set up', () => {
    const { publicKey, privateKey } = webPush.generateVAPIDKeys();
    expect(configure(publicKey, privateKey).publicKey).toBe(publicKey);
  });

  it('is off, rather than failing, when the keys are bad', () => {
    expect(configure('nope', 'nope').publicKey).toBeNull();
  });

  it('never rejects when the winners cannot be loaded', async () => {
    const { publicKey, privateKey } = webPush.generateVAPIDKeys();
    const ctx = createMockContext();
    ctx.prisma.drawWin.findMany.mockRejectedValue(new Error('down'));

    await expect(
      configure(publicKey, privateKey).notifyPrizeWinners(1, ctx),
    ).resolves.toBeUndefined();
  });
});
