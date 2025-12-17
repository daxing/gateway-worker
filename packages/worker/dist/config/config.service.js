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
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigService = void 0;
const common_1 = require("@nestjs/common");
const uuid_1 = require("uuid");
let ConfigService = class ConfigService {
    workerId;
    redisHost;
    redisPort;
    redisPassword;
    gameTypes;
    maxRooms;
    constructor() {
        this.workerId = process.env.WORKER_ID || `worker-${(0, uuid_1.v4)().substring(0, 8)}`;
        this.redisHost = process.env.REDIS_HOST || 'localhost';
        this.redisPort = parseInt(process.env.REDIS_PORT || '16379', 10);
        this.redisPassword = process.env.REDIS_PASSWORD;
        this.gameTypes = (process.env.GAME_TYPES || 'default').split(',');
        this.maxRooms = parseInt(process.env.MAX_ROOMS || '500', 10);
    }
};
exports.ConfigService = ConfigService;
exports.ConfigService = ConfigService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [])
], ConfigService);
//# sourceMappingURL=config.service.js.map