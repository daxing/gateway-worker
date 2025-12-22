import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { GatewayModule } from '@gw/gateway';

async function bootstrap() {
  const app = await NestFactory.create(GatewayModule.forRoot({
    wsPort: 27100,
  }));
  
  await app.listen(27200);
  console.log('Gateway admin API listening on http://localhost:27200');
  console.log('Gateway WebSocket listening on ws://localhost:27100');
}

bootstrap();
