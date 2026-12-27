import { useEffect, useState } from 'react'

/** True only after `flag` has stayed true for `ms`, so a quick load never flashes a loading cue. */
export function useAfterDelay(flag: boolean, ms: number) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!flag) {
      setOn(false)
      return
    }
    const t = setTimeout(() => setOn(true), ms)
    return () => clearTimeout(t)
  }, [flag, ms])
  return on
}
