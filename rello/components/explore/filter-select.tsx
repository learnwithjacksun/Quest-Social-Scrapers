'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { Select } from '@/components/ui/select'

/** A dropdown that is really a set of addresses: choosing one goes there (the address bar stays the state). */
export function FilterSelect({
  label, value, options,
}: {
  label: string
  value: string
  options: { value: string; label: string; href: string }[]
}) {
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      {label}
      <Select
        value={value}
        aria-busy={pending}
        onChange={(e) => {
          const next = options.find((o) => o.value === e.target.value)
          if (next) start(() => router.push(next.href))
        }}
        className="w-auto! max-w-56"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  )
}
