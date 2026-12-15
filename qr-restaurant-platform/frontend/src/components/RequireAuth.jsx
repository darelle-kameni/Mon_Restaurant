import { useEffect } from 'react';
import { Link, useNavigate } from '../router';
import { useAuth } from '../auth/AuthProvider';
import { ROLE_LABELS } from '../lib/roles';
import { Button, FullPageLoader } from './ui';

export default function RequireAuth({ roles, children }) {
  const { token, user, loading, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!token) navigate('/login', { replace: true });
  }, [token, navigate]);

  if (!token) return null;
  if (loading || !user) return <FullPageLoader label="Vérification de votre session…" />;

  if (roles && !roles.includes(user.role)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-5">
        <div className="card max-w-md p-6 text-center">
          <p className="font-display text-2xl font-bold text-ink">Accès réservé</p>
          <p className="mt-2 text-sm text-muted">
            Votre rôle ({ROLE_LABELS[user.role] || user.role}) ne permet pas d’accéder à cet écran.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button as={Link} to="/staff">
              Mon espace
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              Changer de compte
            </Button>
          </div>
        </div>
      </div>
    );
  }
  return children;
}
