-- V5 : type de commande.
--   sur_place  : commande à table (liée à une table physique) — valeur par défaut
--   a_emporter : retrait au comptoir
--   livraison  : livraison (préparé pour plus tard)

ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_type VARCHAR(20) NOT NULL DEFAULT 'sur_place';

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_order_type_check;
ALTER TABLE orders ADD CONSTRAINT orders_order_type_check
  CHECK (order_type IN ('sur_place', 'a_emporter', 'livraison'));

CREATE INDEX IF NOT EXISTS idx_orders_order_type ON orders(restaurant_id, order_type);
