import { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { PushModule } from '../../modules/push/push.module';
import { PrismaService } from '../../services/prisma/prisma.service';
import { PushService } from '../../services/push/push.service';
import { PushController } from './push.controller';

describe('PushController', () => {
  const prisma = {};
  const service = {
    publicKey: 'public',
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
  };
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    keys: { p256dh: 'p'.repeat(87), auth: 'a'.repeat(22) },
  };
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PushController],
      providers: [
        { provide: PushService, useValue: service },
        { provide: PrismaService, useValue: prisma },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: () => true })
      .compile();

    app = module.createNestApplication();
    app.use((req: any, _res: unknown, next: () => void) => {
      req.user = { user: { id: 9 } };
      next();
    });
    await app.init();
  });

  afterAll(() => app.close());

  beforeEach(() => jest.clearAllMocks());

  it('is wired up', async () => {
    const module = await Test.createTestingModule({
      imports: [PushModule],
    }).compile();
    expect(module.get(PushController)).toBeDefined();
  });

  it('needs a signed-in user', () => {
    expect(new Reflector().get('__guards__', PushController)).toEqual([
      JwtAuthGuard,
    ]);
  });

  it('gives out the public key', async () => {
    await request(app.getHttpServer())
      .get('/key')
      .expect(200, { publicKey: 'public' });
  });

  it('subscribes the signed-in user, ignoring other fields', async () => {
    await request(app.getHttpServer())
      .post('/subscription')
      .send({ ...subscription, expirationTime: null, userId: 1 })
      .expect(204);
    expect(service.subscribe).toHaveBeenCalledWith(9, subscription, {
      prisma,
    });
  });

  it.each([
    ['no keys', { endpoint: subscription.endpoint }],
    [
      'a malformed key',
      { ...subscription, keys: { ...subscription.keys, auth: 'short' } },
    ],
    ['no endpoint', { keys: subscription.keys }],
  ])('refuses a subscription with %s', async (_, body) => {
    await request(app.getHttpServer())
      .post('/subscription')
      .send(body)
      .expect(400);
    expect(service.subscribe).not.toHaveBeenCalled();
  });

  it('unsubscribes the signed-in user', async () => {
    await request(app.getHttpServer())
      .delete('/subscription')
      .send({ endpoint: subscription.endpoint })
      .expect(204);
    expect(service.unsubscribe).toHaveBeenCalledWith(9, subscription.endpoint, {
      prisma,
    });
  });
});
