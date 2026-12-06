import { NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { Readable } from 'stream';
import { MailService } from '../mail/mail.service';
import { RequestUser } from '../users/interfaces/user.interface';
import { UsersService } from '../users/users.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { UpdateSessionDto } from './dto/update-session.dto';
import { EventsService } from './events.service';
import { EventPolicy } from './policies/event.policy';

const createMockDeps = () => {
  const mailService = {
    sendEventUpdated: jest.fn().mockResolvedValue(undefined),
  } as unknown as MailService;

  const usersService = {
    findById: jest.fn(async (id: string) => {
      if (id === 'user-10') {
        return { id: 'user-10', role: 'ORGANIZER', email: 'org10@campusfair.edu' };
      }
      if (id === 'user-20') {
        return { id: 'user-20', role: 'ORGANIZER', email: 'org20@campusfair.edu' };
      }
      return undefined;
    }),
  } as unknown as UsersService;

  return { mailService, usersService };
};

describe('EventsService.update', () => {
  let service: EventsService;
  let mailService: MailService;
  let usersService: UsersService;

  const adminUser: RequestUser = { id: 'user-1', role: 'ADMIN' };
  const org10: RequestUser = { id: 'user-10', role: 'ORGANIZER' };
  const org20: RequestUser = { id: 'user-20', role: 'ORGANIZER' };

  beforeEach(() => {
    const deps = createMockDeps();
    mailService = deps.mailService;
    usersService = deps.usersService;
    service = new EventsService(new EventPolicy(), mailService, usersService);
  });

  it('allows ADMIN to update any event and notifies the organizer', async () => {
    const updated = await service.update(adminUser, 'evt-101', {
      title: 'Updated Robotics Showcase',
      location: 'Main Auditorium',
    });

    expect(updated.id).toBe('evt-101');
    expect(updated.organizerId).toBe('user-10');
    expect(updated.title).toBe('Updated Robotics Showcase');
    expect(updated.location).toBe('Main Auditorium');
    expect(mailService.sendEventUpdated).toHaveBeenCalledWith(
      'org10@campusfair.edu',
      'Updated Robotics Showcase',
    );
  });

  it('allows ORGANIZER to update their own event without sending notification', async () => {
    const updated = await service.update(org10, 'evt-101', {
      title: 'Organizer Updated Showcase',
      isPublished: false,
    });

    expect(updated.id).toBe('evt-101');
    expect(updated.organizerId).toBe('user-10');
    expect(updated.title).toBe('Organizer Updated Showcase');
    expect(updated.isPublished).toBe(false);
    expect(mailService.sendEventUpdated).not.toHaveBeenCalled();
  });

  it("throws NotFoundException ('Event not found') when ORGANIZER updates another organizer's event", async () => {
    await expect(
      service.update(org20, 'evt-101', { title: 'Unauthorized Edit' }),
    ).rejects.toThrow(new NotFoundException('Event not found'));
    expect(mailService.sendEventUpdated).not.toHaveBeenCalled();
  });

  it("throws NotFoundException ('Event not found') when event ID does not exist", async () => {
    await expect(
      service.update(adminUser, 'evt-missing', { title: 'Missing' }),
    ).rejects.toThrow(new NotFoundException('Event not found'));
    expect(mailService.sendEventUpdated).not.toHaveBeenCalled();
  });

  it('never overwrites id or organizerId even if extra fields are present', async () => {
    const rawPayload = {
      id: 'evt-hacked',
      organizerId: 'user-999',
      title: 'Safe Update',
    } as unknown as UpdateEventDto;

    const updated = await service.update(org10, 'evt-101', rawPayload);

    expect(updated.id).toBe('evt-101');
    expect(updated.organizerId).toBe('user-10');
    expect(updated.title).toBe('Safe Update');
  });
});

describe('EventsService.updateSession', () => {
  let service: EventsService;

  const adminUser: RequestUser = { id: 'user-1', role: 'ADMIN' };
  const org10: RequestUser = { id: 'user-10', role: 'ORGANIZER' };
  const org20: RequestUser = { id: 'user-20', role: 'ORGANIZER' };

  beforeEach(() => {
    const deps = createMockDeps();
    service = new EventsService(
      new EventPolicy(),
      deps.mailService,
      deps.usersService,
    );
  });

  it('allows ADMIN to update a session under any existing event', () => {
    const updated = service.updateSession(adminUser, 'evt-102', 'ses-202', {
      title: 'Admin Updated Gallery Tour',
      room: 'Gallery Wing A',
    });

    expect(updated.id).toBe('ses-202');
    expect(updated.eventId).toBe('evt-102');
    expect(updated.title).toBe('Admin Updated Gallery Tour');
    expect(updated.room).toBe('Gallery Wing A');
  });

  it('allows ORGANIZER to update a session under their own event', () => {
    const updated = service.updateSession(org10, 'evt-101', 'ses-201', {
      title: 'Updated Rover Demo',
      startsAt: '10:00 AM',
    });

    expect(updated.id).toBe('ses-201');
    expect(updated.eventId).toBe('evt-101');
    expect(updated.title).toBe('Updated Rover Demo');
    expect(updated.startsAt).toBe('10:00 AM');
  });

  it("throws NotFoundException ('Event or session not found') when ORGANIZER updates a session under another organizer's event", () => {
    expect(() =>
      service.updateSession(org20, 'evt-101', 'ses-201', {
        title: 'Unauthorized Session Edit',
      }),
    ).toThrow(new NotFoundException('Event or session not found'));
  });

  it("throws NotFoundException ('Event or session not found') when event ID is missing", () => {
    expect(() =>
      service.updateSession(adminUser, 'evt-missing', 'ses-201', {
        title: 'Missing Event',
      }),
    ).toThrow(new NotFoundException('Event or session not found'));
  });

  it("throws NotFoundException ('Event or session not found') when session ID is missing", () => {
    expect(() =>
      service.updateSession(adminUser, 'evt-101', 'ses-missing', {
        title: 'Missing Session',
      }),
    ).toThrow(new NotFoundException('Event or session not found'));
  });

  it("throws NotFoundException ('Event or session not found') when session belongs to a different event", () => {
    expect(() =>
      service.updateSession(adminUser, 'evt-101', 'ses-202', {
        title: 'Cross-Event Session Edit',
      }),
    ).toThrow(new NotFoundException('Event or session not found'));
  });

  it('never overwrites session id or eventId even if extra fields are present', () => {
    const rawPayload = {
      id: 'ses-hacked',
      eventId: 'evt-999',
      title: 'Safe Session Update',
    } as unknown as UpdateSessionDto;

    const updated = service.updateSession(org10, 'evt-101', 'ses-201', rawPayload);

    expect(updated.id).toBe('ses-201');
    expect(updated.eventId).toBe('evt-101');
    expect(updated.title).toBe('Safe Session Update');
  });
});

describe('EventsService.create and visibility rules', () => {
  let service: EventsService;

  const adminUser: RequestUser = { id: 'user-1', role: 'ADMIN' };
  const org10: RequestUser = { id: 'user-10', role: 'ORGANIZER' };
  const org20: RequestUser = { id: 'user-20', role: 'ORGANIZER' };
  const student30: RequestUser = { id: 'user-30', role: 'STUDENT' };

  beforeEach(() => {
    const deps = createMockDeps();
    service = new EventsService(
      new EventPolicy(),
      deps.mailService,
      deps.usersService,
    );
  });

  it('assigns organizerId from req.user.id and ignores organizerId in request body', () => {
    const created = service.create(org10, {
      title: 'New Organizer Event',
      description: 'Description',
      location: 'Hall C',
      eventDate: '2026-12-20T10:00:00.000Z',
      category: 'technology',
      isPublished: false,
      organizerId: 'user-999',
    } as unknown as CreateEventDto);

    expect(created.organizerId).toBe('user-10');
    expect(created.isPublished).toBe(false);
  });

  it('enforces findAll visibility for published vs unpublished events across roles', () => {
    const draft = service.create(org10, {
      title: 'Org10 Draft Event',
      description: 'Draft',
      location: 'Room 1',
      eventDate: '2026-12-21T10:00:00.000Z',
      category: 'technology',
      isPublished: false,
    });

    const adminList = service.findAll({}, adminUser).items.map((e) => e.id);
    const ownerList = service.findAll({}, org10).items.map((e) => e.id);
    const otherOrgList = service.findAll({}, org20).items.map((e) => e.id);
    const studentList = service.findAll({}, student30).items.map((e) => e.id);

    expect(adminList).toContain(draft.id);
    expect(ownerList).toContain(draft.id);
    expect(otherOrgList).not.toContain(draft.id);
    expect(studentList).not.toContain(draft.id);
    expect(studentList).toEqual(expect.arrayContaining(['evt-101', 'evt-102']));
  });

  it('enforces findOneForUser visibility (404 for unauthorized unpublished events)', () => {
    const draft = service.create(org10, {
      title: 'Secret Draft',
      description: 'Draft',
      location: 'Room 2',
      eventDate: '2026-12-22T10:00:00.000Z',
      category: 'technology',
      isPublished: false,
    });

    expect(service.findOneForUser(draft.id, adminUser).id).toBe(draft.id);
    expect(service.findOneForUser(draft.id, org10).id).toBe(draft.id);

    expect(() => service.findOneForUser(draft.id, org20)).toThrow(
      new NotFoundException('Event not found'),
    );
    expect(() => service.findOneForUser(draft.id, student30)).toThrow(
      new NotFoundException('Event not found'),
    );
    expect(service.findOneForUser('evt-101', student30).id).toBe('evt-101');
  });

  it('enforces session read visibility based on parent event canView', () => {
    const draft = service.create(org10, {
      title: 'Draft With Session',
      description: 'Draft',
      location: 'Room 3',
      eventDate: '2026-12-23T10:00:00.000Z',
      category: 'technology',
      isPublished: false,
    });
    service.createSession(org10, draft.id, {
      title: 'Draft Session',
      startsAt: '10:00 AM',
      endsAt: '11:00 AM',
      room: 'Room 3',
    });

    expect(service.findSessionsByEvent(draft.id, org10)).toHaveLength(1);
    expect(() => service.findSessionsByEvent(draft.id, student30)).toThrow(
      new NotFoundException('Event not found'),
    );
    expect(() => service.findSessionsByEvent(draft.id, org20)).toThrow(
      new NotFoundException('Event not found'),
    );
  });

  it('enforces canManage on remove and createSession', () => {
    expect(() => service.remove(org20, 'evt-101')).toThrow(
      new NotFoundException('Event not found'),
    );
    expect(() =>
      service.createSession(org20, 'evt-101', {
        title: 'Unauthorized',
        startsAt: '1:00 PM',
        endsAt: '2:00 PM',
        room: 'R1',
      }),
    ).toThrow(new NotFoundException('Event not found'));
  });
});

describe('EventsService poster upload and visibility', () => {
  let service: EventsService;
  const createdFiles: string[] = [];

  const adminUser: RequestUser = { id: 'user-1', role: 'ADMIN' };
  const org10: RequestUser = { id: 'user-10', role: 'ORGANIZER' };
  const org20: RequestUser = { id: 'user-20', role: 'ORGANIZER' };
  const student30: RequestUser = { id: 'user-30', role: 'STUDENT' };

  const makeMockFile = (
    mimetype: 'image/jpeg' | 'image/png',
  ): Express.Multer.File => {
    const buffer =
      mimetype === 'image/jpeg'
        ? Buffer.from([0xff, 0xd8, 0xff, 0xe0])
        : Buffer.from([0x89, 0x50, 0x4e, 0x47]);

    return {
      fieldname: 'file',
      originalname: '../evil.exe',
      encoding: '7bit',
      mimetype,
      size: buffer.length,
      buffer,
      stream: Readable.from(buffer),
      destination: '',
      filename: '',
      path: '',
    };
  };

  beforeEach(() => {
    const deps = createMockDeps();
    service = new EventsService(
      new EventPolicy(),
      deps.mailService,
      deps.usersService,
    );
  });

  afterEach(() => {
    while (createdFiles.length > 0) {
      const file = createdFiles.pop()!;
      const fullPath = path.join('./uploads', file);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    }
  });

  it('allows owner ORGANIZER to upload poster, generates safe filename, and replaces old poster', () => {
    const first = service.uploadPoster(org10, 'evt-101', makeMockFile('image/jpeg'));
    createdFiles.push(first.posterFile);

    expect(first.eventId).toBe('evt-101');
    expect(first.posterFile).toMatch(/^\d+-\d+\.jpg$/);
    expect(fs.existsSync(path.join('./uploads', first.posterFile))).toBe(true);

    const second = service.uploadPoster(org10, 'evt-101', makeMockFile('image/png'));
    createdFiles.push(second.posterFile);

    expect(second.posterFile).toMatch(/^\d+-\d+\.png$/);
    expect(fs.existsSync(path.join('./uploads', first.posterFile))).toBe(false);
    expect(fs.existsSync(path.join('./uploads', second.posterFile))).toBe(true);
  });

  it('throws NotFoundException without writing file when non-owner ORGANIZER uploads poster', () => {
    const beforeCount = fs.existsSync('./uploads')
      ? fs.readdirSync('./uploads').length
      : 0;

    expect(() =>
      service.uploadPoster(org20, 'evt-101', makeMockFile('image/png')),
    ).toThrow(new NotFoundException('Event not found'));

    const afterCount = fs.existsSync('./uploads')
      ? fs.readdirSync('./uploads').length
      : 0;
    expect(afterCount).toBe(beforeCount);
  });

  it('hides unpublished event poster from non-owner ORGANIZER and STUDENT with 404', () => {
    const draft = service.create(org10, {
      title: 'Draft With Poster',
      description: 'Draft',
      location: 'Hall',
      eventDate: '2026-12-24T10:00:00.000Z',
      category: 'arts',
      isPublished: false,
    });

    const uploaded = service.uploadPoster(org10, draft.id, makeMockFile('image/png'));
    createdFiles.push(uploaded.posterFile);

    expect(service.getPosterPath(org10, draft.id).contentType).toBe('image/png');
    expect(service.getPosterPath(adminUser, draft.id).contentType).toBe('image/png');

    expect(() => service.getPosterPath(org20, draft.id)).toThrow(
      new NotFoundException('Poster not found'),
    );
    expect(() => service.getPosterPath(student30, draft.id)).toThrow(
      new NotFoundException('Poster not found'),
    );

    const pubUpload = service.uploadPoster(org10, 'evt-101', makeMockFile('image/jpeg'));
    createdFiles.push(pubUpload.posterFile);
    expect(service.getPosterPath(student30, 'evt-101').contentType).toBe('image/jpeg');
  });

  it('deletes poster file from disk when event is removed', () => {
    const uploaded = service.uploadPoster(org10, 'evt-101', makeMockFile('image/jpeg'));
    const fullPath = path.join('./uploads', uploaded.posterFile);
    expect(fs.existsSync(fullPath)).toBe(true);

    service.remove(org10, 'evt-101');
    expect(fs.existsSync(fullPath)).toBe(false);
  });
});
