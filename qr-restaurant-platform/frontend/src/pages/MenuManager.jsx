import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { formatPrice } from '../lib/format';
import { FOOD_PLACEHOLDER } from '../lib/images';
import StaffLayout from '../components/StaffLayout';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Select,
  Spinner,
  Textarea,
  Toggle,
} from '../components/ui';

function emptyOption() {
  return { key: `${Date.now()}-${Math.random()}`, id: null, name: '', price: '' };
}

export default function MenuManager() {
  const { user, restaurant } = useAuth();
  const canEdit = user.role === 'manager';
  const canToggle = ['manager', 'cook'].includes(user.role);
  const currency = restaurant?.currency || 'XOF';

  const [menu, setMenu] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [categoryModal, setCategoryModal] = useState(null);
  const [categoryForm, setCategoryForm] = useState({ name: '' });

  const [productModal, setProductModal] = useState(null);
  const [productForm, setProductForm] = useState({
    name: '',
    description: '',
    price: '',
    categoryId: '',
    photoUrl: '',
    available: true,
    options: [],
  });

  const load = useCallback(async () => {
    try {
      const data = await api('/api/menu');
      setMenu(data);
      setError('');
    } catch (err) {
      setError(err.message || 'Impossible de charger le menu');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const toggleAvailability = async (product) => {
    try {
      const updated = await api(`/api/menu/products/${product.id}/availability`, {
        method: 'PATCH',
        body: { available: !product.available },
      });
      setMenu((previous) =>
        previous.map((category) => ({
          ...category,
          products: category.products.map((item) =>
            item.id === product.id ? { ...item, available: updated.available } : item
          ),
        }))
      );
      setError('');
    } catch (err) {
      setError(err.message || 'Mise à jour de la disponibilité impossible');
    }
  };

  const openCreateCategory = () => {
    setCategoryForm({ name: '' });
    setFormError('');
    setCategoryModal({ mode: 'create' });
  };

  const openEditCategory = (category) => {
    setCategoryForm({ name: category.name });
    setFormError('');
    setCategoryModal({ mode: 'edit', category });
  };

  const saveCategory = async () => {
    const name = categoryForm.name.trim();
    if (!name) {
      setFormError('Le nom de la catégorie est requis.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      if (categoryModal.mode === 'create') {
        await api('/api/menu/categories', { method: 'POST', body: { name } });
      } else {
        await api(`/api/menu/categories/${categoryModal.category.id}`, {
          method: 'PATCH',
          body: { name },
        });
      }
      setCategoryModal(null);
      await load();
    } catch (err) {
      setFormError(err.message || 'Enregistrement impossible');
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (category) => {
    if (!window.confirm(`Supprimer la catégorie « ${category.name} » ?`)) return;
    try {
      await api(`/api/menu/categories/${category.id}`, { method: 'DELETE' });
      setError('');
      await load();
    } catch (err) {
      setError(err.message || 'Suppression impossible');
    }
  };

  const openCreateProduct = (categoryId = '') => {
    setProductForm({
      name: '',
      description: '',
      price: '',
      categoryId: categoryId || menu[0]?.id || '',
      photoUrl: '',
      available: true,
      options: [],
    });
    setFormError('');
    setProductModal({ mode: 'create' });
  };

  const openEditProduct = (product) => {
    setProductForm({
      name: product.name || '',
      description: product.description || '',
      price: String(product.price ?? ''),
      categoryId: product.category_id || menu[0]?.id || '',
      photoUrl: product.photo_url || '',
      available: product.available !== false,
      options: (product.options || []).map((option) => ({
        key: option.id || `${Date.now()}-${Math.random()}`,
        id: option.id || null,
        name: option.name || '',
        price: String(option.price ?? ''),
      })),
    });
    setFormError('');
    setProductModal({ mode: 'edit', product });
  };

  const updateOption = (key, field, value) => {
    setProductForm((previous) => ({
      ...previous,
      options: previous.options.map((option) =>
        option.key === key ? { ...option, [field]: value } : option
      ),
    }));
  };

  const removeOption = (key) => {
    setProductForm((previous) => ({
      ...previous,
      options: previous.options.filter((option) => option.key !== key),
    }));
  };

  const saveProduct = async () => {
    const price = Number(String(productForm.price).replace(',', '.'));
    if (!productForm.name.trim()) {
      setFormError('Le nom du plat est requis.');
      return;
    }
    if (!productForm.categoryId) {
      setFormError('Choisissez une catégorie.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setFormError('Le prix doit être un nombre positif.');
      return;
    }
    const options = productForm.options
      .filter((option) => option.name.trim())
      .map((option) => {
        const value = Number(String(option.price || 0).replace(',', '.')) || 0;
        return option.id
          ? { id: option.id, name: option.name.trim(), price: value }
          : { name: option.name.trim(), price: value };
      });
    const payload = {
      name: productForm.name.trim(),
      description: productForm.description.trim(),
      price,
      categoryId: productForm.categoryId,
      photoUrl: productForm.photoUrl.trim() || null,
      available: productForm.available,
      options,
    };
    setSaving(true);
    setFormError('');
    try {
      if (productModal.mode === 'create') {
        await api('/api/menu/products', { method: 'POST', body: payload });
      } else {
        await api(`/api/menu/products/${productModal.product.id}`, {
          method: 'PATCH',
          body: payload,
        });
      }
      setProductModal(null);
      await load();
    } catch (err) {
      setFormError(err.message || 'Enregistrement impossible');
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (product) => {
    if (!window.confirm(`Supprimer le plat « ${product.name} » ?`)) return;
    try {
      await api(`/api/menu/products/${product.id}`, { method: 'DELETE' });
      setError('');
      await load();
    } catch (err) {
      setError(err.message || 'Suppression impossible');
    }
  };

  return (
    <StaffLayout
      title="Menu"
      subtitle={canEdit ? 'Plats, prix, options et disponibilités' : 'Disponibilités des plats'}
      wide
    >
      {error && (
        <p role="alert" className="mb-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {canEdit && (
        <div className="mb-4 flex flex-wrap gap-2">
          <Button onClick={() => openCreateProduct()}>
            Ajouter un plat
          </Button>
          <Button variant="secondary" onClick={openCreateCategory}>
            Nouvelle catégorie
          </Button>
        </div>
      )}

      {loading ? (
        <Spinner label="Chargement du menu…" className="min-h-[40vh]" />
      ) : menu.length === 0 ? (
        <EmptyState
          icon="◇"
          title="Votre menu est vide"
          text="Créez une première catégorie puis ajoutez vos plats."
          action={
            canEdit ? (
              <Button onClick={openCreateCategory}>Créer une catégorie</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          {menu.map((category) => (
            <Card key={category.id} className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-ink">{category.name}</h2>
                  <p className="text-[11px] text-muted">
                    {category.products.length} plat{category.products.length > 1 ? 's' : ''}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openCreateProduct(category.id)}
                    >
                      + Plat
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openEditCategory(category)}
                    >
                      Renommer
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => deleteCategory(category)}
                    >
                      Supprimer
                    </Button>
                  </div>
                )}
              </div>

              {category.products.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted">
                  Aucun plat dans cette catégorie.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {category.products.map((product) => (
                    <li key={product.id} className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <img
                          src={product.photo_url || FOOD_PLACEHOLDER}
                          alt=""
                          className="h-14 w-14 shrink-0 rounded-btn bg-secondary object-cover"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-ink">{product.name}</p>
                            {!product.available && <Badge tone="danger">Indisponible</Badge>}
                            {(product.options || []).length > 0 && (
                              <Badge tone="neutral">
                                {(product.options || []).length} option(s)
                              </Badge>
                            )}
                          </div>
                          {product.description && (
                            <p className="mt-0.5 line-clamp-1 text-xs text-muted">
                              {product.description}
                            </p>
                          )}
                          <p className="mt-1 text-sm font-extrabold text-ink">
                            {formatPrice(product.price, currency)}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                        {canToggle && (
                          <div className="flex items-center gap-2 rounded-full border border-line bg-background px-3 py-1.5">
                            <span className="text-[11px] font-bold text-muted">
                              {product.available ? 'Disponible' : 'Indisponible'}
                            </span>
                            <Toggle
                              checked={Boolean(product.available)}
                              label={`Disponibilité de ${product.name}`}
                              onChange={() => toggleAvailability(product)}
                            />
                          </div>
                        )}
                        {canEdit && (
                          <>
                            <Button size="sm" variant="secondary" onClick={() => openEditProduct(product)}>
                              Modifier
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => deleteProduct(product)}>
                              Supprimer
                            </Button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(categoryModal)}
        onClose={() => setCategoryModal(null)}
        title={categoryModal?.mode === 'edit' ? 'Renommer la catégorie' : 'Nouvelle catégorie'}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCategoryModal(null)} disabled={saving}>
              Annuler
            </Button>
            <Button onClick={saveCategory} disabled={saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label="Nom de la catégorie" error={formError}>
            <Input
              value={categoryForm.name}
              onChange={(event) => setCategoryForm({ name: event.target.value })}
              maxLength={100}
              placeholder="Ex : Plats signature"
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(productModal)}
        onClose={() => setProductModal(null)}
        title={productModal?.mode === 'edit' ? 'Modifier le plat' : 'Ajouter un plat'}
        maxWidth="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setProductModal(null)} disabled={saving}>
              Annuler
            </Button>
            <Button onClick={saveProduct} disabled={saving}>
              {saving ? 'Enregistrement…' : 'Enregistrer le plat'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {formError && (
            <p role="alert" className="rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">
              {formError}
            </p>
          )}
          <Field label="Nom du plat">
            <Input
              value={productForm.name}
              onChange={(event) => setProductForm((prev) => ({ ...prev, name: event.target.value }))}
              maxLength={255}
              placeholder="Ex : Poulet braisé"
            />
          </Field>
          <Field label="Description">
            <Textarea
              value={productForm.description}
              onChange={(event) =>
                setProductForm((prev) => ({ ...prev, description: event.target.value }))
              }
              maxLength={2000}
              placeholder="Ingrédients, accompagnement…"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={`Prix (${currency})`}>
              <Input
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                value={productForm.price}
                onChange={(event) =>
                  setProductForm((prev) => ({ ...prev, price: event.target.value }))
                }
                placeholder="4500"
              />
            </Field>
            <Field label="Catégorie">
              <Select
                value={productForm.categoryId}
                onChange={(event) =>
                  setProductForm((prev) => ({ ...prev, categoryId: event.target.value }))
                }
              >
                <option value="">Choisir…</option>
                {menu.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="URL de la photo" hint="Lien https vers une image (facultatif).">
            <Input
              value={productForm.photoUrl}
              onChange={(event) =>
                setProductForm((prev) => ({ ...prev, photoUrl: event.target.value }))
              }
              placeholder="https://…"
              spellCheck="false"
            />
          </Field>
          <div className="flex items-center justify-between rounded-card border border-line bg-background px-4 py-3">
            <div>
              <p className="text-sm font-bold text-ink">Disponible à la commande</p>
              <p className="text-[11px] text-muted">Un plat indisponible ne peut être ni commandé ni payé.</p>
            </div>
            <Toggle
              checked={productForm.available}
              label="Disponibilité du plat"
              onChange={(value) => setProductForm((prev) => ({ ...prev, available: value }))}
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  Options et suppléments
                </p>
                <p className="text-[11px] text-muted">Facultatif — le client pourra les cocher.</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setProductForm((prev) => ({ ...prev, options: [...prev.options, emptyOption()] }))
                }
              >
                + Option
              </Button>
            </div>
            {productForm.options.length === 0 ? (
              <p className="mt-2 rounded-btn border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
                Aucune option pour ce plat.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {productForm.options.map((option) => (
                  <div key={option.key} className="flex items-end gap-2">
                    <div className="flex-1">
                      <Field label="Nom">
                        <Input
                          value={option.name}
                          onChange={(event) => updateOption(option.key, 'name', event.target.value)}
                          placeholder="Ex : Plantain mûr"
                        />
                      </Field>
                    </div>
                    <div className="w-28">
                      <Field label="Supplément">
                        <Input
                          type="number"
                          min="0"
                          value={option.price}
                          onChange={(event) => updateOption(option.key, 'price', event.target.value)}
                          placeholder="0"
                        />
                      </Field>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => removeOption(option.key)}
                      className="mb-1 text-danger"
                    >
                      Retirer
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </Modal>
    </StaffLayout>
  );
}
