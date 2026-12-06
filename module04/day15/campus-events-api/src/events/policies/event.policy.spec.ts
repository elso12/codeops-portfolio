import { RequestUser } from '../../users/interfaces/user.interface';
import { CampusEvent } from '../interfaces/event.interface';
import { EventPolicy } from './event.policy';

describe('EventPolicy', () => {
  let policy: EventPolicy;

  const adminUser: RequestUser = { id: 'user-1', role: 'ADMIN' };
  const ownerOrganizer: RequestUser = { id: 'user-10', role: 'ORGANIZER' };
  const otherOrganizer: RequestUser = { id: 'user-20', role: 'ORGANIZER' };
  const studentUser: RequestUser = { id: 'user-30', role: 'STUDENT' };

  const publishedEvent: CampusEvent = {
    id: 'evt-101',
    title: 'Robotics Showcase',
    description: 'Robotics demos',
    location: 'Main Hall',
    eventDate: '2026-11-20T09:00:00.000Z',
    category: 'technology',
    isPublished: true,
    organizerId: 'user-10',
  };

  const unpublishedEvent: CampusEvent = {
    ...publishedEvent,
    id: 'evt-102',
    title: 'Draft Event',
    isPublished: false,
  };

  beforeEach(() => {
    policy = new EventPolicy();
  });

  describe('canManage', () => {
    it('returns true for ADMIN on any event', () => {
      expect(policy.canManage(adminUser, publishedEvent)).toBe(true);
      expect(policy.canManage(adminUser, unpublishedEvent)).toBe(true);
    });

    it('returns true for ORGANIZER on their own event', () => {
      expect(policy.canManage(ownerOrganizer, publishedEvent)).toBe(true);
      expect(policy.canManage(ownerOrganizer, unpublishedEvent)).toBe(true);
    });

    it("returns false for ORGANIZER on another user's event", () => {
      expect(policy.canManage(otherOrganizer, publishedEvent)).toBe(false);
      expect(policy.canManage(otherOrganizer, unpublishedEvent)).toBe(false);
    });

    it('returns false for STUDENT on any event', () => {
      expect(policy.canManage(studentUser, publishedEvent)).toBe(false);
      expect(policy.canManage(studentUser, unpublishedEvent)).toBe(false);
    });
  });

  describe('canView', () => {
    describe('published event', () => {
      it.each([
        ['ADMIN', adminUser],
        ['owning ORGANIZER', ownerOrganizer],
        ['non-owning ORGANIZER', otherOrganizer],
        ['STUDENT', studentUser],
      ])('returns true for %s', (_label, user) => {
        expect(policy.canView(user, publishedEvent)).toBe(true);
      });
    });

    describe('unpublished event', () => {
      it('returns true for ADMIN', () => {
        expect(policy.canView(adminUser, unpublishedEvent)).toBe(true);
      });

      it('returns true for owning ORGANIZER', () => {
        expect(policy.canView(ownerOrganizer, unpublishedEvent)).toBe(true);
      });

      it('returns false for non-owning ORGANIZER', () => {
        expect(policy.canView(otherOrganizer, unpublishedEvent)).toBe(false);
      });

      it('returns false for STUDENT', () => {
        expect(policy.canView(studentUser, unpublishedEvent)).toBe(false);
      });
    });
  });
});
