"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WsGatewayModule = void 0;
const common_1 = require("@nestjs/common");
const ws_gateway_1 = require("./ws.gateway");
const message_router_service_1 = require("./message-router.service");
const response_handler_service_1 = require("./response-handler.service");
let WsGatewayModule = class WsGatewayModule {
};
exports.WsGatewayModule = WsGatewayModule;
exports.WsGatewayModule = WsGatewayModule = __decorate([
    (0, common_1.Module)({
        providers: [ws_gateway_1.WsGateway, message_router_service_1.MessageRouterService, response_handler_service_1.ResponseHandlerService],
    })
], WsGatewayModule);
//# sourceMappingURL=ws.module.js.map