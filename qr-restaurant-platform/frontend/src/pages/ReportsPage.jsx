import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, apiDownload, downloadBlob } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';
import { useTranslation } from '../i18n/I18nProvider';
import { formatPrice } from '../lib/format';
import StaffLayout from '../components/StaffLayout';
import { Button, Card, EmptyState, Field, Input, Spinner } from '../components/ui';

function toInputDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dayLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(10);
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

const METHOD_LABELS = {
  caisse: 'reports.methods.caisse',
  mobile_money: 'reports.methods.mobile_money',
};

export default function ReportsPage() {
  const { restaurant } = useAuth();
  const { t } = useTranslation();
  const today = useMemo(() => new Date(), []);
  const [from, setFrom] = useState(() => toInputDate(new Date(Date.now() - 29 * 86400000)));
  const [to, setTo] = useState(() => toInputDate(today));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState('');

  const load = useCallback(async () => {
    if (!from || !to) return;
    setLoading(true);
    setError('');
    try {
      const result = await api(
        `/api/reports/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      setData(result);
    } catch (err) {
      setError(err.message || t('reports.loadError'));
    } finally {
      setLoading(false);
    }
  }, [from, to, t]);

  useEffect(() => {
    load();
  }, [load]);

  const currency = data?.restaurant?.currency || restaurant?.currency || 'XOF';

  const applyPreset = (days) => {
    const end = new Date();
    const start = new Date(Date.now() - days * 86400000);
    setFrom(toInputDate(start));
    setTo(toInputDate(end));
  };

  const applyMonth = () => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    setFrom(toInputDate(start));
    setTo(toInputDate(now));
  };

  const download = async (kind) => {
    setExporting(kind);
    setError('');
    try {
      const path =
        kind === 'csv'
          ? `/api/reports/sales.csv?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
          : `/api/reports/summary.pdf?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
      const blob = await apiDownload(path);
      downloadBlob(blob, kind === 'csv' ? `ventes-${from}-${to}.csv` : `rapport-${from}-${to}.pdf`);
    } catch (err) {
      setError(err.message || t('reports.exportError'));
    } finally {
      setExporting('');
    }
  };

  const totals = data?.totals;
  const maxMethod = Math.max(1, ...(data?.byMethod || []).map((item) => item.amount));
  const maxDay = Math.max(1, ...(data?.byDay || []).map((item) => item.total));
  const fees = totals ? totals.tax + totals.serviceFee + totals.paymentFee : 0;

  const kpis = totals
    ? [
        {
          label: t('reports.revenue'),
          value: formatPrice(totals.grossSales, currency),
          hint: `${totals.paidOrders} ${t('reports.paidOrders')}`,
        },
        {
          label: t('reports.collected'),
          value: formatPrice(totals.collected, currency),
          hint: t('reports.confirmedPayments'),
        },
        {
          label: t('reports.pending'),
          value: formatPrice(totals.pendingAmount, currency),
          hint: `${totals.pendingOrders} ${t('reports.pendingOrders')}`,
        },
        {
          label: t('reports.averageTicket'),
          value: formatPrice(totals.averageTicket, currency),
          hint: t('reports.perPaidOrder'),
        },
        {
          label: t('reports.refunds'),
          value: formatPrice(totals.refundsAmount, currency),
          hint: `${totals.refundsCount} ${t('reports.payments')}`,
        },
        {
          label: t('reports.fees'),
          value: formatPrice(fees, currency),
          hint: t('reports.taxesHint', { amount: formatPrice(totals.tax, currency) }),
        },
      ]
    : [];

  return (
    <StaffLayout title={t('reports.title')} subtitle={t('reports.subtitle')} wide>
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('reports.from')} className="w-[150px]">
            <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </Field>
          <Field label={t('reports.to')} className="w-[150px]">
            <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2 pb-0.5">
            <Button size="sm" variant="secondary" onClick={() => applyPreset(6)}>
              {t('reports.sevenDays')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => applyPreset(29)}>
              {t('reports.thirtyDays')}
            </Button>
            <Button size="sm" variant="secondary" onClick={applyMonth}>
              {t('reports.currentMonth')}
            </Button>
          </div>
          <div className="ml-auto flex flex-wrap gap-2 pb-0.5">
            <Button size="sm" variant="secondary" disabled={exporting === 'csv'} onClick={() => download('csv')}>
              {exporting === 'csv' ? t('reports.exporting') : t('reports.exportCsv')}
            </Button>
            <Button size="sm" variant="secondary" disabled={exporting === 'pdf'} onClick={() => download('pdf')}>
              {exporting === 'pdf' ? t('reports.exporting') : t('reports.exportPdf')}
            </Button>
          </div>
        </div>
      </Card>

      {error && (
        <p role="alert" className="mt-4 rounded-btn border border-danger/30 bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      {loading && !data ? (
        <Spinner label={t('reports.loading')} className="min-h-[40vh]" />
      ) : data ? (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {kpis.map((kpi) => (
              <Card key={kpi.label} className="p-4">
                <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{kpi.label}</p>
                <p className="mt-2 font-display text-2xl font-bold text-ink">{kpi.value}</p>
                <p className="mt-1 text-[11px] text-muted">{kpi.hint}</p>
              </Card>
            ))}
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="font-display text-xl font-bold text-ink">{t('reports.byMethod')}</h2>
              {data.byMethod.length === 0 ? (
                <p className="mt-3 text-sm text-muted">{t('reports.noPayments')}</p>
              ) : (
                <ul className="mt-4 space-y-4">
                  {data.byMethod.map((item) => (
                    <li key={item.method}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-semibold text-ink">
                          {t(METHOD_LABELS[item.method] || item.method)}
                          <span className="ml-2 text-[11px] text-muted">{item.count} {t('reports.payments')}</span>
                        </span>
                        <span className="font-extrabold text-ink">
                          {formatPrice(item.amount, currency)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-background">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${Math.max(3, (item.amount / maxMethod) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4">
              <h2 className="font-display text-xl font-bold text-ink">{t('reports.byDay')}</h2>
              {data.byDay.length === 0 ? (
                <p className="mt-3 text-sm text-muted">{t('reports.noSales')}</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <div className="flex h-40 min-w-full items-end gap-1.5 border-b border-line pb-1">
                    {data.byDay.map((day) => (
                      <div key={String(day.day)} className="flex min-w-[12px] flex-1 flex-col items-center justify-end gap-1">
                        <div
                          className="w-full rounded-t bg-primary/80 transition-colors hover:bg-primary"
                          style={{ height: `${Math.max(4, (day.total / maxDay) * 100)}%` }}
                          title={`${dayLabel(day.day)} : ${formatPrice(day.total, currency)} (${day.orders} commande(s))`}
                        />
                        <span className="whitespace-nowrap text-[9px] text-muted">
                          {dayLabel(day.day)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h2 className="font-display text-xl font-bold text-ink">{t('reports.topDishes')}</h2>
              {data.topProducts.length === 0 ? (
                <p className="mt-3 text-sm text-muted">{t('reports.noSales')}</p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {data.topProducts.map((item) => (
                    <li key={item.product} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink">{item.product}</span>
                        <span className="text-[11px] text-muted">{item.quantity} {t('reports.soldCount')}</span>
                      </span>
                      <span className="shrink-0 font-extrabold text-ink">
                        {formatPrice(item.revenue, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="p-4">
              <h2 className="font-display text-xl font-bold text-ink">{t('reports.byCategory')}</h2>
              {data.byCategory.length === 0 ? (
                <p className="mt-3 text-sm text-muted">{t('reports.noSales')}</p>
              ) : (
                <ul className="mt-3 divide-y divide-line">
                  {data.byCategory.map((item) => (
                    <li key={item.category} className="flex justify-between gap-3 py-2 text-sm">
                      <span className="font-semibold text-ink">{item.category}</span>
                      <span className="font-extrabold text-ink">
                        {formatPrice(item.revenue, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {data.byTable.length > 0 && (
                <div className="mt-5 border-t border-line pt-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{t('reports.byTable')}</p>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {data.byTable.map((item) => (
                      <li
                        key={String(item.tableNumber)}
                        className="rounded-full border border-line bg-background px-3 py-1.5 text-[11px] font-semibold text-ink"
                      >
                        {t('common.table')} {item.tableNumber ?? '—'} · {formatPrice(item.total, currency)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </div>
        </>
      ) : (
        <div className="mt-4">
          <EmptyState icon="◇" title={t('reports.noData')} text={t('reports.noDataText')} />
        </div>
      )}
    </StaffLayout>
  );
}
