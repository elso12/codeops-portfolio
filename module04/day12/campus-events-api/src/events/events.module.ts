import { Module } from '@nestjs/common';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { EventOwnershipGuard } from './guards/event-ownership.guard';

@Module({
  controllers: [EventsController],
  providers: [EventsService, EventOwnershipGuard],
})
export class EventsModule {}
