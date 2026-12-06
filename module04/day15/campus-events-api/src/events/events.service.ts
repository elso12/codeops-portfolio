import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { RequestUser } from '../users/interfaces/user.interface';
import { CreateEventDto } from './dto/create-event.dto';
import { CreateSessionDto } from './dto/create-session.dto';
import { FindEventsQueryDto } from './dto/find-events-query.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { UpdateSessionDto } from './dto/update-session.dto';
import {
  CampusEvent,
  PaginatedResponse,
  Session,
} from './interfaces/event.interface';
import { EventPolicy } from './policies/event.policy';

@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(private readonly eventPolicy: EventPolicy) {}

  private events: CampusEvent[] = [
    {
      id: 'evt-101',
      title: 'Robotics Showcase',
      description:
        'Live demonstrations of autonomous robots, embedded systems, and student engineering builds.',
      location: 'Engineering Innovation Hall',
      eventDate: '2026-11-20T09:00:00.000Z',
      category: 'technology',
      isPublished: true,
      organizerId: 'user-10',
    },
    {
      id: 'evt-102',
      title: 'Student Art Exhibition',
      description:
        'An exhibition celebrating creative student artwork, digital illustrations, and photography.',
      location: 'Fine Arts Gallery',
      eventDate: '2026-11-25T10:00:00.000Z',
      category: 'arts',
      isPublished: true,
      organizerId: 'user-20',
    },
  ];

  private sessions: Session[] = [
    {
      id: 'ses-201',
      eventId: 'evt-101',
      title: 'Autonomous Rover Demo',
      startsAt: '09:30 AM',
      endsAt: '11:00 AM',
      room: 'Innovation Lab A',
    },
    {
      id: 'ses-202',
      eventId: 'evt-102',
      title: 'Contemporary Student Gallery Tour',
      startsAt: '10:30 AM',
      endsAt: '12:00 PM',
      room: 'Gallery Wing B',
    },
  ];

  canViewEvent(event: CampusEvent, user?: RequestUser): boolean {
    if (event.isPublished) {
      return true;
    }
    if (!user) {
      return false;
    }
    if (user.role === 'ADMIN') {
      return true;
    }
    if (user.role === 'ORGANIZER' && event.organizerId === user.id) {
      return true;
    }
    return false;
  }

  findAll(
    query: FindEventsQueryDto,
    user?: RequestUser,
  ): PaginatedResponse<CampusEvent> {
    const {
      category,
      location,
      isPublished,
      sortBy,
      order = 'asc',
      page = 1,
      limit = 5,
      search,
      dateFrom,
      dateTo,
    } = query;

    const filtered = this.events.filter((event) => {
      if (!this.canViewEvent(event, user)) {
        return false;
      }

      if (
        category &&
        event.category.toLowerCase() !== category.trim().toLowerCase()
      ) {
        return false;
      }

      if (
        location &&
        !event.location.toLowerCase().includes(location.trim().toLowerCase())
      ) {
        return false;
      }

      if (isPublished !== undefined && event.isPublished !== isPublished) {
        return false;
      }

      if (search) {
        const words = search.trim().toLowerCase().split(/\s+/);
        const titleLower = event.title.toLowerCase();
        if (!words.every((word) => titleLower.includes(word))) {
          return false;
        }
      }

      if (dateFrom) {
        const fromDate = new Date(dateFrom).getTime();
        if (!isNaN(fromDate) && new Date(event.eventDate).getTime() < fromDate) {
          return false;
        }
      }

      if (dateTo) {
        const toDate = new Date(dateTo).getTime();
        if (!isNaN(toDate) && new Date(event.eventDate).getTime() > toDate) {
          return false;
        }
      }

      return true;
    });

    const total = filtered.length;

    const sorted = [...filtered];
    if (sortBy) {
      sorted.sort((a, b) => {
        let diff = 0;
        if (sortBy === 'eventDate') {
          diff =
            new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime();
        } else if (sortBy === 'title') {
          diff = a.title.localeCompare(b.title);
        }
        return order === 'desc' ? -diff : diff;
      });
    }

    const pageNum = Math.max(1, Number(page));
    const limitNum = Math.max(1, Number(limit));
    const offset = (pageNum - 1) * limitNum;
    const items = sorted.slice(offset, offset + limitNum);
    const totalPages = Math.ceil(total / limitNum);

    this.logger.debug(
      `events queried: category=${category}, page=${pageNum}, limit=${limitNum}, total=${total}`,
    );

    return {
      items,
      total,
      page: pageNum,
      limit: limitNum,
      totalPages,
    };
  }

  findUpcoming(user?: RequestUser): CampusEvent[] {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return this.events
      .filter(
        (event) =>
          this.canViewEvent(event, user) &&
          new Date(event.eventDate).getTime() >= today.getTime(),
      )
      .sort(
        (a, b) =>
          new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime(),
      );
  }

  findPublished(): CampusEvent[] {
    return this.events.filter((event) => event.isPublished);
  }

  findOne(id: string): CampusEvent {
    const event = this.events.find((e) => e.id === id);
    if (!event) {
      this.logger.warn(`Event not found: ${id}`);
      throw new NotFoundException(`Event with ID "${id}" was not found.`);
    }
    return event;
  }

  findOneForUser(id: string, user?: RequestUser): CampusEvent {
    const event = this.findOne(id);
    if (!this.canViewEvent(event, user)) {
      throw new ForbiddenException(
        'You do not have permission to view this unpublished event.',
      );
    }
    return event;
  }

  findSessionsByEvent(eventId: string, user?: RequestUser): Session[] {
    this.findOneForUser(eventId, user);
    return this.sessions.filter((s) => s.eventId === eventId);
  }

  findOneSession(
    eventId: string,
    sessionId: string,
    user?: RequestUser,
  ): Session {
    this.findOneForUser(eventId, user);

    const session = this.sessions.find(
      (s) => s.id === sessionId && s.eventId === eventId,
    );

    if (!session) {
      this.logger.warn(
        `Session not found: ${sessionId} for event ${eventId}`,
      );
      throw new NotFoundException(
        `Session with ID "${sessionId}" not found under event "${eventId}".`,
      );
    }

    return session;
  }

  create(dto: CreateEventDto, organizerId: string): CampusEvent {
    const newEvent: CampusEvent = {
      id: `evt-${Date.now().toString().slice(-4)}`,
      ...dto,
      organizerId,
    };

    this.events.push(newEvent);
    this.logger.log(
      `Event created: ${newEvent.id} - ${newEvent.title} by ${organizerId}`,
    );

    return newEvent;
  }

  update(user: RequestUser, id: string, dto: UpdateEventDto): CampusEvent {
    const event = this.events.find((e) => e.id === id);
    if (!event) {
      throw new NotFoundException('Event not found');
    }

    if (!this.eventPolicy.canManage(user, event)) {
      throw new NotFoundException('Event not found');
    }

    if (dto.title !== undefined) event.title = dto.title;
    if (dto.description !== undefined) event.description = dto.description;
    if (dto.location !== undefined) event.location = dto.location;
    if (dto.eventDate !== undefined) event.eventDate = dto.eventDate;
    if (dto.category !== undefined) event.category = dto.category;
    if (dto.isPublished !== undefined) event.isPublished = dto.isPublished;

    this.logger.log(`Event updated: ${event.id}`);
    return event;
  }

  publish(id: string, isPublished = true): CampusEvent {
    const event = this.findOne(id);
    event.isPublished = isPublished;
    this.logger.log(`Event ${event.id} isPublished=${isPublished}`);
    return event;
  }

  remove(id: string): { deleted: boolean; id: string } {
    this.findOne(id);
    this.events = this.events.filter((e) => e.id !== id);
    this.sessions = this.sessions.filter((s) => s.eventId !== id);
    this.logger.log(`Event deleted: ${id}`);
    return { deleted: true, id };
  }

  createSession(eventId: string, dto: CreateSessionDto): Session {
    this.findOne(eventId);
    const session: Session = {
      id: `ses-${Date.now().toString().slice(-4)}`,
      eventId,
      ...dto,
    };
    this.sessions.push(session);
    this.logger.log(`Session created: ${session.id} under event ${eventId}`);
    return session;
  }

  updateSession(
    user: RequestUser,
    eventId: string,
    sessionId: string,
    dto: UpdateSessionDto,
  ): Session {
    const event = this.events.find((e) => e.id === eventId);
    if (!event) {
      throw new NotFoundException('Event or session not found');
    }

    const session = this.sessions.find((s) => s.id === sessionId);
    if (!session) {
      throw new NotFoundException('Event or session not found');
    }

    if (session.eventId !== event.id) {
      throw new NotFoundException('Event or session not found');
    }

    if (!this.eventPolicy.canManage(user, event)) {
      throw new NotFoundException('Event or session not found');
    }

    if (dto.title !== undefined) session.title = dto.title;
    if (dto.startsAt !== undefined) session.startsAt = dto.startsAt;
    if (dto.endsAt !== undefined) session.endsAt = dto.endsAt;
    if (dto.room !== undefined) session.room = dto.room;

    this.logger.log(`Session updated: ${session.id} under event ${eventId}`);
    return session;
  }

  removeSession(
    eventId: string,
    sessionId: string,
  ): { deleted: boolean; id: string } {
    this.findOne(eventId);
    const exists = this.sessions.some(
      (s) => s.id === sessionId && s.eventId === eventId,
    );
    if (!exists) {
      throw new NotFoundException(
        `Session with ID "${sessionId}" not found under event "${eventId}".`,
      );
    }
    this.sessions = this.sessions.filter(
      (s) => !(s.id === sessionId && s.eventId === eventId),
    );
    this.logger.log(`Session deleted: ${sessionId} under event ${eventId}`);
    return { deleted: true, id: sessionId };
  }
}
