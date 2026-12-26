export type AuthUser = {
  id: string;
  email?: string | null;
  displayName?: string | null;
};

export type ToolEvent = {
  name: string;
  status: "success" | "error";
  summary: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "model";
  text: string;
  toolEvents?: ToolEvent[];
};

export type PendingOrder = {
  preview: Record<string, unknown>;
  expiresAt: string;
  requiresAdditionalConfirmation: boolean;
};

export type ChatResponse = {
  message: string;
  toolEvents: ToolEvent[];
  pendingOrder: PendingOrder | null;
};

export type CartItem = {
  id: string;
  quantity: number;
  unitPrice: number;
  dish: {
    id: string;
    name: string;
  };
};

export type Cart = {
  id: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen?: boolean;
  } | null;
  items: CartItem[];
  subtotal: number;
  itemCount: number;
};
