CREATE TABLE "shop_chats" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "seller_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shop_chats_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shop_chats_user_id_seller_id_key" UNIQUE ("user_id", "seller_id"),
  CONSTRAINT "shop_chats_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "shop_chats_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "shop_chats_seller_id_updated_at_idx" ON "shop_chats"("seller_id", "updated_at");

CREATE TABLE "shop_chat_messages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "conversation_id" UUID NOT NULL,
  "sender_id" UUID NOT NULL,
  "content" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shop_chat_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shop_chat_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "shop_chats"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "shop_chat_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "shop_chat_messages_conversation_id_created_at_idx" ON "shop_chat_messages"("conversation_id", "created_at");
