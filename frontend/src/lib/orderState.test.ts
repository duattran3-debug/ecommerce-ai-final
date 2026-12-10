import { describe, expect, it } from 'vitest';
import { isCancellable, nextStatuses } from './orderState';

describe('order state machine (BR-06)', () => {
  it('only allows forward steps, no skipping', () => {
    expect(nextStatuses('pending')).toEqual(['confirmed', 'cancelled']);
    expect(nextStatuses('packing')).toEqual(['shipping']);
    expect(nextStatuses('shipping')).toEqual(['delivered']);
  });
  it('has no exits from terminal states', () => {
    expect(nextStatuses('delivered')).toEqual([]);
    expect(nextStatuses('cancelled')).toEqual([]);
  });
  it('allows cancel only while pending or confirmed', () => {
    expect(isCancellable('pending')).toBe(true);
    expect(isCancellable('confirmed')).toBe(true);
    expect(isCancellable('packing')).toBe(false);
  });
});
