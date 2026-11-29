import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpdateSessionDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  title?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  startsAt?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  endsAt?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  room?: string;
}
