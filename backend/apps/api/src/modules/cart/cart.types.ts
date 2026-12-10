export const MAX_LINE_QUANTITY = 99;

/** Who is changing the cart. 'ai' = the shopping assistant acting for the user (audited + event, BR-07). */
export type CartActor = 'user' | 'ai';

export const CART_UPDATED_BY_AI = 'cart.updated_by_ai';

export interface CartUpdatedByAiEvent {
  userId: string;
  action: 'add' | 'update' | 'remove' | 'clear';
  productId?: string;
  itemId?: string;
  quantity?: number; // resulting quantity of the line (add / update)
}

export interface CartLine {
  id: string; // cart_items.id (use it for PATCH / DELETE)
  productId: string;
  name: string;
  slug: string;
  brand: string | null;
  imageUrl: string | null;
  unitPrice: number; // CURRENT price (BR-05), VND
  quantity: number;
  lineTotal: number; // unitPrice * quantity
  stockQty: number; // CURRENT stock
  unavailable: boolean; // product not active / deleted / shop not active: cannot be ordered
  insufficientStock: boolean; // available, but stockQty < quantity
}

export interface CartGroup {
  seller: { id: string; shopName: string; province: string };
  items: CartLine[];
  subtotal: number; // sum of lineTotal of the NON-unavailable items
}

export interface CartView {
  groups: CartGroup[];
  itemCount: number; // number of lines
  totalQuantity: number; // sum of quantities
  subtotal: number; // sum of group subtotals
  hasIssues: boolean; // any line unavailable or insufficientStock -> checkout would be refused
}
