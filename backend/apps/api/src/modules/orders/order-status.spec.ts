import { deriveOrderStatus } from './order-status';

describe('deriveOrderStatus', () => {
  it.each([
    [['delivered'], 'completed'],
    [['delivered', 'delivered'], 'completed'],
    [['cancelled'], 'cancelled'],
    [['cancelled', 'cancelled'], 'cancelled'],
    [['pending'], 'processing'],
    [['delivered', 'cancelled'], 'processing'],
    [['delivered', 'shipping'], 'processing'],
    [['cancelled', 'pending'], 'processing'],
    [[], 'processing'],
  ] as const)('%j -> %s', (statuses, expected) => {
    expect(deriveOrderStatus(statuses)).toBe(expected);
  });
});
