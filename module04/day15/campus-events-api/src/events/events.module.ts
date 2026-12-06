import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module';
import { UsersModule } from '../users/users.module';
import { EventsController } from './events.controller';
import { EventsService } from './events.service';
import { EventPolicy } from './policies/event.policy';

@Module({
  imports: [MailModule, UsersModule],
  controllers: [EventsController],
  providers: [EventsService, EventPolicy],
  exports: [EventPolicy],
})
export class EventsModule {}
