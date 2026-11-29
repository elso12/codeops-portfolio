import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { RequestUser } from '../../users/interfaces/user.interface';
import { EventsService } from '../events.service';

@Injectable()
export class EventOwnershipGuard implements CanActivate {
  constructor(private readonly eventsService: EventsService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      user?: RequestUser;
      params: { id?: string };
    }>();

    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    if (user.roles.includes('admin')) {
      return true;
    }

    const eventId = request.params.id;
    if (!eventId) {
      return true;
    }

    const event = this.eventsService.findOne(eventId);
    if (event.ownerId !== user.id) {
      throw new ForbiddenException(
        'You do not have permission to manage this event',
      );
    }

    return true;
  }
}
