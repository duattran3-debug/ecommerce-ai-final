import { Injectable, NotFoundException } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';

// Every query below filters by userId IN THE SERVICE: someone else's id behaves exactly like a missing id (404).
@Injectable()
export class AddressesService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.address.findMany({
      where: { userId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async findOne(userId: string, id: string) {
    const address = await this.prisma.address.findFirst({
      where: { id, userId },
    });
    if (!address) throw new NotFoundException('Address not found');
    return address;
  }

  create(userId: string, dto: CreateAddressDto) {
    return this.prisma.$transaction(async (tx) => {
      const count = await tx.address.count({ where: { userId } });
      const makeDefault = count === 0 || dto.isDefault === true;
      if (makeDefault)
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      return tx.address.create({
        data: { ...dto, userId, isDefault: makeDefault },
      });
    });
  }

  update(userId: string, id: string, dto: UpdateAddressDto) {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.address.findFirst({ where: { id, userId } });
      if (!current) throw new NotFoundException('Address not found');
      if (dto.isDefault === false && current.isDefault) {
        throw new AppException(
          400,
          'CANNOT_UNSET_DEFAULT',
          'Make another address the default instead',
        );
      }
      if (dto.isDefault === true && !current.isDefault) {
        await tx.address.updateMany({
          where: { userId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.address.update({ where: { id }, data: dto });
    });
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.address.findFirst({ where: { id, userId } });
      if (!current) throw new NotFoundException('Address not found');
      await tx.address.delete({ where: { id } });
      if (current.isDefault) {
        // Keep the "one default address" invariant: promote the most recent remaining address.
        const next = await tx.address.findFirst({
          where: { userId },
          orderBy: { createdAt: 'desc' },
        });
        if (next)
          await tx.address.update({
            where: { id: next.id },
            data: { isDefault: true },
          });
      }
    });
  }
}
