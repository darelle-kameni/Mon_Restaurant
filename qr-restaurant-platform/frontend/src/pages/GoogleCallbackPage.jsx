import { useEffect } from 'react';
import { useNavigate } from '../router';
import { useAuth } from '../auth/AuthProvider';
import { FullPageLoader } from '../components/ui';
import { DEFAULT_THEME, ThemeScope } from '../theme/ThemeProvider';
import { useTranslation } from '../i18n/I18nProvider';

/**
 * Reçoit le token après un retour de Google OAuth, connecte l'utilisateur
 * et le redirige vers son espace (admin ou staff).
 */
export default function GoogleCallbackPage() {
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');
    if (token) {
      login(token);
      // Nettoie le token de l'URL.
      window.history.replaceState({}, '', '/auth/google');
    } else {
      navigate('/login?error=google', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (user) {
      navigate(user.role === 'admin' ? '/admin' : '/staff', { replace: true });
    }
  }, [user, navigate]);

  return (
    <ThemeScope theme={DEFAULT_THEME} className="min-h-screen">
      <FullPageLoader label={t('common.loading')} />
    </ThemeScope>
  );
}
