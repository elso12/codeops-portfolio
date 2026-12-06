import { IsNotEmpty, IsString } from 'class-validator';

export class CreateSessionDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  startsAt: string;

  @IsString()
  @IsNotEmpty()
  endsAt: string;

  @IsString()
  @IsNotEmpty()
  room: string;
}
