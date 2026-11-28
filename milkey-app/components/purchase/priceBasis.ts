// Keep the list labels and the customer editor choices in sync.
export const PRICE_BASIS_OPTIONS = [
    { value: 'fat_snf', label: 'Rate Chart' },
    { value: 'rate', label: 'Fix Rate' },
    { value: 'fat', label: 'Fat Rate' },
] as const;

export function priceBasisLabel(value?: string | null): string {
    return PRICE_BASIS_OPTIONS.find(option => option.value === value)?.label ?? (value || '-');
}
