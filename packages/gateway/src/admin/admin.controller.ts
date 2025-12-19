import { Controller, Get, Post, Body, Param, HttpCode, HttpStatus } from '@nestjs/common';
import { AdminService } from './admin.service';

/**
 * Gateway Admin API 控制器
 * 提供系统状态查询、连接管理、限流统计等管理功能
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
   * 获取所有连接信息
   */
  @Get('connections')
  getConnections() {
    return this.adminService.getConnections();
  }

  /**
   * 获取单个连接详情
   */
  @Get('connections/:connectionId')
  getConnection(@Param('connectionId') connectionId: string) {
    return this.adminService.getConnection(connectionId);
  }

  /**
   * 强制断开连接
   */
  @Post('connections/:connectionId/disconnect')
  @HttpCode(HttpStatus.OK)
  disconnectConnection(
    @Param('connectionId') connectionId: string,
    @Body() body: { reason?: string },
  ) {
    return this.adminService.disconnectConnection(connectionId, body.reason);
  }

  /**
   * 获取限流统计
   */
  @Get('ratelimit/stats')
  getRateLimitStats() {
    return this.adminService.getRateLimitStats();
  }

  /**
   * 获取 Redis 连接状态
   */
  @Get('redis/status')
  getRedisStatus() {
    return this.adminService.getRedisStatus();
  }

  /**
   * 获取按用户分组的连接
   */
  @Get('users')
  getUsers() {
    return this.adminService.getUsers();
  }

  /**
   * 获取指定用户的连接
   */
  @Get('users/:userId')
  getUser(@Param('userId') userId: string) {
    return this.adminService.getUser(userId);
  }

  /**
   * 强制用户下线
   */
  @Post('users/:userId/kick')
  @HttpCode(HttpStatus.OK)
  kickUser(
    @Param('userId') userId: string,
    @Body() body: { reason?: string },
  ) {
    return this.adminService.kickUser(userId, body.reason);
  }

  /**
   * 广播系统消息给所有连接
   */
  @Post('broadcast')
  @HttpCode(HttpStatus.OK)
  broadcast(@Body() body: { msgId: number; payload: unknown }) {
    return this.adminService.broadcast(body.msgId, body.payload);
  }

  /**
   * 获取指标数据
   */
  @Get('metrics')
  getMetrics() {
    return this.adminService.getMetrics();
  }
}
