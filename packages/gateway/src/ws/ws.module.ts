import { Module } from '@nestjs/common';
import { WsGateway } from './ws.gateway';
import { MessageRouterService } from './message-router.service';
import { ResponseHandlerService } from './response-handler.service';
import { RateLimiterService } from '../ratelimit/rate-limiter.service';

@Module({
  providers: [WsGateway, MessageRouterService, ResponseHandlerService, RateLimiterService],
})
export class WsGatewayModule {}
