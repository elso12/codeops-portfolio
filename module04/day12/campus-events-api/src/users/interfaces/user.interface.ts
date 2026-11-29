export type Role = 'admin' | 'organizer' | 'student';

export interface User {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  roles: Role[];
  refreshHash: string | null;
}

export interface RequestUser {
  id: string;
  email: string;
  roles: Role[];
}
