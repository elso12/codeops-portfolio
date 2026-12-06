import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'fs';
import { memoryStorage } from 'multer';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TimingInterceptor } from '../common/interceptors/timing.interceptor';
import { RequestUser } from '../users/interfaces/user.interface';
import { CreateEventDto } from './dto/create-event.dto';
import { CreateSessionDto } from './dto/create-session.dto';
import { FindEventsQueryDto } from './dto/find-events-query.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { UpdateSessionDto } from './dto/update-session.dto';
import { EventsService } from './events.service';
import {
  CampusEvent,
  PaginatedResponse,
  Session,
} from './interfaces/event.interface';

@ApiTags('events')
@ApiBearerAuth()
@UseInterceptors(TimingInterceptor)
@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  private validatePosterFile(file?: Express.Multer.File): void {
    if (!file || !file.buffer) {
      throw new BadRequestException('Poster file is required');
    }

    if (file.mimetype === 'image/jpeg') {
      const isJpeg =
        file.buffer.length >= 3 &&
        file.buffer[0] === 0xff &&
        file.buffer[1] === 0xd8 &&
        file.buffer[2] === 0xff;
      if (!isJpeg) {
        throw new BadRequestException('Invalid JPEG file signature');
      }
      return;
    }

    if (file.mimetype === 'image/png') {
      const isPng =
        file.buffer.length >= 4 &&
        file.buffer[0] === 0x89 &&
        file.buffer[1] === 0x50 &&
        file.buffer[2] === 0x4e &&
        file.buffer[3] === 0x47;
      if (!isPng) {
        throw new BadRequestException('Invalid PNG file signature');
      }
      return;
    }

    throw new BadRequestException(
      'Unsupported file type. Only image/jpeg and image/png are allowed.',
    );
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  @Roles('ADMIN', 'ORGANIZER', 'STUDENT')
  @ApiOperation({
    summary:
      'List campus events with filtering, sorting, and pagination (scoped by role & ownership)',
  })
  @ApiOkResponse({ description: 'Paginated list of accessible campus events' })
  @ApiBadRequestResponse({ description: 'Invalid query parameters' })
  findAll(
    @Query() query: FindEventsQueryDto,
    @CurrentUser() user: RequestUser,
    @Res({ passthrough: true }) res: Response,
  ): PaginatedResponse<CampusEvent> {
    const result = this.eventsService.findAll(query, user);
    res.header('X-Total-Count', result.total.toString());
    return result;
  }

  @Get('example')
  @Roles('ADMIN', 'ORGANIZER', 'STUDENT')
  @ApiOperation({ summary: 'Demonstrate ParseIntPipe parameter validation' })
  @ApiOkResponse({ description: 'Page received successfully' })
  @ApiBadRequestResponse({ description: 'Invalid integer input' })
  findPage(@Query('page', ParseIntPipe) page: number) {
    return {
      page,
      message: 'Page received successfully',
    };
  }

  @Get('upcoming')
  @Roles('ADMIN', 'ORGANIZER', 'STUDENT')
  @ApiOperation({ summary: 'List upcoming accessible campus events' })
  @ApiOkResponse({ description: 'Array of upcoming campus events' })
  findUpcoming(@CurrentUser() user: RequestUser): CampusEvent[] {
    return this.eventsService.findUpcoming(user);
  }

  @Get('published')
  @Roles('ADMIN', 'ORGANIZER', 'STUDENT')
  @ApiOperation({ summary: 'List published campus events' })
  @ApiOkResponse({ description: 'Array of published campus events' })
  findPublished(): CampusEvent[] {
    return this.eventsService.findPublished();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  @Roles('ADMIN', 'ORGANIZER', 'STUDENT')
  @ApiOperation({ summary: 'Get a single campus event by ID' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Campus event details' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): CampusEvent {
    return this.eventsService.findOneForUser(id, user);
  }

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new campus event (admin or organizer; organizerId set from JWT)',
  })
  @ApiCreatedResponse({ description: 'Campus event successfully created' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid JWT' })
  @ApiForbiddenResponse({ description: 'Students cannot create events' })
  @ApiBadRequestResponse({ description: 'Validation failed' })
  @ApiConflictResponse({ description: 'Conflicting campus event schedule' })
  create(
    @Body() createEventDto: CreateEventDto,
    @CurrentUser() user: RequestUser,
  ): CampusEvent {
    return this.eventsService.create(user, createEventDto);
  }

  @Patch(':id')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @ApiOperation({ summary: 'Update an event (admin or owning organizer)' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Campus event updated' })
  @ApiForbiddenResponse({ description: 'Not authorized to manage this event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  update(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() updateEventDto: UpdateEventDto,
  ): Promise<CampusEvent> {
    return this.eventsService.update(user, id, updateEventDto);
  }

  @Patch(':id/publish')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @ApiOperation({ summary: 'Publish an event (admin or owning organizer)' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Campus event published' })
  @ApiForbiddenResponse({ description: 'Not authorized to publish this event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  publish(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
  ): CampusEvent {
    return this.eventsService.publish(user, id, true);
  }

  @Delete(':id')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @ApiOperation({ summary: 'Delete an event (admin or owning organizer)' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Campus event deleted' })
  @ApiForbiddenResponse({ description: 'Not authorized to delete this event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  remove(@CurrentUser() user: RequestUser, @Param('id') id: string) {
    return this.eventsService.remove(user, id);
  }

  @Post(':id/poster')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Upload an event poster (admin or owning organizer)' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiCreatedResponse({ description: 'Poster uploaded successfully' })
  @ApiBadRequestResponse({ description: 'Invalid or missing image file' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  uploadPoster(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ): { eventId: string; posterFile: string } {
    this.validatePosterFile(file);
    return this.eventsService.uploadPoster(user, id, file);
  }

  @Get(':id/poster')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Download an event poster if authorized to view' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Poster image stream' })
  @ApiNotFoundResponse({ description: 'Poster not found' })
  getPoster(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): StreamableFile {
    const { filePath, contentType } = this.eventsService.getPosterPath(user, id);
    res.setHeader('Content-Type', contentType);
    return new StreamableFile(createReadStream(filePath));
  }

  @Get(':id/sessions')
  @UseGuards(JwtAuthGuard)
  @Roles('ADMIN', 'ORGANIZER', 'STUDENT')
  @ApiOperation({ summary: 'List all sessions for a specific campus event' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Array of sessions for the event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  findSessions(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Session[] {
    return this.eventsService.findSessionsByEvent(id, user);
  }

  @Get(':id/sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @Roles('ADMIN', 'ORGANIZER', 'STUDENT')
  @ApiOperation({ summary: 'Get a specific session within a campus event' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiOkResponse({ description: 'Session details' })
  @ApiNotFoundResponse({ description: 'Campus event or session not found' })
  findOneSession(
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: RequestUser,
  ): Session {
    return this.eventsService.findOneSession(id, sessionId, user);
  }

  @Post(':id/sessions')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a session for an event (admin or owning organizer)',
  })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiCreatedResponse({ description: 'Session created' })
  @ApiForbiddenResponse({ description: 'Not authorized to manage sessions for this event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  createSession(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Body() createSessionDto: CreateSessionDto,
  ): Session {
    return this.eventsService.createSession(user, id, createSessionDto);
  }

  @Patch(':id/sessions/:sessionId')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @ApiOperation({
    summary: 'Update a session for an event (admin or owning organizer)',
  })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiOkResponse({ description: 'Session updated' })
  @ApiForbiddenResponse({ description: 'Not authorized to manage sessions for this event' })
  @ApiNotFoundResponse({ description: 'Campus event or session not found' })
  updateSession(
    @CurrentUser() user: RequestUser,
    @Param('id') eventId: string,
    @Param('sessionId') sessionId: string,
    @Body() updateSessionDto: UpdateSessionDto,
  ): Session {
    return this.eventsService.updateSession(
      user,
      eventId,
      sessionId,
      updateSessionDto,
    );
  }

  @Delete(':id/sessions/:sessionId')
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN', 'ORGANIZER')
  @ApiOperation({
    summary: 'Delete a session from an event (admin or owning organizer)',
  })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiOkResponse({ description: 'Session deleted' })
  @ApiForbiddenResponse({ description: 'Not authorized to manage sessions for this event' })
  @ApiNotFoundResponse({ description: 'Campus event or session not found' })
  removeSession(
    @CurrentUser() user: RequestUser,
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
  ) {
    return this.eventsService.removeSession(user, id, sessionId);
  }
}
