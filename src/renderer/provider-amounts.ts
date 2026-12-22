import type { ModuleId } from '../shared/modules.js';
import type { ProviderAmount } from '../shared/providers.js';

type Amount = Pick<ProviderAmount, 'kind' | 'currency'>;

export function amountLabelKey(provider: ModuleId | undefined, amount: Amount) {
  if (provider === 'openrouter' && amount.kind === 'balance') return 'prepaid_balance';
  if (provider === 'venice' && amount.kind === 'balance') {
    return amount.currency === 'DIEM' ? 'daily_balance' : 'prepaid_balance';
  }
  return amount.kind;
}

// https://venice.ai/pricing — display the same balance in Credits without recording a second measurement.
export function veniceCredits(usd: number, language: string): string {
  return `${(usd * 100).toLocaleString(language, { maximumFractionDigits: 4 })} Credits`;
}
