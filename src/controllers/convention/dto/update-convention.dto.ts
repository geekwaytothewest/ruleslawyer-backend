import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateConventionDto } from './create-convention.dto';

// Every field optional so a caller can patch a subset of the convention.
// `organization` is excluded: a convention can't be moved to another org
// through this endpoint (it's guarded by convention-level admin only).
export class UpdateConventionDto extends PartialType(
  OmitType(CreateConventionDto, ['organization'] as const),
) {}
