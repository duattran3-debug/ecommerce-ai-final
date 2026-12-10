import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentSeller } from '../../common/decorators/current-seller.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { SellerGuard } from '../../common/guards/seller.guard';
import type { SellerContext } from '../../common/types/seller.types';
import { CreateProductDto, ListMyProductsQuery, UpdateProductDto } from './dto/product.dto';
import { ProductsService } from './products.service';

@ApiTags('seller-products')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, SellerGuard) // seller role + ACTIVE shop (locked/pending shops get 403)
@Controller('seller/products')
export class SellerProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  list(@CurrentSeller() shop: SellerContext, @Query() q: ListMyProductsQuery) {
    return this.products.list(shop, q);
  }

  @Get(':id')
  findOne(@CurrentSeller() shop: SellerContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.products.findOne(shop, id);
  }

  @Post()
  create(@CurrentSeller() shop: SellerContext, @Body() dto: CreateProductDto) {
    return this.products.create(shop, dto);
  }

  @Patch(':id')
  update(@CurrentSeller() shop: SellerContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProductDto) {
    return this.products.update(shop, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentSeller() shop: SellerContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.products.remove(shop, id);
  }
}
