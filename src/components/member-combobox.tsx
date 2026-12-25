import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { memberSearchQuery } from '~/lib/queries'
import { Button, Field, inputClass } from './ui'

export type PickedMember = { id: string; name: string; username: string | null }

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return debounced
}

/**
 * Type a name or username; after a short pause the server is asked for matches, which appear in a dropdown.
 * Arrow keys + Enter pick, Esc closes. Once chosen it shows the member with a "Change" button.
 */
export function MemberCombobox({
  label = 'Member',
  value,
  onChange,
  error,
  hint,
  hasCommitment = false,
}: {
  label?: string
  value: PickedMember | null
  onChange: (m: PickedMember | null) => void
  error?: string
  hint?: string
  /** Only list members who have a commitment with an amount set. */
  hasCommitment?: boolean
}) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [refocus, setRefocus] = useState(false)
  const listId = useId()
  const typed = text.trim()
  const debounced = useDebounced(typed, 300)
  const waiting = typed !== debounced // typed, but the pause has not elapsed yet

  const { data, isFetching } = useQuery({
    ...memberSearchQuery(debounced, hasCommitment),
    enabled: open && !value,
    placeholderData: keepPreviousData,
  })
  const results = data ?? []
  const busy = waiting || isFetching

  useEffect(() => setActive(0), [data])

  function choose(m: PickedMember) {
    onChange(m)
    setText('')
    setOpen(false)
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((i) => Math.min(i + 1, Math.max(results.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === 'Enter' && open && results[active]) {
      e.preventDefault() // do not submit anything behind the dropdown
      choose(results[active])
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  return (
    <Field label={label} error={error} hint={hint}>
      {(p) =>
        value ? (
          <div className="flex gap-2">
            <input {...p} readOnly className={`${inputClass} bg-primary-wash/40`} value={`${value.name} (@${value.username})`} />
            <Button
              variant="secondary"
              onClick={() => {
                onChange(null)
                setRefocus(true)
              }}
            >
              Change
            </Button>
          </div>
        ) : (
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" />
            <input
              {...p}
              role="combobox"
              aria-expanded={open}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
              autoComplete="off"
              autoFocus={refocus}
              placeholder="Search by name or username"
              className={`${inputClass} pl-9`}
              value={text}
              onChange={(e) => {
                setText(e.target.value)
                setOpen(true)
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={onKeyDown}
            />
            {open && (
              <ul
                id={listId}
                role="listbox"
                aria-label={`${label} matches`}
                className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border border-line bg-surface shadow-lg"
              >
                {results.map((m, i) => (
                  <li
                    key={m.id}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    // mousedown (not click) so the input's blur does not close the list before the pick lands
                    onMouseDown={(e) => {
                      e.preventDefault()
                      choose(m)
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={`cursor-pointer px-3 py-2 text-sm ${i === active ? 'bg-primary-wash' : ''}`}
                  >
                    {m.name} <span className="text-mute">@{m.username}</span>
                  </li>
                ))}
                {results.length === 0 && (
                  <li role="presentation" className="px-3 py-3 text-sm text-mute">
                    {busy ? 'Searching…' : hasCommitment ? 'No matching member with a commitment amount set' : 'No matching members'}
                  </li>
                )}
              </ul>
            )}
            <p className="sr-only" aria-live="polite">
              {open && !busy ? `${results.length} ${results.length === 1 ? 'match' : 'matches'}` : ''}
            </p>
          </div>
        )
      }
    </Field>
  )
}
