import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { RedisModule } from './redis/redis.module';
import { ConnectionModule } from './connection/connection.module';
import { WsGatewayModule } from './ws/ws.module';
import { AdminModule } from './admin/admin.module';
import { RateLimitModule } from './ratelimit/rate-limit.module';
import { MetricsModule } from './metrics/metrics.module';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    ConnectionModule,
    WsGatewayModule,
    AdminModule,
    RateLimitModule,
    MetricsModule,
  ],
})
export class GatewayModule {}
