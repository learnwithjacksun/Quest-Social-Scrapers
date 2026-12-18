import Image from 'next/image'

type Partner = { name: string; role: string; logo?: string }

/**
 * The services Rello runs on, and what each one does for the person using it.
 * `logo` is a file in public/. Logos are square and bring their own rounded corners.
 */
const PARTNERS: Partner[] = [
  { name: 'Zernio', role: 'Publishes and schedules your posts', logo: '/zernio.png' },
  { name: 'Quest Social Scrapers', role: 'Brings in data from social media', logo: '/quest-social-scrapers.svg' },
]

export function SiteFooter() {
  return (
    <footer className="mx-auto w-full max-w-3xl px-4 pb-8 sm:px-6">
      <div className="rounded-lg bg-surface px-5 py-5 sm:px-8">
        <p className="text-center text-xs font-semibold tracking-wider text-muted uppercase">Powered by</p>
        <ul className="mt-4 flex flex-col gap-4 sm:flex-row sm:justify-center sm:gap-12">
          {PARTNERS.map((partner) => (
            <li key={partner.name} className="flex items-center gap-3">
              {partner.logo && (
                <Image src={partner.logo} alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
              )}
              <div className="min-w-0">
                <p className="leading-tight font-bold">{partner.name}</p>
                <p className="text-sm text-muted">{partner.role}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  )
}
