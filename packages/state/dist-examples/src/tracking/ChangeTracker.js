/**
 * Change Tracking System
 * 使用 Proxy 自动追踪状态变化
 */
import { ChangeOp } from '../types.js';
import { getFieldsMetadata } from '../decorators/index.js';
/**
 * ChangeTracker - 变化追踪器
 * 使用 Proxy 自动捕获状态变化
 */
export class ChangeTracker {
    constructor(target, options = {}) {
        this.changes = new Map();
        this.proxies = new WeakMap();
        this.originalValues = new Map();
        this.isStarted = false;
        this.target = target;
        this.options = {
            patchRate: options.patchRate || 50,
            deep: options.deep !== false,
            maxQueueSize: options.maxQueueSize || 1000,
        };
    }
    /**
     * 开始追踪
     */
    start() {
        if (this.isStarted)
            return this.target;
        this.isStarted = true;
        return this.target;
    }
    /**
     * 钩住对象属性，拦截 setter
     */
    hookProperties(obj) {
        const fields = getFieldsMetadata(obj);
        fields.forEach((metadata, key) => {
            const propPath = `/${key}`;
            // 保存原始值
            const originalValue = obj[key];
            // 包装集合类型
            if (metadata.isMap && originalValue instanceof Map) {
                obj[key] = this.wrapMap(originalValue, propPath, fields);
            }
            else if (metadata.isArray && Array.isArray(originalValue)) {
                obj[key] = this.wrapArray(originalValue, propPath);
            }
            else if (metadata.isSet && originalValue instanceof Set) {
                obj[key] = this.wrapSet(originalValue, propPath);
            }
            // 使用 Object.defineProperty 拦截普通字段
            if (!metadata.isMap && !metadata.isArray && !metadata.isSet) {
                let internalValue = originalValue;
                Object.defineProperty(obj, key, {
                    get() {
                        return internalValue;
                    },
                    set: (newValue) => {
                        if (internalValue !== newValue) {
                            this.recordChange(propPath, ChangeOp.REPLACE, newValue, internalValue);
                        }
                        internalValue = newValue;
                    },
                    enumerable: true,
                    configurable: true,
                });
            }
        });
    }
    /**
     * 停止追踪
     */
    stop() {
        this.isStarted = false;
        this.changes.clear();
        this.proxies = new WeakMap();
        this.originalValues.clear();
    }
    /**
     * 包装对象为 Proxy
     */
    wrapWithProxy(obj, path) {
        // 如果已经是 Proxy，直接返回
        if (this.proxies.has(obj)) {
            return this.proxies.get(obj);
        }
        // 原始值不需要包装
        if (typeof obj !== 'object' || obj === null) {
            return obj;
        }
        // 获取字段元数据
        const fields = getFieldsMetadata(obj);
        // Map 特殊处理
        if (obj instanceof Map) {
            return this.wrapMap(obj, path, fields);
        }
        // Array 特殊处理
        if (Array.isArray(obj)) {
            return this.wrapArray(obj, path);
        }
        // Set 特殊处理
        if (obj instanceof Set) {
            return this.wrapSet(obj, path);
        }
        // 普通对象
        return this.wrapObject(obj, path, fields);
    }
    /**
     * 包装普通对象
     */
    wrapObject(obj, path, fields) {
        const tracker = this;
        const proxy = new Proxy(obj, {
            set(target, prop, value) {
                if (typeof prop === 'symbol') {
                    target[prop] = value;
                    return true;
                }
                const propPath = path ? `${path}/${prop}` : `/${prop}`;
                const oldValue = target[prop];
                // 记录变化
                if (oldValue !== value) {
                    tracker.recordChange(propPath, ChangeOp.REPLACE, value, oldValue);
                }
                // 如果是对象且需要深度追踪，包装为 Proxy
                if (tracker.options.deep && typeof value === 'object' && value !== null) {
                    target[prop] = tracker.wrapWithProxy(value, propPath);
                }
                else {
                    target[prop] = value;
                }
                return true;
            },
            deleteProperty(target, prop) {
                if (typeof prop === 'symbol') {
                    delete target[prop];
                    return true;
                }
                const propPath = path ? `${path}/${prop}` : `/${prop}`;
                const oldValue = target[prop];
                tracker.recordChange(propPath, ChangeOp.REMOVE, undefined, oldValue);
                delete target[prop];
                return true;
            },
        });
        this.proxies.set(obj, proxy);
        // 深度包装已有属性
        if (this.options.deep) {
            fields.forEach((metadata, key) => {
                const value = obj[key];
                if (typeof value === 'object' && value !== null) {
                    const propPath = path ? `${path}/${key}` : `/${key}`;
                    obj[key] = this.wrapWithProxy(value, propPath);
                }
            });
        }
        return proxy;
    }
    /**
     * 包装 Map
     */
    wrapMap(map, path, fields) {
        const tracker = this;
        const originalSet = map.set.bind(map);
        const originalDelete = map.delete.bind(map);
        const originalClear = map.clear.bind(map);
        map.set = function (key, value) {
            const keyPath = `${path}/${key}`;
            const oldValue = map.get(key);
            const hasKey = map.has(key);
            // 包装值
            const wrappedValue = tracker.options.deep && typeof value === 'object' && value !== null
                ? tracker.wrapWithProxy(value, keyPath)
                : value;
            const result = originalSet(key, wrappedValue);
            // 记录变化
            if (hasKey) {
                tracker.recordChange(keyPath, ChangeOp.REPLACE, wrappedValue, oldValue);
            }
            else {
                tracker.recordChange(keyPath, ChangeOp.ADD, wrappedValue);
            }
            return result;
        };
        map.delete = function (key) {
            const keyPath = `${path}/${key}`;
            const oldValue = map.get(key);
            const result = originalDelete(key);
            if (result) {
                tracker.recordChange(keyPath, ChangeOp.REMOVE, undefined, oldValue);
            }
            return result;
        };
        map.clear = function () {
            map.forEach((value, key) => {
                const keyPath = `${path}/${key}`;
                tracker.recordChange(keyPath, ChangeOp.REMOVE, undefined, value);
            });
            originalClear();
        };
        this.proxies.set(map, map);
        return map;
    }
    /**
     * 包装 Array
     */
    wrapArray(arr, path) {
        const tracker = this;
        // 包装数组的修改方法
        const methodsToWrap = ['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse'];
        methodsToWrap.forEach(method => {
            const original = arr[method].bind(arr);
            arr[method] = function (...args) {
                const oldLength = arr.length;
                const result = original(...args);
                // 记录数组变化
                tracker.recordChange(path, ChangeOp.REPLACE, [...arr], undefined);
                return result;
            };
        });
        // 使用 Proxy 捕获索引赋值
        const proxy = new Proxy(arr, {
            set(target, prop, value) {
                if (typeof prop === 'string' && !isNaN(Number(prop))) {
                    const index = Number(prop);
                    const oldValue = target[index];
                    target[prop] = value;
                    tracker.recordChange(`${path}/${index}`, ChangeOp.REPLACE, value, oldValue);
                }
                else {
                    target[prop] = value;
                }
                return true;
            },
        });
        this.proxies.set(arr, proxy);
        return proxy;
    }
    /**
     * 包装 Set
     */
    wrapSet(set, path) {
        const tracker = this;
        const originalAdd = set.add.bind(set);
        const originalDelete = set.delete.bind(set);
        const originalClear = set.clear.bind(set);
        set.add = function (value) {
            const result = originalAdd(value);
            tracker.recordChange(`${path}/${value}`, ChangeOp.ADD, value);
            return result;
        };
        set.delete = function (value) {
            const result = originalDelete(value);
            if (result) {
                tracker.recordChange(`${path}/${value}`, ChangeOp.REMOVE, undefined, value);
            }
            return result;
        };
        set.clear = function () {
            set.forEach(value => {
                tracker.recordChange(`${path}/${value}`, ChangeOp.REMOVE, undefined, value);
            });
            originalClear();
        };
        this.proxies.set(set, set);
        return set;
    }
    /**
     * 记录外部变化（来自 TrackedCollections）
     */
    recordExternalChange(patch) {
        if (!this.isStarted)
            return;
        this.changes.set(patch.path, {
            path: patch.path,
            op: patch.op,
            value: patch.value,
            oldValue: patch.oldValue,
            timestamp: Date.now(),
        });
    }
    /**
     * 记录变化
     */
    recordChange(path, op, value, oldValue) {
        if (!this.isStarted)
            return;
        // 检查队列大小
        if (this.changes.size >= this.options.maxQueueSize) {
            console.warn('[ChangeTracker] Max queue size reached, dropping oldest changes');
            const firstKey = this.changes.keys().next().value;
            if (firstKey !== undefined) {
                this.changes.delete(firstKey);
            }
        }
        this.changes.set(path, {
            path,
            op,
            value,
            oldValue,
            timestamp: Date.now(),
        });
    }
    /**
     * 获取变化列表（JSON Patch 格式）
     */
    getPatches() {
        const patches = [];
        this.changes.forEach(change => {
            patches.push({
                op: change.op,
                path: change.path,
                value: change.value,
                oldValue: change.oldValue,
            });
        });
        return patches;
    }
    /**
     * 清除变化记录
     */
    clearChanges() {
        this.changes.clear();
    }
    /**
     * 是否有变化
     */
    hasChanges() {
        return this.changes.size > 0;
    }
    /**
     * 获取变化数量
     */
    getChangeCount() {
        return this.changes.size;
    }
}
//# sourceMappingURL=ChangeTracker.js.map