import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { RoomManagerService } from './room-manager.service';
import { EchoRoom } from './rooms';

/**
 * 房间注册服务
 * 在模块初始化时注册所有房间类型
 */
@Injectable()
export class RoomRegistryService implements OnModuleInit {
  private readonly logger = new Logger(RoomRegistryService.name);

  constructor(private readonly roomManager: RoomManagerService) {}

  onModuleInit(): void {
    this.registerRoomTypes();
  }

  private registerRoomTypes(): void {
    // 注册内置房间类型
    this.roomManager.registerRoomType('echo', EchoRoom);
    
    this.logger.log('Room types registered: echo');
    
    // 在这里可以添加更多房间类型
    // this.roomManager.registerRoomType('poker', PokerRoom);
    // this.roomManager.registerRoomType('chess', ChessRoom);
  }
}
