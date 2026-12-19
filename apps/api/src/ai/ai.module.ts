import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';
import { AiBudgetService } from './ai-budget.service';

@Module({
  controllers: [AiController],
  providers: [AiService, AiBudgetService],
  exports: [AiService],
})
export class AiModule {}
