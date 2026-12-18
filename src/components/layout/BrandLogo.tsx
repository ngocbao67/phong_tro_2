import React from 'react';

interface BrandLogoProps {
  variant?: 'full' | 'mark';
  theme?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'full',
  theme = 'light',
  size = 'md',
  showTagline = false,
  className = '',
}) => {
  const iconSizeMap = {
    sm: 'w-8 h-8',
    md: 'w-9 h-9 xl:w-10 xl:h-10',
    lg: 'w-11 h-11',
  };

  const textSizeMap = {
    sm: 'text-sm',
    md: 'text-base xl:text-lg',
    lg: 'text-xl',
  };

  const bgFill = theme === 'dark' ? '#10B981' : '#047857';

  return (
    <div className={`inline-flex items-center gap-2.5 min-w-0 ${className}`}>
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        fill="none"
        className={`${iconSizeMap[size]} shrink-0`}
        aria-hidden="true"
      >
        <rect width="48" height="48" rx="12" fill={bgFill} />
        <path
          d="M24 8.5C17.1 8.5 11.5 14 11.5 20.8C11.5 28.9 21.8 38 23.1 39.1C23.6 39.5 24.4 39.5 24.9 39.1C26.2 38 36.5 28.9 36.5 20.8C36.5 14 30.9 8.5 24 8.5Z"
          fill="#FFFFFF"
        />
        <path
          d="M17.5 20.5L24 15L30.5 20.5"
          stroke="#059669"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19.5 19.8V26.2C19.5 26.8 19.9 27.2 20.5 27.2H27.5C28.1 27.2 28.5 26.8 28.5 26.2V19.8"
          stroke="#059669"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="22.4" y="22.2" width="3.2" height="4.8" rx="1" fill="#059669" />
      </svg>

      {variant === 'full' && (
        <div className="min-w-0">
          <div className="flex items-center whitespace-nowrap">
            <span
              className={`font-bold ${textSizeMap[size]} tracking-tight leading-none ${
                theme === 'dark' ? 'text-white' : 'text-stone-900'
              }`}
            >
              PhongTro
              <span className={theme === 'dark' ? 'text-emerald-400' : 'text-emerald-700'}>
                ThaiNguyen
              </span>
            </span>
          </div>
          {showTagline && (
            <p
              className={`hidden 2xl:block text-[10px] font-medium leading-tight mt-0.5 whitespace-nowrap ${
                theme === 'dark' ? 'text-stone-400' : 'text-stone-500'
              }`}
            >
              Phòng trọ sinh viên & người đi làm
            </p>
          )}
        </div>
      )}
    </div>
  );
};
