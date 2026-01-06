/**
 * TrackedSet - 自动追踪变化的 Set 集合
 * 类似 Colyseus 的 SetSchema
 */

import { ChangeOp } from '../types.js';
import type { Patch } from '../types.js';

export interface ChangeCallback {
  (patches: Patch[]): void;
}

/**
 * TrackedSet - 自动追踪所有修改操作的 Set
 * 
 * @example
 * ```typescript
 * const tags = new TrackedSet<string>();
 * 
 * tags.onChange((patches) => {
 *   console.log('Changes:', patches);
 * });
 * 
 * tags.add('tag1'); // 触发 onChange
 * ```
 */
export class TrackedSet<T = any> extends Set<T> {
  private basePath: string;
  private changeCallbacks: Set<ChangeCallback> = new Set();
  private pendingChanges: Map<string, Patch> = new Map();
  private tracking = false;
  
  constructor(basePath: string = '', values?: readonly T[] | null) {
    super(values);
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
  private recordChange(value: T, op: ChangeOp, _unused?: T, oldValue?: T): void {
    if (!this.tracking) return;
    
    // Set 使用值本身作为路径的一部分
    const path = this.basePath ? `${this.basePath}/${String(value)}` : `/${String(value)}`;
    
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
          console.error('[TrackedSet] Error in change callback:', e);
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
        console.error('[TrackedSet] Error in change callback:', e);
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
  
  // ============ Set 方法重写 ============
  
  add(value: T): this {
    const hadValue = super.has(value);
    
    super.add(value);
    
    if (!hadValue) {
      this.recordChange(value, ChangeOp.ADD);
    }
    
    return this;
  }
  
  delete(value: T): boolean {
    if (!super.has(value)) return false;
    
    const result = super.delete(value);
    
    if (result) {
      this.recordChange(value, ChangeOp.REMOVE, undefined, value);
    }
    
    return result;
  }
  
  clear(): void {
    // 记录所有删除操作
    for (const value of this) {
      this.recordChange(value, ChangeOp.REMOVE, undefined, value);
    }
    
    super.clear();
  }
  
  /**
   * 批量更新（不触发中间变化）
   */
  batch(fn: () => void): void {
    const wasTracking = this.tracking;
    this.tracking = false;
    
    try {
      fn();
    } finally {
      this.tracking = wasTracking;
      if (wasTracking) {
        this.emitChanges();
      }
    }
  }
  
  /**
   * 克隆
   */
  clone(): TrackedSet<T> {
    const cloned = new TrackedSet<T>(this.basePath, Array.from(this));
    cloned.tracking = this.tracking;
    return cloned;
  }
  
  /**
   * 转换为数组
   */
  toArray(): T[] {
    return Array.from(this);
  }
  
  /**
   * 转换为普通对象（用于序列化）
   */
  toJSON(): T[] {
    return Array.from(this);
  }
  
  /**
   * 从数组创建
   */
  static fromArray<T>(arr: T[], basePath: string = ''): TrackedSet<T> {
    return new TrackedSet<T>(basePath, arr);
  }
}
