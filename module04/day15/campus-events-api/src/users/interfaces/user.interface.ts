export type Role = 'ADMIN' | 'ORGANIZER' | 'STUDENT';

export interface User {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  refreshHash: string | null;
}

export interface RequestUser {
  id: string;
  role: Role;
}
