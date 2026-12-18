/**
 * Classes for inputs. 16px text on phones stops iOS zooming on focus.
 *
 * Focus: the border turns the solid brand blue, and a soft blue ring sits flush against it (outline-offset 0,
 * so there is no gap). The transparent resting border keeps the size the same, so nothing shifts on focus.
 */
export const inputClass =
  'w-full min-h-11 rounded-md border border-transparent bg-subtle px-3 text-base text-ink placeholder:text-muted/70 focus:border-brand focus:outline-3 focus:outline-offset-0 focus:outline-focus sm:text-sm sm:min-h-10'
