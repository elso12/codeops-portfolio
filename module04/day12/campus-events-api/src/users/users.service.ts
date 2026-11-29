import { Injectable, OnModuleInit } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { Role, User } from './interfaces/user.interface';

@Injectable()
export class UsersService implements OnModuleInit {
  private users: User[] = [];

  async onModuleInit(): Promise<void> {
    if (this.users.length > 0) return;

    const defaultPasswordHash = await bcrypt.hash('Password123!', 10);

    this.users = [
      {
        id: 'usr-admin-1',
        email: 'admin@campus.edu',
        name: 'Campus Admin',
        passwordHash: defaultPasswordHash,
        roles: ['admin'],
        refreshHash: null,
      },
      {
        id: 'usr-org-1',
        email: 'organizer1@campus.edu',
        name: 'Alice Organizer',
        passwordHash: defaultPasswordHash,
        roles: ['organizer'],
        refreshHash: null,
      },
      {
        id: 'usr-org-2',
        email: 'organizer2@campus.edu',
        name: 'Bob Organizer',
        passwordHash: defaultPasswordHash,
        roles: ['organizer'],
        refreshHash: null,
      },
      {
        id: 'usr-stu-1',
        email: 'student@campus.edu',
        name: 'Carol Student',
        passwordHash: defaultPasswordHash,
        roles: ['student'],
        refreshHash: null,
      },
    ];
  }

  async findByEmail(email: string): Promise<User | undefined> {
    return this.users.find(
      (user) => user.email.toLowerCase() === email.toLowerCase(),
    );
  }

  async findById(id: string): Promise<User | undefined> {
    return this.users.find((user) => user.id === id);
  }

  async create(data: {
    email: string;
    name?: string;
    passwordHash: string;
    roles?: Role[];
  }): Promise<User> {
    const user: User = {
      id: randomUUID(),
      email: data.email,
      name: data.name ?? data.email.split('@')[0],
      passwordHash: data.passwordHash,
      roles: data.roles ?? ['student'],
      refreshHash: null,
    };
    this.users.push(user);
    return user;
  }

  async setRefreshHash(id: string, refreshHash: string | null): Promise<void> {
    const user = await this.findById(id);
    if (user) {
      user.refreshHash = refreshHash;
    }
  }
}
