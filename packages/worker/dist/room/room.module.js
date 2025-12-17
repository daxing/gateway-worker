"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EchoRoom = exports.MessageHandlerService = exports.RoomManagerService = exports.ClientProxy = exports.GameRoom = exports.RoomModule = void 0;
const common_1 = require("@nestjs/common");
const room_manager_service_1 = require("./room-manager.service");
const message_handler_service_1 = require("./message-handler.service");
const room_registry_service_1 = require("./room-registry.service");
const auth_module_1 = require("../auth/auth.module");
let RoomModule = class RoomModule {
};
exports.RoomModule = RoomModule;
exports.RoomModule = RoomModule = __decorate([
    (0, common_1.Global)(),
    (0, common_1.Module)({
        imports: [auth_module_1.AuthModule],
        providers: [room_manager_service_1.RoomManagerService, message_handler_service_1.MessageHandlerService, room_registry_service_1.RoomRegistryService],
        exports: [room_manager_service_1.RoomManagerService],
    })
], RoomModule);
var game_room_1 = require("./game-room");
Object.defineProperty(exports, "GameRoom", { enumerable: true, get: function () { return game_room_1.GameRoom; } });
var client_proxy_1 = require("./client-proxy");
Object.defineProperty(exports, "ClientProxy", { enumerable: true, get: function () { return client_proxy_1.ClientProxy; } });
var room_manager_service_2 = require("./room-manager.service");
Object.defineProperty(exports, "RoomManagerService", { enumerable: true, get: function () { return room_manager_service_2.RoomManagerService; } });
var message_handler_service_2 = require("./message-handler.service");
Object.defineProperty(exports, "MessageHandlerService", { enumerable: true, get: function () { return message_handler_service_2.MessageHandlerService; } });
var rooms_1 = require("./rooms");
Object.defineProperty(exports, "EchoRoom", { enumerable: true, get: function () { return rooms_1.EchoRoom; } });
//# sourceMappingURL=room.module.js.map