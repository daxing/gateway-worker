/**
 * TrackedArray - 自动追踪变化的 Array 集合
 * 类似 Colyseus 的 ArraySchema
 */
import { ChangeOp } from '../types.js';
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
export class TrackedArray extends Array {
    constructor(basePath = '', ...items) {
        super(...items);
        this.changeCallbacks = new Set();
        this.pendingChanges = new Map();
        this.tracking = false;
        this.basePath = basePath;
        Object.setPrototypeOf(this, TrackedArray.prototype);
    }
    /**
     * 开始追踪变化
     */
    startTracking() {
        this.tracking = true;
    }
    /**
     * 停止追踪变化
     */
    stopTracking() {
        this.tracking = false;
    }
    /**
     * 注册变化回调
     */
    onChange(callback) {
        this.changeCallbacks.add(callback);
        return () => {
            this.changeCallbacks.delete(callback);
        };
    }
    /**
     * 记录整个数组的替换
     */
    recordArrayChange() {
        if (!this.tracking)
            return;
        const patch = {
            op: ChangeOp.REPLACE,
            path: this.basePath || '/',
            value: [...this],
        };
        this.pendingChanges.set(this.basePath || '/', patch);
    }
    /**
     * 记录单个元素的变化
     */
    recordElementChange(index, op, value, oldValue) {
        if (!this.tracking)
            return;
        const path = this.basePath ? `${this.basePath}/${index}` : `/${index}`;
        const patch = {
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
                }
                catch (e) {
                    console.error('[TrackedArray] Error in change callback:', e);
                }
            });
        }
    }
    /**
     * 触发变化回调
     */
    emitChanges() {
        if (this.pendingChanges.size === 0)
            return;
        const patches = Array.from(this.pendingChanges.values());
        this.changeCallbacks.forEach(callback => {
            try {
                callback(patches);
            }
            catch (e) {
                console.error('[TrackedArray] Error in change callback:', e);
            }
        });
        this.pendingChanges.clear();
    }
    /**
     * 获取待处理的变化
     */
    getChanges() {
        return Array.from(this.pendingChanges.values());
    }
    /**
     * 清除待处理的变化
     */
    clearChanges() {
        this.pendingChanges.clear();
    }
    // ============ Array 方法重写 ============
    push(...items) {
        const result = super.push(...items);
        this.recordArrayChange();
        return result;
    }
    pop() {
        const result = super.pop();
        this.recordArrayChange();
        return result;
    }
    shift() {
        const result = super.shift();
        this.recordArrayChange();
        return result;
    }
    unshift(...items) {
        const result = super.unshift(...items);
        this.recordArrayChange();
        return result;
    }
    splice(start, deleteCount, ...items) {
        const result = super.splice(start, deleteCount, ...items);
        this.recordArrayChange();
        return result;
    }
    sort(compareFn) {
        super.sort(compareFn);
        this.recordArrayChange();
        return this;
    }
    reverse() {
        super.reverse();
        this.recordArrayChange();
        return this;
    }
    fill(value, start, end) {
        super.fill(value, start, end);
        this.recordArrayChange();
        return this;
    }
    copyWithin(target, start, end) {
        super.copyWithin(target, start, end);
        this.recordArrayChange();
        return this;
    }
    /**
     * 批量更新（不触发中间变化）
     */
    batch(fn) {
        const wasTracking = this.tracking;
        this.tracking = false;
        try {
            fn();
        }
        finally {
            this.tracking = wasTracking;
            if (wasTracking) {
                this.emitChanges();
            }
        }
    }
    /**
     * 克隆
     */
    clone() {
        const cloned = new TrackedArray(this.basePath, ...this);
        cloned.tracking = this.tracking;
        return cloned;
    }
    /**
     * 转换为普通数组
     */
    toArray() {
        return [...this];
    }
    /**
     * 从普通数组创建
     */
    static fromArray(arr, basePath = '') {
        return new TrackedArray(basePath, ...arr);
    }
}
//# sourceMappingURL=TrackedArray.js.map