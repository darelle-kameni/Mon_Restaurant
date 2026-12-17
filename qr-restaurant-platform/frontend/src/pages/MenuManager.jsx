import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useTranslation } from '../i18n/I18nProvider';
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
  const { t } = useTranslation();
  const canEdit = ['manager', 'cook'].includes(user.role);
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
    variants: [],
  });

  const load = useCallback(async () => {
    try {
      const data = await api('/api/menu');
      setMenu(data);
      setError('');
    } catch (err) {
      setError(err.message || t('menu.loadError'));
    } finally {
      setLoading(false);
    }
  }, [t]);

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
      setError(err.message || t('common.updateError'));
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
      setFormError(t('menu.requiredCategoryName'));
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
      setFormError(err.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const deleteCategory = async (category) => {
    if (!window.confirm(t('menu.confirmDeleteCategory', { name: category.name }))) return;
    try {
      await api(`/api/menu/categories/${category.id}`, { method: 'DELETE' });
      setError('');
      await load();
    } catch (err) {
      setError(err.message || t('common.deleteError'));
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
      variants: [],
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
      variants: (product.variants || []).map((variant) => ({
        key: variant.id || `${Date.now()}-${Math.random()}`,
        id: variant.id || null,
        name: variant.name || '',
        price: String(variant.price ?? ''),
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

  const updateVariant = (key, field, value) => {
    setProductForm((previous) => ({
      ...previous,
      variants: previous.variants.map((variant) =>
        variant.key === key ? { ...variant, [field]: value } : variant
      ),
    }));
  };

  const removeVariant = (key) => {
    setProductForm((previous) => ({
      ...previous,
      variants: previous.variants.filter((variant) => variant.key !== key),
    }));
  };

  const saveProduct = async () => {
    const price = Number(String(productForm.price).replace(',', '.'));
    if (!productForm.name.trim()) {
      setFormError(t('menu.requiredName'));
      return;
    }
    if (!productForm.categoryId) {
      setFormError(t('menu.requiredCategory'));
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      setFormError(t('menu.invalidPrice'));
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
    const variants = productForm.variants
      .filter((variant) => variant.name.trim())
      .map((variant) => {
        const value = Number(String(variant.price || 0).replace(',', '.')) || 0;
        return variant.id
          ? { id: variant.id, name: variant.name.trim(), price: value }
          : { name: variant.name.trim(), price: value };
      });
    const payload = {
      name: productForm.name.trim(),
      description: productForm.description.trim(),
      price,
      categoryId: productForm.categoryId,
      photoUrl: productForm.photoUrl.trim() || null,
      available: productForm.available,
      options,
      variants,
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
      setFormError(err.message || t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async (product) => {
    if (!window.confirm(t('menu.confirmDeleteDish', { name: product.name }))) return;
    try {
      await api(`/api/menu/products/${product.id}`, { method: 'DELETE' });
      setError('');
      await load();
    } catch (err) {
      setError(err.message || t('common.deleteError'));
    }
  };

  return (
    <StaffLayout
      title={t('menu.title')}
      subtitle={canEdit ? t('menu.subtitleEdit') : t('menu.subtitleToggle')}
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
            {t('menu.addDish')}
          </Button>
          <Button variant="secondary" onClick={openCreateCategory}>
            {t('menu.newCategory')}
          </Button>
        </div>
      )}

      {loading ? (
        <Spinner label={t('menu.loading')} className="min-h-[40vh]" />
      ) : menu.length === 0 ? (
        <EmptyState
          icon="◇"
          title={t('menu.emptyTitle')}
          text={t('menu.emptyText')}
          action={
            canEdit ? (
              <Button onClick={openCreateCategory}>{t('menu.createCategory')}</Button>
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
                    {category.products.length} {t('menu.dishes')}
                  </p>
                </div>
                {canEdit && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openCreateProduct(category.id)}
                    >
                      {t('menu.addDish')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openEditCategory(category)}
                    >
                      {t('common.rename')}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => deleteCategory(category)}
                    >
                      {t('common.delete')}
                    </Button>
                  </div>
                )}
              </div>

              {category.products.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-muted">
                  {t('menu.noDishes')}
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
                            {!product.available && <Badge tone="danger">{t('menu.unavailable')}</Badge>}
                            {(product.options || []).length > 0 && (
                              <Badge tone="neutral">
                                {(product.options || []).length} {t('menu.options')}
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
                              {product.available ? t('menu.available') : t('menu.unavailable')}
                            </span>
                            <Toggle
                              checked={Boolean(product.available)}
                              label={t('menu.availabilityLabel', { name: product.name })}
                              onChange={() => toggleAvailability(product)}
                            />
                          </div>
                        )}
                        {canEdit && (
                          <>
                            <Button size="sm" variant="secondary" onClick={() => openEditProduct(product)}>
                              {t('common.edit')}
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => deleteProduct(product)}>
                              {t('common.delete')}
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
        title={categoryModal?.mode === 'edit' ? t('menu.renameCategory') : t('menu.newCategory')}
        maxWidth="max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCategoryModal(null)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button onClick={saveCategory} disabled={saving}>
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label={t('menu.categoryName')} error={formError}>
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
        title={productModal?.mode === 'edit' ? t('menu.editDish') : t('menu.addDishTitle')}
        maxWidth="max-w-2xl"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setProductModal(null)} disabled={saving}>
              {t('common.cancel')}
            </Button>
            <Button onClick={saveProduct} disabled={saving}>
              {saving ? t('common.saving') : t('menu.saveDish')}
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
          <Field label={t('menu.dishName')}>
            <Input
              value={productForm.name}
              onChange={(event) => setProductForm((prev) => ({ ...prev, name: event.target.value }))}
              maxLength={255}
              placeholder="Ex : Poulet braisé"
            />
          </Field>
          <Field label={t('menu.description')}>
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
            <Field label={`${t('menu.price')} (${currency})`}>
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
            <Field label={t('menu.category')}>
              <Select
                value={productForm.categoryId}
                onChange={(event) =>
                  setProductForm((prev) => ({ ...prev, categoryId: event.target.value }))
                }
              >
                <option value="">{t('menu.chooseCategory')}</option>
                {menu.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={t('menu.photoUrl')} hint={t('menu.photoHint')}>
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
              <p className="text-sm font-bold text-ink">{t('menu.availableToOrder')}</p>
              <p className="text-[11px] text-muted">{t('menu.unavailableHint')}</p>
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
                  {t('menu.variantsTitle')}
                </p>
                <p className="text-[11px] text-muted">{t('menu.variantsHint')}</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setProductForm((prev) => ({ ...prev, variants: [...prev.variants, emptyOption()] }))
                }
              >
                {t('menu.addVariant')}
              </Button>
            </div>
            {productForm.variants.length === 0 ? (
              <p className="mt-2 rounded-btn border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
                {t('menu.noVariants')}
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {productForm.variants.map((variant) => (
                  <div key={variant.key} className="flex items-end gap-2">
                    <div className="flex-1">
                      <Field label={t('menu.optionName')}>
                        <Input
                          value={variant.name}
                          onChange={(event) => updateVariant(variant.key, 'name', event.target.value)}
                          placeholder="Ex : Quart de poulet"
                        />
                      </Field>
                    </div>
                    <div className="w-28">
                      <Field label={t('menu.variantPrice')}>
                        <Input
                          type="number"
                          min="0"
                          value={variant.price}
                          onChange={(event) => updateVariant(variant.key, 'price', event.target.value)}
                          placeholder="0"
                        />
                      </Field>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => removeVariant(variant.key)}
                      className="mb-1 text-danger"
                    >
                      {t('menu.remove')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  {t('menu.optionsTitle')}
                </p>
                <p className="text-[11px] text-muted">{t('menu.optionsHint')}</p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  setProductForm((prev) => ({ ...prev, options: [...prev.options, emptyOption()] }))
                }
              >
                {t('menu.addOption')}
              </Button>
            </div>
            {productForm.options.length === 0 ? (
              <p className="mt-2 rounded-btn border border-dashed border-line px-3 py-4 text-center text-xs text-muted">
                {t('menu.noOptions')}
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {productForm.options.map((option) => (
                  <div key={option.key} className="flex items-end gap-2">
                    <div className="flex-1">
                      <Field label={t('menu.optionName')}>
                        <Input
                          value={option.name}
                          onChange={(event) => updateOption(option.key, 'name', event.target.value)}
                          placeholder="Ex : Plantain mûr"
                        />
                      </Field>
                    </div>
                    <div className="w-28">
                      <Field label={t('menu.extra')}>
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
                      {t('menu.remove')}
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
