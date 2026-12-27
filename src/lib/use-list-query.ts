import { keepPreviousData, useQuery, type QueryKey, type UseQueryOptions } from '@tanstack/react-query'
import { useAfterDelay } from './use-after-delay'

/**
 * For data that depends on a filter, a page number or a date.
 *  - `data` is undefined only the very first time (show a skeleton then).
 *  - After that, switching the filter keeps the PREVIOUS result in `data` until the new one arrives,
 *    and `updating` turns true (after 150 ms) so the page can dim it and show an "Updating…" cue.
 *  - A quiet background refresh of the same data never sets `updating`.
 */
export function useListQuery<TQueryFnData, TData = TQueryFnData, TKey extends QueryKey = QueryKey>(
  options: UseQueryOptions<TQueryFnData, Error, TData, TKey>,
) {
  const q = useQuery({ ...options, placeholderData: keepPreviousData })
  const updating = useAfterDelay(q.isPlaceholderData, 150)
  return { data: q.data, updating }
}
