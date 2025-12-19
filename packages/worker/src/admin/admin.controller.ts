import { Controller, Get, Post, Body, Param, HttpCode, HttpStatus } from '@nestjs/common';
import { AdminService } from './admin.service';

/**
 * Worker Admin API 控制器
 * 提供房间管理、熔断器控制、系统状态等管理功能
 */
@Controller('admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  /**
   * 健康检查
   */
  @Get('health')
  getHealth() {
    return this.adminService.getHealth();
  }

  /**
   * 获取系统状态
   */
  @Get('status')
  getStatus() {
    return this.adminService.getStatus();
  }

  /**
   * 获取所有房间信息
   */
  @Get('rooms')
  getRooms() {
    return this.adminService.getRooms();
  }

  /**
   * 获取单个房间详情
   */
  @Get('rooms/:roomId')
  getRoom(@Param('roomId') roomId: string) {
    return this.adminService.getRoom(roomId);
  }

  /**
   * 强制关闭房间
   */
  @Post('rooms/:roomId/close')
  @HttpCode(HttpStatus.OK)
  closeRoom(
    @Param('roomId') roomId: string,
    @Body() body: { reason?: string },
  ) {
    return this.adminService.closeRoom(roomId, body.reason);
  }

  /**
   * 踢出房间中的玩家
   */
  @Post('rooms/:roomId/kick/:userId')
  @HttpCode(HttpStatus.OK)
  kickPlayerFromRoom(
    @Param('roomId') roomId: string,
    @Param('userId') userId: string,
    @Body() body: { reason?: string },
  ) {
    return this.adminService.kickPlayerFromRoom(roomId, userId, body.reason);
  }

  /**
   * 获取熔断器状态
   */
  @Get('circuit-breaker')
  getCircuitBreakerStatus() {
    return this.adminService.getCircuitBreakerStatus();
  }

  /**
   * 手动重置熔断器
   */
  @Post('circuit-breaker/reset')
  @HttpCode(HttpStatus.OK)
  resetCircuitBreaker() {
    return this.adminService.resetCircuitBreaker();
  }

  /**
   * 手动触发熔断
   */
  @Post('circuit-breaker/trip')
  @HttpCode(HttpStatus.OK)
  tripCircuitBreaker(@Body() body: { reason?: string }) {
    return this.adminService.tripCircuitBreaker(body.reason);
  }

  /**
   * 获取 Redis 连接状态
   */
  @Get('redis/status')
  getRedisStatus() {
    return this.adminService.getRedisStatus();
  }

  /**
   * 获取已注册的游戏类型
   */
  @Get('game-types')
  getGameTypes() {
    return this.adminService.getGameTypes();
  }

  /**
   * 获取指标数据
   */
  @Get('metrics')
  getMetrics() {
    return this.adminService.getMetrics();
  }

  /**
   * 优雅下线 - 标记 Worker 为 draining 状态
   */
  @Post('drain')
  @HttpCode(HttpStatus.OK)
  drain() {
    return this.adminService.drain();
  }

  /**
   * 恢复正常状态
   */
  @Post('resume')
  @HttpCode(HttpStatus.OK)
  resume() {
    return this.adminService.resume();
  }

  // ============ 迁移相关接口 ============

  /**
   * 创建房间快照
   */
  @Post('rooms/:roomId/snapshot')
  @HttpCode(HttpStatus.OK)
  createRoomSnapshot(@Param('roomId') roomId: string) {
    return this.adminService.createRoomSnapshot(roomId);
  }

  /**
   * 从快照恢复房间
   */
  @Post('rooms/restore')
  @HttpCode(HttpStatus.OK)
  restoreRoom(@Body() body: { snapshot: unknown }) {
    return this.adminService.restoreRoomFromSnapshot(body.snapshot);
  }

  /**
   * 清理迁移后的源房间
   */
  @Post('rooms/:roomId/cleanup')
  @HttpCode(HttpStatus.OK)
  cleanupRoom(@Param('roomId') roomId: string) {
    return this.adminService.cleanupMigratedRoom(roomId);
  }

  /**
   * 发起房间迁移
   */
  @Post('migrate')
  @HttpCode(HttpStatus.OK)
  migrateRoom(
    @Body()
    body: {
      roomId: string;
      sourceWorkerId: string;
      targetWorkerId: string;
      reason?: string;
    },
  ) {
    return this.adminService.migrateRoom(body);
  }

  /**
   * 获取迁移状态
   */
  @Get('migrate/:roomId/status')
  getMigrationStatus(@Param('roomId') roomId: string) {
    return this.adminService.getMigrationStatus(roomId);
  }

  /**
   * 获取所有活跃迁移
   */
  @Get('migrate/active')
  getActiveMigrations() {
    return this.adminService.getActiveMigrations();
  }
}
