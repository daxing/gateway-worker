import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { RedisModule } from './redis/redis.module';
import { RoomModule } from './room/room.module';
import { AdminModule } from './admin/admin.module';
import { CircuitBreakerModule } from './circuit-breaker/circuit-breaker.module';
import { MigrationModule } from './migration/migration.module';
import { MetricsModule } from './metrics/metrics.module';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    MetricsModule, // 全局指标模块
    RoomModule, // RoomModule 已包含 AuthModule 和 MessageHandlerService
    AdminModule,
    CircuitBreakerModule,
    MigrationModule,
  ],
})
export class WorkerModule {}
