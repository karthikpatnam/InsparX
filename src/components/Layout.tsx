import React from 'react';
import { NavLink } from 'react-router-dom';
import { AssistantDrawer } from './AssistantDrawer';
import { Icons } from './Icons';
import { NotificationBell } from './NotificationBell';

interface LayoutProps {
  children: React.ReactNode;
  onLogout?: () => void;
  isAdmin?: boolean;
  isPartner?: boolean;
  showNav?: boolean;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  labels?: {
    home: string;
    monitoring: string;
    claims: string;
    wallet?: string;
    profile: string;
    admin: string;
    partner?: string;
    triggers?: string;
    logout: string;
  };
}

const DEFAULT_LABELS = {
  home: 'Home',
  monitoring: 'Monitoring',
  claims: 'Claims',
  wallet: 'Wallet',
  profile: 'Profile',
  admin: 'Admin',
  partner: 'Partner',
  triggers: 'Triggers',
  logout: 'Logout',
};

export const Layout: React.FC<LayoutProps> = ({
  children,
  onLogout,
  isAdmin = false,
  isPartner = false,
  showNav = true,
  darkMode = false,
  onToggleDarkMode,
  labels = DEFAULT_LABELS,
}) => {
  return (
    <div className="min-h-screen flex flex-col bg-background text-on-surface">
      {/* Top Bar */}
      <header className="fixed top-0 w-full z-50 glass-effect shadow-[0_8px_24px_rgba(25,27,35,0.06)] flex justify-between items-center px-4 md:px-8 h-16">
        <NavLink to="/" className="flex items-center gap-3 min-h-[44px]">
          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <Icons.Shield className="text-primary w-6 h-6 fill-primary/20" />
          </div>
          <span className="text-xl font-extrabold text-primary font-headline tracking-tight hidden sm:block">
            InsparX
          </span>
        </NavLink>

        {/* Desktop Nav */}
        {showNav && (
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1 lg:gap-2">
            <DesktopNavItem to="/" end icon={<Icons.Home />} label={labels.home} />
            <DesktopNavItem to="/monitoring" icon={<Icons.Radar />} label={labels.monitoring} />
            <DesktopNavItem to="/claims" icon={<Icons.FileText />} label={labels.claims} />
            <DesktopNavItem to="/wallet" icon={<Icons.Wallet />} label={labels.wallet || 'Wallet'} />
            <DesktopNavItem to="/profile" icon={<Icons.User />} label={labels.profile} />
            <DesktopNavItem to="/triggers" icon={<Icons.Globe />} label={labels.triggers || 'Triggers'} />
            {(isPartner || isAdmin) && (
              <DesktopNavItem to="/partner" icon={<Icons.Building2 />} label={labels.partner || 'Partner'} />
            )}
            {isAdmin && (
              <DesktopNavItem to="/admin" icon={<Icons.ShieldCheck />} label={labels.admin} />
            )}
          </nav>
        )}

        <div className="flex items-center gap-1.5">
          {onToggleDarkMode && (
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              title={darkMode ? 'Light mode' : 'Dark mode'}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center text-secondary hover:bg-primary/10 hover:text-primary rounded-full transition-all active:scale-95"
            >
              {darkMode ? <Icons.Sun className="w-5 h-5" /> : <Icons.Moon className="w-5 h-5" />}
            </button>
          )}
          <NotificationBell />
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              aria-label={labels.logout}
              title={labels.logout}
              className="hidden md:flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 text-xs font-bold text-secondary hover:text-error hover:bg-error-container/40 rounded-full transition-all"
            >
              <Icons.LogOut className="w-4 h-4" />
              <span>{labels.logout}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 ${
          showNav ? 'pb-28 md:pb-12' : 'pb-12'
        } pt-22`}
      >
        {children}
      </main>

      {/* Mobile Bottom Nav */}
      {showNav && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 w-full glass-effect shadow-[0_-8px_24px_rgba(25,27,35,0.08)] rounded-t-3xl flex justify-around items-center px-2 pt-2 pb-4 z-50"
        >
          <NavItem to="/" end icon={<Icons.Home />} label={labels.home} />
          <NavItem to="/monitoring" icon={<Icons.Radar />} label={labels.monitoring} />
          <NavItem to="/claims" icon={<Icons.FileText />} label={labels.claims} />
          <NavItem to="/wallet" icon={<Icons.Wallet />} label={labels.wallet || 'Wallet'} />
          <NavItem to="/profile" icon={<Icons.User />} label={labels.profile} />
          {isPartner && !isAdmin && (
            <NavItem to="/partner" icon={<Icons.Building2 />} label={labels.partner || 'Partner'} />
          )}
          {isAdmin && <NavItem to="/admin" icon={<Icons.ShieldCheck />} label={labels.admin} />}
        </nav>
      )}
      {showNav && <AssistantDrawer />}
    </div>
  );
};

const DesktopNavItem = ({
  to,
  end = false,
  icon,
  label,
}: {
  to: string;
  end?: boolean;
  icon: React.ReactElement<{ className?: string }>;
  label: string;
}) => (
  <NavLink
    to={to}
    end={end}
    className={({ isActive }) =>
      `flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-full transition-all active:scale-95 ${
        isActive ? 'bg-primary text-on-primary shadow-md' : 'text-secondary hover:bg-primary/5 hover:text-primary'
      }`
    }
  >
    {React.cloneElement(icon, { className: 'w-5 h-5' })}
    <span className="text-sm font-bold font-headline">{label}</span>
  </NavLink>
);

const NavItem = ({
  to,
  end = false,
  icon,
  label,
}: {
  to: string;
  end?: boolean;
  icon: React.ReactElement<{ className?: string }>;
  label: string;
}) => (
  <NavLink
    to={to}
    end={end}
    className={({ isActive }) =>
      `flex flex-col items-center justify-center min-w-[58px] min-h-[48px] px-2 py-1.5 rounded-2xl transition-all active:scale-90 duration-150 ${
        isActive ? 'bg-primary/12 text-primary' : 'text-secondary'
      }`
    }
  >
    {({ isActive }) => (
      <>
        {React.cloneElement(icon, { className: `w-5 h-5 mb-0.5 ${isActive ? 'fill-primary/20' : ''}` })}
        <span className="text-[10px] font-bold tracking-wide uppercase">{label}</span>
      </>
    )}
  </NavLink>
);
