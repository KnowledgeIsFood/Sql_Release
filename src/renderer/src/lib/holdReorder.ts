import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'

export const HOLD_MS = 380
export const HOLD_MOVE = 8

export type HoldPress =
  | { id: string; phase: 'hold' }
  | { id: string; phase: 'drag'; from: number; over: number; stride: number }

type DragSession = {
  id: string
  from: number
  over: number
  stride: number
  left: number
  grabY: number
  width: number
  layout: Array<{ top: number; height: number }>
}

export function slotShift(index: number, from: number, over: number, stride: number): number {
  if (index === from) return (over - from) * stride
  if (from < over && index > from && index <= over) return -stride
  if (from > over && index >= over && index < from) return stride
  return 0
}

export function useHoldReorder({
  ids,
  listRef,
  itemAttr,
  gap = 4,
  onActivate,
  onCommit
}: {
  ids: string[]
  listRef: RefObject<HTMLElement | null>
  itemAttr: string
  gap?: number
  onActivate?: (id: string) => void
  onCommit: (ids: string[]) => void | Promise<void>
}) {
  const [press, setPress] = useState<HoldPress | null>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const idsRef = useRef(ids)
  const pressRef = useRef(press)
  const dragRef = useRef<DragSession | null>(null)
  const skipClick = useRef(false)
  const lastPointer = useRef({ x: 0, y: 0 })
  const onActivateRef = useRef(onActivate)
  const onCommitRef = useRef(onCommit)
  idsRef.current = ids
  pressRef.current = press
  onActivateRef.current = onActivate
  onCommitRef.current = onCommit

  function dropIndexAt(clientY: number): number {
    const drag = dragRef.current
    const nav = listRef.current
    if (!drag || !nav || !drag.layout.length) return 0
    const y = clientY - nav.getBoundingClientRect().top + nav.scrollTop
    let over = drag.layout.length - 1
    for (let i = 0; i < drag.layout.length; i++) {
      const slot = drag.layout[i]
      if (y < slot.top + slot.height / 2) {
        over = i
        break
      }
    }
    return over
  }

  function moveGhost(clientX: number, clientY: number) {
    const drag = dragRef.current
    const ghost = ghostRef.current
    if (!drag || !ghost) return
    const nav = listRef.current
    if (nav) {
      const box = nav.getBoundingClientRect()
      if (clientY < box.top + 36) nav.scrollTop -= 14
      if (clientY > box.bottom - 36) nav.scrollTop += 14
    }
    const tilt = Math.max(-4, Math.min(4, (clientX - drag.left - drag.width / 2) / 18))
    ghost.style.width = `${drag.width}px`
    ghost.style.opacity = '1'
    ghost.style.transform = `translate3d(${drag.left}px, ${clientY - drag.grabY}px, 0) rotate(${tilt}deg) scale(1.06)`
    const over = dropIndexAt(clientY)
    if (over !== drag.over) {
      drag.over = over
      const next: HoldPress = { id: drag.id, phase: 'drag', from: drag.from, over, stride: drag.stride }
      pressRef.current = next
      setPress(next)
    }
  }

  function startHold(event: PointerEvent<HTMLElement>, id: string) {
    if (event.button !== 0) return
    const card = event.currentTarget
    const rect = card.getBoundingClientRect()
    const startX = event.clientX
    const startY = event.clientY
    const origin = idsRef.current
    const pointer = { x: event.clientX, y: event.clientY }
    lastPointer.current = pointer
    skipClick.current = false
    pressRef.current = { id, phase: 'hold' }
    setPress({ id, phase: 'hold' })

    const timer = window.setTimeout(() => {
      const nav = listRef.current
      const from = idsRef.current.indexOf(id)
      if (!nav || from < 0) return
      skipClick.current = true
      const layout = [...nav.querySelectorAll<HTMLElement>(`[${itemAttr}]`)].map((node) => ({
        top: node.offsetTop,
        height: node.offsetHeight
      }))
      const drag: DragSession = {
        id,
        from,
        over: from,
        stride: rect.height + gap,
        left: rect.left,
        grabY: pointer.y - rect.top,
        width: rect.width,
        layout
      }
      dragRef.current = drag
      const next: HoldPress = { id, phase: 'drag', from, over: from, stride: drag.stride }
      pressRef.current = next
      setPress(next)
      onActivateRef.current?.(id)
    }, HOLD_MS)

    const onMove = (e: globalThis.PointerEvent) => {
      lastPointer.current = { x: e.clientX, y: e.clientY }
      pointer.x = e.clientX
      pointer.y = e.clientY
      const moved = Math.hypot(e.clientX - startX, e.clientY - startY) > HOLD_MOVE
      const phase = pressRef.current?.phase
      if (phase !== 'drag' && moved) {
        window.clearTimeout(timer)
        pressRef.current = null
        setPress(null)
        return
      }
      if (phase === 'drag') {
        e.preventDefault()
        moveGhost(e.clientX, e.clientY)
      }
    }

    const finish = async () => {
      window.clearTimeout(timer)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      const drag = dragRef.current
      const wasDrag = pressRef.current?.phase === 'drag'
      pressRef.current = null
      dragRef.current = null
      setPress(null)
      if (!wasDrag || !drag || drag.from === drag.over) return
      const nextIds = [...origin]
      const [item] = nextIds.splice(drag.from, 1)
      nextIds.splice(drag.over, 0, item)
      listRef.current?.classList.add('is-settling')
      requestAnimationFrame(() => listRef.current?.classList.remove('is-settling'))
      await onCommitRef.current(nextIds)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
  }

  useLayoutEffect(() => {
    if (press?.phase !== 'drag') return
    const point = lastPointer.current
    moveGhost(point.x, point.y)
  }, [press?.phase])

  function shiftFor(index: number): number {
    if (press?.phase !== 'drag') return 0
    return slotShift(index, press.from, press.over, press.stride)
  }

  return { press, ghostRef, startHold, skipClick, shiftFor }
}
