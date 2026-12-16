import { useNavigate } from '../router';
import PageTopBar from '../components/PageTopBar';
import QRScanner from '../components/QRScanner';
import { NdopBand } from '../components/Ndop';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';
import { useTranslation } from '../i18n/I18nProvider';

export default function ScanPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  return (
    <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
      <PageTopBar
        title={t('scan.title')}
        subtitle={t('scan.subtitle')}
        backTo="/"
      />
      <main className="mx-auto w-full max-w-xl px-4 py-6 sm:px-6">
        <QRScanner onTokenScanned={(token) => navigate(`/menu/${encodeURIComponent(token)}`)} />
      </main>
      <NdopBand tone="light" height="h-2" className="mt-8" />
    </ThemeScope>
  );
}
