"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@nestjs/core");
const platform_ws_1 = require("@nestjs/platform-ws");
const gateway_module_1 = require("./gateway.module");
const config_service_1 = require("./config/config.service");
async function bootstrap() {
    const app = await core_1.NestFactory.create(gateway_module_1.GatewayModule);
    // 使用 WS 适配器
    app.useWebSocketAdapter(new platform_ws_1.WsAdapter(app));
    const configService = app.get(config_service_1.ConfigService);
    const port = configService.port;
    await app.listen(port);
    console.log(`[Gateway] Started on port ${port}, id: ${configService.gatewayId}`);
}
bootstrap();
//# sourceMappingURL=main.js.map