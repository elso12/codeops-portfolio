import { Injectable, NotFoundException } from '@nestjs/common';
import { Address, Customer } from '@prisma/client';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  async getCustomerByUserId(userId: string): Promise<Customer> {
    const customer = await this.prisma.customer.findUnique({
      where: { userId },
    });
    if (!customer) {
      throw new NotFoundException('Customer profile not found');
    }
    return customer;
  }

  async getMyProfile(
    userId: string,
  ): Promise<Customer & { addresses: Address[] }> {
    const customer = await this.prisma.customer.findUnique({
      where: { userId },
      include: { addresses: { orderBy: { createdAt: 'desc' } } },
    });
    if (!customer) {
      throw new NotFoundException('Customer profile not found');
    }
    return customer;
  }

  async updateMyProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<Customer> {
    const customer = await this.getCustomerByUserId(userId);
    return this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      },
    });
  }

  async listAddresses(userId: string): Promise<Address[]> {
    const customer = await this.getCustomerByUserId(userId);
    return this.prisma.address.findMany({
      where: { customerId: customer.id },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async createAddress(userId: string, dto: CreateAddressDto): Promise<Address> {
    const customer = await this.getCustomerByUserId(userId);

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault) {
        await tx.address.updateMany({
          where: { customerId: customer.id, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.address.create({
        data: {
          customerId: customer.id,
          label: dto.label,
          city: dto.city,
          subCity: dto.subCity,
          woreda: dto.woreda ?? null,
          streetLine: dto.streetLine,
          phone: dto.phone,
          isDefault: dto.isDefault ?? false,
        },
      });
    });
  }

  async updateAddress(
    userId: string,
    addressId: string,
    dto: UpdateAddressDto,
  ): Promise<Address> {
    const customer = await this.getCustomerByUserId(userId);

    // 404-not-403 ownership check: query scoped by customerId
    const existing = await this.prisma.address.findFirst({
      where: { id: addressId, customerId: customer.id },
    });
    if (!existing) {
      throw new NotFoundException('Address not found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isDefault === true) {
        await tx.address.updateMany({
          where: {
            customerId: customer.id,
            isDefault: true,
            id: { not: addressId },
          },
          data: { isDefault: false },
        });
      }

      return tx.address.update({
        where: { id: addressId },
        data: {
          ...(dto.label !== undefined ? { label: dto.label } : {}),
          ...(dto.city !== undefined ? { city: dto.city } : {}),
          ...(dto.subCity !== undefined ? { subCity: dto.subCity } : {}),
          ...(dto.woreda !== undefined ? { woreda: dto.woreda } : {}),
          ...(dto.streetLine !== undefined
            ? { streetLine: dto.streetLine }
            : {}),
          ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
          ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
        },
      });
    });
  }

  async deleteAddress(
    userId: string,
    addressId: string,
  ): Promise<{ deleted: boolean }> {
    const customer = await this.getCustomerByUserId(userId);

    // 404-not-403 ownership check
    const existing = await this.prisma.address.findFirst({
      where: { id: addressId, customerId: customer.id },
    });
    if (!existing) {
      throw new NotFoundException('Address not found');
    }

    await this.prisma.address.delete({ where: { id: addressId } });
    return { deleted: true };
  }
}
