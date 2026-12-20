import React from 'react';

export function WeaponIcon({ weapon, size = 26 }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  if (weapon === 'SNOWBALL') {
    return (
      <svg {...common}>
        <circle cx="13" cy="11" r="6" fill="currentColor" fillOpacity="0.2" />
        <path d="M3 16l4-2M4 11l3-1M6 19l3-2" />
      </svg>
    );
  }
  if (weapon === 'ICICLE') {
    return (
      <svg {...common}>
        <path d="M4 20L20 4l-4 11-5 1-7 4z" fill="currentColor" fillOpacity="0.2" />
        <path d="M13 7l4 4" />
      </svg>
    );
  }
  if (weapon === 'AVALANCHE') {
    return (
      <svg {...common}>
        <path d="M4 18l4-8 4 4 4-9 4 13H4z" fill="currentColor" fillOpacity="0.2" />
        <circle cx="18" cy="5" r="2" fill="currentColor" />
      </svg>
    );
  }
  if (weapon === 'SHARDS') {
    return (
      <svg {...common}>
        <path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9" />
      </svg>
    );
  }
  if (weapon === 'YETI_PLOW') {
    return (
      <svg {...common}>
        <path d="M4 17l4-10h8l4 10H4z" fill="currentColor" fillOpacity="0.22" />
        <path d="M7 17v3M12 17v3M17 17v3" />
      </svg>
    );
  }
  if (weapon === 'ICE_MINE') {
    return (
      <svg {...common}>
        <circle cx="12" cy="13" r="6" fill="currentColor" fillOpacity="0.22" />
        <path d="M12 4v3M6 7l2 2M18 7l-2 2M4 13h2M18 13h2" />
      </svg>
    );
  }

  if (weapon === 'SHIELD') {
    return (
      <svg {...common}>
        <path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" fill="currentColor" fillOpacity="0.22" />
        <path d="M9.5 12l1.8 1.8 3.5-3.8" />
      </svg>
    );
  }

  // Mystery Crate fallback
  return (
    <svg {...common}>
      <rect x="4" y="5" width="16" height="14" rx="2" fill="currentColor" fillOpacity="0.16" />
      <path d="M12 5v14M4 11h16" />
    </svg>
  );
}
