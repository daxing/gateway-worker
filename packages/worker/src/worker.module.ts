import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module';
import { RedisModule } from './redis/redis.module';
import { RoomModule } from './room/room.module';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    RoomModule, // RoomModule 已包含 AuthModule 和 MessageHandlerService
  ],
})
export class WorkerModule {}
