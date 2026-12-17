const crypto = require('crypto');
const { pool } = require('../config/db');
const { HttpError } = require('../middleware/errors');
const { logAudit } = require('../utils/audit');
const {
  asArray,
  asBool,
  asInt,
  asNumber,
  asString,
  asUuid,
} = require('../utils/validation');

const EDIT_ROLES = ['manager', 'cook'];

function validateOptions(rawOptions) {
  const options = asArray(rawOptions ?? [], 'options', { max: 20 });
  return options.map((option, index) => {
    if (!option || typeof option !== 'object' || Array.isArray(option)) {
      throw new HttpError(400, `options[${index}] doit être un objet`);
    }
    const name = asString(option.name, `options[${index}].name`, { max: 80 });
    const price = asNumber(option.price ?? 0, `options[${index}].price`, { min: 0, max: 100000000 });
    return {
      id: typeof option.id === 'string' && option.id ? option.id : crypto.randomUUID(),
      name,
      price,
    };
  });
}

function validateVariants(rawVariants) {
  const variants = asArray(rawVariants ?? [], 'variants', { max: 10 });
  return variants.map((variant, index) => {
    if (!variant || typeof variant !== 'object' || Array.isArray(variant)) {
      throw new HttpError(400, `variants[${index}] doit être un objet`);
    }
    const name = asString(variant.name, `variants[${index}].name`, { max: 80 });
    const price = asNumber(variant.price ?? 0, `variants[${index}].price`, { min: 0, max: 100000000 });
    return {
      id: typeof variant.id === 'string' && variant.id ? variant.id : crypto.randomUUID(),
      name,
      price,
    };
  });
}

async function listMenu(req, res) {
  const [categories, products] = await Promise.all([
    pool.query(
      `SELECT id, name, position, active, created_at FROM categories
       WHERE restaurant_id = $1 ORDER BY position, created_at`,
      [req.user.restaurantId]
    ),
    pool.query(
      `SELECT id, category_id, name, description, price, available, photo_url, options, variants, position, created_at, updated_at
       FROM products WHERE restaurant_id = $1 ORDER BY position, created_at`,
      [req.user.restaurantId]
    ),
  ]);
  const byCategory = new Map();
  for (const product of products.rows) {
    const key = product.category_id || 'uncategorized';
    if (!byCategory.has(key)) byCategory.set(key, []);
    byCategory.get(key).push(product);
  }
  res.json(
    categories.rows.map((category) => ({
      ...category,
      products: byCategory.get(category.id) || [],
    }))
  );
}

async function createCategory(req, res) {
  const name = asString(req.body.name, 'name', { max: 100 });
  const position = req.body.position === undefined ? 0 : asInt(req.body.position, 'position', { min: 0, max: 999 });
  const result = await pool.query(
    `INSERT INTO categories (restaurant_id, name, position) VALUES ($1, $2, $3)
     RETURNING id, name, position, active, created_at`,
    [req.user.restaurantId, name, position]
  );
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'category.create',
    entityType: 'category',
    entityId: result.rows[0].id,
    details: { name },
  });
  res.status(201).json(result.rows[0]);
}

