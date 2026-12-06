import { NotFoundException } from '@nestjs/common';
import { RequestUser } from '../users/interfaces/user.interface';
import { EventsService } from './events.service';
import { EventPolicy } from './policies/event.policy';

describe('EventsService.update', () => {
  let service: EventsService;

  const adminUser: RequestUser = { id: 'user-1', role: 'ADMIN' };
  const org10: RequestUser = { id: 'user-10', role: 'ORGANIZER' };
  const org20: RequestUser = { id: 'user-20', role: 'ORGANIZER' };

  beforeEach(() => {
    service = new EventsService(new EventPolicy());
  });

  it('allows ADMIN to update any event', () => {
    const updated = service.update(adminUser, 'evt-101', {
      title: 'Updated Robotics Showcase',
      location: 'Main Auditorium',
    });

    expect(updated.id).toBe('evt-101');
    expect(updated.organizerId).toBe('user-10');
    expect(updated.title).toBe('Updated Robotics Showcase');
    expect(updated.location).toBe('Main Auditorium');
  });

  it('allows ORGANIZER to update their own event', () => {
    const updated = service.update(org10, 'evt-101', {
      title: 'Organizer Updated Showcase',
      isPublished: false,
    });

    expect(updated.id).toBe('evt-101');
    expect(updated.organizerId).toBe('user-10');
    expect(updated.title).toBe('Organizer Updated Showcase');
    expect(updated.isPublished).toBe(false);
  });

  it("throws NotFoundException ('Event not found') when ORGANIZER updates another organizer's event", () => {
    expect(() =>
      service.update(org20, 'evt-101', { title: 'Unauthorized Edit' }),
    ).toThrow(new NotFoundException('Event not found'));
  });

  it("throws NotFoundException ('Event not found') when event ID does not exist", () => {
    expect(() =>
      service.update(adminUser, 'evt-missing', { title: 'Missing' }),
    ).toThrow(new NotFoundException('Event not found'));
  });

  it('never overwrites id or organizerId even if extra fields are present', () => {
    const rawPayload = {
      id: 'evt-hacked',
      organizerId: 'user-999',
      title: 'Safe Update',
    } as any;

    const updated = service.update(org10, 'evt-101', rawPayload);

    expect(updated.id).toBe('evt-101');
    expect(updated.organizerId).toBe('user-10');
    expect(updated.title).toBe('Safe Update');
  });
});
