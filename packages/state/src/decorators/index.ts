/**
 * State Schema Decorators - TypeScript Experimental Decorators
 * 
 * 使用 TS 实验性装饰器（experimentalDecorators）以保证 Node.js 运行时兼容性
 */

import 'reflect-metadata';
import { FieldType, FieldMetadata } from '../types.js';

/**
 * 获取或创建类的字段元数据
 */
function getOrCreateFieldsMetadata(target: any): Map<string, FieldMetadata> {
  if (!target) return new Map();
  
  const metadataKey = '__roomkit_fields__';
  
  if (!target[metadataKey]) {
    target[metadataKey] = new Map<string, FieldMetadata>();
  }
  return target[metadataKey];
}

/**
 * @Field - 定义一个可序列化的字段
 * 
 * @example
 * ```typescript
 * class Player {
 *   @Field('string') name: string = '';
 *   @Field('number') health: number = 100;
 *   @Field('boolean') isAlive: boolean = true;
 * }
 * ```
 */
export function Field(type: FieldType, optional: boolean = false) {
  return function (target: any, propertyKey: string): void {
    const fields = getOrCreateFieldsMetadata(target);
    
    fields.set(propertyKey, {
      key: propertyKey,
      type,
      isArray: false,
      isMap: false,
      isSet: false,
      optional,
    });
  };
}

/**
 * @MapField - 定义一个 Map 集合字段
 * 
 * @example
 * ```typescript
 * class GameState {
 *   @MapField(Player) players = new Map<string, Player>();
 * }
 * ```
 */
export function MapField(valueType: Function) {
  return function (target: any, propertyKey: string): void {
    const fields = getOrCreateFieldsMetadata(target);
    
    fields.set(propertyKey, {
      key: propertyKey,
      type: valueType,
      isArray: false,
      isMap: true,
      isSet: false,
    });
  };
}

/**
 * @ArrayField - 定义一个 Array 集合字段
 * 
 * @example
 * ```typescript
 * class GameState {
 *   @ArrayField('number') scores: number[] = [];
 *   @ArrayField(Item) inventory: Item[] = [];
 * }
 * ```
 */
export function ArrayField(type: FieldType) {
  return function (target: any, propertyKey: string): void {
    const fields = getOrCreateFieldsMetadata(target);
    
    fields.set(propertyKey, {
      key: propertyKey,
      type,
      isArray: true,
      isMap: false,
      isSet: false,
    });
  };
}

/**
 * @SetField - 定义一个 Set 集合字段
 * 
 * @example
 * ```typescript
 * class GameState {
 *   @SetField('string') activePlayers = new Set<string>();
 * }
 * ```
 */
export function SetField(type: FieldType) {
  return function (target: any, propertyKey: string): void {
    const fields = getOrCreateFieldsMetadata(target);
    
    fields.set(propertyKey, {
      key: propertyKey,
      type,
      isArray: false,
      isMap: false,
      isSet: true,
    });
  };
}

/**
 * 获取类的所有字段元数据
 */
export function getFieldsMetadata(target: any): Map<string, FieldMetadata> {
  if (!target) return new Map();
  
  const metadataKey = '__roomkit_fields__';
  
  // 尝试从实例获取
  if (target[metadataKey]) {
    return target[metadataKey];
  }
  
  // 尝试从原型获取
  if (target.constructor && target.constructor.prototype[metadataKey]) {
    return target.constructor.prototype[metadataKey];
  }
  
  return new Map();
}

/**
 * 检查对象是否有 State 装饰器定义
 */
export function hasStateMetadata(target: any): boolean {
  const fields = getFieldsMetadata(target);
  return fields.size > 0;
}
