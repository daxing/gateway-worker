/**
 * 深度追踪工具
 * 为嵌套对象创建追踪代理
 */

import { TrackedMap } from '../collections/TrackedMap.js';
import { TrackedArray } from '../collections/TrackedArray.js';
import { TrackedSet } from '../collections/TrackedSet.js';
import { getFieldsMetadata } from '../decorators/index.js';
import type { Patch } from '../types.js';

/**
 * 深度包装对象，使其可追踪
 */
export function makeTrackable<T extends object>(
  obj: T,
  basePath: string = '',
  onChanges?: (patches: Patch[]) => void
): T {
  // 如果已经是 Tracked 集合，直接返回
  if (obj instanceof TrackedMap || obj instanceof TrackedArray || obj instanceof TrackedSet) {
    if (onChanges) {
      (obj as any).onChange(onChanges);
    }
    return obj;
  }
  
  // Map 类型
  if (obj instanceof Map) {
    const tracked = new TrackedMap(basePath, Array.from(obj.entries()));
    tracked.startTracking();
    if (onChanges) {
      tracked.onChange(onChanges);
    }
    return tracked as any;
  }
  
  // Array 类型
  if (Array.isArray(obj)) {
    const tracked = new TrackedArray(basePath, ...obj);
    tracked.startTracking();
    if (onChanges) {
      tracked.onChange(onChanges);
    }
    return tracked as any;
  }
  
  // Set 类型
  if (obj instanceof Set) {
    const tracked = new TrackedSet(basePath, Array.from(obj));
    tracked.startTracking();
    if (onChanges) {
      tracked.onChange(onChanges);
    }
    return tracked as any;
  }
  
  // 普通对象 - 递归包装字段
  const fields = getFieldsMetadata(obj);
  if (fields.size > 0) {
    fields.forEach((metadata, key) => {
      const value = (obj as any)[key];
      if (value && typeof value === 'object') {
        const fieldPath = basePath ? `${basePath}/${key}` : `/${key}`;
        (obj as any)[key] = makeTrackable(value, fieldPath, onChanges);
      }
    });
  }
  
  return obj;
}

/**
 * 检查对象是否可追踪
 */
export function isTrackable(obj: any): boolean {
  return obj instanceof TrackedMap ||
         obj instanceof TrackedArray ||
         obj instanceof TrackedSet ||
         obj instanceof Map ||
         obj instanceof Set ||
         Array.isArray(obj) ||
         (typeof obj === 'object' && obj !== null);
}

/**
 * 从对象中提取所有待处理的变化
 */
export function extractChanges(obj: any, visited: WeakSet<any> = new WeakSet()): Patch[] {
  const patches: Patch[] = [];
  
  if (!obj || typeof obj !== 'object') return patches;
  
  // 防止循环引用
  if (visited.has(obj)) return patches;
  visited.add(obj);
  
  // Tracked 集合类型
  if (obj instanceof TrackedMap || obj instanceof TrackedArray || obj instanceof TrackedSet) {
    const changes = (obj as any).getChanges();
    if (changes && changes.length > 0) {
      patches.push(...changes);
    }
    // 不再递归进入 Tracked 集合内部，因为它们自己管理变化
    return patches;
  }
  
  // 递归提取嵌套对象的变化
  if (obj instanceof Map) {
    for (const value of obj.values()) {
      if (value && typeof value === 'object') {
        patches.push(...extractChanges(value, visited));
      }
    }
  } else if (Array.isArray(obj)) {
    for (const item of obj) {
      if (item && typeof item === 'object') {
        patches.push(...extractChanges(item, visited));
      }
    }
  } else if (obj instanceof Set) {
    for (const value of obj) {
      if (value && typeof value === 'object') {
        patches.push(...extractChanges(value, visited));
      }
    }
  } else {
    // 普通对象
    for (const key in obj) {
      const value = obj[key];
      if (value && typeof value === 'object') {
        patches.push(...extractChanges(value, visited));
      }
    }
  }
  
  return patches;
}

/**
 * 清除对象及其嵌套对象的所有变化
 */
export function clearAllChanges(obj: any, visited: WeakSet<any> = new WeakSet()): void {
  if (!obj || typeof obj !== 'object') return;
  
  // 防止循环引用
  if (visited.has(obj)) return;
  visited.add(obj);
  
  // Tracked 集合类型
  if (obj instanceof TrackedMap || obj instanceof TrackedArray || obj instanceof TrackedSet) {
    (obj as any).clearChanges();
    // 不再递归进入 Tracked 集合内部
    return;
  }
  
  // 递归清除嵌套对象的变化
  if (obj instanceof Map) {
    for (const value of obj.values()) {
      if (value && typeof value === 'object') {
        clearAllChanges(value, visited);
      }
    }
  } else if (Array.isArray(obj)) {
    for (const item of obj) {
      if (item && typeof item === 'object') {
        clearAllChanges(item, visited);
      }
    }
  } else if (obj instanceof Set) {
    for (const value of obj) {
      if (value && typeof value === 'object') {
        clearAllChanges(value, visited);
      }
    }
  } else {
    // 普通对象
    for (const key in obj) {
      const value = obj[key];
      if (value && typeof value === 'object') {
        clearAllChanges(value, visited);
      }
    }
  }
}
