import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { RedisModule } from './redis/redis.module';
import { ConnectionModule } from './connection/connection.module';
import { WsGatewayModule } from './ws/ws.module';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    ConnectionModule,
    WsGatewayModule,
  ],
})
export class GatewayModule {}
