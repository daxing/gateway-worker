import { Module, forwardRef } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { ConfigModule } from '../config/config.module';
import { RedisModule } from '../redis/redis.module';
import { RoomModule } from '../room/room.module';
import { CircuitBreakerModule } from '../circuit-breaker/circuit-breaker.module';
import { MigrationModule } from '../migration/migration.module';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    RoomModule,
    CircuitBreakerModule,
    forwardRef(() => MigrationModule),
  ],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
