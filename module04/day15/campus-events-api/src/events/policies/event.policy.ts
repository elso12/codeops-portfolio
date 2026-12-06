import { Injectable } from '@nestjs/common';
import { RequestUser } from '../../users/interfaces/user.interface';
import { CampusEvent } from '../interfaces/event.interface';

@Injectable()
export class EventPolicy {
  canManage(user: RequestUser, event: CampusEvent): boolean {
    if (user.role === 'ADMIN') {
      return true;
    }
    if (user.role === 'ORGANIZER') {
      return event.organizerId === user.id;
    }
    return false;
  }

  canView(user: RequestUser, event: CampusEvent): boolean {
    if (event.isPublished) {
      return true;
    }
    return user.role === 'ADMIN' || event.organizerId === user.id;
  }
}
