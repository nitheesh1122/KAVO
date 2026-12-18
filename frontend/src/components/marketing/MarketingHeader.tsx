import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Logo } from '../domain/Logo';
import { buttonClasses } from '../ui/buttonClasses';

const SECTIONS = [
  { href: '#how', label: 'How it works' },
  { href: '#privacy', label: 'Privacy' },
  { href: '#faq', label: 'FAQ' },
] as const;

/** Sticky site header; on phones the links fold into a disclosure menu. */
export function MarketingHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-kavo-border/70 bg-white/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link to="/" className="rounded-input">
          <Logo />
        </Link>

        <nav aria-label="Site" className="hidden items-center gap-1 md:flex">
          {SECTIONS.map((s) => (
            <a
              key={s.href}
              href={s.href}
              className="rounded-full px-3.5 py-2 text-sm font-semibold text-kavo-navy-soft hover:bg-kavo-bg hover:text-kavo-navy"
            >
              {s.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link to="/login" className={buttonClasses('ghost', 'md', 'hidden sm:inline-flex')}>
            Sign in
          </Link>
          <Link to="/register" className={buttonClasses('primary')}>
            Get started
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
            className="flex h-10 w-10 items-center justify-center rounded-full text-kavo-navy hover:bg-kavo-bg md:hidden"
          >
            {open ? (
              <X aria-hidden="true" className="h-5 w-5" />
            ) : (
              <Menu aria-hidden="true" className="h-5 w-5" />
            )}
          </button>
        </div>
      </div>

      {open && (
        <nav
          id="site-menu"
          aria-label="Site (mobile)"
          className="border-t border-kavo-border bg-white px-4 pb-4 pt-2 md:hidden"
        >
          <ul className="space-y-1">
            {SECTIONS.map((s) => (
              <li key={s.href}>
                <a
                  href={s.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-input px-3 py-2.5 text-base font-semibold text-kavo-navy hover:bg-kavo-bg"
                >
                  {s.label}
                </a>
              </li>
            ))}
            <li>
              <Link
                to="/login"
                className="block rounded-input px-3 py-2.5 text-base font-semibold text-kavo-navy hover:bg-kavo-bg"
              >
                Sign in
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
