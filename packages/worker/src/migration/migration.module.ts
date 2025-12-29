import { Module, forwardRef, OnModuleInit } from '@nestjs/common';
import { MigrationService } from './migration.service';
import { RoomMigrationService } from './room-migration.service';
import { ConfigModule } from '../config/config.module';
import { RedisModule } from '../redis/redis.module';
import { RoomModule } from '../room/room.module';
import type { RoomManagerService } from '../room/room-manager.service';

@Module({
  imports: [
    ConfigModule,
    RedisModule,
    forwardRef(() => RoomModule),
  ],
  providers: [MigrationService, RoomMigrationService],
  exports: [MigrationService, RoomMigrationService],
})
export class MigrationModule implements OnModuleInit {
  constructor(
    private readonly roomMigrationService: RoomMigrationService,
    private readonly roomManagerService: RoomManagerService,
  ) {}

  onModuleInit() {
    // 建立双向引用
    this.roomMigrationService.setRoomManager(this.roomManagerService);
    this.roomManagerService.setMigrationService(this.roomMigrationService);
  }
}
