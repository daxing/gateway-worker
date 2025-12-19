import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { ConfigModule } from '../config/config.module';
import { ConnectionModule } from '../connection/connection.module';
import { RedisModule } from '../redis/redis.module';
import { RateLimitModule } from '../ratelimit/rate-limit.module';

@Module({
  imports: [ConfigModule, ConnectionModule, RedisModule, RateLimitModule],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
