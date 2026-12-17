-- V6 : portions / tailles de plat avec prix (ex : quart de poulet, demi poulet, poulet entier).
--   products.variants      : liste de { id, name, price } — si non vide, le client choisit une portion.
--   order_items.variant_name: nom de la portion choisie, conservé pour l'historique.

ALTER TABLE products ADD COLUMN IF NOT EXISTS variants JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS variant_name VARCHAR(80);
