/**
 * State - 状态基类
 * 所有游戏状态类都应继承此类
 */
import { getFieldsMetadata } from './decorators/index.js';
import { ChangeTracker } from './tracking/ChangeTracker.js';
import { StateEncoder, StateDecoder } from './encoding/index.js';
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
        this._isTracking = true;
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
     */
    getPatches() {
        if (!this._tracker)
            return [];
        return this._tracker.getPatches();
    }
    /**
     * 清除累积的变化
     */
    clearChanges() {
        this._tracker?.clearChanges();
    }
    /**
     * 是否有变化
     */
    hasChanges() {
        return this._tracker?.hasChanges() || false;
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
