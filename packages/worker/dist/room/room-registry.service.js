"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var RoomRegistryService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.RoomRegistryService = void 0;
const common_1 = require("@nestjs/common");
const room_manager_service_1 = require("./room-manager.service");
const rooms_1 = require("./rooms");
/**
 * 房间注册服务
 * 在模块初始化时注册所有房间类型
 */
let RoomRegistryService = RoomRegistryService_1 = class RoomRegistryService {
    roomManager;
    logger = new common_1.Logger(RoomRegistryService_1.name);
    constructor(roomManager) {
        this.roomManager = roomManager;
    }
    onModuleInit() {
        this.registerRoomTypes();
    }
    registerRoomTypes() {
        // 注册内置房间类型
        this.roomManager.registerRoomType('echo', rooms_1.EchoRoom);
        this.logger.log('Room types registered: echo');
        // 在这里可以添加更多房间类型
        // this.roomManager.registerRoomType('poker', PokerRoom);
        // this.roomManager.registerRoomType('chess', ChessRoom);
    }
};
exports.RoomRegistryService = RoomRegistryService;
exports.RoomRegistryService = RoomRegistryService = RoomRegistryService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [room_manager_service_1.RoomManagerService])
], RoomRegistryService);
//# sourceMappingURL=room-registry.service.js.map