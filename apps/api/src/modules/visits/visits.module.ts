import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InventoryModule } from '../inventory/inventory.module';
import { CaptainsController, VisitsController } from './visits.controller';
import { VisitsService } from './visits.service';

@Module({
  imports: [AuthModule, InventoryModule],
  controllers: [VisitsController, CaptainsController],
  providers: [VisitsService],
  exports: [VisitsService],
})
export class VisitsModule {}
