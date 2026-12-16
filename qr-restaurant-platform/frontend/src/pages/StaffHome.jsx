import { useNavigate } from '../router';
import { useAuth } from '../auth/AuthProvider';
import StaffLayout from '../components/StaffLayout';
import { NdopBackdrop, NdopDivider } from '../components/Ndop';
import { Badge } from '../components/ui';
import { ROLE_LABELS } from '../lib/roles';
import { formatToday } from '../lib/format';

const ICONS = {
  kitchen: (
    <>
      <path d="M5 11h14v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7Z" />
      <path d="M3 11h18" />
      <path d="M8 7c0-2 1.2-2.5 1.2-4M12 7c0-2 1.2-2.5 1.2-4M16 7c0-2 1.2-2.5 1.2-4" />
    </>
  ),
  cashier: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M14.5 9.5c-.6-1-1.4-1.5-2.5-1.5-1.7 0-3 1-3 2.2 0 1.4 1.5 1.9 3 2.3 1.5.4 3 .9 3 2.3 0 1.2-1.3 2.2-3 2.2-1.1 0-1.9-.5-2.5-1.5M12 6v12" />
    </>
  ),
  menu: (
    <>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z" />
      <path d="M4 20.5A2.5 2.5 0 0 0 6.5 21H20M8 7h8M8 11h8" />
    </>
  ),
  tables: (
    <>
      <rect x="4" y="4" width="6" height="6" rx="1.5" />
      <rect x="14" y="4" width="6" height="6" rx="1.5" />
      <rect x="4" y="14" width="6" height="6" rx="1.5" />
      <rect x="14" y="14" width="6" height="6" rx="1.5" />
    </>
  ),
  reports: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
  appearance: (
    <>
      <path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.8 2-1.8 0-1.2-1-1.6-1-2.7 0-1 .8-1.5 1.8-1.5H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3Z" />
      <circle cx="7.5" cy="11.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="10.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="15" cy="8" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  staff: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20c.6-3.4 2.9-5.2 6-5.2s5.4 1.8 6 5.2" />
      <circle cx="17" cy="9" r="2.4" />
      <path d="M16 14.5c2.6-.3 4.5 1.2 5 4" />
    </>
  ),
  session: (
    <>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18" />
      <path d="M12 11v4" />
    </>
  ),
  payment: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2.5" />
      <path d="M2 10h20M6 15h4" />
    </>
  ),
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </>
  ),
};

function CardIcon({ name }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

const CARDS = [
  {
    to: '/staff/dashboard',
    title: 'Tableau de bord',
    description: 'Chiffre d’affaires, commandes, tables et paiements en temps réel.',
    roles: ['manager'],
    icon: 'dashboard',
  },
  {
    to: '/staff/kitchen',
    title: 'Écran cuisine',
    description: 'Commandes payées, préparation, plats prêts et alertes.',
    roles: ['manager', 'cook', 'server'],
    icon: 'kitchen',
  },
  {
    to: '/staff/cashier',
    title: 'Caisse',
    description: 'Commandes en attente de paiement et confirmations d’encaissement.',
    roles: ['manager', 'cashier'],
    icon: 'cashier',
  },
  {
    to: '/staff/caisse',
    title: 'Session de caisse',
    description: 'Ouverture, clôture et mouvements du fonds de caisse.',
    roles: ['manager', 'cashier'],
    icon: 'session',
  },
  {
    to: '/staff/paiement',
    title: 'Paiement Mobile Money',
    description: 'Identifiants marchands MTN MoMo et Orange Money.',
    roles: ['manager'],
    icon: 'payment',
  },
  {
    to: '/staff/menu',
    title: 'Menu',
    description: 'Plats, prix, options et disponibilités en temps réel.',
    roles: ['manager', 'cook'],
    icon: 'menu',
  },
  {
    to: '/staff/tables',
    title: 'Tables & QR',
    description: 'Zones, tables, QR codes à imprimer et états de salle.',
    roles: ['manager', 'server', 'cashier'],
    icon: 'tables',
  },
  {
    to: '/staff/reports',
    title: 'Rapports',
    description: 'Ventes, encaissements, moyens de paiement et exports.',
    roles: ['manager'],
    icon: 'reports',
  },
  {
    to: '/staff/appearance',
    title: 'Apparence',
    description: 'Couleurs, motifs ndop et identité de l’établissement.',
    roles: ['manager'],
    icon: 'appearance',
  },
  {
    to: '/staff/staff',
    title: 'Équipe',
    description: 'Comptes du personnel, rôles et accès.',
    roles: ['manager'],
    icon: 'staff',
  },
];

export default function StaffHome() {
  const { user, restaurant } = useAuth();
  const navigate = useNavigate();
  const cards = CARDS.filter((card) => card.roles.includes(user.role));

  return (
    <StaffLayout title="Mon espace" subtitle={formatToday()} wide>
      <section className="relative overflow-hidden rounded-card bg-primary p-6 text-on-primary shadow-soft sm:p-8">
        <NdopBackdrop opacity={0.18} />
        <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-end">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] opacity-75">
              {ROLE_LABELS[user.role] || user.role}
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold leading-tight sm:text-4xl">
              Bonjour, {user.name || user.email.split('@')[0]}.
            </h2>
            <p className="mt-2 max-w-lg text-sm opacity-80">
              {restaurant?.name || 'Votre restaurant'} · devise {restaurant?.currency || 'XOF'}.
              Les commandes n’arrivent en cuisine qu’après paiement confirmé.
            </p>
          </div>
          <Badge tone="dark" className="w-fit border-on-primary/20 bg-primary/40 text-on-primary">
            {restaurant?.name || 'Restaurant'}
          </Badge>
        </div>
      </section>

      <NdopDivider className="my-6" />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <button
            key={card.to}
            type="button"
            onClick={() => navigate(card.to)}
            className="group flex min-h-[150px] flex-col items-start rounded-card border border-line bg-surface p-5 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-btn bg-secondary text-primary transition-colors group-hover:bg-primary group-hover:text-on-primary">
              <CardIcon name={card.icon} />
            </span>
            <h3 className="mt-4 font-display text-xl font-bold text-ink">{card.title}</h3>
            <p className="mt-1 flex-1 text-sm leading-relaxed text-muted">{card.description}</p>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary">
              Ouvrir <span aria-hidden="true" className="transition-transform group-hover:translate-x-0.5">→</span>
            </span>
          </button>
        ))}
      </div>
    </StaffLayout>
  );
}
