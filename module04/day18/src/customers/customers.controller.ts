import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Address, Customer } from '@prisma/client';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { CustomersService } from './customers.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

@ApiTags('Customers')
@ApiBearerAuth()
@Controller('customers/me')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @ApiOperation({ summary: 'Get authenticated customer profile & addresses' })
  getMyProfile(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<Customer & { addresses: Address[] }> {
    return this.customersService.getMyProfile(user.userId);
  }

  @Patch()
  @ApiOperation({ summary: 'Update authenticated customer profile' })
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<Customer> {
    return this.customersService.updateMyProfile(user.userId, dto);
  }

  @Get('addresses')
  @ApiOperation({ summary: 'List customer delivery addresses' })
  listAddresses(@CurrentUser() user: AuthenticatedUser): Promise<Address[]> {
    return this.customersService.listAddresses(user.userId);
  }

  @Post('addresses')
  @ApiOperation({ summary: 'Create a new delivery address' })
  createAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAddressDto,
  ): Promise<Address> {
    return this.customersService.createAddress(user.userId, dto);
  }

  @Patch('addresses/:id')
  @ApiOperation({ summary: 'Update a delivery address (404 if not owned)' })
  updateAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAddressDto,
  ): Promise<Address> {
    return this.customersService.updateAddress(user.userId, id, dto);
  }

  @Delete('addresses/:id')
  @ApiOperation({ summary: 'Delete a delivery address (404 if not owned)' })
  deleteAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ deleted: boolean }> {
    return this.customersService.deleteAddress(user.userId, id);
  }
}
