import { Module, forwardRef } from '@nestjs/common';
import { MigrationService } from './migration.service';
import { RoomMigrationService } from './room-migration.service';
import { WorkerRpcService } from './worker-rpc.service';
import { ConfigModule } from '../config/config.module';
import { RedisModule } from '../redis/redis.module';
import { RoomModule } from '../room/room.module';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    forwardRef(() => RoomModule),
  ],
  providers: [MigrationService, RoomMigrationService, WorkerRpcService],
  exports: [MigrationService, RoomMigrationService, WorkerRpcService],
})
export class MigrationModule {}
