import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { RouterModule } from '@nestjs/core';
import { UserModule } from './modules/user/user.module';
import { OrganizationModule } from './modules/organization/organization.module';
import { AuthzModule } from './modules/authz/authz.module';
import { ConventionModule } from './modules/convention/convention.module';
import { HttpModule } from 'nestjs-http-promise';
import { UserOrganizationPermissionsModule } from './modules/user-organization-permissions/user-organization-permissions.module';
import { UserConventionPermissionsModule } from './modules/user-convention-permissions/user-convention-permissions.module';
import { UserService } from './services/user/user.service';
import { PrismaService } from './services/prisma/prisma.service';
import { GameModule } from './modules/game/game.module';
import { CopyModule } from './modules/copy/copy.module';
import { CollectionModule } from './modules/collection/collection.module';
import { AttendeeModule } from './modules/attendee/attendee.module';
import { LegacyModule } from './modules/legacy/legacy.module';
import { ClsModule } from 'nestjs-cls';
import { FastifyRequest } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import { PermissionsModule } from './modules/permissions/permissions.module';
import { ConventionTypeModule } from './modules/convention-type/convention-type.module';
import { DrawModule } from './modules/draw/draw.module';
import { PushModule } from './modules/push/push.module';
import { QrModule } from './modules/qr/qr.module';
import { LibrarianModule } from './modules/librarian/librarian.module';
import { PlayAndWinModule } from './modules/play-and-win/play-and-win.module';
import { RateLimitModule } from './modules/rate-limit/rate-limit.module';

const routes = [
  {
    path: '/api/user',
    module: UserModule,
  },
  {
    path: '/api/org',
    module: OrganizationModule,
  },
  {
    path: '/api/con',
    module: ConventionModule,
  },
  {
    path: '/api/userOrgPerm',
    module: UserOrganizationPermissionsModule,
  },
  {
    path: '/api/userConPerm',
    module: UserConventionPermissionsModule,
  },
  {
    path: '/api/conventionType',
    module: ConventionTypeModule,
  },
  {
    path: '/api/game',
    module: GameModule,
  },
  {
    path: '/api/copy',
    module: CopyModule,
  },
  {
    path: '/api/legacy',
    module: LegacyModule,
  },
  {
    path: 'api/collection',
    module: CollectionModule,
  },
  {
    path: '/api/permissions',
    module: PermissionsModule,
  },
  {
    path: '/api/attendee',
    module: AttendeeModule,
  },
  {
    path: '/api/qr',
    module: QrModule,
  },
  {
    path: '/api/draw',
    module: DrawModule,
  },
  {
    path: '/api/push',
    module: PushModule,
  },
  {
    path: '/api/librarian',
    module: LibrarianModule,
  },
  {
    path: '/api/playAndWin',
    module: PlayAndWinModule,
  },
];

@Module({
  imports: [
    RouterModule.register(routes),
    RateLimitModule,
    AuthzModule,
    HttpModule,
    UserOrganizationPermissionsModule,
    ConventionModule,
    UserModule,
    OrganizationModule,
    UserConventionPermissionsModule,
    GameModule,
    CopyModule,
    CollectionModule,
    AttendeeModule,
    LegacyModule,
    PermissionsModule,
    ConventionTypeModule,
    QrModule,
    DrawModule,
    PushModule,
    LibrarianModule,
    PlayAndWinModule,
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: FastifyRequest) =>
          (req.headers['X-Request-Id'] as string) ?? uuidv4(),
      },
    }),
  ],
  controllers: [AppController],
  providers: [AppService, UserService, PrismaService],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {}
}
