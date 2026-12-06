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
        id: 'user-1',
        email: 'admin@campusfair.edu',
        name: 'Campus Admin',
        passwordHash: defaultPasswordHash,
        role: 'ADMIN',
        refreshHash: null,
      },
      {
        id: 'user-10',
        email: 'org10@campusfair.edu',
        name: 'Organizer 10',
        passwordHash: defaultPasswordHash,
        role: 'ORGANIZER',
        refreshHash: null,
      },
      {
        id: 'user-20',
        email: 'org20@campusfair.edu',
        name: 'Organizer 20',
        passwordHash: defaultPasswordHash,
        role: 'ORGANIZER',
        refreshHash: null,
      },
      {
        id: 'user-30',
        email: 'student30@campusfair.edu',
        name: 'Student 30',
        passwordHash: defaultPasswordHash,
        role: 'STUDENT',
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
    role?: Role;
  }): Promise<User> {
    const user: User = {
      id: randomUUID(),
      email: data.email,
      name: data.name ?? data.email.split('@')[0],
      passwordHash: data.passwordHash,
      role: data.role ?? 'STUDENT',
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
