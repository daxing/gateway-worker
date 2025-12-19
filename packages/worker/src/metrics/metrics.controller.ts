import { Controller, Get, Header } from '@nestjs/common';
import { MetricsService } from './metrics.service';

/**
 * Worker 指标端点控制器
 * 提供 Prometheus 抓取的 /metrics 端点
 */
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  /**
   * GET /metrics
   * 返回 Prometheus 格式的指标数据
   */
  @Get()
  @Header('Cache-Control', 'no-store')
  async getMetrics(): Promise<string> {
    return this.metricsService.getMetrics();
  }
}
