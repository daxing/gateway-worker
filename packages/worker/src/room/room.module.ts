import { Module, Global } from '@nestjs/common';
import { RoomManagerService } from './room-manager.service';
import { MessageHandlerService } from './message-handler.service';
import { RoomRegistryService } from './room-registry.service';
import { AuthModule } from '../auth/auth.module';
import { CircuitBreakerModule } from '../circuit-breaker/circuit-breaker.module';

@Global()
@Module({
  imports: [AuthModule, CircuitBreakerModule],
  providers: [RoomManagerService, MessageHandlerService, RoomRegistryService],
  exports: [RoomManagerService],
})
export class RoomModule {}

export { GameRoom } from './game-room';
export { ClientProxy } from './client-proxy';
export { RoomManagerService } from './room-manager.service';
export { MessageHandlerService } from './message-handler.service';
export { EchoRoom } from './rooms';
