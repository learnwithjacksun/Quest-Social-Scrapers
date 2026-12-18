/** Shared by <Button> and links that look like buttons. */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'zernio'
export type ButtonSize = 'sm' | 'md' | 'lg'

// rounded-md: less round than the client's rounded-xl
const base =
  'inline-flex items-center justify-center gap-2 rounded-md font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50'

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-hover',
  secondary: 'bg-subtle text-ink hover:bg-strong',
  ghost: 'text-muted hover:bg-subtle hover:text-ink',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  // Zernio's brand colour, for the buttons that hand the person over to Zernio (its focus ring matches, not Rello's blue)
  zernio: 'bg-zernio text-white hover:bg-zernio-hover focus-visible:outline-zernio',
}

// 44px touch targets on phones
const sizes: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3 text-sm sm:min-h-8',
  md: 'min-h-11 px-4 text-sm sm:min-h-10',
  lg: 'min-h-12 px-6 text-base',
}

export const buttonClass = (variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') =>
  `${base} ${variants[variant]} ${sizes[size]} ${extra}`
