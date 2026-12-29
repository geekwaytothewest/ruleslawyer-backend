import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

// A P-256 public key and a 16-byte secret, in base64url.
const P256DH = /^[\w-]{87}=?$/;
const AUTH = /^[\w-]{22}(==)?$/;

export class PushEndpointDto {
  @ApiProperty({ description: "The subscription's push service URL." })
  @IsString()
  @MaxLength(2048)
  endpoint: string;
}

export class PushKeysDto {
  @ApiProperty()
  @Matches(P256DH)
  p256dh: string;

  @ApiProperty()
  @Matches(AUTH)
  auth: string;
}

/** A browser's PushSubscription, as its toJSON() gives it. */
export class PushSubscriptionDto extends PushEndpointDto {
  @ApiProperty({ type: PushKeysDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}
