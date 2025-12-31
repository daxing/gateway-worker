import { Module, DynamicModule } from '@nestjs/common';
import { WsGateway } from './ws.gateway';
import { MessageRouterService } from './message-router.service';
import { ResponseHandlerService } from './response-handler.service';
import { RateLimiterService } from '../ratelimit/rate-limiter.service';
import { SessionModule } from '../session/session.module';

export interface WsModuleOptions {
  port?: number;
}

@Module({})
export class WsGatewayModule {
  static forRoot(options: WsModuleOptions = {}): DynamicModule {
    return {
      module: WsGatewayModule,
      imports: [SessionModule],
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
