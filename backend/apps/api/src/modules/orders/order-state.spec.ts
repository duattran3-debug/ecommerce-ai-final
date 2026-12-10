import {
  CANCELLABLE_STATUSES,
  SELLER_ORDER_STATUSES,
  canTransition,
} from './order-state';

const VALID = new Set([
  'pending>confirmed',
  'confirmed>packing',
  'packing>shipping',
  'shipping>delivered',
  'pending>cancelled',
  'confirmed>cancelled',
]);

describe('canTransition (every pair)', () => {
  for (const from of SELLER_ORDER_STATUSES) {
    for (const to of SELLER_ORDER_STATUSES) {
      const expected = VALID.has(`${from}>${to}`);
      it(`${from} -> ${to} is ${expected ? 'allowed' : 'rejected'}`, () => {
        expect(canTransition(from, to)).toBe(expected);
      });
    }
  }
  it('cancellable statuses are exactly pending and confirmed', () => {
    expect([...CANCELLABLE_STATUSES]).toEqual(['pending', 'confirmed']);
  });
});
