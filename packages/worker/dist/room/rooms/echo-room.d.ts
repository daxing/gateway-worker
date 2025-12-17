import { GameRoom } from '../game-room';
import { ClientProxy } from '../client-proxy';
/**
 * EchoRoom - 示例游戏房间
 * 简单地将收到的消息广播给房间内所有玩家
 */
export declare class EchoRoom extends GameRoom {
    private messageHistory;
    private maxHistorySize;
    onCreate(options: Record<string, unknown>): Promise<void>;
    onAuth(client: ClientProxy, options: Record<string, unknown>): Promise<boolean>;
    onJoin(client: ClientProxy, options: Record<string, unknown>): Promise<void>;
    onLeave(client: ClientProxy, reason: string): Promise<void>;
    onMessage(client: ClientProxy, msgId: number, payload: unknown): Promise<void>;
    onDispose(): Promise<void>;
    private handleChat;
}
//# sourceMappingURL=echo-room.d.ts.map