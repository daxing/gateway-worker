import { Module, Global, DynamicModule } from '@nestjs/common';
import { RoomManagerService } from './room-manager.service';
import { MessageHandlerService } from './message-handler.service';
import { RoomRegistryService } from './room-registry.service';
import { RoomPersistenceService } from './room-persistence.service';
import { AuthModule } from '../auth/auth.module';
import { CircuitBreakerModule } from '../circuit-breaker/circuit-breaker.module';
import { AuthHandler } from '../config/worker.config';

@Global()
@Module({})
export class RoomModule {
  /**
   * 创建 RoomModule，支持自定义认证处理器
   * @param authHandler 可选的自定义认证处理器
   */
  static forRoot(authHandler?: AuthHandler): DynamicModule {
    return {
      module: RoomModule,
      imports: [
        AuthModule.forRoot(authHandler),
        CircuitBreakerModule,
      ],
      providers: [
        RoomManagerService,
        MessageHandlerService,
        RoomRegistryService,
        RoomPersistenceService,
      ],
      exports: [RoomManagerService, RoomPersistenceService],
    };
  }
}

export { GameRoom } from './game-room';
export { ClientProxy } from './client-proxy';
export { RoomManagerService } from './room-manager.service';
export { MessageHandlerService } from './message-handler.service';
export { EchoRoom } from './rooms';
