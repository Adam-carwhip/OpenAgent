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
  gemini: {
    id: 'gemini',
    label: 'Gemini',
    dot: 'bg-[#3B82F6]',
    text: 'text-[#1D4ED8] dark:text-[#60A5FA]',
    softBg: 'bg-[#3B82F6]/10 dark:bg-[#3B82F6]/15',
    borderSelected: 'border-[#3B82F6] dark:border-[#60A5FA]',
    ringSelected: 'ring-[#3B82F6]/30 dark:ring-[#60A5FA]/35',
    chipActive: 'bg-[#2563EB] text-white border-transparent',
    chipBorder: 'hover:border-[#3B82F6]/60',
    btnSolid: 'bg-[#2563EB] text-white',
    iconBg: 'bg-[#2563EB]',
    iconText: 'text-white',
    accentBar: 'from-[#3B82F6] to-[#06B6D4]',
    hexPrimary: '#2563EB',
    hexSecondary: '#06B6D4',
  },
  groq: {
    id: 'groq',
    label: 'Groq',
    dot: 'bg-[#F97316]',
    text: 'text-[#C2410C] dark:text-[#FB923C]',
    softBg: 'bg-[#F97316]/10 dark:bg-[#F97316]/15',
    borderSelected: 'border-[#F97316] dark:border-[#FB923C]',
    ringSelected: 'ring-[#F97316]/30 dark:ring-[#FB923C]/35',
    chipActive: 'bg-[#EA580C] text-white border-transparent',
    chipBorder: 'hover:border-[#F97316]/60',
    btnSolid: 'bg-[#EA580C] text-white',
    iconBg: 'bg-[#EA580C]',
    iconText: 'text-white',
    accentBar: 'from-[#F97316] to-[#DC2626]',
    hexPrimary: '#EA580C',
    hexSecondary: '#DC2626',
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    dot: 'bg-[#8B5CF6]',
    text: 'text-[#6D28D9] dark:text-[#A78BFA]',
    softBg: 'bg-[#8B5CF6]/10 dark:bg-[#8B5CF6]/15',
    borderSelected: 'border-[#8B5CF6] dark:border-[#A78BFA]',
    ringSelected: 'ring-[#8B5CF6]/30 dark:ring-[#A78BFA]/35',
    chipActive: 'bg-[#7C3AED] text-white border-transparent',
    chipBorder: 'hover:border-[#8B5CF6]/60',
    btnSolid: 'bg-[#7C3AED] text-white',
    iconBg: 'bg-[#7C3AED]',
    iconText: 'text-white',
    accentBar: 'from-[#8B5CF6] to-[#4F46E5]',
    hexPrimary: '#7C3AED',
    hexSecondary: '#4F46E5',
  },
};
