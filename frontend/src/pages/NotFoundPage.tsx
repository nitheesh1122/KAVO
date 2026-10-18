import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-kavo-bg px-6 text-center">
      <h1 className="text-[20px] font-semibold text-kavo-ink">Page not found</h1>
      <Link to="/" className="mt-3 text-kavo-blue underline">
        Go to the home page
      </Link>
    </main>
  );
}
