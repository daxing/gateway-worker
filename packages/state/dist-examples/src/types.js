/**
 * State Synchronization Types
 */
import 'reflect-metadata';
/**
 * 变化操作类型
 */
export var ChangeOp;
(function (ChangeOp) {
    ChangeOp["ADD"] = "add";
    ChangeOp["REPLACE"] = "replace";
    ChangeOp["REMOVE"] = "remove";
})(ChangeOp || (ChangeOp = {}));
/**
 * Metadata keys
 */
export const METADATA_KEYS = {
    FIELDS: Symbol('state:fields'),
    CLASS_NAME: Symbol('state:className'),
};
//# sourceMappingURL=types.js.map