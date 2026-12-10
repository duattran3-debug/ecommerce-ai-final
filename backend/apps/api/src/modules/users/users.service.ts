import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { UpdateMeDto } from './dto/update-me.dto';
import { PUBLIC_USER_SELECT } from './user.select';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: PUBLIC_USER_SELECT,
    });
    // A valid token for a user that no longer exists is simply not authenticated.
    if (!user) throw new UnauthorizedException('User no longer exists');
    return user;
  }

  async updateMe(userId: string, dto: UpdateMeDto) {
    await this.getMe(userId);
    return this.prisma.user.update({
      where: { id: userId },
      data: { fullName: dto.fullName, phone: dto.phone },
      select: PUBLIC_USER_SELECT,
    });
  }
}
