import { useId } from 'react';

/** Desk Store 标志：与官网标志同款的深色底板和双色 X，外形是一只购物袋。 */
export function BrandLogo({ size = 32, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width={size} height={size} className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}p`} x1="10" y1="2" x2="54" y2="62" gradientUnits="userSpaceOnUse">
          <stop stopColor="#16303f" />
          <stop offset="1" stopColor="#0a1526" />
        </linearGradient>
        <linearGradient id={`${id}m`} x1="42" y1="28" x2="22" y2="50" gradientUnits="userSpaceOnUse">
          <stop stopColor="#b3f7dc" />
          <stop offset="1" stopColor="#6fe6cd" />
        </linearGradient>
        <linearGradient id={`${id}b`} x1="22" y1="28" x2="42" y2="50" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9dbbff" />
          <stop offset="1" stopColor="#6e93ea" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="62" height="62" rx="15" fill={`url(#${id}p)`} stroke="#4c8596" strokeWidth="1.4" />
      <path d="M24.5 21v-3.2a7.5 7.5 0 0 1 15 0V21" fill="none" stroke="#8fd9dc" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M16.2 21h31.6l2.2 27.6a4.6 4.6 0 0 1-4.6 5H18.6a4.6 4.6 0 0 1-4.6-5Z" fill="#7cf0d51f" stroke="#8fd9dc" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="m24.5 30 15 16" stroke={`url(#${id}b)`} strokeWidth="6" />
      <path d="m39.5 30-15 16" stroke="#10212f" strokeWidth="9.4" />
      <path d="m39.5 30-15 16" stroke={`url(#${id}m)`} strokeWidth="6" />
    </svg>
  );
}

export function GitHubMark({ size = 18 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M12 1.8a10.2 10.2 0 0 0-3.2 19.9c.5.1.7-.2.7-.5v-1.9c-2.9.6-3.5-1.2-3.5-1.2-.4-1.2-1.1-1.5-1.1-1.5-1-.7 0-.7 0-.7 1 .1 1.6 1.1 1.6 1.1.9 1.6 2.4 1.1 3 .9.1-.7.4-1.1.7-1.4-2.3-.3-4.7-1.2-4.7-5.1 0-1.1.4-2 1.1-2.8-.1-.3-.5-1.4.1-2.8 0 0 .9-.3 2.8 1a9.700 9.700 0 0 1 5.100 0c1.900-1.300 2.800-1 2.800-1 .6 1.400.2 2.500.1 2.800.700.8 1.100 1.700 1.100 2.800 0 3.900-2.400 4.800-4.700 5.100.4.3.7 1 .7 1.900v2.800c0 .3.2.6.7.5A10.200 10.200 0 0 0 12 1.800Z" />
    </svg>
  );
}

export function MenuMark({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <path d={open ? 'm6 6 12 12M18 6 6 18' : 'M4 7h16M4 12h16M4 17h16'} />
    </svg>
  );
}
