import { Module, DynamicModule } from '@nestjs/common';
import { WsGateway } from './ws.gateway';
import { MessageRouterService } from './message-router.service';
import { ResponseHandlerService } from './response-handler.service';
import { RateLimiterService } from '../ratelimit/rate-limiter.service';

export interface WsModuleOptions {
  port?: number;
}

@Module({})
export class WsGatewayModule {
  static forRoot(options: WsModuleOptions = {}): DynamicModule {
    return {
      module: WsGatewayModule,
      providers: [
        {
          provide: 'WS_PORT',
          useValue: options.port || 18080,
        },
        WsGateway, 
        MessageRouterService, 
        ResponseHandlerService, 
        RateLimiterService
      ],
    };
  }
}
