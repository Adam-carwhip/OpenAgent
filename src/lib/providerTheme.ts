import { ProviderId } from '../types';

export interface ProviderBrand {
  id: ProviderId;
  label: string;
  dot: string;
  text: string;
  softBg: string;
  borderSelected: string;
  ringSelected: string;
  chipActive: string;
  chipBorder: string;
  btnSolid: string;
  iconBg: string;
  iconText: string;
  accentBar: string;
  hexPrimary: string;
  hexSecondary: string;
}

export const PROVIDER_BRANDS: Record<ProviderId, ProviderBrand> = {
  nvidia: {
    id: 'nvidia',
    label: 'NVIDIA',
    dot: 'bg-[#76B900]',
    text: 'text-[#4E7A00] dark:text-[#90DC00]',
    softBg: 'bg-[#76B900]/10 dark:bg-[#76B900]/15',
    borderSelected: 'border-[#76B900] dark:border-[#8DD600]',
    ringSelected: 'ring-[#76B900]/30 dark:ring-[#8DD600]/35',
    chipActive: 'bg-[#76B900] text-neutral-950 border-transparent',
    chipBorder: 'hover:border-[#76B900]/60',
    btnSolid: 'bg-[#76B900] text-neutral-950',
    iconBg: 'bg-[#76B900]',
    iconText: 'text-neutral-950',
    accentBar: 'from-[#76B900] to-[#4E8200]',
    hexPrimary: '#76B900',
    hexSecondary: '#4E8200',
  },
};
