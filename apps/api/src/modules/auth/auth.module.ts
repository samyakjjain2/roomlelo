import { Module } from '@nestjs/common';
import { AuthController, ConsentsController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthStore } from './auth.store';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

@Module({
  controllers: [AuthController, ConsentsController],
  providers: [AuthStore, AuthService, JwtAuthGuard, RolesGuard],
  exports: [AuthStore, AuthService, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
