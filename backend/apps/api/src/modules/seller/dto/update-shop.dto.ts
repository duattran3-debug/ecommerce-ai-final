import { PartialType } from '@nestjs/swagger';
import { RegisterSellerDto } from './register-seller.dto';

// status / userId are not here: a seller cannot approve or reassign their own shop.
export class UpdateShopDto extends PartialType(RegisterSellerDto) {}
