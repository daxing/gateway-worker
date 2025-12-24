/**
 * State - 状态基类
 * 所有游戏状态类都应继承此类
 */
import { getFieldsMetadata } from './decorators/index.js';
import { ChangeTracker } from './tracking/ChangeTracker.js';
import { StateEncoder, StateDecoder } from './encoding/index.js';
import { extractChanges, clearAllChanges } from './tracking/deep-tracking.js';
import { TrackedMap } from './collections/TrackedMap.js';
import { TrackedArray } from './collections/TrackedArray.js';
import { TrackedSet } from './collections/TrackedSet.js';
/**
 * State 基类
 *
 * @example
 * ```typescript
 * class GameState extends State {
 *   @MapField(Player) players = new Map();
 *   @Field('string') status = 'waiting';
 *
 *   constructor() {
 *     super();
 *     this.startTracking(); // 开始自动追踪
 *   }
 * }
 * ```
 */
export class State {
    constructor() {
        this._isTracking = false;
        this._encoder = new StateEncoder();
    }
    /**
     * 开始追踪状态变化
     */
    startTracking(options) {
        if (this._isTracking)
            return;
        this._tracker = new ChangeTracker(this, options);
        this._tracker.start();
        this._tracker.hookProperties(this);
        // 将集合类型转换为 Tracked 版本
        this.convertToTrackedCollections();
        this._isTracking = true;
    }
    /**
     * 将普通集合转换为 Tracked 集合
     */
    convertToTrackedCollections() {
        const fields = getFieldsMetadata(this);
        fields.forEach((metadata, key) => {
            const value = this[key];
            if (!value)
                return;
            const basePath = `/${key}`;
            // 转换为 Tracked 版本并开始追踪
            if (metadata.isMap && value instanceof Map && !(value instanceof TrackedMap)) {
                const tracked = new TrackedMap(basePath, Array.from(value.entries()));
                tracked.startTracking();
                tracked.onChange((patches) => {
                    // 收集来自集合的变化
                    patches.forEach(patch => {
                        this._tracker?.recordExternalChange(patch);
                    });
                });
                this[key] = tracked;
            }
            else if (metadata.isArray && Array.isArray(value) && !(value instanceof TrackedArray)) {
                const tracked = new TrackedArray(basePath, ...value);
                tracked.startTracking();
                tracked.onChange((patches) => {
                    patches.forEach(patch => {
                        this._tracker?.recordExternalChange(patch);
                    });
                });
                this[key] = tracked;
            }
            else if (metadata.isSet && value instanceof Set && !(value instanceof TrackedSet)) {
                const tracked = new TrackedSet(basePath, Array.from(value));
                tracked.startTracking();
                tracked.onChange((patches) => {
                    patches.forEach(patch => {
                        this._tracker?.recordExternalChange(patch);
                    });
                });
                this[key] = tracked;
            }
        });
    }
    /**
     * 停止追踪状态变化
     */
    stopTracking() {
        if (!this._isTracking)
            return;
        this._tracker?.stop();
        this._isTracking = false;
    }
    /**
     * 是否正在追踪
     */
    get isTracking() {
        return this._isTracking;
    }
    /**
     * 获取累积的变化（JSON Patch 格式）
     * 包括 Tracked 集合的变化
     */
    getPatches() {
        if (!this._tracker)
            return [];
        const patches = this._tracker.getPatches();
        // 收集 Tracked 集合的变化
        const fields = getFieldsMetadata(this);
        fields.forEach((metadata, key) => {
            const value = this[key];
            if (value instanceof TrackedMap || value instanceof TrackedArray || value instanceof TrackedSet) {
                const collectionChanges = value.getChanges();
                patches.push(...collectionChanges);
            }
        });
        // 递归收集嵌套对象的变化
        const deepChanges = extractChanges(this);
        patches.push(...deepChanges);
        return patches;
    }
    /**
     * 清除累积的变化
     */
    clearChanges() {
        this._tracker?.clearChanges();
        // 清除 Tracked 集合的变化
        const fields = getFieldsMetadata(this);
        fields.forEach((metadata, key) => {
            const value = this[key];
            if (value instanceof TrackedMap || value instanceof TrackedArray || value instanceof TrackedSet) {
                value.clearChanges();
            }
        });
        // 递归清除嵌套对象的变化
        clearAllChanges(this);
    }
    /**
     * 是否有变化
     */
    hasChanges() {
        if (this._tracker?.hasChanges())
            return true;
        // 检查 Tracked 集合是否有变化
        const fields = getFieldsMetadata(this);
        for (const [key, metadata] of fields) {
            const value = this[key];
            if (value instanceof TrackedMap || value instanceof TrackedArray || value instanceof TrackedSet) {
                if (value.getChanges().length > 0)
                    return true;
            }
        }
        return false;
    }
    /**
     * 编码状态为二进制格式
     * @param full 是否编码完整状态（true）或仅编码变化（false）
     */
    encode(full = false, options) {
        if (full) {
            return this._encoder.encodeFull(this, options);
        }
        else {
            const patches = this.getPatches();
            return this._encoder.encodeDelta(patches, options);
        }
    }
    /**
     * 从编码数据解码
     */
    static decode(encoded) {
        const decoder = new StateDecoder();
        const data = encoded instanceof Uint8Array ? encoded : encoded.data;
        const decompressed = encoded instanceof Uint8Array
            ? false
            : encoded.compressed;
        return decoder.decode(data, { decompress: decompressed });
    }
    /**
     * 应用 Patch 到状态
     */
    applyPatches(patches) {
        const decoder = new StateDecoder();
        decoder.applyPatches(this, patches);
    }
    /**
     * 克隆状态（深拷贝）
     */
    clone() {
        const Constructor = this.constructor;
        const cloned = new Constructor();
        const fields = getFieldsMetadata(this);
        fields.forEach((metadata, key) => {
            const value = this[key];
            if (value === undefined || value === null) {
                cloned[key] = value;
                return;
            }
            // 处理不同类型的字段
            if (metadata.isMap && value instanceof Map) {
                cloned[key] = new Map(value);
            }
            else if (metadata.isArray && Array.isArray(value)) {
                cloned[key] = [...value];
            }
            else if (metadata.isSet && value instanceof Set) {
                cloned[key] = new Set(value);
            }
            else if (typeof value === 'object') {
                // 深拷贝对象
                cloned[key] = JSON.parse(JSON.stringify(value));
            }
            else {
                cloned[key] = value;
            }
        });
        return cloned;
    }
    /**
     * 转换为普通对象
     */
    toJSON() {
        const fields = getFieldsMetadata(this);
        const result = {};
        fields.forEach((metadata, key) => {
            const value = this[key];
            if (value === undefined) {
                if (!metadata.optional) {
                    result[key] = null;
                }
                return;
            }
            if (metadata.isMap && value instanceof Map) {
                result[key] = Object.fromEntries(value);
            }
            else if (metadata.isSet && value instanceof Set) {
                result[key] = Array.from(value);
            }
            else {
                result[key] = value;
            }
        });
        return result;
    }
    /**
     * 从普通对象恢复状态
     */
    fromJSON(data) {
        const fields = getFieldsMetadata(this);
        fields.forEach((metadata, key) => {
            if (!(key in data))
                return;
            const value = data[key];
            if (metadata.isMap) {
                this[key] = new Map(Object.entries(value || {}));
            }
            else if (metadata.isSet) {
                this[key] = new Set(value || []);
            }
            else {
                this[key] = value;
            }
        });
    }
    /**
     * 获取状态的字段元数据
     */
    getMetadata() {
        return getFieldsMetadata(this);
    }
}
//# sourceMappingURL=State.js.map