import { OnModuleInit } from '@nestjs/common';
import { RedisService } from '../redis/redis.service';
import { ConfigService } from '../config/config.service';
import { RoomManagerService } from './room-manager.service';
import { AuthService } from '../auth/auth.service';
export declare class MessageHandlerService implements OnModuleInit {
    private readonly redis;
    private readonly config;
    private readonly roomManager;
    private readonly authService;
    private readonly logger;
    private readonly workerId;
    constructor(redis: RedisService, config: ConfigService, roomManager: RoomManagerService, authService: AuthService);
    onModuleInit(): Promise<void>;
    private handleMessage;
    private handleAuthRequest;
    private handleClientMessage;
    private handleCreateRoom;
    private handleJoinRoom;
    private handleLeaveRoom;
    private handleRoomMessage;
    private handleClientDisconnect;
    private sendToGateway;
}
//# sourceMappingURL=message-handler.service.d.ts.map