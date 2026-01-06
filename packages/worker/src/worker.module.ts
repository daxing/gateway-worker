import { Module, DynamicModule } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { WorkerConfigOptions } from './config/config.service';
import { RedisModule } from './redis/redis.module';
import { RoomModule } from './room/room.module';
import { AdminModule } from './admin/admin.module';
import { CircuitBreakerModule } from './circuit-breaker/circuit-breaker.module';
import { MigrationModule } from './migration/migration.module';
import { MetricsModule } from './metrics/metrics.module';
import { GracefulShutdownService } from './lifecycle/graceful-shutdown.service';
import { AuthHandler } from './config/worker.config';

export interface WorkerModuleConfig {
  authHandler?: AuthHandler;
  config?: Partial<WorkerConfigOptions>;
}

@Module({})
export class WorkerModule {
  /**
   * 创建 WorkerModule，支持自定义认证处理器和配置
   * @param options Worker 模块配置选项
   */
  static forRoot(options?: WorkerModuleConfig | AuthHandler): DynamicModule {
    // 兼容旧的 API (authHandler)
    const { authHandler, config } = typeof options === 'function' 
      ? { authHandler: options, config: undefined }
      : (options || {});

    return {
      module: WorkerModule,
      imports: [
        ConfigModule.forRoot(config),
        RedisModule,
        MetricsModule,
        RoomModule.forRoot(authHandler),
        AdminModule,
        CircuitBreakerModule,
        MigrationModule,
      ],
      providers: [GracefulShutdownService],
      exports: [GracefulShutdownService],
    };
  }
}
