import type { ComponentProps } from 'react'
const paths = {
  expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
  shrink: 'M9 4v5H4m16 0h-5V4M4 15h5v5m6 0v-5h5',
  chat: 'M5 18a3 3 0 0 1-2-3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-8l-5 4z M7 8h10m-10 5h6',
  close: 'M6 6l12 12M6 18 18 6',
  settings:
    'M10 2h4l.7 2.3 2.1 1.3 2.4-.6 2 3.5-1.7 1.9v3.2l1.7 1.9-2 3.5-2.4-.6-2.1 1.3L14 22h-4l-.7-2.3-2.1-1.3-2.4.6-2-3.5 1.7-1.9v-3.2L2.8 8.5l2-3.5 2.4.6 2.1-1.3z M15.3 12a3.3 3.3 0 1 1-6.6 0 3.3 3.3 0 1 1 6.6 0',
  translation:
    'M2 5h12M8 2v3m4 0c-.6 5.3-4.8 9.8-9.5 12.3M5 8.5c1.5 3 3.5 5 6 6.7M12 21l5-12 5 12m-8.5-3.5h7',
  new: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6m6-2 3 3m-11 5 9-9a2 2 0 0 1 3 3l-9 9-4 1z',
  sound: 'M3 9v6h4l5 5V4L7 9zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  muted: 'M3 9v6h4l5 5V4L7 9zM16 9l6 6m-6 0 6-6',
  zoom: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6m-3-3v6',
  out: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6M7 10h6',
  focus: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m12-3a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  swap: 'M20 10A8 8 0 0 0 6 6L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
  play: 'M7 4 20 12 7 20Z',
  pause: 'M6 5h3v14H6zM15 5h3v14h-3z',
  stop: 'M5 5h14v14H5z',
  send: 'M21 3 3 10l8 3 3 8zM11 13 21 3',
}
type Name = keyof typeof paths
export function Icon({ name }: { name: Name }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={['play', 'pause', 'stop'].includes(name) ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function IconButton({
  name,
  label,
  ...props
}: Omit<ComponentProps<'button'>, 'name'> & { name: Name; label: string }) {
  return (
    <button type="button" className="icon" title={label} aria-label={label} {...props}>
      <Icon name={name} />
    </button>
  )
}
