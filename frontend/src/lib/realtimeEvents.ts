// Socket event names from the backend (docs/INTERFACES.md, Day 9).
export const RT = {
  notification: 'notification',
  orderCreated: 'order.created',
  orderStatusChanged: 'order.status_changed',
  paymentUpdated: 'payment.updated',
  cartUpdatedByAi: 'cart.updated_by_ai',
  shopChatMessage: 'shop_chat.message',
} as const;
