import { Module, DynamicModule } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { GatewayConfigOptions } from './config/config.service';
import { RedisModule } from './redis/redis.module';
import { ConnectionModule } from './connection/connection.module';
import { SessionModule } from './session/session.module';
import { WsGatewayModule } from './ws/ws.module';
import { AdminModule } from './admin/admin.module';
import { RateLimitModule } from './ratelimit/rate-limit.module';
import { MetricsModule } from './metrics/metrics.module';
import { GracefulShutdownService } from './lifecycle/graceful-shutdown.service';
import { LoadBalancerService } from './loadbalancer/load-balancer.service';
import { MigrationPlannerService } from './loadbalancer/migration-planner.service';
import { ClusterAdminService } from './admin/cluster-admin.service';
import { ClusterAdminController } from './admin/cluster-admin.controller';

export interface GatewayModuleOptions {
  wsPort?: number;
  config?: Partial<GatewayConfigOptions>;
}

@Module({})
export class GatewayModule {
  static forRoot(options: GatewayModuleOptions = {}): DynamicModule {
    return {
      module: GatewayModule,
      imports: [
        ConfigModule.forRoot(options.config),
        RedisModule,
        ConnectionModule,
        SessionModule,
        WsGatewayModule.forRoot({ port: options.wsPort }),
        AdminModule,
        RateLimitModule,
        MetricsModule,
      ],
      controllers: [ClusterAdminController],
      providers: [
        GracefulShutdownService,
        LoadBalancerService,
        MigrationPlannerService,
        ClusterAdminService,
      ],
      exports: [
        GracefulShutdownService,
        LoadBalancerService,
        MigrationPlannerService,
        ClusterAdminService,
      ],
    };
  }
}
