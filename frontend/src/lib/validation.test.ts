import { describe, expect, it } from 'vitest';
import { hasErrors, validateAddress, validateProduct, validateRegister } from './validation';

describe('validation mirrors backend DTOs', () => {
  it('register: requires 8+ char password, valid email, optional phone format', () => {
    expect(validateRegister({ email: 'a@b.co', password: '12345678', fullName: 'A', phone: '' })).toEqual({});
    const e = validateRegister({ email: 'bad', password: '123', fullName: ' ', phone: 'abc' });
    expect(Object.keys(e).sort()).toEqual(['email', 'fullName', 'password', 'phone']);
  });
  it('address: all fields required', () => {
    const e = validateAddress({ receiverName: '', phone: '0901234567', line1: 'x', ward: 'x', district: 'x', city: 'x' });
    expect(e).toEqual({ receiverName: 'Bắt buộc' });
  });
  it('product: integer VND price and stock within limits, http(s) images', () => {
    const ok = { name: 'A', price: '1000', stockQty: '3', categoryId: 'c', images: ['https://x.io/a.png'] };
    expect(hasErrors(validateProduct(ok))).toBe(false);
    expect(validateProduct({ ...ok, price: '10.5' }).price).toBeDefined();
    expect(validateProduct({ ...ok, price: '2000000000' }).price).toBeDefined();
    expect(validateProduct({ ...ok, stockQty: '-1' }).stockQty).toBeDefined();
    expect(validateProduct({ ...ok, images: ['ftp://x'] }).images).toBeDefined();
    expect(validateProduct({ ...ok, images: Array(11).fill('https://x.io/a.png') }).images).toBeDefined();
  });
});
