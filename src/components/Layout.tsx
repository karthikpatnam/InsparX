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
    <div className="min-h-screen flex flex-col bg-paper text-ink">
      {/* Top Bar: solid paper surface + 1px bottom hairline */}
      <header className="sticky top-0 w-full z-40 bg-surface border-b border-rule">
        <div className="max-w-7xl mx-auto px-4 md:px-8 h-16 flex justify-between items-center gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <NavLink to="/" aria-label="InsparX home" className="flex items-center gap-2.5 min-h-[44px] shrink-0">
              <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center shrink-0">
                <Icons.Shield className="text-accent-ink w-4 h-4" />
              </div>
              <span className="text-lg font-bold text-ink font-headline tracking-tight">InsparX</span>
            </NavLink>

            {/* Primary Worker Navigation */}
            {showNav && (
              <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
                <DesktopNavItem to="/" end icon={<Icons.Home />} label={labels.home} />
                <DesktopNavItem to="/monitoring" icon={<Icons.Radar />} label={labels.monitoring} />
                <DesktopNavItem to="/claims" icon={<Icons.FileText />} label={labels.claims} />
                <DesktopNavItem to="/wallet" icon={<Icons.Wallet />} label={labels.wallet || 'Wallet'} />
                <DesktopNavItem to="/profile" icon={<Icons.User />} label={labels.profile} />
              </nav>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Secondary Workspace Links */}
            {showNav && (
              <nav aria-label="Secondary navigation" className="flex items-center gap-1 mr-1 pr-2 border-r border-rule">
                <SecondaryNavItem to="/triggers" label={labels.triggers || 'Triggers'} className="hidden lg:inline-flex" />
                {(isPartner || isAdmin) && (
                  <SecondaryNavItem to="/partner" label={labels.partner || 'Partner'} />
                )}
                {isAdmin && <SecondaryNavItem to="/admin" label={labels.admin} />}
              </nav>
            )}

            {onToggleDarkMode && (
              <button
                type="button"
                onClick={onToggleDarkMode}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                title={darkMode ? 'Light mode' : 'Dark mode'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-ink-2 hover:bg-paper-2 hover:text-ink rounded-lg transition-colors"
              >
                {darkMode ? <Icons.Sun className="w-4 h-4" /> : <Icons.Moon className="w-4 h-4" />}
              </button>
            )}

            <NotificationBell />

            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                aria-label={labels.logout}
                title={labels.logout}
                className="hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-sm font-medium text-ink-2 hover:text-error-ink hover:bg-error-soft rounded-lg transition-colors whitespace-nowrap"
              >
                <Icons.LogOut className="w-4 h-4" />
                <span>{labels.logout}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 w-full max-w-7xl mx-auto px-4 md:px-8 ${
          showNav ? 'pb-24 md:pb-12' : 'pb-12'
        } pt-6 md:pt-8`}
      >
        {children}
      </main>

      {/* Mobile Bottom Nav */}
      {showNav && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden fixed bottom-0 left-0 w-full bg-surface border-t border-rule flex justify-around items-center px-2 py-1.5 z-40"
        >
          <NavItem to="/" end icon={<Icons.Home />} label={labels.home} />
          <NavItem to="/monitoring" icon={<Icons.Radar />} label={labels.monitoring} />
          <NavItem to="/claims" icon={<Icons.FileText />} label={labels.claims} />
          <NavItem to="/wallet" icon={<Icons.Wallet />} label={labels.wallet || 'Wallet'} />
          <NavItem to="/profile" icon={<Icons.User />} label={labels.profile} />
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
      `flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
        isActive
          ? 'bg-accent-soft text-accent-text'
          : 'text-ink-2 hover:bg-paper-2 hover:text-ink'
      }`
    }
  >
    {React.cloneElement(icon, { className: 'w-4 h-4 shrink-0' })}
    <span>{label}</span>
  </NavLink>
);

const SecondaryNavItem = ({
  to,
  label,
  className = '',
}: {
  to: string;
  label: string;
  className?: string;
}) => (
  <NavLink
    to={to}
    className={({ isActive }) =>
      `inline-flex items-center min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
        isActive
          ? 'bg-accent-soft text-accent-text'
          : 'text-ink-2 hover:bg-paper-2 hover:text-ink'
      } ${className}`
    }
  >
    {label}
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
      `flex flex-col items-center justify-center min-w-[56px] min-h-[48px] px-2 py-1 rounded-lg transition-colors ${
        isActive ? 'text-accent-text bg-accent-soft' : 'text-ink-2 hover:text-ink'
      }`
    }
  >
    {React.cloneElement(icon, { className: 'w-4 h-4 mb-0.5 shrink-0' })}
    <span className="text-xs font-medium whitespace-nowrap">{label}</span>
  </NavLink>
);
