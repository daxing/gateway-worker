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
    this.logger.log(`About to register worker with gameTypes: ${gameTypes.join(', ')}`);
    try {
      await this.redisService.registerWorker(gameTypes);
      this.logger.log('Worker registration completed');
    } catch (error) {
      this.logger.error('Failed to register worker:', error);
      throw error;
    }
  }

  private registerRoomTypes(): void {
    // 注册内置房间类型
    this.roomManager.registerRoomType('echo', EchoRoom);
    
    // 用户可以在这里注册自己的房间类型
    // this.roomManager.registerRoomType('poker', PokerRoom);
    
    const gameTypes = this.roomManager.getRegisteredGameTypes();
    this.logger.log(`Room types registered: ${gameTypes.join(', ')}`);
  }
}
