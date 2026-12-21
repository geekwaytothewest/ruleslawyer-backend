import { ApiPropertyOptional } from '@nestjs/swagger';
import { CopyEntity } from './copy.entity';
import { CheckOutEntity } from './check-out.entity';
import { GameEntity } from './game.entity';
import { CollectionWithRelationsEntity } from './collection-with-relations.entity';

// A Copy with its commonly-included relations. Different routes populate
// different subsets (copy() includes game+collection; copyWithCheckouts()
// includes checkOuts+collection; searchCopies() includes all three, plus
// collection->organization/conventions), so the relations are optional and
// use the deepest variant available. Checkouts never carry their attendee on
// these routes.
export class CopyWithRelationsEntity extends CopyEntity {
  @ApiPropertyOptional({
    type: () => CheckOutEntity,
    isArray: true,
  })
  checkOuts?: CheckOutEntity[];

  @ApiPropertyOptional({ type: () => GameEntity })
  game?: GameEntity;

  @ApiPropertyOptional({ type: () => CollectionWithRelationsEntity })
  collection?: CollectionWithRelationsEntity;
}
