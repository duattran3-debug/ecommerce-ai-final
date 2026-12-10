CREATE TYPE "voucher_type" AS ENUM ('fixed', 'percent');

CREATE TABLE "vouchers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" "voucher_type" NOT NULL,
  "value" INTEGER NOT NULL,
  "min_subtotal" INTEGER NOT NULL DEFAULT 0,
  "max_discount" INTEGER,
  "usage_limit" INTEGER,
  "used_count" INTEGER NOT NULL DEFAULT 0,
  "valid_from" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "valid_until" TIMESTAMPTZ,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vouchers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "vouchers_code_key" UNIQUE ("code"),
  CONSTRAINT "vouchers_code_uppercase_check" CHECK ("code" = upper("code")),
  CONSTRAINT "vouchers_value_check" CHECK ("value" > 0 AND ("type" <> 'percent' OR "value" <= 100)),
  CONSTRAINT "vouchers_min_subtotal_check" CHECK ("min_subtotal" >= 0),
  CONSTRAINT "vouchers_max_discount_check" CHECK ("max_discount" IS NULL OR "max_discount" > 0),
  CONSTRAINT "vouchers_usage_limit_check" CHECK ("usage_limit" IS NULL OR "usage_limit" > 0),
  CONSTRAINT "vouchers_used_count_check" CHECK ("used_count" >= 0)
);
CREATE INDEX "vouchers_is_active_valid_from_valid_until_idx" ON "vouchers"("is_active", "valid_from", "valid_until");

CREATE TABLE "voucher_redemptions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "voucher_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "order_id" UUID NOT NULL,
  "amount" INTEGER NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "voucher_redemptions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "voucher_redemptions_order_id_key" UNIQUE ("order_id"),
  CONSTRAINT "voucher_redemptions_voucher_id_user_id_key" UNIQUE ("voucher_id", "user_id"),
  CONSTRAINT "voucher_redemptions_amount_check" CHECK ("amount" > 0),
  CONSTRAINT "voucher_redemptions_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "vouchers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "voucher_redemptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "voucher_redemptions_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "voucher_redemptions_user_id_created_at_idx" ON "voucher_redemptions"("user_id", "created_at");
