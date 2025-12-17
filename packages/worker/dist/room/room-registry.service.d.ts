import { OnModuleInit } from '@nestjs/common';
import { RoomManagerService } from './room-manager.service';
/**
 * 房间注册服务
 * 在模块初始化时注册所有房间类型
 */
export declare class RoomRegistryService implements OnModuleInit {
    private readonly roomManager;
    private readonly logger;
    constructor(roomManager: RoomManagerService);
    onModuleInit(): void;
    private registerRoomTypes;
}
//# sourceMappingURL=room-registry.service.d.ts.map