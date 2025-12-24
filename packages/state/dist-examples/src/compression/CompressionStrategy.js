/**
 * 压缩策略管理器
 * 根据数据大小和类型智能选择压缩方案
 */
import { deflate, inflate } from 'pako';
/**
 * 压缩策略
 */
export class CompressionStrategy {
    constructor(options) {
        this.defaultOptions = {
            threshold: 1024, // 1KB 以下不压缩
            minCompressionRatio: 0.8, // 压缩率低于 80% 才使用
            level: 6, // 默认压缩级别
            force: false,
            adaptive: true,
        };
        // 统计数据用于自适应
        this.stats = {
            totalAttempts: 0,
            totalCompressed: 0,
            totalSaved: 0,
            averageRatio: 1.0,
        };
        if (options) {
            this.defaultOptions = { ...this.defaultOptions, ...options };
        }
    }
    /**
     * 压缩数据
     */
    compress(data, options) {
        const opts = { ...this.defaultOptions, ...options };
        const originalSize = data.length;
        // 太小不压缩
        if (!opts.force && originalSize < opts.threshold) {
            return {
                data,
                compressed: false,
                originalSize,
                compressedSize: originalSize,
                compressionRatio: 1.0,
            };
        }
        // 自适应：如果历史压缩效果不好，跳过
        if (opts.adaptive && this.stats.totalAttempts > 10) {
            if (this.stats.averageRatio > 0.95) {
                return {
                    data,
                    compressed: false,
                    originalSize,
                    compressedSize: originalSize,
                    compressionRatio: 1.0,
                };
            }
        }
        try {
            const startTime = Date.now();
            const compressed = deflate(data, { level: opts.level });
            const compressionTime = Date.now() - startTime;
            const compressedSize = compressed.length;
            const ratio = compressedSize / originalSize;
            // 更新统计
            this.stats.totalAttempts++;
            // 压缩效果不好，不使用压缩结果
            if (!opts.force && ratio > opts.minCompressionRatio) {
                return {
                    data,
                    compressed: false,
                    originalSize,
                    compressedSize: originalSize,
                    compressionRatio: 1.0,
                };
            }
            // 压缩成功
            this.stats.totalCompressed++;
            this.stats.totalSaved += (originalSize - compressedSize);
            this.stats.averageRatio = (this.stats.averageRatio * (this.stats.totalAttempts - 1) + ratio) / this.stats.totalAttempts;
            if (compressionTime > 100) {
                console.warn(`[Compression] Slow compression: ${compressionTime}ms for ${originalSize} bytes`);
            }
            return {
                data: compressed,
                compressed: true,
                originalSize,
                compressedSize,
                compressionRatio: ratio,
            };
        }
        catch (error) {
            console.error('[Compression] Error:', error);
            return {
                data,
                compressed: false,
                originalSize,
                compressedSize: originalSize,
                compressionRatio: 1.0,
            };
        }
    }
    /**
     * 解压数据
     */
    decompress(data, compressed) {
        if (!compressed)
            return data;
        try {
            return inflate(data);
        }
        catch (error) {
            console.error('[Compression] Decompress error:', error);
            return data;
        }
    }
    /**
     * 批量压缩（用于多个小对象）
     */
    compressBatch(dataArray) {
        // 合并所有数据
        const totalSize = dataArray.reduce((sum, d) => sum + d.length, 0);
        const merged = new Uint8Array(totalSize);
        let offset = 0;
        for (const data of dataArray) {
            merged.set(data, offset);
            offset += data.length;
        }
        // 压缩合并后的数据
        return this.compress(merged);
    }
    /**
     * 获取压缩统计
     */
    getStats() {
        return {
            ...this.stats,
            compressionRate: this.stats.totalAttempts > 0
                ? this.stats.totalCompressed / this.stats.totalAttempts
                : 0,
            averageSaving: this.stats.totalCompressed > 0
                ? this.stats.totalSaved / this.stats.totalCompressed
                : 0,
        };
    }
    /**
     * 重置统计
     */
    resetStats() {
        this.stats = {
            totalAttempts: 0,
            totalCompressed: 0,
            totalSaved: 0,
            averageRatio: 1.0,
        };
    }
    /**
     * 根据数据类型建议压缩级别
     */
    static suggestLevel(dataType) {
        switch (dataType) {
            case 'text':
                return 9; // 文本压缩效果好，使用最高级别
            case 'binary':
                return 3; // 二进制数据可能已压缩，使用低级别
            case 'mixed':
            default:
                return 6; // 混合数据使用中等级别
        }
    }
    /**
     * 估算压缩后大小（不实际压缩）
     */
    static estimateSize(data) {
        // 简单启发式估算
        const size = data.length;
        // 检查数据熵（重复模式）
        const sample = data.slice(0, Math.min(1024, size));
        const unique = new Set(sample);
        const entropy = unique.size / sample.length;
        // 高熵（随机）数据压缩效果差
        if (entropy > 0.9) {
            return Math.floor(size * 0.95); // 估计只能压缩 5%
        }
        // 低熵数据压缩效果好
        if (entropy < 0.3) {
            return Math.floor(size * 0.4); // 估计能压缩 60%
        }
        // 中等熵
        return Math.floor(size * 0.7); // 估计能压缩 30%
    }
}
/**
 * 全局压缩策略实例
 */
export const globalCompressionStrategy = new CompressionStrategy();
//# sourceMappingURL=CompressionStrategy.js.map