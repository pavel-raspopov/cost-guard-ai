import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { AppService, type HealthStatus } from './app.service.js';

@ApiTags('meta')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  @ApiOperation({ summary: 'Service metadata & health' })
  getInfo() {
    return this.appService.getInfo();
  }

  @Get('health')
  @SkipThrottle()
  @ApiOperation({ summary: 'Readiness probe (checks database and Redis connectivity)' })
  @ApiResponse({ status: 200, description: 'API, database and Redis are ready' })
  @ApiResponse({ status: 503, description: 'Database or Redis unavailable' })
  getHealth(): Promise<HealthStatus> {
    return this.appService.getHealth();
  }
}
