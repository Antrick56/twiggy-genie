import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, MessageSquare, Package, ShieldCheck, Sparkles, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const navLinkClass = (path: string) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      location.pathname === path
        ? 'bg-[#1B6B4A] text-white'
        : 'text-[#5F5B53] hover:bg-[#EFECE4] hover:text-[#1C1B18]'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E0D7] bg-[#FAF8F5]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link to={user ? '/app' : '/'} className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1B6B4A] text-white shadow-xs">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="leading-tight">
            <span className="font-serif text-lg font-semibold tracking-tight text-[#1C1B18]">
              Twiggy Genie
            </span>
            <span className="hidden text-[11px] font-medium text-[#5F5B53] sm:block">
              Conversational Commerce
            </span>
          </div>
        </Link>

        {user ? (
          <div className="flex items-center gap-2 sm:gap-3">
            <nav className="flex items-center gap-1" aria-label="Main navigation">
              <Link to="/app" className={navLinkClass('/app')} aria-label="Genie" title="Genie">
                <MessageSquare className="h-4 w-4" />
                <span className="hidden sm:inline">Genie</span>
              </Link>
              <Link to="/orders" className={navLinkClass('/orders')} aria-label="Orders" title="Orders">
                <Package className="h-4 w-4" />
                <span className="hidden sm:inline">Orders</span>
              </Link>
              <Link to="/profile" className={navLinkClass('/profile')} aria-label="Profile" title="Profile">
                <User className="h-4 w-4" />
                <span className="hidden sm:inline">Profile</span>
              </Link>
            </nav>

            <div className="hidden items-center gap-1.5 rounded-full border border-[#D7E6DD] bg-[#EAF3EE] px-2.5 py-1 text-xs font-medium text-[#1B6B4A] md:flex">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span className="capitalize">{user.diet}</span>
              <span>·</span>
              <span>{user.city}</span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E0D7] bg-white px-2.5 py-1.5 text-xs font-medium text-[#5F5B53] transition hover:border-[#C8C0B2] hover:text-[#1C1B18]"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        ) : location.pathname === '/auth' ? (
          <Link
            to="/"
            className="text-sm font-medium text-[#5F5B53] transition hover:text-[#1C1B18]"
          >
            ← Back to Home
          </Link>
        ) : (
          <div className="flex items-center gap-3">
            <Link
              to="/auth"
              className="text-sm font-medium text-[#5F5B53] transition hover:text-[#1C1B18]"
            >
              Sign in
            </Link>
            <Link
              to="/auth?mode=register"
              className="rounded-xl bg-[#1B6B4A] px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-[#145339]"
            >
              Get Started
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}
