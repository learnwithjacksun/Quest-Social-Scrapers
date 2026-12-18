/** The heading of a dashboard page. The pages are empty for now: each is just this, until it is built. */
export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="text-2xl font-bold">{children}</h1>
}
