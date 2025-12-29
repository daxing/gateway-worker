import { Module, DynamicModule } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { RedisModule } from './redis/redis.module';
import { RoomModule } from './room/room.module';
import { AdminModule } from './admin/admin.module';
import { CircuitBreakerModule } from './circuit-breaker/circuit-breaker.module';
import { MigrationModule } from './migration/migration.module';
import { MetricsModule } from './metrics/metrics.module';
import { GracefulShutdownService } from './lifecycle/graceful-shutdown.service';
import { AuthHandler } from './config/worker.config';

@Module({})
export class WorkerModule {
  /**
   * 创建 WorkerModule，支持自定义认证处理器
   * @param authHandler 可选的自定义认证处理器
   */
  static forRoot(authHandler?: AuthHandler): DynamicModule {
    return {
      module: WorkerModule,
      imports: [
        ConfigModule,
        RedisModule,
        MetricsModule, // 全局指标模块
        RoomModule.forRoot(authHandler), // RoomModule 已包含 AuthModule 和 MessageHandlerService
        AdminModule,
        CircuitBreakerModule,
        MigrationModule,
      ],
      providers: [GracefulShutdownService],
      exports: [GracefulShutdownService],
    };
  }
}
