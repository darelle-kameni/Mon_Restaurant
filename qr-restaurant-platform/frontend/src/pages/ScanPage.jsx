import { useNavigate } from '../router';
import PageTopBar from '../components/PageTopBar';
import QRScanner from '../components/QRScanner';
import { NdopBand } from '../components/Ndop';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';

export default function ScanPage() {
  const navigate = useNavigate();
  return (
    <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
      <PageTopBar
        title="Scanner le QR de votre table"
        subtitle="Le QR code est posé sur la table"
        backTo="/"
      />
      <main className="mx-auto w-full max-w-xl px-4 py-6 sm:px-6">
        <QRScanner onTokenScanned={(token) => navigate(`/menu/${encodeURIComponent(token)}`)} />
      </main>
      <NdopBand tone="light" height="h-2" className="mt-8" />
    </ThemeScope>
  );
}
