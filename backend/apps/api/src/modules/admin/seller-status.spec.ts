import { canTransition, SELLER_STATUSES } from './seller-status';

describe('seller status transitions (design 5.3)', () => {
  const valid = new Set(['pending>active', 'active>locked', 'locked>active']);
  for (const from of SELLER_STATUSES) {
    for (const to of SELLER_STATUSES) {
      const ok = valid.has(`${from}>${to}`);
      it(`${from} -> ${to} is ${ok ? 'allowed' : 'rejected'}`, () => {
        expect(canTransition(from, to)).toBe(ok);
      });
    }
  }
});
