import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { InventoryModule } from '../inventory/inventory.module';
import {
  AlertsController,
  LocalitiesController,
  SavedController,
} from './engagement.controller';
import { EngagementService } from './engagement.service';

@Module({
  imports: [AuthModule, InventoryModule],
  controllers: [SavedController, AlertsController, LocalitiesController],
  providers: [EngagementService],
})
export class EngagementModule {}
