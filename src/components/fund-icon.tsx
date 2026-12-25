import { Building2, Coins, Gift, Globe, MapPin, Sparkles, Users, type LucideIcon } from 'lucide-react'
import type { Fund } from '~/lib/money'

export const FUND_ICONS: Record<Fund, LucideIcon> = {
  TITHE: Coins,
  OFFERING: Gift,
  BUILDING_FUND: Building2,
  FOREIGN_MISSIONS: Globe,
  LOCAL_MISSIONS: MapPin,
  MISSIONS_CONFERENCE: Users,
  OTHERS: Sparkles,
}

/** A small colored tile with the fund's icon. Gold marks something finished, indigo everything else. */
export function FundChip({ fund, tone = 'primary' }: { fund: Fund; tone?: 'primary' | 'accent' }) {
  const Icon = FUND_ICONS[fund]
  return (
    <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone === 'accent' ? 'bg-accent text-ink' : 'bg-primary-wash text-primary'}`}>
      <Icon aria-hidden className="size-5" />
    </span>
  )
}
