/**
 * TrackedArray - 自动追踪变化的 Array 集合
 * 类似 Colyseus 的 ArraySchema
 */

import { ChangeOp } from '../types.js';
import type { Patch } from '../types.js';

export interface ChangeCallback {
  (patches: Patch[]): void;
}

/**
 * TrackedArray - 自动追踪所有修改操作的 Array
 * 
 * @example
 * ```typescript
 * const items = new TrackedArray<Item>();
 * 
 * items.onChange((patches) => {
 *   console.log('Changes:', patches);
 * });
 * 
 * items.push(new Item()); // 触发 onChange
 * ```
 */
export class TrackedArray<T = any> extends Array<T> {
  private basePath: string;
  private changeCallbacks: Set<ChangeCallback> = new Set();
  private pendingChanges: Map<string, Patch> = new Map();
  private tracking = false;
  
  constructor(basePath: string = '', ...items: T[]) {
    super(...items);
    this.basePath = basePath;
    Object.setPrototypeOf(this, TrackedArray.prototype);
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
   * 记录整个数组的替换
   */
  private recordArrayChange(): void {
    if (!this.tracking) return;
    
    const patch: Patch = {
      op: ChangeOp.REPLACE,
      path: this.basePath || '/',
      value: [...this],
    };
    
    this.pendingChanges.set(this.basePath || '/', patch);
  }
  
  /**
   * 记录单个元素的变化
   */
  private recordElementChange(index: number, op: ChangeOp, value?: T, oldValue?: T): void {
    if (!this.tracking) return;
    
    const path = this.basePath ? `${this.basePath}/${index}` : `/${index}`;
    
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
          console.error('[TrackedArray] Error in change callback:', e);
        }
      });
    }  }
  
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
        console.error('[TrackedArray] Error in change callback:', e);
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
  
  // ============ Array 方法重写 ============
  
  push(...items: T[]): number {
    const result = super.push(...items);
    this.recordArrayChange();
    return result;
  }
  
  pop(): T | undefined {
    const result = super.pop();
    this.recordArrayChange();
    return result;
  }
  
  shift(): T | undefined {
    const result = super.shift();
    this.recordArrayChange();
    return result;
  }
  
  unshift(...items: T[]): number {
    const result = super.unshift(...items);
    this.recordArrayChange();
    return result;
  }
  
  splice(start: number, deleteCount?: number, ...items: T[]): T[] {
    const result = super.splice(start, deleteCount as number, ...items);
    this.recordArrayChange();
    return result;
  }
  
  sort(compareFn?: (a: T, b: T) => number): this {
    super.sort(compareFn);
    this.recordArrayChange();
    return this;
  }
  
  reverse(): this {
    super.reverse();
    this.recordArrayChange();
    return this;
  }
  
  fill(value: T, start?: number, end?: number): this {
    super.fill(value, start, end);
    this.recordArrayChange();
    return this;
  }
  
  copyWithin(target: number, start: number, end?: number): this {
    super.copyWithin(target, start, end);
    this.recordArrayChange();
    return this;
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
  clone(): TrackedArray<T> {
    const cloned = new TrackedArray<T>(this.basePath, ...this);
    cloned.tracking = this.tracking;
    return cloned;
  }
  
  /**
   * 转换为普通数组
   */
  toArray(): T[] {
    return [...this];
  }
  
  /**
   * 从普通数组创建
   */
  static fromArray<T>(arr: T[], basePath: string = ''): TrackedArray<T> {
    return new TrackedArray<T>(basePath, ...arr);
  }
}
