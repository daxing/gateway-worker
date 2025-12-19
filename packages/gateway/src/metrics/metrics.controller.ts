import { Controller, Get, Header } from '@nestjs/common';
import { MetricsService } from './metrics.service';

/**
 * Prometheus 指标端点
 */
@Controller('metrics')
export class MetricsController {
  constructor(private readonly metricsService: MetricsService) {}

  /**
   * GET /metrics - Prometheus 抓取端点
   */
  @Get()
  @Header('Cache-Control', 'no-store')
  async getMetrics(): Promise<string> {
    return this.metricsService.getMetrics();
  }
}
