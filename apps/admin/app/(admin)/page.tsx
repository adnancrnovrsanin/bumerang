// This route reads the session and redirects on it, so navigating here blocks
// on the server by design (see the Next.js guide "Authentication with Cache
// Components").
export const instant = false;

export default function HomePage() {
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold">Pregled opreme</h1>
      <p className="text-muted">Prijavljeni ste kao administrator.</p>
    </section>
  );
}
