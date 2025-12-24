/**
 * 批量更新队列
 * 累积多个小更新，批量发送以减少网络开销
 */
/**
 * 批量更新队列
 */
export class BatchQueue {
    constructor(options) {
        this.queue = [];
        this.flushTimer = null;
        // 统计
        this.stats = {
            totalEnqueued: 0,
            totalFlushed: 0,
            totalBatches: 0,
            averageBatchSize: 0,
        };
        this.options = {
            maxBatchSize: 10 * 1024, // 10KB
            maxWaitTime: 100, // 100ms
            maxPatchCount: 50, // 最多 50 个 patch
            enablePriority: true,
            ...options,
        };
    }
    /**
     * 注册刷新回调
     */
    onFlush(callback) {
        this.onFlushCallback = callback;
    }
    /**
     * 添加更新到队列
     */
    enqueue(patches, priority = 0) {
        if (patches.length === 0)
            return;
        const size = this.estimateSize(patches);
        const update = {
            patches,
            timestamp: Date.now(),
            priority,
            size,
        };
        this.queue.push(update);
        this.stats.totalEnqueued += patches.length;
        // 检查是否需要立即刷新
        if (this.shouldFlush()) {
            this.flush();
        }
        else {
            this.scheduleFlush();
        }
    }
    /**
     * 估算 patches 大小
     */
    estimateSize(patches) {
        let size = 0;
        for (const patch of patches) {
            // 估算每个 patch 的大小
            size += 50; // 基础开销
            size += patch.path.length;
            if (patch.value) {
                size += JSON.stringify(patch.value).length;
            }
        }
        return size;
    }
    /**
     * 是否应该立即刷新
     */
    shouldFlush() {
        if (this.queue.length === 0)
            return false;
        // 计算总大小和 patch 数量
        let totalSize = 0;
        let totalPatches = 0;
        for (const update of this.queue) {
            totalSize += update.size;
            totalPatches += update.patches.length;
        }
        // 检查各种条件
        if (totalSize >= this.options.maxBatchSize)
            return true;
        if (totalPatches >= this.options.maxPatchCount)
            return true;
        // 检查是否有高优先级更新
        if (this.options.enablePriority) {
            const hasHighPriority = this.queue.some(u => u.priority > 5);
            if (hasHighPriority)
                return true;
        }
        // 检查最老的更新是否超时
        const oldestTimestamp = Math.min(...this.queue.map(u => u.timestamp));
        if (Date.now() - oldestTimestamp >= this.options.maxWaitTime) {
            return true;
        }
        return false;
    }
    /**
     * 安排定时刷新
     */
    scheduleFlush() {
        if (this.flushTimer)
            return;
        this.flushTimer = setTimeout(() => {
            this.flush();
        }, this.options.maxWaitTime);
    }
    /**
     * 刷新队列
     */
    flush() {
        if (this.flushTimer) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }
        if (this.queue.length === 0)
            return;
        // 排序（按优先级和时间）
        if (this.options.enablePriority) {
            this.queue.sort((a, b) => {
                if (a.priority !== b.priority) {
                    return b.priority - a.priority; // 高优先级在前
                }
                return a.timestamp - b.timestamp; // 早的在前
            });
        }
        // 获取所有更新
        const updates = [...this.queue];
        const totalPatches = updates.reduce((sum, u) => sum + u.patches.length, 0);
        // 清空队列
        this.queue = [];
        // 更新统计
        this.stats.totalFlushed += totalPatches;
        this.stats.totalBatches++;
        this.stats.averageBatchSize = this.stats.totalFlushed / this.stats.totalBatches;
        // 调用回调
        if (this.onFlushCallback) {
            try {
                this.onFlushCallback(updates);
            }
            catch (error) {
                console.error('[BatchQueue] Flush callback error:', error);
            }
        }
    }
    /**
     * 强制刷新（同步）
     */
    forceFlush() {
        this.flush();
    }
    /**
     * 清空队列
     */
    clear() {
        this.queue = [];
        if (this.flushTimer) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }
    }
    /**
     * 获取队列大小
     */
    size() {
        return this.queue.length;
    }
    /**
     * 获取统计信息
     */
    getStats() {
        return {
            ...this.stats,
            queueSize: this.queue.length,
            queuedPatches: this.queue.reduce((sum, u) => sum + u.patches.length, 0),
        };
    }
    /**
     * 重置统计
     */
    resetStats() {
        this.stats = {
            totalEnqueued: 0,
            totalFlushed: 0,
            totalBatches: 0,
            averageBatchSize: 0,
        };
    }
    /**
     * 合并 patches（去重和优化）
     */
    static optimizePatches(patches) {
        const pathMap = new Map();
        // 只保留每个路径的最后一次修改
        for (const patch of patches) {
            const existing = pathMap.get(patch.path);
            // 优化规则：
            // 1. add 后面的 replace 可以合并为 add
            // 2. replace 后面的 remove 保留 remove
            // 3. 连续的 replace 只保留最后一个
            if (existing) {
                if (existing.op === 'add' && patch.op === 'replace') {
                    // add + replace = add with new value
                    pathMap.set(patch.path, {
                        ...existing,
                        value: patch.value,
                    });
                }
                else if (patch.op === 'remove') {
                    // 任何操作 + remove = remove
                    pathMap.set(patch.path, patch);
                }
                else {
                    // 其他情况保留最新的
                    pathMap.set(patch.path, patch);
                }
            }
            else {
                pathMap.set(patch.path, patch);
            }
        }
        return Array.from(pathMap.values());
    }
}
//# sourceMappingURL=BatchQueue.js.map