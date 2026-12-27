
"use client";

import { Fragment, useRef, useState, type FormEvent } from "react";
import {
  Bot,
  ChevronRight,
  CircleUserRound,
  Menu,
  Minus,
  Plus,
  Send,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";

import { useCart } from "@/hooks/useCart";
import { useChat } from "@/hooks/useChat";
import type { AuthUser } from "@/types";

type Props = {
  user: AuthUser | null;
  onLogout: () => Promise<{ ok: boolean; error: string }>;
};

type ConfirmationResponse = {
  success?: boolean;
  requiresAdditionalApproval?: boolean;
  message?: string;
  error?: string;
};

type UnknownRecord = Record<string, unknown>;

const prompts = [
  "Find a highly rated dinner nearby",
  "Plan a vegetarian meal under ₹800",
  "What’s good for a quick lunch?",
];

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined) return "Not available";

  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  return "Not available";
}

function formatCurrency(value: unknown): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Not available";
  }

  return `₹${value.toLocaleString("en-IN")}`;
}

function getPreviewRestaurant(preview: UnknownRecord): string {
  const restaurant = preview.restaurant;

  if (typeof restaurant === "string") return restaurant;

  if (isRecord(restaurant) && typeof restaurant.name === "string") {
    return restaurant.name;
  }

  return "Restaurant";
}

function getPreviewItems(preview: UnknownRecord): UnknownRecord[] {
  if (!Array.isArray(preview.items)) return [];

  return preview.items.filter(isRecord);
}

function getItemName(item: UnknownRecord): string {
  for (const key of ["name", "dishName", "title"]) {
    if (typeof item[key] === "string") return item[key] as string;
  }

  return "Dish";
}

function formatExpiry(value: string): string {
  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) return "Expiry unavailable";

  return new Date(timestamp).toLocaleString();
}

function renderInlineMarkdown(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }

    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }

    return <Fragment key={index}>{part}</Fragment>;
  });
}

