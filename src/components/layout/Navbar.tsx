import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  Search,
  Compass,
  Heart,
  Scale,
  PlusCircle,
  Shield,
  Building,
  LogOut,
  Menu,
  X,
  ChevronDown,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCompare } from '../../context/CompareContext';
import { useToast } from '../../context/ToastContext';
import { AuthModal } from '../auth/AuthModal';
import { BrandLogo } from './BrandLogo';

const ROLE_LABELS: Record<string, string> = {
  USER: 'Người thuê',
  OWNER: 'Chủ trọ',
  ADMIN: 'Quản trị viên',
};

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const { compareRooms } = useCompare();
  const { showToast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const isActive = (path: string) => location.pathname === path;

  // Close menus on route change
  useEffect(() => {
    setMobileMenuOpen(false);
    setUserDropdownOpen(false);
  }, [location.pathname]);

  // Close user dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setUserDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navLinkClass = (path: string) =>
    `px-2.5 xl:px-3 py-2 rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
      isActive(path)
        ? 'text-emerald-800 bg-emerald-50/90 font-semibold'
        : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100/80'
    }`;

  const mobileLinkClass = (path: string, accent: 'emerald' | 'rose' = 'emerald') => {
    const activeMap = {
      emerald: 'bg-emerald-50 text-emerald-800 font-semibold',
      rose: 'bg-rose-50 text-rose-700 font-semibold',
    };
    return `flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm transition ${
      isActive(path) ? activeMap[accent] : 'text-stone-700 font-medium hover:bg-stone-100'
    }`;
  };

  const handlePostRoomClick = () => {
    setMobileMenuOpen(false);
    if (!user) {
      showToast('Vui lòng đăng nhập tài khoản Chủ trọ để đăng tin cho thuê.', 'info');
      setAuthMode('login');
      setAuthModalOpen(true);
      return;
    }
    if (user.role === 'OWNER' || user.role === 'ADMIN') {
      navigate('/owner');
      return;
    }
    showToast('Tính năng đăng tin dành cho tài khoản Chủ trọ.', 'info');
  };

  return (
    <>
      <nav className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200/90">
        <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-6 xl:px-8">
          <div className="flex items-center justify-between flex-nowrap gap-2 xl:gap-4 h-16">
            {/* Logo */}
            <Link to="/" className="group shrink-0 min-w-0">
              <BrandLogo variant="full" theme="light" size="md" showTagline />
            </Link>

            {/* Desktop Navigation Links - Always 1 single row */}
            <div className="hidden lg:flex items-center flex-nowrap gap-0.5 xl:gap-1 font-medium text-[13px] xl:text-sm min-w-0">
              <Link to="/" className={navLinkClass('/')}>
                Trang chủ
              </Link>

              <Link to="/rooms" className={navLinkClass('/rooms')}>
                <Search className="w-4 h-4 shrink-0" />
                <span>Tìm phòng</span>
              </Link>

              <Link
                to="/ai-search"
                className={navLinkClass('/ai-search')}
              >
                <Compass className="w-4 h-4 shrink-0" />
                <span>Gợi ý phòng</span>
              </Link>

              {compareRooms.length > 0 && (
                <Link to="/compare" className={navLinkClass('/compare')}>
                  <Scale className="w-4 h-4 shrink-0" />
                  <span>So sánh</span>
                  <span className="bg-emerald-700 text-white text-[11px] font-bold px-1.5 py-0.2 rounded-full leading-tight tabular-nums">
                    {compareRooms.length}
                  </span>
                </Link>
              )}

              <Link to="/favorites" className={navLinkClass('/favorites')}>
                <Heart className={`w-4 h-4 shrink-0 ${isActive('/favorites') ? 'text-emerald-700' : 'text-stone-500'}`} />
                <span>Đã lưu</span>
              </Link>

              {user?.role === 'OWNER' && (
                <Link to="/owner" className={navLinkClass('/owner')}>
                  <Building className="w-4 h-4 shrink-0" />
                  <span>Quản lý phòng</span>
                </Link>
              )}

              {user?.role === 'ADMIN' && (
                <Link
                  to="/admin"
                  className={`px-2.5 xl:px-3 py-2 rounded-lg transition flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    isActive('/admin')
                      ? 'text-rose-700 bg-rose-50 font-semibold'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
                  }`}
                >
                  <Shield className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>Quản trị</span>
                </Link>
              )}
            </div>

            {/* Right Action Buttons - Always 1 single row */}
            <div className="hidden lg:flex items-center flex-nowrap gap-2 xl:gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handlePostRoomClick}
                className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-[13px] xl:text-sm font-semibold px-3 xl:px-3.5 py-2 rounded-lg transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4 shrink-0" />
                <span className="xl:hidden">Đăng tin</span>
                <span className="hidden xl:inline">Đăng tin cho thuê</span>
              </button>

              {user ? (
                <div className="relative shrink-0" ref={dropdownRef}>
                  <button
                    type="button"
                    onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                    aria-expanded={userDropdownOpen}
                    className="flex items-center gap-2 p-1 pl-1.5 xl:pl-2 bg-stone-100 hover:bg-stone-200/70 rounded-lg transition whitespace-nowrap cursor-pointer"
                  >
                    <img
                      src={user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100'}
                      alt={user.full_name}
                      className="w-8 h-8 rounded-md object-cover shrink-0"
                    />
                    <div className="hidden xl:block text-left pr-1">
                      <div className="text-xs font-semibold text-stone-800 leading-tight max-w-[110px] truncate">
                        {user.full_name}
                      </div>
                      <div className="text-[10px] text-emerald-700 font-medium leading-tight">
                        {ROLE_LABELS[user.role] || user.role}
                      </div>
                    </div>
                    <ChevronDown className="w-3.5 h-3.5 text-stone-500 mr-1 shrink-0" />
                  </button>

                  {userDropdownOpen && (
                    <div
                      className="absolute right-0 mt-2 w-56 bg-white rounded-xl shadow-lg border border-stone-200 py-1.5 z-50 panel-enter"
                      onClick={() => setUserDropdownOpen(false)}
                    >
                      <div className="px-4 py-2 border-b border-stone-100">
                        <p className="text-xs font-semibold text-stone-900 truncate">{user.full_name}</p>
                        <p className="text-xs text-stone-500 truncate">{user.email}</p>
                        <span className="inline-block mt-1 text-[10px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md">
                          {ROLE_LABELS[user.role] || user.role}
                        </span>
                      </div>

                      {user.role === 'OWNER' && (
                        <Link
                          to="/owner"
                          className="flex items-center gap-2 px-4 py-2 text-sm text-stone-700 hover:bg-stone-50"
                        >
                          <Building className="w-4 h-4 text-emerald-700" />
                          Kênh chủ phòng trọ
                        </Link>
                      )}

                      {user.role === 'ADMIN' && (
                        <Link
                          to="/admin"
                          className="flex items-center gap-2 px-4 py-2 text-sm text-stone-700 hover:bg-stone-50"
                        >
                          <Shield className="w-4 h-4 text-rose-600" />
                          Trang Quản trị Hệ thống
                        </Link>
                      )}

                      <Link
                        to="/favorites"
                        className="flex items-center gap-2 px-4 py-2 text-sm text-stone-700 hover:bg-stone-50"
                      >
                        <Heart className="w-4 h-4 text-rose-500" />
                        Phòng đã lưu
                      </Link>

                      <button
                        type="button"
                        onClick={logout}
                        className="w-full flex items-center gap-2 px-4 py-2 text-sm text-rose-600 hover:bg-rose-50 text-left border-t border-stone-100 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        Đăng xuất
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex items-center flex-nowrap gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthModalOpen(true);
                    }}
                    className="text-[13px] xl:text-sm font-semibold text-stone-700 hover:text-stone-900 px-2.5 xl:px-3 py-2 rounded-lg transition hover:bg-stone-100 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Đăng nhập
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setAuthModalOpen(true);
                    }}
                    className="text-[13px] xl:text-sm font-semibold bg-white hover:bg-stone-50 text-stone-800 border border-stone-300 px-3 xl:px-3.5 py-2 rounded-lg transition whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Đăng ký
                  </button>
                </div>
              )}
            </div>

            {/* Mobile / Tablet Hamburger */}
            <div className="flex items-center flex-nowrap gap-1.5 lg:hidden shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label="Mở menu điều hướng"
                aria-expanded={mobileMenuOpen}
                className="p-2 rounded-xl text-slate-600 hover:bg-slate-100 transition shrink-0"
              >
                {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile / Tablet Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 bg-white px-4 pt-3 pb-5 space-y-1.5 max-h-[calc(100vh-4rem)] overflow-y-auto shadow-lg">
            <Link to="/" onClick={() => setMobileMenuOpen(false)} className={mobileLinkClass('/')}>
              <Home className="w-5 h-5 shrink-0" />
              Trang chủ
            </Link>
            <Link to="/rooms" onClick={() => setMobileMenuOpen(false)} className={mobileLinkClass('/rooms')}>
              <Search className="w-5 h-5 shrink-0" />
              Tìm phòng Thái Nguyên
            </Link>
            <Link
              to="/ai-search"
              onClick={() => setMobileMenuOpen(false)}
              className={mobileLinkClass('/ai-search')}
            >
              <Compass className="w-5 h-5 shrink-0" />
              Gợi ý phòng
            </Link>
            <Link to="/favorites" onClick={() => setMobileMenuOpen(false)} className={mobileLinkClass('/favorites')}>
              <Heart className="w-5 h-5 text-rose-500 shrink-0" />
              Phòng đã lưu
            </Link>
            {compareRooms.length > 0 && (
              <Link to="/compare" onClick={() => setMobileMenuOpen(false)} className={mobileLinkClass('/compare')}>
                <Scale className="w-5 h-5 text-emerald-700 shrink-0" />
                So sánh ({compareRooms.length})
              </Link>
            )}

            {user?.role === 'OWNER' && (
              <Link to="/owner" onClick={() => setMobileMenuOpen(false)} className={mobileLinkClass('/owner')}>
                <Building className="w-5 h-5 text-emerald-700 shrink-0" />
                Kênh chủ phòng trọ
              </Link>
            )}

            {user?.role === 'ADMIN' && (
              <Link to="/admin" onClick={() => setMobileMenuOpen(false)} className={mobileLinkClass('/admin', 'rose')}>
                <Shield className="w-5 h-5 text-rose-600 shrink-0" />
                Quản trị Admin
              </Link>
            )}

            <div className="pt-2">
              <button
                type="button"
                onClick={handlePostRoomClick}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg text-sm transition cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                Đăng tin cho thuê
              </button>
            </div>

            <div className="pt-3 mt-2 border-t border-slate-100">
              {user ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-3 p-2.5 bg-slate-50 rounded-xl">
                    <img
                      src={user.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100'}
                      alt={user.full_name}
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-slate-900 truncate">{user.full_name}</p>
                      <p className="text-xs text-slate-500 truncate">{user.email}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2.5 text-rose-600 font-semibold bg-rose-50 hover:bg-rose-100 rounded-xl text-sm transition"
                  >
                    <LogOut className="w-4 h-4" />
                    Đăng xuất
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setAuthModalOpen(true);
                      setMobileMenuOpen(false);
                    }}
                    className="py-2.5 border border-slate-300 font-semibold rounded-xl text-slate-800 text-sm hover:bg-slate-50 transition"
                  >
                    Đăng nhập
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setAuthModalOpen(true);
                      setMobileMenuOpen(false);
                    }}
                    className="py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl text-sm transition"
                  >
                    Đăng ký
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </nav>

      {/* Auth Modal */}
      <AuthModal
        isOpen={authModalOpen}
        initialMode={authMode}
        onClose={() => setAuthModalOpen(false)}
      />
    </>
  );
};
