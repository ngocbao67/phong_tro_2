import React from 'react';

export const RoomCardSkeleton: React.FC = () => {
  return (
    <div className="bg-white rounded-xl overflow-hidden border border-stone-200/90 flex flex-col justify-between">
      <div>
        {/* Image placeholder */}
        <div className="aspect-4/3 w-full skeleton-shimmer" />

        {/* Body */}
        <div className="p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="h-5 w-28 rounded-md skeleton-shimmer" />
            <div className="h-5 w-12 rounded-md skeleton-shimmer" />
          </div>

          <div className="space-y-1.5 pt-0.5">
            <div className="h-4 w-5/6 rounded-md skeleton-shimmer" />
            <div className="h-4 w-2/3 rounded-md skeleton-shimmer" />
          </div>

          <div className="h-3.5 w-3/5 rounded-md skeleton-shimmer" />

          {/* Amenity chips */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            <div className="h-5 w-14 rounded-md skeleton-shimmer" />
            <div className="h-5 w-16 rounded-md skeleton-shimmer" />
            <div className="h-5 w-12 rounded-md skeleton-shimmer" />
          </div>
        </div>
      </div>
    </div>
  );
};
