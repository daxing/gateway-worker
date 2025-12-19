import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { RoomManagerService } from './room-manager.service';
import { RedisService } from '../redis/redis.service';
import { EchoRoom } from './rooms';

/**
 * 房间注册服务
 * 在模块初始化时注册所有房间类型
 */
@Injectable()
export class RoomRegistryService implements OnModuleInit {
  private readonly logger = new Logger(RoomRegistryService.name);

  constructor(
    private readonly roomManager: RoomManagerService,
    private readonly redisService: RedisService,
  ) {}

  async onModuleInit(): Promise<void> {
    // 1. 注册所有房间类型
    this.registerRoomTypes();

    // 2. 获取已注册的类型并注册 Worker
    const gameTypes = this.roomManager.getRegisteredGameTypes();
    await this.redisService.registerWorker(gameTypes);
  }

  private registerRoomTypes(): void {
    // 注册内置房间类型
    this.roomManager.registerRoomType('echo', EchoRoom);
    
    // 在这里可以添加更多房间类型
    // this.roomManager.registerRoomType('poker', PokerRoom);
    // this.roomManager.registerRoomType('chess', ChessRoom);
    
    const gameTypes = this.roomManager.getRegisteredGameTypes();
    this.logger.log(`Room types registered: ${gameTypes.join(', ')}`);
  }
}
