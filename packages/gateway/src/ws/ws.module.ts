import { Module } from '@nestjs/common';
import { WsGateway } from './ws.gateway';
import { MessageRouterService } from './message-router.service';
import { ResponseHandlerService } from './response-handler.service';

@Module({
  providers: [WsGateway, MessageRouterService, ResponseHandlerService],
})
export class WsGatewayModule {}
