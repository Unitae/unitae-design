import { type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from 'react'
import { cn } from './utils.ts'

export interface TimeFieldLabels {
  /** The clock button and the list of times it opens, e.g. « Choose a time ». */
  openList: string
}

export interface TimeFieldProps {
  id?: string
  /** Submitted with the form as `HH:MM` (empty when no time), through a hidden input. */
  name?: string
  /** The time as `HH:MM`, or null (or '') for none. Leave it out to let the field keep its own value. */
  value?: string | null
  defaultValue?: string | null
  onChange?: (value: string | null) => void
  /** The reader's language, e.g. `fr-FR`: 24 h or 12 h, written the way that language writes it. */
  locale: string
  labels: TimeFieldLabels
  /** Minutes between two times in the list. Defaults to 15; anything that is not a whole number of minutes falls back to 15. */
  step?: number
  /** First and last times that can be chosen, as `HH:MM`. */
  min?: string
  max?: string
  required?: boolean
  disabled?: boolean
  placeholder?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  className?: string
}

const DAY_MINUTES = 24 * 60
const DEFAULT_STEP = 15
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/
/** `9:30`, `9.30`, `9h30`, `9 h`, `9`, `9pm`, `9:30 am`. */
const TYPED = /^(\d{1,2})(?:\s*[:.h]\s*(\d{0,2}))?\s*(am|pm)?$/
/** `930`, `0930`, `1730`, `1730 pm`. */
const TYPED_PACKED = /^(\d{1,2})(\d{2})\s*(am|pm)?$/

const pad = (n: number) => String(n).padStart(2, '0')
const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3))
const toClock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`

/** A stored time: `HH:MM`, or null for anything else (an empty string included). */
function readClock(value: string | null | undefined): string | null {
  return value != null && CLOCK.test(value) ? value : null
}

/** A typed time as `HH:MM`, or null when it is not a time of day (« 24:00 », « 9:60 », « 13pm »). */
function readTyped(text: string): string | null {
  const input = text.trim().toLowerCase()
  const match = input.match(TYPED) ?? input.match(TYPED_PACKED)
  if (match == null) return null
  const [, hourText, minuteText = '', meridiem] = match
  const minute = minuteText === '' ? 0 : Number(minuteText)
  let hour = Number(hourText)
  if (meridiem != null) {
    if (hour < 1 || hour > 12) return null
    hour = (hour % 12) + (meridiem === 'pm' ? 12 : 0)
  }
  if (hour > 23 || minute > 59) return null
  return toClock(hour * 60 + minute)
}

/** The time as the reader's locale writes it (« 09:30 » in French, « 9:30 AM » in US English), always in UTC. */
function clockFormat(locale: string): (clock: string) => string {
  const twelveHour = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hour12 === true
  const formatter = new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    hour: twelveHour ? 'numeric' : '2-digit',
    minute: '2-digit',
  })
  return (clock) => formatter.format(new Date(Date.UTC(2000, 0, 1, Number(clock.slice(0, 2)), Number(clock.slice(3)))))
}

/**
 * A time of day written as the reader's locale writes it (« 09:30 », « 9:30 AM »). The reader can type it, in 24 h or
 * 12 h, with or without a separator (« 930 », « 9h30 », « 9pm »); while the field has focus it shows `HH:MM` so what
 * was typed reads back the same. A list of times at a step opens on click and is walked by keyboard; on a touch screen
 * the device's own picker opens instead. The value is a clock time (`HH:MM`) with no date and no zone.
 */
export function TimeField({
  id,
  name,
  value,
  defaultValue = null,
  onChange,
  locale,
  labels,
  step = DEFAULT_STEP,
  min,
  max,
  required,
  disabled,
  placeholder,
  className,
  ...aria
}: TimeFieldProps) {
  const format = useMemo(() => clockFormat(locale), [locale])
  const stepMinutes = Number.isInteger(step) && step > 0 && step <= DAY_MINUTES ? step : DEFAULT_STEP
  const [inner, setInner] = useState<string | null>(readClock(defaultValue))
  const current = value !== undefined ? readClock(value) : inner
  const [draft, setDraft] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const inRange = (clock: string) => (min == null || clock >= min) && (max == null || clock <= max)

  const set = (next: string | null) => {
    if (next === current) return
    if (value === undefined) setInner(next)
    onChange?.(next)
  }

  function commit() {
    if (draft == null) return
    const text = draft.trim()
    if (text === '') set(null)
    else {
      const typed = readTyped(text)
      if (typed != null && inRange(typed)) set(typed)
    }
    setDraft(null)
  }

  function close() {
    setOpen(false)
    fieldRef.current?.focus({ preventScroll: true })
    setDraft(null)
  }

  const shown = draft ?? (current != null ? format(current) : '')

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a focus handler only, to close the list when focus leaves
    <div
      ref={rootRef}
      className={cn('relative', className)}
      onBlur={(event) => {
        // Focus leaving the field and its list (by Tab, or a click elsewhere) closes the list.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false)
      }}
    >
      <input
        ref={fieldRef}
        id={id}
        type="text"
        autoComplete="off"
        value={shown}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        aria-describedby={aria['aria-describedby']}
        aria-invalid={aria['aria-invalid']}
        onFocus={() => {
          setOpen(false)
          setDraft(current ?? '')
        }}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && draft != null) {
            event.preventDefault()
            commit()
          }
        }}
        className="h-(--u-control-height,2.25rem) w-full min-w-0 rounded-md border border-input bg-surface py-1 pr-9 pl-3 text-foreground text-sm tabular-nums outline-none transition-[color,border-color,box-shadow] duration-(--u-duration-fast) placeholder:text-faint focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger"
      />
      <button
        type="button"
        aria-label={labels.openList}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        disabled={disabled}
        onClick={() => setOpen((previous) => !previous)}
        className="-translate-y-1/2 absolute top-1/2 right-1 inline-flex size-7 items-center justify-center rounded-md text-faint outline-none transition-colors duration-(--u-duration-fast) hover:bg-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:hidden"
      >
        <ClockIcon />
      </button>
      {/* On a touch screen the device's own picker opens: an invisible native field over the written one, 44 px tall. */}
      <input
        type="time"
        tabIndex={-1}
        aria-hidden="true"
        value={current ?? ''}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(event) => set(event.target.value || null)}
        className="absolute inset-x-0 top-0 hidden h-full w-full cursor-pointer opacity-0 pointer-coarse:top-1/2 pointer-coarse:block pointer-coarse:h-11 pointer-coarse:-translate-y-1/2"
      />
      {name != null && <input type="hidden" name={name} value={current ?? ''} />}
      {open && (
        <TimeList
          id={listId}
          label={labels.openList}
          current={current}
          stepMinutes={stepMinutes}
          inRange={inRange}
          format={format}
          onPick={(clock) => {
            set(clock)
            setOpen(false)
            fieldRef.current?.focus({ preventScroll: true })
            setDraft(null)
          }}
          onClose={close}
        />
      )}
    </div>
  )
}

const optionId = (listId: string, index: number) => `${listId}-${index}`

interface TimeListProps {
  id: string
  label: string
  current: string | null
  stepMinutes: number
  inRange: (clock: string) => boolean
  format: (clock: string) => string
  onPick: (clock: string) => void
  onClose: () => void
}

/**
 * The times at a step, opened beside the field. It is a listbox: the focus stays on it and `aria-activedescendant`
 * follows the arrow keys (Home / End for the ends, Page Up / Page Down by an hour). Times out of `min` / `max` are
 * listed but disabled. The current time is always listed, even off the step.
 */
function TimeList({ id, label, current, stepMinutes, inRange, format, onPick, onClose }: TimeListProps) {
  const options = useMemo(() => {
    const minutes = new Set<number>()
    for (let minute = 0; minute < DAY_MINUTES; minute += stepMinutes) minutes.add(minute)
    if (current != null) minutes.add(toMinutes(current))
    return [...minutes].sort((a, b) => a - b).map(toClock)
  }, [current, stepMinutes])
  const enabled = (index: number) => inRange(options[index])
  const listRef = useRef<HTMLDivElement>(null)

  // The option the list opens on: the current time, else the first one that can be chosen.
  const [opening] = useState(() => {
    const at = current != null ? options.indexOf(current) : -1
    if (at >= 0) return at
    return Math.max(
      options.findIndex((_, index) => inRange(options[index])),
      0,
    )
  })
  const [active, setActive] = useState(opening)

  // Open with the opening option in view, centred on the list.
  useEffect(() => {
    const list = listRef.current
    const option = document.getElementById(optionId(id, opening))
    list?.focus({ preventScroll: true })
    if (list == null || option == null) return
    list.scrollTop = option.offsetTop - list.clientHeight / 2 + option.offsetHeight / 2
  }, [opening, id])

  /** The nearest enabled option from `from` in `direction`, itself included. */
  const enabledFrom = (from: number, direction: 1 | -1): number | null => {
    for (let index = from; index >= 0 && index < options.length; index += direction) {
      if (enabled(index)) return index
    }
    return null
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: number | null
    switch (event.key) {
      case 'ArrowDown':
        next = enabledFrom(active + 1, 1)
        break
      case 'ArrowUp':
        next = enabledFrom(active - 1, -1)
        break
      case 'PageDown': {
        const target = toMinutes(options[active]) + 60
        const index = options.findIndex((clock) => toMinutes(clock) >= target)
        const from = index < 0 ? options.length - 1 : index
        next = enabledFrom(from, 1) ?? enabledFrom(from, -1)
        break
      }
      case 'PageUp': {
        const target = toMinutes(options[active]) - 60
        let index = options.length - 1
        while (index > 0 && toMinutes(options[index]) > target) index--
        next = enabledFrom(index, -1) ?? enabledFrom(index, 1)
        break
      }
      case 'Home':
        next = enabledFrom(0, 1)
        break
      case 'End':
        next = enabledFrom(options.length - 1, -1)
        break
      case 'Enter':
        event.preventDefault()
        if (enabled(active)) onPick(options[active])
        return
      case 'Escape':
        event.preventDefault()
        event.stopPropagation()
        onClose()
        return
      default:
        return
    }
    event.preventDefault()
    if (next == null) return
    setActive(next)
    document.getElementById(optionId(id, next))?.scrollIntoView?.({ block: 'nearest' })
  }

  return (
    <div
      id={id}
      ref={listRef}
      role="listbox"
      tabIndex={-1}
      aria-label={label}
      aria-activedescendant={optionId(id, active)}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        // One handler for the options: the one clicked is marked with its time.
        const option = (event.target as HTMLElement).closest<HTMLElement>('[data-clock]')
        const clock = option?.dataset.clock
        if (clock != null && enabled(options.indexOf(clock))) onPick(clock)
      }}
      // Pressing inside the list keeps the focus on it, so the field's blur does not close it.
      onMouseDown={(event) => event.preventDefault()}
      className="absolute top-full left-0 z-50 mt-1 max-h-64 w-32 overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-lg outline-none"
    >
      {options.map((clock, index) => (
        <div
          key={clock}
          id={optionId(id, index)}
          role="option"
          tabIndex={-1}
          data-clock={clock}
          aria-selected={clock === current}
          aria-disabled={!enabled(index)}
          className={cn(
            'flex h-8 w-full cursor-pointer items-center rounded-md px-2 text-foreground text-sm tabular-nums pointer-coarse:h-11',
            clock === current && 'bg-selected font-medium',
            index === active && 'ring-2 ring-ring ring-inset',
            enabled(index) ? 'hover:bg-hover' : 'cursor-not-allowed text-faint opacity-40',
          )}
        >
          {format(clock)}
        </div>
      ))}
    </div>
  )
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 16 16" width={16} height={16} aria-hidden="true">
      <circle cx={8} cy={8} r={5.5} fill="none" stroke="currentColor" strokeWidth={1.3} />
      <path d="M8 5.25V8l2 1.5" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" />
    </svg>
  )
}
