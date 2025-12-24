/**
 * State Encoding and Decoding
 * 使用 MessagePack 进行高性能二进制编码
 */
import { encode as msgpackEncode, decode as msgpackDecode } from '@msgpack/msgpack';
import { CompressionStrategy } from '../compression/CompressionStrategy.js';
import { getFieldsMetadata } from '../decorators/index.js';
/**
 * StateEncoder - 状态编码器
 */
export class StateEncoder {
    constructor(compressionStrategy) {
        this.compressionStrategy = compressionStrategy || new CompressionStrategy();
    }
    /**
     * 编码完整状态
     */
    encodeFull(state, options = {}) {
        const fields = getFieldsMetadata(state);
        const data = this.serializeObject(state, fields);
        // 使用 MessagePack 编码
        const encoded = msgpackEncode(data);
        const originalSize = encoded.length;
        // 使用智能压缩策略
        const result = this.compressionStrategy.compress(encoded instanceof Uint8Array ? encoded : new Uint8Array(encoded), options.compressionOptions);
        return {
            data: result.data,
            compressed: result.compressed,
            originalSize: result.originalSize,
            compressedSize: result.compressedSize,
            compressionRatio: result.compressionRatio,
        };
    }
    /**
     * 编码增量变化
     */
    encodeDelta(patches, options = {}) {
        // 使用 MessagePack 编码 patches
        const encoded = msgpackEncode(patches);
        const originalSize = encoded.length;
        // 使用智能压缩策略
        const result = this.compressionStrategy.compress(encoded instanceof Uint8Array ? encoded : new Uint8Array(encoded), options.compressionOptions);
        return {
            data: result.data,
            compressed: result.compressed,
            originalSize: result.originalSize,
            compressedSize: result.compressedSize,
            compressionRatio: result.compressionRatio,
        };
    }
    /**
     * 获取压缩统计
     */
    getCompressionStats() {
        return this.compressionStrategy.getStats();
    }
    /**
     * 重置压缩统计
     */
    resetCompressionStats() {
        this.compressionStrategy.resetStats();
    }
    /**
     * 序列化对象
     */
    serializeObject(obj, fields) {
        const result = {};
        fields.forEach((metadata, key) => {
            const value = obj[key];
            if (value === undefined) {
                if (!metadata.optional) {
                    result[key] = null;
                }
                return;
            }
            if (metadata.isMap && value instanceof Map) {
                result[key] = {
                    __type: 'Map',
                    entries: Array.from(value.entries()).map(([k, v]) => [
                        k,
                        this.serializeValue(v, metadata.type),
                    ]),
                };
            }
            else if (metadata.isArray && Array.isArray(value)) {
                result[key] = value.map(v => this.serializeValue(v, metadata.type));
            }
            else if (metadata.isSet && value instanceof Set) {
                result[key] = {
                    __type: 'Set',
                    values: Array.from(value).map(v => this.serializeValue(v, metadata.type)),
                };
            }
            else {
                result[key] = this.serializeValue(value, metadata.type);
            }
        });
        return result;
    }
    /**
     * 序列化值
     */
    serializeValue(value, type) {
        if (value === null || value === undefined) {
            return value;
        }
        // 如果是类实例，递归序列化
        if (typeof type === 'function' && typeof value === 'object') {
            const fields = getFieldsMetadata(value);
            if (fields.size > 0) {
                return this.serializeObject(value, fields);
            }
        }
        return value;
    }
}
/**
 * StateDecoder - 状态解码器
 */
export class StateDecoder {
    constructor(compressionStrategy) {
        this.compressionStrategy = compressionStrategy || new CompressionStrategy();
    }
    /**
     * 解码二进制数据
     */
    decode(data, options = {}) {
        // 使用压缩策略解压
        const decoded = this.compressionStrategy.decompress(data, options.decompress || false);
        // MessagePack 解码
        const obj = msgpackDecode(decoded);
        // 恢复特殊类型
        return this.deserializeObject(obj);
    }
    /**
     * 应用 Patches 到对象
     */
    applyPatches(target, patches) {
        patches.forEach(patch => {
            this.applyPatch(target, patch);
        });
    }
    /**
     * 应用单个 Patch
     */
    applyPatch(target, patch) {
        const parts = patch.path.split('/').filter(p => p);
        if (parts.length === 0)
            return;
        // 导航到父对象
        let current = target;
        for (let i = 0; i < parts.length - 1; i++) {
            const part = parts[i];
            if (!(part in current)) {
                current[part] = {};
            }
            current = current[part];
        }
        const lastPart = parts[parts.length - 1];
        // 应用操作
        switch (patch.op) {
            case 'add':
            case 'replace':
                if (current instanceof Map) {
                    current.set(lastPart, patch.value);
                }
                else if (current instanceof Set) {
                    current.add(patch.value);
                }
                else if (Array.isArray(current)) {
                    const index = parseInt(lastPart);
                    if (!isNaN(index)) {
                        current[index] = patch.value;
                    }
                }
                else {
                    current[lastPart] = patch.value;
                }
                break;
            case 'remove':
                if (current instanceof Map) {
                    current.delete(lastPart);
                }
                else if (current instanceof Set) {
                    current.delete(patch.value);
                }
                else if (Array.isArray(current)) {
                    const index = parseInt(lastPart);
                    if (!isNaN(index)) {
                        current.splice(index, 1);
                    }
                }
                else {
                    delete current[lastPart];
                }
                break;
        }
    }
    /**
     * 反序列化对象
     */
    deserializeObject(obj) {
        if (typeof obj !== 'object' || obj === null) {
            return obj;
        }
        // 特殊类型标记
        if (obj.__type === 'Map') {
            return new Map(obj.entries.map(([k, v]) => [k, this.deserializeObject(v)]));
        }
        if (obj.__type === 'Set') {
            return new Set(obj.values.map((v) => this.deserializeObject(v)));
        }
        // 数组
        if (Array.isArray(obj)) {
            return obj.map(v => this.deserializeObject(v));
        }
        // 普通对象
        const result = {};
        for (const key in obj) {
            result[key] = this.deserializeObject(obj[key]);
        }
        return result;
    }
}
//# sourceMappingURL=index.js.map