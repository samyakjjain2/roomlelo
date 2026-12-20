import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { MediaModule } from '../media/media.module';
import { InventoryController } from './inventory.controller';
import { InventoryStore } from './inventory.store';

@Module({
  imports: [AuthModule, MediaModule],
  controllers: [InventoryController],
  providers: [InventoryStore],
  exports: [InventoryStore],
})
export class InventoryModule {}
