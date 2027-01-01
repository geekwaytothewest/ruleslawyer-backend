import { INestApplication, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { LibrarianGuard } from '../../guards/librarian/librarian.guard';
import { LibrarianModule } from '../../modules/librarian/librarian.module';
import { LibrarianService } from '../../services/librarian/librarian.service';
import { PrismaService } from '../../services/prisma/prisma.service';
import { LibrarianController } from './librarian.controller';

describe('LibrarianController', () => {
  it('is wired up', async () => {
    const module = await Test.createTestingModule({
      imports: [LibrarianModule],
    }).compile();

    expect(module.get(LibrarianController)).toBeDefined();
  });

  it('lets only library staff in', () => {
    expect(new Reflector().get('__guards__', LibrarianController)).toEqual([
      JwtAuthGuard,
      LibrarianGuard,
    ]);
  });

  describe('requests', () => {
    const prisma = {};
    const ctx = { prisma };
    const user = { id: 9 };
    const service = {
      recentCheckOuts: jest.fn(),
      longestCheckOuts: jest.fn(),
      searchCopies: jest.fn(),
      copy: jest.fn(),
      checkOut: jest.fn(),
      checkIn: jest.fn(),
    };
    let app: INestApplication;

    beforeAll(async () => {
      const allow = { canActivate: () => true };
      const module = await Test.createTestingModule({
        controllers: [LibrarianController],
        providers: [
          { provide: LibrarianService, useValue: service },
          { provide: PrismaService, useValue: prisma },
        ],
      })
        .overrideGuard(JwtAuthGuard)
        .useValue(allow)
        .overrideGuard(LibrarianGuard)
        .useValue(allow)
        .compile();

      app = module.createNestApplication();
      app.use((req: any, _res: unknown, next: () => void) => {
        req.user = { user };
        next();
      });
      await app.init();
    });

    afterAll(() => app.close());

    beforeEach(() => {
      for (const method of Object.values(service)) {
        method.mockReset().mockResolvedValue({ id: 5 });
      }
    });

    it.each([
      ['recent', service.recentCheckOuts],
      ['longest', service.longestCheckOuts],
    ])('lists the %s checkouts', async (list, method) => {
      await request(app.getHttpServer())
        .get(`/con/3/checkOuts/${list}`)
        .expect(200, { id: 5 });
      expect(method).toHaveBeenCalledWith(3, ctx);
    });

    it('searches copies', async () => {
      await request(app.getHttpServer())
        .get('/con/3/copies')
        .query({ search: ' 100% Orange & Co ' })
        .expect(200);
      expect(service.searchCopies).toHaveBeenCalledWith(
        3,
        '100% Orange & Co',
        ctx,
      );
    });

    it('rejects a blank search', async () => {
      await request(app.getHttpServer())
        .get('/con/3/copies')
        .query({ search: ' ' })
        .expect(400);
      expect(service.searchCopies).not.toHaveBeenCalled();
    });

    it('finds a copy', async () => {
      await request(app.getHttpServer()).get('/con/3/copy/042').expect(200);
      expect(service.copy).toHaveBeenCalledWith(3, '042', ctx);
    });

    it('checks out, keeping to the limit unless told otherwise', async () => {
      await request(app.getHttpServer())
        .post('/con/3/copy/042/checkOut')
        .send({ badge: ' 101 ' })
        .expect(201);
      expect(service.checkOut).toHaveBeenCalledWith(
        3,
        '042',
        { badge: '101', overrideLimit: false },
        user,
        ctx,
      );
    });

    it('rejects a checkout without a badge', async () => {
      await request(app.getHttpServer())
        .post('/con/3/copy/042/checkOut')
        .send({ badge: ' ', overrideLimit: true })
        .expect(400);
      expect(service.checkOut).not.toHaveBeenCalled();
    });

    it('checks in, passing on why it could not', async () => {
      service.checkIn.mockRejectedValue(
        new NotFoundException('copy not found'),
      );
      const res = await request(app.getHttpServer())
        .post('/con/3/copy/042/checkIn')
        .expect(404);
      expect(res.body.message).toBe('copy not found');
      expect(service.checkIn).toHaveBeenCalledWith(3, '042', ctx);
    });
  });
});
