import {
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
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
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
import { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { TimingInterceptor } from '../common/interceptors/timing.interceptor';
import { RequestUser } from '../users/interfaces/user.interface';
import { CreateEventDto } from './dto/create-event.dto';
import { CreateSessionDto } from './dto/create-session.dto';
import { FindEventsQueryDto } from './dto/find-events-query.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { UpdateSessionDto } from './dto/update-session.dto';
import { EventsService } from './events.service';
import { EventOwnershipGuard } from './guards/event-ownership.guard';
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

  @Get()
  @Roles('admin', 'organizer', 'student')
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
  @Roles('admin', 'organizer', 'student')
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
  @Roles('admin', 'organizer', 'student')
  @ApiOperation({ summary: 'List upcoming accessible campus events' })
  @ApiOkResponse({ description: 'Array of upcoming campus events' })
  findUpcoming(@CurrentUser() user: RequestUser): CampusEvent[] {
    return this.eventsService.findUpcoming(user);
  }

  @Get('published')
  @Roles('admin', 'organizer', 'student')
  @ApiOperation({ summary: 'List published campus events' })
  @ApiOkResponse({ description: 'Array of published campus events' })
  findPublished(): CampusEvent[] {
    return this.eventsService.findPublished();
  }

  @Get(':id')
  @Roles('admin', 'organizer', 'student')
  @ApiOperation({ summary: 'Get a single campus event by ID' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Campus event details' })
  @ApiForbiddenResponse({ description: 'Unpublished event belongs to another organizer' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  findOne(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): CampusEvent {
    return this.eventsService.findOneForUser(id, user);
  }

  @Post()
  @Roles('admin', 'organizer')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a new campus event (admin or organizer; ownerId set from JWT)',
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
    return this.eventsService.create(createEventDto, user.id);
  }

  @Patch(':id')
  @Roles('admin', 'organizer')
  @UseGuards(EventOwnershipGuard)
  @ApiOperation({ summary: 'Update an event (admin or owning organizer)' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Campus event updated' })
  @ApiForbiddenResponse({ description: 'Not authorized to manage this event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  update(
    @Param('id') id: string,
    @Body() updateEventDto: UpdateEventDto,
  ): CampusEvent {
    return this.eventsService.update(id, updateEventDto);
  }

  @Patch(':id/publish')
  @Roles('admin', 'organizer')
  @UseGuards(EventOwnershipGuard)
  @ApiOperation({ summary: 'Publish an event (admin or owning organizer)' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Campus event published' })
  @ApiForbiddenResponse({ description: 'Not authorized to publish this event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  publish(@Param('id') id: string): CampusEvent {
    return this.eventsService.publish(id, true);
  }

  @Delete(':id')
  @Roles('admin', 'organizer')
  @UseGuards(EventOwnershipGuard)
  @ApiOperation({ summary: 'Delete an event (admin or owning organizer)' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Campus event deleted' })
  @ApiForbiddenResponse({ description: 'Not authorized to delete this event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  remove(@Param('id') id: string) {
    return this.eventsService.remove(id);
  }

  @Get(':id/sessions')
  @Roles('admin', 'organizer', 'student')
  @ApiOperation({ summary: 'List all sessions for a specific campus event' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiOkResponse({ description: 'Array of sessions for the event' })
  @ApiForbiddenResponse({ description: 'Unpublished event belongs to another organizer' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  findSessions(
    @Param('id') id: string,
    @CurrentUser() user: RequestUser,
  ): Session[] {
    return this.eventsService.findSessionsByEvent(id, user);
  }

  @Get(':id/sessions/:sessionId')
  @Roles('admin', 'organizer', 'student')
  @ApiOperation({ summary: 'Get a specific session within a campus event' })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiOkResponse({ description: 'Session details' })
  @ApiForbiddenResponse({ description: 'Unpublished event belongs to another organizer' })
  @ApiNotFoundResponse({ description: 'Campus event or session not found' })
  findOneSession(
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
    @CurrentUser() user: RequestUser,
  ): Session {
    return this.eventsService.findOneSession(id, sessionId, user);
  }

  @Post(':id/sessions')
  @Roles('admin', 'organizer')
  @UseGuards(EventOwnershipGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Create a session for an event (admin or owning organizer)',
  })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiCreatedResponse({ description: 'Session created' })
  @ApiForbiddenResponse({ description: 'Not authorized to manage sessions for this event' })
  @ApiNotFoundResponse({ description: 'Campus event not found' })
  createSession(
    @Param('id') id: string,
    @Body() createSessionDto: CreateSessionDto,
  ): Session {
    return this.eventsService.createSession(id, createSessionDto);
  }

  @Patch(':id/sessions/:sessionId')
  @Roles('admin', 'organizer')
  @UseGuards(EventOwnershipGuard)
  @ApiOperation({
    summary: 'Update a session for an event (admin or owning organizer)',
  })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiOkResponse({ description: 'Session updated' })
  @ApiForbiddenResponse({ description: 'Not authorized to manage sessions for this event' })
  @ApiNotFoundResponse({ description: 'Campus event or session not found' })
  updateSession(
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
    @Body() updateSessionDto: UpdateSessionDto,
  ): Session {
    return this.eventsService.updateSession(id, sessionId, updateSessionDto);
  }

  @Delete(':id/sessions/:sessionId')
  @Roles('admin', 'organizer')
  @UseGuards(EventOwnershipGuard)
  @ApiOperation({
    summary: 'Delete a session from an event (admin or owning organizer)',
  })
  @ApiParam({ name: 'id', description: 'Campus event ID' })
  @ApiParam({ name: 'sessionId', description: 'Session ID' })
  @ApiOkResponse({ description: 'Session deleted' })
  @ApiForbiddenResponse({ description: 'Not authorized to manage sessions for this event' })
  @ApiNotFoundResponse({ description: 'Campus event or session not found' })
  removeSession(
    @Param('id') id: string,
    @Param('sessionId') sessionId: string,
  ) {
    return this.eventsService.removeSession(id, sessionId);
  }
}
