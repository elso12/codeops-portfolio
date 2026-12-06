import { Module } from '@nestjs/common';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { EventPolicy } from './policies/event.policy';

@Module({
  controllers: [EventsController],
  providers: [EventsService, EventPolicy],
  exports: [EventPolicy],
})
export class EventsModule {}
