import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtAuthGuard } from '../../guards/auth/auth.guard';
import { ConventionAdminGuard } from '../../guards/convention/convention-admin.guard';
import { OrganizationAdminGuard } from '../../guards/organization/organization-admin.guard';
import { DrawModule } from '../../modules/draw/draw.module';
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
});