export function AppShell({ user, onLogout }: Props) {
  const [draft, setDraft] = useState("");
  const [leftOpen, setLeftOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  const [approvalStage, setApprovalStage] = useState<
    "idle" | "first" | "additional" | "submitting"
  >("idle");

  const [actionError, setActionError] = useState("");
  const [confirmationSuccess, setConfirmationSuccess] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const [logoutLoading, setLogoutLoading] = useState(false);

  const submittingConfirmationRef = useRef(false);
  const discardingPendingOrderRef = useRef(false);

  const cart = useCart(true);
  const chat = useChat(cart.refresh);

  const hasPendingOrder = chat.pendingOrder !== null;
  const busy = chat.loading || approvalStage === "submitting";

  async function logout() {
    if (logoutLoading) return;

    setLogoutError("");
    setLogoutLoading(true);

    try {
      const result = await onLogout();

      if (!result.ok) {
        setLogoutError(result.error);
      }
    } catch {
      setLogoutError("Unable to log out. Please try again.");
    } finally {
      setLogoutLoading(false);
    }
  }

  async function discardPendingOrder(): Promise<boolean> {
    if (discardingPendingOrderRef.current) return false;

    discardingPendingOrderRef.current = true;
    setActionError("");

    try {
      const response = await fetch("/api/chat/pending-order", {
        method: "DELETE",
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.message ?? data.error ?? "Unable to discard the pending order.",
        );
      }

      chat.clear();
      setApprovalStage("idle");
      setActionError("");
      setConfirmationSuccess("");

      return true;
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? caught.message
          : "Unable to discard the pending order.",
      );

      return false;
    } finally {
      discardingPendingOrderRef.current = false;
    }
  }

  async function newChat() {
    const discarded = await discardPendingOrder();

    if (!discarded) return;

    setDraft("");
    setLeftOpen(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      !draft.trim() ||
      busy ||
      hasPendingOrder
    ) {
      return;
    }

    const message = draft;
    setDraft("");
    setActionError("");
    setConfirmationSuccess("");

    void chat.send(message);
  }

  async function confirmOrder(additionalApproval = false) {
    if (
      submittingConfirmationRef.current ||
      !chat.pendingOrder
    ) {
      return;
    }

    submittingConfirmationRef.current = true;
    setApprovalStage("submitting");
    setActionError("");

    try {
      const response = await fetch("/api/chat/confirm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          approve: true,
          ...(additionalApproval ? { additionalApproval: true } : {}),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as ConfirmationResponse;

      if (!response.ok) {
        throw new Error(
          data.message ?? data.error ?? "Unable to confirm the order.",
        );
      }

      if (data.requiresAdditionalApproval === true) {
        if (!chat.pendingOrder.requiresAdditionalConfirmation) {
          throw new Error("Unexpected additional approval request.");
        }

        setApprovalStage("additional");
        return;
      }

      if (data.success === true) {
        setConfirmationSuccess(
          data.message ?? "Your order has been placed successfully.",
        );

        setApprovalStage("idle");
        chat.clearPendingOrder();

        // The Commerce API empties the cart after successful placement.
        await cart.refresh();

        return;
      }

      throw new Error("Unexpected response while confirming the order.");
    } catch (caught) {
      setActionError(
        caught instanceof Error
          ? caught.message
          : "Unable to confirm the order.",
      );

      setApprovalStage("idle");
    } finally {
      submittingConfirmationRef.current = false;
    }
  }

  const displayName =
    typeof user?.displayName === "string" && user.displayName.trim()
      ? user.displayName
      : "Genie user";

  const cartItems = cart.cart.items ?? [];

  const preview = chat.pendingOrder?.preview ?? {};
  const previewItems = getPreviewItems(preview);

  const isAdditionalApproval =
    chat.pendingOrder?.requiresAdditionalConfirmation === true;

  const canSendMessage =
    !busy && !hasPendingOrder && Boolean(draft.trim());

  return (
    <div className="app-shell">
      <aside className={`sidebar ${leftOpen ? "open" : ""}`}>
        <div className="sidebar-head">
          <div className="brand-mark">
            <Bot size={21} />
          </div>

          <strong>Twiggy Genie</strong>

          <button
            className="icon-button sidebar-close"
            type="button"
            aria-label="Close navigation"
            onClick={() => setLeftOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <button
          className="new-chat"
          type="button"
          disabled={busy}
          onClick={() => void newChat()}
        >
          <Plus size={18} />
          New chat
        </button>

        <nav aria-label="Primary">
          <button
            className="nav-item active"
            type="button"
            aria-current="page"
          >
            <Bot size={18} />
            Genie chat
          </button>

          <button
            className="nav-item"
            type="button"
            onClick={() => setCartOpen(true)}
          >
            <ShoppingBag size={18} />
            Cart
            <span>{cart.cart.itemCount ?? 0}</span>
          </button>
        </nav>

        <div className="sidebar-profile">
          <CircleUserRound size={34} />

          <div>
            <strong>{displayName}</strong>
            <small>{user?.email ?? ""}</small>
          </div>

          <button
            type="button"
            disabled={logoutLoading}
            onClick={() => void logout()}
            aria-label="Log out"
          >
            {logoutLoading ? "Logging out…" : "Log out"}
          </button>

          {logoutError && (
            <small className="form-error" role="alert">
              {logoutError}
            </small>
          )}
        </div>
      </aside>

      <main className="conversation">
        <header className="mobile-header">
          <button
            className="icon-button"
            type="button"
            aria-label="Open navigation"
            onClick={() => setLeftOpen(true)}
          >
            <Menu />
          </button>

          <strong>Twiggy Genie</strong>

          <button
            className="icon-button"
            type="button"
            aria-label="Open cart"
            onClick={() => setCartOpen(true)}
          >
            <ShoppingBag />
          </button>
        </header>

        {chat.messages.length === 0 ? (
          <section className="welcome">
            <div className="welcome-icon">
              <Bot size={28} />
            </div>

            <h1>What are we craving?</h1>

            <p>
              Tell me your mood, diet, budget or occasion. I’ll help you find
              and order the right food.
            </p>

            <div className="prompt-grid">
              {prompts.map((prompt) => (
                <button
                  type="button"
                  key={prompt}
                  disabled={busy || hasPendingOrder}
                  onClick={() => {
                    setDraft("");
                    setActionError("");
                    void chat.send(prompt);
                  }}
                >
                  {prompt}
                  <ChevronRight size={17} />
                </button>
              ))}
            </div>
          </section>
        ) : (
          <section className="messages" aria-live="polite">
            {chat.messages.map((message) => (
              <div
                key={message.id}
                className={`message ${message.role}`}
              >
                {message.role === "model" && (
                  <div className="message-avatar">
                    <Bot size={17} />
                  </div>
                )}

                <div className="bubble">
                  {message.toolEvents && message.toolEvents.length > 0 && (
                    <div className="tool-events">
                      {message.toolEvents.map((event, index) => (
                        <div
                          key={`${event.name}-${index}`}
                          className={event.status}
                        >
                          <span>
                            {event.status === "success" ? "✓" : "!"}
                          </span>

                          <div>
                            <strong>{event.name}</strong>
                            <small>{event.summary}</small>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {message.role === "model" ? (
                    <div className="assistant-text">
                      {renderInlineMarkdown(message.text)}
                    </div>
                  ) : (
                    <p>{message.text}</p>
                  )}
                </div>
              </div>
            ))}

            {chat.loading && (
              <div className="message model">
                <div className="message-avatar">
                  <Bot size={17} />
                </div>

                <div className="bubble thinking">
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            )}

            {chat.error && (
              <div className="chat-error" role="alert">
                {chat.error}
              </div>
            )}

            <div ref={chat.endRef} />
          </section>
        )}

        {chat.pendingOrder && (
          <section
            className="order-preview"
            aria-labelledby="order-preview-title"
          >
            <div>
              <strong id="order-preview-title">Order preview</strong>

              <p>
                {isAdditionalApproval
                  ? "This order exceeds ₹2,000 and requires a separate additional approval."
                  : "Review the order details carefully before confirming."}
              </p>
            </div>

            <div className="preview-details">
              <div>
                <span>Restaurant</span>
                <strong>{getPreviewRestaurant(preview)}</strong>
              </div>

              {previewItems.length > 0 && (
                <div className="preview-items">
                  <strong>Items</strong>

                  {previewItems.map((item, index) => (
                    <div key={`${getItemName(item)}-${index}`}>
                      <span>
                        {getItemName(item)}
                        {typeof item.quantity === "number"
                          ? ` × ${item.quantity}`
                          : ""}
                      </span>

                      <strong>
                        {formatCurrency(
                          item.lineTotal ?? item.total ?? item.price,
                        )}
                      </strong>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <span>Subtotal</span>
                <strong>{formatCurrency(preview.subtotal)}</strong>
              </div>

              {preview.deliveryFee !== undefined && (
                <div>
                  <span>Delivery fee</span>
                  <strong>{formatCurrency(preview.deliveryFee)}</strong>
                </div>
              )}

              {preview.total !== undefined && (
                <div className="preview-total">
                  <span>Total</span>
                  <strong>{formatCurrency(preview.total)}</strong>
                </div>
              )}

              {preview.estimatedDeliveryMinutes !== undefined && (
                <div>
                  <span>Estimated delivery</span>
                  <strong>
                    {displayValue(preview.estimatedDeliveryMinutes)} minutes
                  </strong>
                </div>
              )}

              {chat.pendingOrder.expiresAt && (
                <small>
                  Confirmation expires:{" "}
                  {formatExpiry(chat.pendingOrder.expiresAt)}
                </small>
              )}
            </div>

            {approvalStage === "idle" && (
              <button
                type="button"
                className="primary-button"
                onClick={() => {
                  setActionError("");
                  setApprovalStage("first");
                }}
              >
                Review and confirm
              </button>
            )}

            {approvalStage === "first" && (
              <div className="approval-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void confirmOrder()}
                >
                  Approve order
                </button>

                <button
                  type="button"
                  onClick={() => void discardPendingOrder()}
                >
                  Cancel order preview
                </button>
              </div>
            )}

            {approvalStage === "additional" && (
              <div className="approval-actions">
                <strong>Additional approval required</strong>

                <button
                  type="button"
                  className="primary-button"
                  onClick={() => void confirmOrder(true)}
                >
                  Give additional approval
                </button>

                <button
                  type="button"
                  onClick={() => void discardPendingOrder()}
                >
                  Cancel order preview
                </button>
              </div>
            )}

            {approvalStage === "submitting" && (
              <p role="status">Processing your approval…</p>
            )}
          </section>
        )}

        {actionError && (
          <div className="chat-error" role="alert">
            {actionError}
          </div>
        )}

        {confirmationSuccess && (
          <div className="success-state" role="status">
            {confirmationSuccess}
          </div>
        )}

        {hasPendingOrder && (
          <div className="panel-state">
            Complete or cancel the order preview before sending another message.
          </div>
        )}

        <form className="composer" onSubmit={submit}>
          <textarea
            aria-label="Message Twiggy Genie"
            rows={1}
            value={draft}
            disabled={busy || hasPendingOrder}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !busy &&
                !hasPendingOrder
              ) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={
              hasPendingOrder
                ? "Confirm or cancel your order preview first..."
                : "Ask for something delicious..."
            }
          />

          <button
            type="submit"
            aria-label="Send message"
            disabled={!canSendMessage}
          >
            <Send size={19} />
          </button>
        </form>
      </main>

      <aside className={`cart-panel ${cartOpen ? "open" : ""}`}>
        <div className="cart-head">
          <div>
            <small>Your order</small>
            <h2>Live cart</h2>
          </div>

          <button
            className="icon-button cart-close"
            type="button"
            aria-label="Close cart"
            onClick={() => setCartOpen(false)}
          >
            <X />
          </button>
        </div>

        {cart.loading && (
          <div className="panel-state" role="status">
            Updating cart…
          </div>
        )}

        {cart.error && (
          <div className="form-error" role="alert">
            {cart.error}
          </div>
        )}

        {cart.cart.restaurant && (
          <div className="restaurant-card">
            <div className="restaurant-art">TG</div>

            <div>
              <strong>{cart.cart.restaurant.name}</strong>
              <small>{cart.cart.restaurant.city}</small>
            </div>
          </div>
        )}

        {cartItems.length === 0 ? (
          <div className="empty-cart">
            <ShoppingBag size={30} />
            <strong>Your cart is empty</strong>
            <p>Ask Genie to find dishes and add them for you.</p>
          </div>
        ) : (
          <div className="cart-items">
            {cartItems.map((item) => (
              <article className="cart-item" key={item.id}>
                <div>
                  <strong>{item.dish?.name ?? "Dish"}</strong>
                  <small>
                    {formatCurrency(item.unitPrice)} each
                  </small>
                </div>

                <div className="quantity">
                  <button
                    type="button"
                    aria-label={`Decrease ${item.dish?.name ?? "item"} quantity`}
                    disabled={cart.loading}
                    onClick={() =>
                      void cart.setQuantity(
                        item.id,
                        Math.max(0, item.quantity - 1),
                      )
                    }
                  >
                    <Minus size={14} />
                  </button>

                  <span>{item.quantity}</span>

                  <button
                    type="button"
                    aria-label={`Increase ${item.dish?.name ?? "item"} quantity`}
                    disabled={cart.loading || item.quantity >= 20}
                    onClick={() =>
                      void cart.setQuantity(item.id, item.quantity + 1)
                    }
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <button
                  className="remove-item"
                  type="button"
                  aria-label={`Remove ${item.dish?.name ?? "item"}`}
                  disabled={cart.loading}
                  onClick={() => void cart.remove(item.id)}
                >
                  <Trash2 size={16} />
                </button>
              </article>
            ))}
          </div>
        )}

        {cartItems.length > 0 && (
          <div className="cart-summary">
            <div>
              <span>
                {cart.cart.itemCount ??
                  cartItems.reduce((sum, item) => sum + item.quantity, 0)}{" "}
                items
              </span>

              <strong>{formatCurrency(cart.cart.subtotal)}</strong>
            </div>

            <button
              type="button"
              className="clear-cart"
              disabled={cart.loading}
              onClick={() => void cart.clear()}
            >
              Clear cart
            </button>

            <button
              type="button"
              className="place-order-button"
              disabled={busy || cart.loading}
              onClick={() => {
                if (hasPendingOrder) {
                  setActionError("");

                  if (
                    isAdditionalApproval &&
                    approvalStage === "additional"
                  ) {
                    void confirmOrder(true);
                    return;
                  }

                  void confirmOrder();
                  return;
                }

                setActionError("");
                setConfirmationSuccess("");
                void chat.send(
                  "Please preview the current cart for an order. Do not place the order.",
                );
              }}
            >
              Place order
            </button>
          </div>
        )}
      </aside>

      {(leftOpen || cartOpen) && (
        <button
          className="scrim"
          type="button"
          aria-label="Close panels"
          onClick={() => {
            setLeftOpen(false);
            setCartOpen(false);
          }}
        />
      )}
    </div>
  );
}
