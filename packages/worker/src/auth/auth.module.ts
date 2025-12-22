import { Module, Global, DynamicModule } from '@nestjs/common';
import { AuthService, AUTH_HANDLER } from './auth.service';
import { AuthHandler } from '../config/worker.config';

@Global()
@Module({})
export class AuthModule {
  /**
   * 创建 AuthModule，支持自定义认证处理器
   * @param authHandler 可选的自定义认证处理器
   */
  static forRoot(authHandler?: AuthHandler): DynamicModule {
    return {
      module: AuthModule,
      providers: [
        AuthService,
        {
          provide: AUTH_HANDLER,
          useValue: authHandler,
        },
      ],
      exports: [AuthService],
    };
  }
}
