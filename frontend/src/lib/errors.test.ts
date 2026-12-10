import { AxiosError, type AxiosResponse } from 'axios';
import { describe, expect, it } from 'vitest';
import { toAppError } from './errors';

const httpError = (status: number, data: unknown) =>
  new AxiosError('x', 'ERR', undefined, undefined, { status, data } as AxiosResponse);

describe('toAppError', () => {
  it('maps known backend codes to Vietnamese messages', () => {
    expect(toAppError(httpError(409, { code: 'OUT_OF_STOCK', message: 'en' }))).toMatchObject({ status: 409, code: 'OUT_OF_STOCK', message: 'Sản phẩm đã hết hàng.' });
  });
  it('appends validation details', () => {
    expect(toAppError(httpError(400, { code: 'VALIDATION_ERROR', message: 'm', details: ['a must be x'] })).message).toContain('a must be x');
  });
  it('falls back to backend message for unknown codes', () => {
    expect(toAppError(httpError(418, { code: 'TEAPOT', message: 'short and stout' })).message).toBe('short and stout');
  });
  it('reports network failures (no response)', () => {
    expect(toAppError(new AxiosError('boom')).code).toBe('NETWORK_ERROR');
  });
});
