'use client'

import { ArrowDown01Icon, CheckmarkCircle02Icon, Logout01Icon, Settings02Icon, UserGroupIcon } from '@hugeicons/core-free-icons'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { ZernioMark } from '@/components/zernio-mark'
import { signOut } from '@/lib/auth/actions'
import { unlinkZernio } from '@/lib/zernio/actions'

/** Whether the person's Zernio account is linked. Left out when that couldn't be read: the menu then skips the row. */
export type ZernioState = { linked: false } | { linked: true; account?: string }

const item =
  'flex min-h-11 w-full items-center gap-2.5 rounded-md px-3 text-left text-sm font-medium text-ink transition-colors hover:bg-subtle sm:min-h-9'

/** The avatar and chevron at the top right, and the menu they open: who is signed in, Accounts, Settings, Zernio, Log out. */
export function UserMenu({ email, zernio }: { email: string; zernio?: ZernioState }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  // while open: a click outside, or Esc, closes it (Esc also puts focus back on the avatar)
  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      trigger.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const close = () => setOpen(false)

  return (
    <div ref={root} className="relative">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls="user-menu"
        aria-label="Account menu"
        title={email}
        className="flex h-8 items-center gap-1 rounded-md pr-1.5 pl-1 transition-colors hover:bg-strong"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
          {email.charAt(0).toUpperCase()}
        </span>
        <Icon icon={ArrowDown01Icon} size={14} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div id="user-menu" className="absolute top-full right-0 z-40 mt-2 w-64 rounded-lg bg-surface p-2 shadow-lg ring-1 ring-strong">
          <div className="px-3 py-2">
            <p className="text-xs text-muted">Signed in as</p>
            <p className="text-sm font-semibold break-all">{email}</p>
          </div>

          <div className="my-1 h-px bg-strong" />

          <Link href="/dashboard/accounts" onClick={close} className={item}>
            <Icon icon={UserGroupIcon} />
            Accounts
          </Link>
          <Link href="/dashboard/settings" onClick={close} className={item}>
            <Icon icon={Settings02Icon} />
            Settings
          </Link>

          {/* the Zernio row is left out when it couldn't be read: no empty section, no double line */}
          {zernio && <div className="my-1 h-px bg-strong" />}
          {zernio?.linked === false && (
            <Link href="/connect" onClick={close} className={item}>
              <ZernioMark size={18} className="text-zernio" />
              Link Zernio
            </Link>
          )}
          {zernio?.linked && (
            <>
              <p className="flex items-center gap-2.5 px-3 py-2 text-sm text-muted">
                <Icon icon={CheckmarkCircle02Icon} className="shrink-0 text-brand-text" />
                <span className="min-w-0">
                  Zernio linked
                  {zernio.account && <span className="block truncate text-xs">{zernio.account}</span>}
                </span>
              </p>
              <form action={unlinkZernio}>
                <button type="submit" className={item}>
                  <ZernioMark size={18} className="text-zernio" />
                  Disconnect Zernio
                </button>
              </form>
            </>
          )}

          <div className="my-1 h-px bg-strong" />

          <form action={signOut}>
            <button type="submit" className={item}>
              <Icon icon={Logout01Icon} />
              Log out
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
