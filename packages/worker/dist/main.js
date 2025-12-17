"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const core_1 = require("@nestjs/core");
const worker_module_1 = require("./worker.module");
const config_service_1 = require("./config/config.service");
async function bootstrap() {
    const app = await core_1.NestFactory.createApplicationContext(worker_module_1.WorkerModule);
    const configService = app.get(config_service_1.ConfigService);
    console.log(`[Worker] Started, id: ${configService.workerId}`);
    // 优雅关闭
    process.on('SIGINT', async () => {
        console.log('[Worker] Shutting down...');
        await app.close();
        process.exit(0);
    });
    process.on('SIGTERM', async () => {
        console.log('[Worker] Shutting down...');
        await app.close();
        process.exit(0);
    });
}
bootstrap();
//# sourceMappingURL=main.js.map