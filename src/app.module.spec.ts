import { ModulesContainer } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';
import { QrModule } from './modules/qr/qr.module';
import { JwtAuthGuard } from './guards/auth/auth.guard';
import { UserThrottlerGuard } from './guards/auth/user-throttler.guard';
import { PrismaService } from './services/prisma/prisma.service';

describe('AuthzModule', () => {
  it('should compile the module', async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    expect(module).toBeDefined();
  });

  it('wires the rate limiter into JwtAuthGuard', async () => {
    // The throttler is @Optional() in JwtAuthGuard so isolated unit tests
    // compile without it; this guards against it silently going missing in the
    // real app (which would disable rate limiting without any error).
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const guard = module.select(QrModule).get(JwtAuthGuard, { strict: false });
    expect(guard.throttler).toBeInstanceOf(UserThrottlerGuard);
  });

  it('has one database connection pool', async () => {
    // Each module listing PrismaService in its own providers would add a pool,
    // and enough of them use up the database's connections.
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    const modules = [...module.get(ModulesContainer).values()];
    const providers = modules
      .filter((m) => m.providers.has(PrismaService))
      .map((m) => m.name);
    expect(providers).toEqual(['PrismaModule']);
  });
});
