'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { ExternalLink, LogOut, Menu, Shield, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { isCmsAdminRole, UserRole } from '@industriallink/contracts';
import { BrandSidebarLockup } from '@/components/brand-logo';
import { restoreSession, tokenStore } from '@/lib/api';
import { adminNavForRole } from '@/lib/admin-nav';
import { fetchMe, logout } from '@/lib/auth';
import { bounceIfWrongHost, goToPublicApp, publicSiteUrl } from '@/lib/hosts';

const ADMIN_SIDEBAR_SCROLL_KEY = 'inlink_admin_sidebar_scroll';

export function AdminShell({
  children,
  fullWidth = false,
}: {
  children: ReactNode;
  fullWidth?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    void restoreSession().finally(() => setSessionReady(true));
  }, []);

  const hasToken = sessionReady && Boolean(tokenStore.get());

  const { data: user, isError, isLoading } = useQuery({
    queryKey: ['me'],
    queryFn: fetchMe,
    enabled: hasToken,
  });

  useEffect(() => {
    if (!sessionReady) return;
    if (!tokenStore.get()) {
      router.replace('/login');
    }
  }, [router, sessionReady]);

  useEffect(() => {
    if (isError) router.replace('/login');
  }, [isError, router]);

  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    if (!isCmsAdminRole(user.role)) {
      goToPublicApp('/');
      return;
    }
    if (user.role === UserRole.Editor) {
      const blocked =
        pathname.startsWith('/admin/users') ||
        pathname.startsWith('/admin/system-reset') ||
        pathname.startsWith('/admin/menus') ||
        pathname.startsWith('/admin/moderation') ||
        pathname.startsWith('/admin/jobs') ||
        pathname.startsWith('/admin/applications') ||
        pathname.startsWith('/admin/companies') ||
        pathname.startsWith('/admin/verification') ||
        pathname.startsWith('/admin/audit') ||
        pathname.startsWith('/admin/reports') ||
        pathname.startsWith('/admin/ai-settings') ||
        pathname.startsWith('/admin/footer');
      if (blocked) {
        router.replace('/admin');
        return;
      }
    }
    bounceIfWrongHost(user.role, `${window.location.pathname}${window.location.search}`);
  }, [user, pathname, router]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof window === 'undefined') return;
    try {
      const saved = window.sessionStorage.getItem(ADMIN_SIDEBAR_SCROLL_KEY);
      if (saved !== null) {
        const top = Number(saved);
        if (Number.isFinite(top) && top >= 0) {
          nav.scrollTop = top;
        }
      }
    } catch {
      // ignore storage errors
    }
    const activeEl = nav.querySelector<HTMLElement>('[data-admin-nav-active="true"]');
    if (activeEl) {
      const navRect = nav.getBoundingClientRect();
      const elRect = activeEl.getBoundingClientRect();
      if (elRect.top < navRect.top || elRect.bottom > navRect.bottom) {
        activeEl.scrollIntoView({ block: 'nearest' });
      }
    }
  }, [pathname, user?.role, sessionReady, isLoading]);

  async function onLogout() {
    await logout();
    goToPublicApp('/login');
  }

  function matches(href: string) {
    if (href === '/admin') return pathname === '/admin';
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  function isActive(href: string) {
    if (!matches(href)) return false;
    return !navSections.some((section) =>
      section.items.some((item) => item.href.length > href.length && matches(item.href)),
    );
  }

  if (!sessionReady || isLoading || (hasToken && !user && !isError)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--admin-bg)] text-sm text-slate-500">
        Đang tải admin...
      </div>
    );
  }

  if (user && !isCmsAdminRole(user.role)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--admin-bg)] text-sm text-slate-500">
        Không có quyền truy cập admin
      </div>
    );
  }

  const roleBadge = user?.role === UserRole.Editor ? 'Biên tập viên' : 'Superadmin';
  const navSections = adminNavForRole(user?.role);

  const saveSidebarScroll = (top: number) => {
    try {
      window.sessionStorage.setItem(ADMIN_SIDEBAR_SCROLL_KEY, String(top));
    } catch {
      // ignore storage errors
    }
  };

  const sidebar = (
    <aside className="flex h-full w-[248px] flex-col border-r border-slate-200/90 bg-white">
      <div className="shrink-0 border-b border-slate-100 px-4 py-4">
        <BrandSidebarLockup href="/admin" />
        <p className="mt-2.5 inline-flex items-center gap-1.5 rounded-md bg-brand-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-700">
          <Shield className="h-3 w-3" />
          {roleBadge}
          <span className="brand-accent-dot ml-0.5" aria-hidden />
        </p>
      </div>
      <nav
        ref={navRef}
        onScroll={(e) => saveSidebarScroll(e.currentTarget.scrollTop)}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
      >
        {navSections.map((section) => (
          <div key={section.title}>
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">
              {section.title}
            </p>
            <ul className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                if (item.soon) {
                  return (
                    <li key={item.label}>
                      <span className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-slate-400">
                        <Icon className="h-4 w-4 shrink-0" />
                        {item.label}
                        <span className="ml-auto text-[10px] uppercase tracking-wide">Soon</span>
                      </span>
                    </li>
                  );
                }
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      data-admin-nav-active={active ? 'true' : undefined}
                      onClick={() => {
                        if (navRef.current) saveSidebarScroll(navRef.current.scrollTop);
                      }}
                      className={clsx(
                        'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
                        active
                          ? 'bg-brand-600 text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                      )}
                    >
                      <Icon className={clsx('h-4 w-4 shrink-0', active ? 'opacity-95' : 'opacity-80')} />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="shrink-0 border-t border-slate-100 p-3">
        <p className="truncate px-2 text-[13px] font-semibold text-slate-800">
          {user?.displayName || 'Admin'}
        </p>
        <p className="truncate px-2 text-[11px] text-slate-400">{user?.email}</p>
        <button
          type="button"
          onClick={onLogout}
          className="mt-2 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[13px] font-medium text-rose-600 hover:bg-rose-50"
        >
          <LogOut className="h-4 w-4" /> Đăng xuất
        </button>
      </div>
    </aside>
  );

  return (
    <div className="flex min-h-screen bg-[var(--admin-bg)]">
      {/* Desktop: sidebar cố định theo viewport khi cuộn nội dung */}
      <div className="sticky top-0 z-40 hidden h-screen shrink-0 lg:block">{sidebar}</div>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-slate-900/40"
            aria-label="Đóng menu"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 h-full shadow-xl">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200/90 bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
          <button
            type="button"
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Mở menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-brand-600">inlink Admin</p>
            <p className="truncate text-xs text-slate-500">CMS · SEO · vận hành nền tảng</p>
          </div>
          <a
            href={publicSiteUrl()}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#072348] transition hover:border-slate-300 hover:bg-slate-50"
          >
            Xem trang chủ
            <ExternalLink className="h-3.5 w-3.5 text-[#E8872A]" />
          </a>
        </header>
        <main
          className={clsx(
            'mx-auto w-full flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:px-8',
            !fullWidth && 'max-w-7xl',
          )}
        >
          {children}
        </main>
      </div>
    </div>
  );
}
