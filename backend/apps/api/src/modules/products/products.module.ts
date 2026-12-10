import { Module } from '@nestjs/common';
import { SellerProductsController } from './seller-products.controller';
import { ProductsService } from './products.service';

@Module({ controllers: [SellerProductsController], providers: [ProductsService], exports: [ProductsService] })
export class ProductsModule {}
