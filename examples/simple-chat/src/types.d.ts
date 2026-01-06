/**
 * 类型声明文件 - 修复 Room 基类属性的类型推断问题（原 GameRoom）
 */

import '@roomkit/worker';

declare module '@roomkit/worker' {
  export interface Room<T = any> {
    readonly roomId: string;
    readonly gameType: string;
    readonly maxPlayers: number;
    status: string;
    state: T | null;
    players: Map<string, any>;
    
    broadcast(event: string, data?: any): Promise<void>;
    setState(state: T): void;
    setSimulationInterval(callback: (deltaTime: number) => void, delay: number): void;
  }
}
