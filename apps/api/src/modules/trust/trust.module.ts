import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { BookingModule } from '../booking/booking.module';
import { InventoryModule } from '../inventory/inventory.module';
import { TrustController } from './trust.controller';
import { TrustService } from './trust.service';

@Module({
  imports: [AuthModule, InventoryModule, BookingModule],
  controllers: [TrustController],
  providers: [TrustService],
})
export class TrustModule {}
