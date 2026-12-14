import { Button } from '@/components/ui/button'
import { inputClass } from '@/components/ui/field'
import type { ActionParam } from '@/lib/gateway'
import { Select } from '@/components/ui/select'

export type FormValues = Record<string, string>

/** A form generated from an action's params: selects for fixed lists, checkboxes for flags. */
export function ParamForm({
  params,
  values,
  onChange,
  onSubmit,
  busy,
}: {
  params: ActionParam[]
  values: FormValues
  onChange: (v: FormValues) => void
  onSubmit: () => void
  busy: boolean
}) {
  const set = (name: string, value: string) => onChange({ ...values, [name]: value })
  const required = params.filter((p) => p.required)
  const optional = params.filter((p) => !p.required)

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      {params.length === 0 && <p className="text-sm text-muted">This action takes no input.</p>}
      {required.length > 0 && <Fields params={required} values={values} set={set} />}
      {optional.length > 0 && (
        <details className="rounded-xl bg-subtle px-3 py-2" open={optional.some((p) => values[p.name])}>
          <summary className="cursor-pointer select-none text-sm text-muted">
            Optional ({optional.length}): {optional.map((p) => p.name).join(', ')}
          </summary>
          <div className="mt-3">
            <Fields params={optional} values={values} set={set} />
          </div>
        </details>
      )}
      <Button type="submit" busy={busy} className="w-full sm:w-auto">
        {busy ? 'Running…' : 'Run'}
      </Button>
    </form>
  )
}

function Fields({ params, values, set }: { params: ActionParam[]; values: FormValues; set: (n: string, v: string) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {params.map((p) => (
        <Field key={p.name} param={p} value={values[p.name] ?? ''} set={(v) => set(p.name, v)} />
      ))}
    </div>
  )
}

function Field({ param: p, value, set }: { param: ActionParam; value: string; set: (v: string) => void }) {
  const id = `param-${p.name}`
  const hint = [p.description, p.format].filter(Boolean).join(' · ')
  const input = inputClass

  let control
  if (p.enum) {
    control = (
      <Select id={id} value={value} onChange={(e) => set(e.target.value)}>
        {!p.required && <option value="">{p.default !== undefined ? `default (${String(p.default)})` : '—'}</option>}
        {p.enum.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
    )
  } else if (p.type === 'boolean') {
    control = (
      <label className="flex items-center gap-2 text-sm">
        <input id={id} type="checkbox" checked={value === 'true'} onChange={(e) => set(e.target.checked ? 'true' : '')} />
        <span className="text-muted">{value === 'true' ? 'true' : 'off'}</span>
      </label>
    )
  } else {
    control = (
      <input
        id={id}
        className={input}
        type={p.type === 'integer' || p.type === 'number' ? 'number' : 'text'}
        min={p.minimum}
        max={p.maximum}
        value={value}
        placeholder={p.example ?? (p.default !== undefined ? String(p.default) : '')}
        required={p.required}
        onChange={(e) => set(e.target.value)}
      />
    )
  }

  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex items-baseline gap-2 text-sm font-medium text-ink">
        <code>{p.name}</code>
        <span className="text-xs font-normal text-muted">
          {p.type}
          {p.required ? ' · required' : ''}
        </span>
      </label>
      {control}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}
