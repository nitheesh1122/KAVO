import { Link } from 'react-router';

import { CONTACT_EMAIL } from '../../lib/site';
import { Logo } from '../domain/Logo';

/** Marketing footer: product links, account links and contact. */
export function MarketingFooter() {
  return (
    <footer className="border-t border-kavo-border bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm text-kavo-gray">
            Bank statements in, clear money picture out. Made in India.
          </p>
        </div>
        <nav aria-label="Product">
          <h2 className="text-sm font-bold text-kavo-navy">Product</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <a href="#how" className="text-kavo-navy-soft hover:text-kavo-navy">
                How it works
              </a>
            </li>
            <li>
              <a href="#privacy" className="text-kavo-navy-soft hover:text-kavo-navy">
                Privacy
              </a>
            </li>
            <li>
              <a href="#faq" className="text-kavo-navy-soft hover:text-kavo-navy">
                FAQ
              </a>
            </li>
          </ul>
        </nav>
        <nav aria-label="Account">
          <h2 className="text-sm font-bold text-kavo-navy">Account</h2>
          <ul className="mt-3 space-y-2 text-sm">
            <li>
              <Link to="/register" className="text-kavo-navy-soft hover:text-kavo-navy">
                Create account
              </Link>
            </li>
            <li>
              <Link to="/login" className="text-kavo-navy-soft hover:text-kavo-navy">
                Sign in
              </Link>
            </li>
          </ul>
        </nav>
        <div>
          <h2 className="text-sm font-bold text-kavo-navy">Contact</h2>
          <a
            href={`mailto:${CONTACT_EMAIL}`}
            className="mt-3 block text-sm text-kavo-navy-soft hover:text-kavo-navy"
          >
            {CONTACT_EMAIL}
          </a>
        </div>
      </div>
      <div className="border-t border-kavo-border">
        <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-kavo-gray sm:px-6">
          © {new Date().getFullYear()} Kavo. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
