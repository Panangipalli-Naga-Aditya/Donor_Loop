interface BrandLogoProps {
  size?: number;
  showWordmark?: boolean;
  inverted?: boolean;
}

export function BrandLogo({ size = 32, showWordmark = true, inverted = false }: BrandLogoProps) {
  const gradId = inverted ? 'dl-drop-inv' : 'dl-drop-dark';
  const ringId = inverted ? 'dl-ring-inv' : 'dl-ring-dark';

  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={gradId} x1="12" y1="9" x2="28" y2="31" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={inverted ? '#FF8298' : '#FF4D6D'} />
            <stop offset="55%" stopColor="#D7193F" />
            <stop offset="100%" stopColor={inverted ? '#A11031' : '#310817'} />
          </linearGradient>
          <linearGradient id={ringId} x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={inverted ? '#F8E8DC' : '#D7193F'} />
            <stop offset="50%" stopColor={inverted ? '#FF8298' : '#FF4D6D'} />
            <stop offset="100%" stopColor={inverted ? '#D8C7F2' : '#310817'} />
          </linearGradient>
        </defs>
        {/* Outer circular connection loop */}
        <path
          d="M20 3.5A16.5 16.5 0 0 1 35.8 15"
          stroke={`url(#${ringId})`}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M34.2 28.5A16.5 16.5 0 0 1 8 31.8"
          stroke={inverted ? '#D8C7F2' : '#310817'}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeOpacity={inverted ? '0.78' : '0.85'}
        />
        <path
          d="M4.2 24A16.5 16.5 0 0 1 14 4.7"
          stroke={inverted ? '#FF8298' : '#FF4D6D'}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeOpacity="0.9"
        />
        <circle cx="35.8" cy="15" r="2.2" fill={inverted ? '#F8E8DC' : '#FF4D6D'} />
        <circle cx="8" cy="31.8" r="2" fill={inverted ? '#D8C7F2' : '#310817'} />
        {/* Sculpted blood drop */}
        <path
          d="M20 9.5C20 9.5 12 18.2 12 23.4C12 27.8 15.6 31.2 20 31.2C24.4 31.2 28 27.8 28 23.4C28 18.2 20 9.5 20 9.5Z"
          fill={`url(#${gradId})`}
        />
        {/* Subtle medical cross cutout */}
        <path
          d="M19 20.4H21V22.4H23V24.4H21V26.4H19V24.4H17V22.4H19V20.4Z"
          fill={inverted ? '#FFF8F4' : '#FFFFFF'}
        />
      </svg>
      {showWordmark && (
        <span
          className={`font-[Outfit] text-[1.18rem] font-bold tracking-tight ${
            inverted ? 'text-[#FFF8F4]' : 'text-[#17131D]'
          }`}
        >
          Donor
          <span
            className={
              inverted
                ? 'bg-gradient-to-r from-[#FF4D6D] to-[#F8E8DC] bg-clip-text text-transparent'
                : 'text-[#D7193F]'
            }
          >
            Loop
          </span>
        </span>
      )}
    </span>
  );
}
