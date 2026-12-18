import type { HTMLAttributes } from 'react'

// rounded-lg: less round than the client's rounded-2xl
export function Card({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`rounded-lg bg-surface ${className}`} {...rest} />
}
