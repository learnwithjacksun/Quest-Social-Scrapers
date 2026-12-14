import type { ReactNode } from 'react'

/** A call, not an array literal, so JSX cells need no keys. */
export const row = (a: ReactNode, b: ReactNode): [ReactNode, ReactNode] => [a, b]
