import React from 'react';

interface BilloraLogoProps {
  size?: number;
  className?: string;
}

/**
 * Geometric Billora "B" emblem styled with myBillBook-inspired Royal Indigo (#4C3CCE)
 * and signature Warm Saffron-Orange (#EF6820) accent bevel.
 */
export function BilloraLogo({ size = 34, className = '' }: BilloraLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Billora Logo"
      className={`shrink-0 ${className}`}
    >
      <rect width="64" height="64" rx="14" fill="#4C3CCE" />
      {/* Upper-left saffron-orange geometric accent triangle */}
      <polygon points="15,15 32,15 15,32" fill="#EF6820" />
      {/* Lower-left crisp white geometric triangle */}
      <polygon points="15,32 32,32 15,49" fill="#FFFFFF" />
      {/* Right stacked B lobes */}
      <path
        d="M32 15H39.5C44.47 15 48.5 18.81 48.5 23.5C48.5 28.19 44.47 32 39.5 32H32V15Z"
        fill="#FFFFFF"
      />
      <path
        d="M32 32H40C45.25 32 49.5 35.81 49.5 40.5C49.5 45.19 45.25 49 40 49H32V32Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}
