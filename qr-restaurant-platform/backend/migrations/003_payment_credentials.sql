-- V3 : identifiants de paiement Mobile Money par restaurant
-- Les secrets (code marchand, clés API) sont stockés séparément des settings
-- afin de ne jamais être renvoyés dans les réponses publiques.
-- Cette migration est idempotente (le runner la joue une seule fois).

CREATE TABLE IF NOT EXISTS payment_credentials (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  restaurant_id UUID NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  provider VARCHAR(30) NOT NULL,
  environment VARCHAR(10) NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox', 'production')),
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (restaurant_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_payment_credentials_restaurant ON payment_credentials(restaurant_id);