async function updateCategory(req, res) {
  const id = asUuid(req.params.id, 'id');
  const updates = [];
  const params = [];
  if (req.body.name !== undefined) {
    params.push(asString(req.body.name, 'name', { max: 100 }));
    updates.push(`name = $${params.length}`);
  }
  if (req.body.position !== undefined) {
    params.push(asInt(req.body.position, 'position', { min: 0, max: 999 }));
    updates.push(`position = $${params.length}`);
  }
  if (req.body.active !== undefined) {
    params.push(asBool(req.body.active, 'active'));
    updates.push(`active = $${params.length}`);
  }
  if (updates.length === 0) throw new HttpError(400, 'Aucune modification fournie');
  params.push(id, req.user.restaurantId);
  const result = await pool.query(
    `UPDATE categories SET ${updates.join(', ')}, updated_at = NOW()
     WHERE id = $${params.length - 1} AND restaurant_id = $${params.length}
     RETURNING id, name, position, active`,
    params
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Catégorie introuvable');
  res.json(result.rows[0]);
}

async function deleteCategory(req, res) {
  const id = asUuid(req.params.id, 'id');
  const products = await pool.query('SELECT count(*)::int AS count FROM products WHERE category_id = $1', [id]);
  if (products.rows[0].count > 0) {
    throw new HttpError(409, 'Cette catégorie contient des plats : déplacez-les avant de la supprimer');
  }
  const result = await pool.query(
    'DELETE FROM categories WHERE id = $1 AND restaurant_id = $2 RETURNING id',
    [id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Catégorie introuvable');
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'category.delete',
    entityType: 'category',
    entityId: id,
  });
  res.json({ ok: true });
}

async function ensureCategory(categoryId, restaurantId) {
  const result = await pool.query(
    'SELECT id FROM categories WHERE id = $1 AND restaurant_id = $2',
    [categoryId, restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(400, 'Catégorie introuvable pour ce restaurant');
}

async function createProduct(req, res) {
  const name = asString(req.body.name, 'name', { max: 255 });
  const description = asString(req.body.description, 'description', { max: 2000, required: false });
  const price = asNumber(req.body.price, 'price', { min: 0, max: 100000000 });
  const categoryId = asUuid(req.body.categoryId, 'categoryId');
  await ensureCategory(categoryId, req.user.restaurantId);
  const photoUrl = asString(req.body.photoUrl, 'photoUrl', { max: 1000, required: false });
  if (photoUrl && !/^https?:\/\//i.test(photoUrl)) {
    throw new HttpError(400, 'photoUrl doit commencer par http:// ou https://');
  }
  const available = asBool(req.body.available, 'available', true);
  const position = req.body.position === undefined ? 0 : asInt(req.body.position, 'position', { min: 0, max: 999 });
  const options = validateOptions(req.body.options ?? []);
  const variants = validateVariants(req.body.variants ?? []);

  const result = await pool.query(
    `INSERT INTO products (restaurant_id, category_id, name, description, price, available, photo_url, options, variants, position)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id, category_id, name, description, price, available, photo_url, options, variants, position, created_at`,
    [
      req.user.restaurantId,
      categoryId,
      name,
      description,
      price,
      available,
      photoUrl,
      JSON.stringify(options),
      JSON.stringify(variants),
      position,
    ]
  );
  const product = result.rows[0];
  if (!available) {
    await pool.query(
      `INSERT INTO product_availability_history (restaurant_id, product_id, available, reason, changed_by)
       VALUES ($1, $2, FALSE, 'Création en indisponible', $3)`,
      [req.user.restaurantId, product.id, req.user.id]
    );
  }
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'product.create',
    entityType: 'product',
    entityId: product.id,
    details: { name, price },
  });
  res.status(201).json(product);
}

async function updateProduct(req, res) {
  const id = asUuid(req.params.id, 'id');
  const current = await pool.query(
    'SELECT * FROM products WHERE id = $1 AND restaurant_id = $2',
    [id, req.user.restaurantId]
  );
  if (current.rows.length === 0) throw new HttpError(404, 'Plat introuvable');
  const before = current.rows[0];

  const updates = [];
  const params = [];
  if (req.body.name !== undefined) {
    params.push(asString(req.body.name, 'name', { max: 255 }));
    updates.push(`name = $${params.length}`);
  }
  if (req.body.description !== undefined) {
    params.push(asString(req.body.description, 'description', { max: 2000, required: false }));
    updates.push(`description = $${params.length}`);
  }
  if (req.body.price !== undefined) {
    params.push(asNumber(req.body.price, 'price', { min: 0, max: 100000000 }));
    updates.push(`price = $${params.length}`);
  }
  if (req.body.categoryId !== undefined) {
    const categoryId = asUuid(req.body.categoryId, 'categoryId');
    await ensureCategory(categoryId, req.user.restaurantId);
    params.push(categoryId);
    updates.push(`category_id = $${params.length}`);
  }
  if (req.body.photoUrl !== undefined) {
    const photoUrl = asString(req.body.photoUrl, 'photoUrl', { max: 1000, required: false });
    if (photoUrl && !/^https?:\/\//i.test(photoUrl)) {
      throw new HttpError(400, 'photoUrl doit commencer par http:// ou https://');
    }
    params.push(photoUrl);
    updates.push(`photo_url = $${params.length}`);
  }
  if (req.body.available !== undefined) {
    params.push(asBool(req.body.available, 'available'));
    updates.push(`available = $${params.length}`);
  }
  if (req.body.position !== undefined) {
    params.push(asInt(req.body.position, 'position', { min: 0, max: 999 }));
    updates.push(`position = $${params.length}`);
  }
  if (req.body.options !== undefined) {
    params.push(JSON.stringify(validateOptions(req.body.options)));
    updates.push(`options = $${params.length}::jsonb`);
  }
  if (req.body.variants !== undefined) {
    params.push(JSON.stringify(validateVariants(req.body.variants)));
    updates.push(`variants = $${params.length}::jsonb`);
  }
  if (updates.length === 0) throw new HttpError(400, 'Aucune modification fournie');

  params.push(id, req.user.restaurantId);
  const result = await pool.query(
    `UPDATE products SET ${updates.join(', ')}, updated_at = NOW()
     WHERE id = $${params.length - 1} AND restaurant_id = $${params.length}
     RETURNING id, category_id, name, description, price, available, photo_url, options, variants, position, updated_at`,
    params
  );
  const updated = result.rows[0];

  const availabilityChanged =
    req.body.available !== undefined && Boolean(req.body.available) !== before.available;
  if (availabilityChanged) {
    await pool.query(
      `INSERT INTO product_availability_history (restaurant_id, product_id, available, reason, changed_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [req.user.restaurantId, id, updated.available, asString(req.body.reason, 'reason', { max: 255, required: false }), req.user.id]
    );
  }
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'product.update',
    entityType: 'product',
    entityId: id,
    details: {
      price: { from: before.price, to: updated.price },
      available: availabilityChanged ? { from: before.available, to: updated.available } : undefined,
    },
  });
  res.json(updated);
}

async function deleteProduct(req, res) {
  const id = asUuid(req.params.id, 'id');
  const used = await pool.query('SELECT count(*)::int AS count FROM order_items WHERE product_id = $1', [id]);
  if (used.rows[0].count > 0) {
    throw new HttpError(409, 'Ce plat apparaît dans des commandes : rendez-le indisponible au lieu de le supprimer');
  }
  const result = await pool.query(
    'DELETE FROM products WHERE id = $1 AND restaurant_id = $2 RETURNING id, name',
    [id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Plat introuvable');
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'product.delete',
    entityType: 'product',
    entityId: id,
    details: { name: result.rows[0].name },
  });
  res.json({ ok: true });
}

async function setAvailability(req, res) {
  const id = asUuid(req.params.id, 'id');
  const available = asBool(req.body.available, 'available');
  const reason = asString(req.body.reason, 'reason', { max: 255, required: false });
  const result = await pool.query(
    `UPDATE products SET available = $1, updated_at = NOW()
     WHERE id = $2 AND restaurant_id = $3
     RETURNING id, name, available`,
    [available, id, req.user.restaurantId]
  );
  if (result.rows.length === 0) throw new HttpError(404, 'Plat introuvable');
  await pool.query(
    `INSERT INTO product_availability_history (restaurant_id, product_id, available, reason, changed_by)
     VALUES ($1, $2, $3, $4, $5)`,
    [req.user.restaurantId, id, available, reason, req.user.id]
  );
  await logAudit(pool, {
    restaurantId: req.user.restaurantId,
    userId: req.user.id,
    action: 'product.availability',
    entityType: 'product',
    entityId: id,
    details: { available, reason },
  });
  res.json(result.rows[0]);
}

module.exports = {
  listMenu,
  createCategory,
  updateCategory,
  deleteCategory,
  createProduct,
  updateProduct,
  deleteProduct,
  setAvailability,
  EDIT_ROLES,
};
