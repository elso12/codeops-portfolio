import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { MailService } from '../mail/mail.service';
import { RequestUser } from '../users/interfaces/user.interface';
import { UsersService } from '../users/users.service';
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

  constructor(
    private readonly eventPolicy: EventPolicy,
    private readonly mailService: MailService,
    private readonly usersService: UsersService,
  ) {}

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

  findAll(
    query: FindEventsQueryDto,
    user: RequestUser,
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
      if (!this.eventPolicy.canView(user, event)) {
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

  findUpcoming(user: RequestUser): CampusEvent[] {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return this.events
      .filter(
        (event) =>
          this.eventPolicy.canView(user, event) &&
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

  findOneForUser(id: string, user: RequestUser): CampusEvent {
    const event = this.events.find((e) => e.id === id);
    if (!event || !this.eventPolicy.canView(user, event)) {
      throw new NotFoundException('Event not found');
    }
    return event;
  }

  findSessionsByEvent(eventId: string, user: RequestUser): Session[] {
    this.findOneForUser(eventId, user);
    return this.sessions.filter((s) => s.eventId === eventId);
  }

  findOneSession(
    eventId: string,
    sessionId: string,
    user: RequestUser,
  ): Session {
    this.findOneForUser(eventId, user);

    const session = this.sessions.find(
      (s) => s.id === sessionId && s.eventId === eventId,
    );

    if (!session) {
      this.logger.warn(
        `Session not found: ${sessionId} for event ${eventId}`,
      );
      throw new NotFoundException('Event or session not found');
    }

    return session;
  }

  create(user: RequestUser, dto: CreateEventDto): CampusEvent {
    const newEvent: CampusEvent = {
      id: `evt-${Date.now().toString().slice(-4)}`,
      title: dto.title,
      description: dto.description,
      location: dto.location,
      eventDate: dto.eventDate,
      category: dto.category,
      isPublished: dto.isPublished,
      organizerId: user.id,
    };

    this.events.push(newEvent);
    this.logger.log(
      `Event created: ${newEvent.id} - ${newEvent.title} by ${user.id}`,
    );

    return newEvent;
  }

  async update(
    user: RequestUser,
    id: string,
    dto: UpdateEventDto,
  ): Promise<CampusEvent> {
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

    if (user.id !== event.organizerId) {
      const organizer = await this.usersService.findById(event.organizerId);
      if (organizer?.email) {
        await this.mailService.sendEventUpdated(organizer.email, event.title);
      }
    }

    return event;
  }

  publish(user: RequestUser, id: string, isPublished = true): CampusEvent {
    const event = this.events.find((e) => e.id === id);
    if (!event || !this.eventPolicy.canManage(user, event)) {
      throw new NotFoundException('Event not found');
    }
    event.isPublished = isPublished;
    this.logger.log(`Event ${event.id} isPublished=${isPublished}`);
    return event;
  }

  remove(user: RequestUser, id: string): { deleted: boolean; id: string } {
    const event = this.events.find((e) => e.id === id);
    if (!event || !this.eventPolicy.canManage(user, event)) {
      throw new NotFoundException('Event not found');
    }
    if (event.posterFile) {
      const posterPath = path.join('./uploads', event.posterFile);
      if (fs.existsSync(posterPath)) {
        fs.unlinkSync(posterPath);
      }
    }
    this.events = this.events.filter((e) => e.id !== id);
    this.sessions = this.sessions.filter((s) => s.eventId !== id);
    this.logger.log(`Event deleted: ${id}`);
    return { deleted: true, id };
  }

  uploadPoster(
    user: RequestUser,
    id: string,
    file: Express.Multer.File,
  ): { eventId: string; posterFile: string } {
    const event = this.events.find((e) => e.id === id);
    if (!event || !this.eventPolicy.canManage(user, event)) {
      throw new NotFoundException('Event not found');
    }

    let ext: 'jpg' | 'png';
    if (file.mimetype === 'image/jpeg') {
      ext = 'jpg';
    } else if (file.mimetype === 'image/png') {
      ext = 'png';
    } else {
      throw new BadRequestException(
        'Unsupported file type. Only image/jpeg and image/png are allowed.',
      );
    }

    fs.mkdirSync('./uploads', { recursive: true });
    const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}.${ext}`;
    fs.writeFileSync(path.join('./uploads', filename), file.buffer);

    if (event.posterFile) {
      const oldPath = path.join('./uploads', event.posterFile);
      if (fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    event.posterFile = filename;
    this.logger.log(`Poster uploaded for event ${event.id}: ${filename}`);
    return { eventId: event.id, posterFile: filename };
  }

  getPosterPath(
    user: RequestUser,
    id: string,
  ): { filePath: string; contentType: string } {
    const event = this.events.find((e) => e.id === id);
    if (!event || !this.eventPolicy.canView(user, event) || !event.posterFile) {
      throw new NotFoundException('Poster not found');
    }

    const filePath = path.join('./uploads', event.posterFile);
    if (!fs.existsSync(filePath)) {
      throw new NotFoundException('Poster not found');
    }

    const contentType = event.posterFile.endsWith('.png')
      ? 'image/png'
      : 'image/jpeg';

    return { filePath, contentType };
  }

  createSession(
    user: RequestUser,
    eventId: string,
    dto: CreateSessionDto,
  ): Session {
    const event = this.events.find((e) => e.id === eventId);
    if (!event || !this.eventPolicy.canManage(user, event)) {
      throw new NotFoundException('Event not found');
    }
    const session: Session = {
      id: `ses-${Date.now().toString().slice(-4)}`,
      eventId,
      title: dto.title,
      startsAt: dto.startsAt,
      endsAt: dto.endsAt,
      room: dto.room,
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
    user: RequestUser,
    eventId: string,
    sessionId: string,
  ): { deleted: boolean; id: string } {
    const event = this.events.find((e) => e.id === eventId);
    if (!event) {
      throw new NotFoundException('Event or session not found');
    }

    const session = this.sessions.find((s) => s.id === sessionId);
    if (!session || session.eventId !== event.id) {
      throw new NotFoundException('Event or session not found');
    }

    if (!this.eventPolicy.canManage(user, event)) {
      throw new NotFoundException('Event or session not found');
    }

    this.sessions = this.sessions.filter(
      (s) => !(s.id === sessionId && s.eventId === eventId),
    );
    this.logger.log(`Session deleted: ${sessionId} under event ${eventId}`);
    return { deleted: true, id: sessionId };
  }
}
