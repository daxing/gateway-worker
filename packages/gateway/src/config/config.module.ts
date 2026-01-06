import { Module, Global, DynamicModule } from '@nestjs/common';
import { ConfigService, GatewayConfigOptions } from './config.service';

@Global()
@Module({})
export class ConfigModule {
  static forRoot(config?: Partial<GatewayConfigOptions>): DynamicModule {
    return {
      module: ConfigModule,
      providers: [
        {
          provide: ConfigService,
          useValue: new ConfigService(config),
        },
      ],
      exports: [ConfigService],
    };
  }
}
