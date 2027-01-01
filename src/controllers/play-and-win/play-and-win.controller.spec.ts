import { ConflictException, INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { ConventionKioskGuard } from '../../guards/convention/convention-kiosk.guard';
import { PlayAndWinModule } from '../../modules/play-and-win/play-and-win.module';
import { PlayAndWinService } from '../../services/play-and-win/play-and-win.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { PlayAndWinController } from './play-and-win.controller';

describe('PlayAndWinController', () => {
  it('is wired up', async () => {
    const module = await Test.createTestingModule({
      imports: [PlayAndWinModule],
    }).compile();

    expect(module.get(PlayAndWinController)).toBeDefined();
  });

  it('lets only kiosks and admins in', () => {
    expect(new Reflector().get('__guards__', PlayAndWinController)).toEqual([
      JwtAuthGuard,
      ConventionKioskGuard,
    ]);
  });

  describe('requests', () => {
    const prisma = {};
    const ctx = { prisma };
    const service = {
      checkOuts: jest.fn(),
      playEntry: jest.fn(),
      searchPlayers: jest.fn(),
      previousPlayers: jest.fn(),
      submitPlay: jest.fn(),
    };
    let app: INestApplication;

    beforeAll(async () => {
      const allow = { canActivate: () => true };
      const module = await Test.createTestingModule({
        controllers: [PlayAndWinController],
        providers: [
          { provide: PlayAndWinService, useValue: service },
          { provide: PrismaService, useValue: prisma },
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue(allow)
        .overrideGuard(ConventionKioskGuard)
        .useValue(allow)
        .compile();

      app = module.createNestApplication();
      await app.init();
    });

    afterAll(() => app.close());

    beforeEach(() => {
      for (const method of Object.values(service)) {
        method.mockReset().mockResolvedValue({ id: 5 });
      }
    });

    it('looks a badge up by its number', async () => {
      await request(app.getHttpServer())
        .get('/con/3/checkOuts')
        .query({ badgeNumber: ' 0101 ' })
        .expect(200, { id: 5 });
      expect(service.checkOuts).toHaveBeenCalledWith(3, '0101', ctx);
    });

    it.each([{}, { badgeNumber: ' ' }])(
      'rejects a lookup without a badge number (%j)',
      async (query) => {
        await request(app.getHttpServer())
          .get('/con/3/checkOuts')
          .query(query)
          .expect(400);
        expect(service.checkOuts).not.toHaveBeenCalled();
      },
    );

    it('loads a play, its player search and its previous players', async () => {
      const server = app.getHttpServer();
      await request(server).get('/con/3/play/8').expect(200);
      await request(server)
        .get('/con/3/play/8/attendees')
        .query({ search: 'ada' })
        .expect(200);
      await request(server).get('/con/3/play/8/previous-players').expect(200);

      expect(service.playEntry).toHaveBeenCalledWith(3, 8, ctx);
      expect(service.searchPlayers).toHaveBeenCalledWith(3, 8, 'ada', ctx);
      expect(service.previousPlayers).toHaveBeenCalledWith(3, 8, ctx);
    });

    it('submits a play, passing on why it could not', async () => {
      const players = [{ attendeeId: 7, rating: 4, wantToWin: true }];
      service.submitPlay.mockRejectedValue(
        new ConflictException('already submitted'),
      );
      const res = await request(app.getHttpServer())
        .post('/con/3/play/8')
        .send({ players })
        .expect(409);
      expect(res.body.message).toBe('already submitted');
      expect(service.submitPlay).toHaveBeenCalledWith(3, 8, { players }, ctx);
    });

    it('rejects a malformed play', async () => {
      await request(app.getHttpServer())
        .post('/con/3/play/8')
        .send({ players: [{ attendeeId: 7, rating: 6, wantToWin: true }] })
        .expect(400);
      expect(service.submitPlay).not.toHaveBeenCalled();
    });
  });
});
