import { ConflictException, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { ConventionAdminGuard } from '../../guards/convention/convention-admin.guard';
import { OrganizationAdminGuard } from '../../guards/organization/organization-admin.guard';
import { DrawModule } from '../../modules/draw/draw.module';
import { DrawService } from '../../services/draw/draw.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { PushService } from '../../services/push/push.service';
import { DrawController } from './draw.controller';

describe('DrawController', () => {
  it('is wired up', async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [DrawModule],
    }).compile();

    expect(module.get(DrawController)).toBeDefined();
  });

  it('lets only convention and organization admins in', () => {
    expect(new Reflector().get('__guards__', DrawController)).toEqual([
      JwtAuthGuard,
      ConventionAdminGuard,
    ]);
  });

  it('lets only organization admins certify', () => {
    expect(
      new Reflector().get('__guards__', DrawController.prototype.certify),
    ).toEqual([OrganizationAdminGuard]);
  });

  // Over HTTP, so that the options go through validation as they really do.
  describe('requests', () => {
    const scope = { conventionId: 1, collectionId: 2 };
    const url = '/con/1/collection/2';
    const prisma = {};
    const ctx = { prisma };
    const service = {
      summary: jest.fn(),
      draws: jest.fn(),
      draw: jest.fn(),
      redraw: jest.fn(),
      certify: jest.fn(),
    };
    const push = { notifyPrizeWinners: jest.fn() };
    let app: INestApplication;

    beforeAll(async () => {
      const allow = { canActivate: () => true };
      const module = await Test.createTestingModule({
        controllers: [DrawController],
        providers: [
          { provide: DrawService, useValue: service },
          { provide: PushService, useValue: push },
          { provide: PrismaService, useValue: prisma },
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue(allow)
        .overrideGuard(ConventionAdminGuard)
        .useValue(allow)
        .overrideGuard(OrganizationAdminGuard)
        .useValue(allow)
        .compile();

      app = module.createNestApplication();
      app.use((req: any, _res: unknown, next: () => void) => {
        req.user = { user: { id: 9 } };
        next();
      });
      await app.init();
    });

    afterAll(() => app.close());

    beforeEach(() => {
      for (const method of Object.values(service)) {
        method.mockReset().mockResolvedValue({ id: 5 });
      }
      push.notifyPrizeWinners.mockReset();
    });

    it('reads the summary options from the query', async () => {
      await request(app.getHttpServer())
        .get(`${url}/summary`)
        .query({
          type: 'DOOR_PRIZES',
          geekGuidesOnly: 'true',
          onePerConvention: 'false',
        })
        .expect(200, { id: 5 });

      expect(service.summary).toHaveBeenCalledWith(
        scope,
        { type: 'DOOR_PRIZES', geekGuidesOnly: true, onePerConvention: false },
        ctx,
      );
    });

    it('reads the duration limits as numbers', async () => {
      await request(app.getHttpServer())
        .get(`${url}/summary`)
        .query({ minDuration: '5', maxDuration: '60.5' })
        .expect(200);

      expect(service.summary).toHaveBeenCalledWith(
        scope,
        { minDuration: 5, maxDuration: 60.5 },
        ctx,
      );
    });

    it.each([
      { type: 'RAFFLE' },
      { geekGuidesOnly: 'maybe' },
      { onePerConvention: '1' },
      { minDuration: '-1' },
      { maxDuration: 'long' },
    ])('rejects the options %j', async (options) => {
      await request(app.getHttpServer())
        .get(`${url}/summary`)
        .query(options)
        .expect(400);
      expect(service.summary).not.toHaveBeenCalled();
    });

    it('lists the draws', async () => {
      await request(app.getHttpServer()).get(url).expect(200, { id: 5 });
      expect(service.draws).toHaveBeenCalledWith(scope, ctx);
    });

    it('rejects ids that are not numbers', async () => {
      await request(app.getHttpServer())
        .get('/con/1/collection/all')
        .expect(400);
      expect(service.draws).not.toHaveBeenCalled();
    });

    it('draws as the signed-in user, ignoring unknown options', async () => {
      await request(app.getHttpServer())
        .post(url)
        .send({ minDuration: 10, drawnById: 1 })
        .expect(201, { id: 5 });
      expect(service.draw).toHaveBeenCalledWith(
        scope,
        { minDuration: 10 },
        9,
        ctx,
      );
    });

    it('redraws, keeping the reason apart from the options', async () => {
      await request(app.getHttpServer())
        .post(`${url}/redraw`)
        .send({ drawId: 4, reason: ' wrong limits ', maxDuration: 30 })
        .expect(201, { id: 5 });
      expect(service.redraw).toHaveBeenCalledWith(
        scope,
        { drawId: 4, reason: 'wrong limits' },
        { maxDuration: 30 },
        9,
        ctx,
      );
    });

    it.each([
      { drawId: 4 },
      { drawId: 4, reason: '  ' },
      { drawId: 4, reason: 7 },
      { drawId: '4', reason: 'why' },
      { reason: 'why' },
    ])('refuses the redraw %j', async (body) => {
      await request(app.getHttpServer())
        .post(`${url}/redraw`)
        .send(body)
        .expect(400);
      expect(service.redraw).not.toHaveBeenCalled();
    });

    it('certifies as the signed-in user', async () => {
      await request(app.getHttpServer())
        .post(`${url}/certify`)
        .send({ drawId: 4 })
        .expect(201, { id: 5 });
      expect(service.certify).toHaveBeenCalledWith(scope, 4, 9, ctx);
      expect(push.notifyPrizeWinners).toHaveBeenCalledWith(4, ctx);
    });

    it('notifies nobody when certifying fails', async () => {
      service.certify.mockRejectedValue(new ConflictException());
      await request(app.getHttpServer())
        .post(`${url}/certify`)
        .send({ drawId: 4 })
        .expect(409);
      expect(push.notifyPrizeWinners).not.toHaveBeenCalled();
    });

    it('refuses to certify without saying which draw', async () => {
      await request(app.getHttpServer())
        .post(`${url}/certify`)
        .send({})
        .expect(400);
      expect(service.certify).not.toHaveBeenCalled();
    });
  });
});
