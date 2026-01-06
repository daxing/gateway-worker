/**
 * TrackedMap - 自动追踪变化的 Map 集合
 * 类似 Colyseus 的 MapSchema
 */

import { ChangeOp } from '../types.js';
import type { Patch } from '../types.js';

export interface ChangeCallback {
  (patches: Patch[]): void;
}

/**
 * TrackedMap - 自动追踪所有修改操作的 Map
 * 
 * @example
 * ```typescript
 * const players = new TrackedMap<string, Player>();
 * 
 * players.onChange((patches) => {
 *   console.log('Changes:', patches);
 * });
 * 
 * players.set('p1', new Player()); // 触发 onChange
 * ```
 */
export class TrackedMap<K = any, V = any> extends Map<K, V> {
  private basePath: string;
  private changeCallbacks: Set<ChangeCallback> = new Set();
  private pendingChanges: Map<string, Patch> = new Map();
  private tracking = false;
  
  constructor(basePath: string = '', entries?: readonly (readonly [K, V])[] | null) {
    super(entries);
    this.basePath = basePath;
  }
  
  /**
   * 开始追踪变化
   */
  startTracking(): void {
    this.tracking = true;
  }
  
  /**
   * 停止追踪变化
   */
  stopTracking(): void {
    this.tracking = false;
  }
  
  /**
   * 注册变化回调
   */
  onChange(callback: ChangeCallback): () => void {
    this.changeCallbacks.add(callback);
    return () => {
      this.changeCallbacks.delete(callback);
    };
  }
  
  /**
   * 记录变化
   */
  private recordChange(key: K, op: ChangeOp, value?: V, oldValue?: V): void {
    if (!this.tracking) return;
    
    const path = this.basePath ? `${this.basePath}/${String(key)}` : `/${String(key)}`;
    
    const patch: Patch = {
      op,
      path,
      value,
      oldValue,
    };
    
    this.pendingChanges.set(path, patch);
    
    // 如果有 onChange 回调，立即通知
    if (this.changeCallbacks.size > 0) {
      const patches = [patch];
      this.changeCallbacks.forEach(callback => {
        try {
          callback(patches);
        } catch (e) {
          console.error('[TrackedMap] Error in change callback:', e);
        }
      });
    }
  }
  
  /**
   * 触发变化回调
   */
  private emitChanges(): void {
    if (this.pendingChanges.size === 0) return;
    
    const patches = Array.from(this.pendingChanges.values());
    this.changeCallbacks.forEach(callback => {
      try {
        callback(patches);
      } catch (e) {
        console.error('[TrackedMap] Error in change callback:', e);
      }
    });
    
    this.pendingChanges.clear();
  }
  
  /**
   * 获取待处理的变化
   */
  getChanges(): Patch[] {
    return Array.from(this.pendingChanges.values());
  }
  
  /**
   * 清除待处理的变化
   */
  clearChanges(): void {
    this.pendingChanges.clear();
  }
  
  // ============ Map 方法重写 ============
  
  set(key: K, value: V): this {
    const hadKey = super.has(key);
    const oldValue = super.get(key);
    
    super.set(key, value);
    
    if (hadKey) {
      this.recordChange(key, ChangeOp.REPLACE, value, oldValue);
    } else {
      this.recordChange(key, ChangeOp.ADD, value);
    }
    
    return this;
  }
  
  delete(key: K): boolean {
    if (!super.has(key)) return false;
    
    const oldValue = super.get(key);
    const result = super.delete(key);
    
    if (result) {
      this.recordChange(key, ChangeOp.REMOVE, undefined, oldValue);
    }
    
    return result;
  }
  
  clear(): void {
    // 记录所有删除操作
    for (const [key, value] of this) {
      this.recordChange(key, ChangeOp.REMOVE, undefined, value);
    }
    
    super.clear();
  }
  
  /**
   * 批量更新（不触发中间变化）
   */
  batch(fn: () => void): void {
    const wasTracking = this.tracking;
    this.tracking = false;
    const initialChanges = this.pendingChanges.size;
    
    try {
      fn();
    } finally {
      this.tracking = wasTracking;
      // 如果有新变化，立即发出
      if (wasTracking && this.pendingChanges.size > initialChanges) {
        this.emitChanges();
      }
    }
  }
  
  /**
   * 克隆
   */
  clone(): TrackedMap<K, V> {
    const cloned = new TrackedMap<K, V>(this.basePath, Array.from(this.entries()));
    cloned.tracking = this.tracking;
    return cloned;
  }
  
  /**
   * 转换为普通对象
   */
  toJSON(): Record<string, V> {
    const obj: Record<string, V> = {};
    for (const [key, value] of this) {
      obj[String(key)] = value;
    }
    return obj;
  }
  
  /**
   * 从普通对象创建
   */
  static fromJSON<K, V>(obj: Record<string, V>, basePath: string = ''): TrackedMap<K, V> {
    const map = new TrackedMap<K, V>(basePath);
    for (const [key, value] of Object.entries(obj)) {
      map.set(key as K, value);
    }
    return map;
  }
}
