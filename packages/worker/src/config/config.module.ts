import { Module, Global, DynamicModule } from '@nestjs/common';
import { ConfigService, WorkerConfigOptions } from './config.service';

@Global()
@Module({})
export class ConfigModule {
  static forRoot(config?: Partial<WorkerConfigOptions>): DynamicModule {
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
