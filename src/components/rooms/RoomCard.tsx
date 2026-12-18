import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Heart,
  Scale,
  MapPin,
  Wifi,
  AirVent,
  Car,
  Flame,
  Bath,
  Footprints,
  MapPinOff,
} from 'lucide-react';
import { Room } from '../../types';
import { useCompare } from '../../context/CompareContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';
import { estimateTravelTime } from '../../utils/travelEstimates';
import { formatPriceVND } from '../../utils/formatPrice';

interface RoomCardProps {
  room: Room;
  targetLocationName?: string;
  onFavoriteChange?: (roomId: string, isFav: boolean) => void;
  isInitialFavorite?: boolean;
}

export const RoomCard: React.FC<RoomCardProps> = ({
  room,
  targetLocationName,
  onFavoriteChange,
  isInitialFavorite = false,
}) => {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { isInCompare, addToCompare, removeFromCompare } = useCompare();
  const [isFavorite, setIsFavorite] = useState(isInitialFavorite);
  const [favLoading, setFavLoading] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setImgLoaded(true);
    }
  }, [room.images]);

  const inCompare = isInCompare(room.id);

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      showToast('Vui lòng đăng nhập để lưu phòng vào danh sách yêu thích!', 'info');
      return;
    }
    setFavLoading(true);
    try {
      await api.toggleFavorite(room.id, isFavorite);
      const nextState = !isFavorite;
      setIsFavorite(nextState);
      showToast(nextState ? 'Đã thêm phòng vào danh sách yêu thích' : 'Đã bỏ lưu phòng', 'success');
      if (onFavoriteChange) {
        onFavoriteChange(room.id, nextState);
      }
    } catch (err) {
      showToast('Không thể cập nhật danh sách yêu thích', 'error');
    } finally {
      setFavLoading(false);
    }
  };

  const handleToggleCompare = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (inCompare) {
      removeFromCompare(room.id);
      showToast('Đã xóa khỏi danh sách so sánh', 'info');
    } else {
      const added = addToCompare(room);
      if (added) {
        showToast('Đã thêm vào danh sách so sánh', 'success');
      }
    }
  };

  const formatPrice = (price: number) => formatPriceVND(price);

  const getRoomTypeName = (type: string) => {
    switch (type) {
      case 'tro_khep_kin':
        return 'Phòng khép kín';
      case 'chung_cu_mini':
        return 'Chung cư mini';
      case 'ktx':
        return 'Ký túc xá';
      case 'nha_nguyen_can':
        return 'Nhà nguyên căn';
      case 'homestay':
        return 'Homestay sinh viên';
      default:
        return 'Phòng trọ';
    }
  };

  const hasValidGps =
    room.latitude !== undefined &&
    room.latitude !== null &&
    room.longitude !== undefined &&
    room.longitude !== null &&
    !isNaN(Number(room.latitude)) &&
    !isNaN(Number(room.longitude)) &&
    Number(room.latitude) !== 0 &&
    Number(room.longitude) !== 0;

  const distVal = room.distance_to_target ?? room.distance_km;
  const travelEst = distVal !== undefined && hasValidGps ? estimateTravelTime(distVal) : null;

  return (
    <article className="group bg-white rounded-xl overflow-hidden border border-stone-200/90 hover:border-stone-300 hover:shadow-md transition-all duration-200 flex flex-col justify-between">
      <div>
        {/* Image & Overlay Controls */}
        <Link to={`/rooms/${room.id}`} className="block relative aspect-4/3 overflow-hidden bg-stone-100">
          {!imgLoaded && (
            <div className="absolute inset-0 skeleton-shimmer" aria-hidden="true" />
          )}
          <img
            ref={imgRef}
            src={room.images[0] || 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=800'}
            alt={room.title}
            onLoad={() => setImgLoaded(true)}
            onError={(e) => {
              (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=800';
              setImgLoaded(true);
            }}
            className={`w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500 ${
              imgLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            loading="lazy"
            decoding="async"
          />

          {/* Top meta tags */}
          <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
            <span className="bg-white/95 text-stone-800 text-[11px] font-semibold px-2.5 py-0.5 rounded-md shadow-2xs">
              {getRoomTypeName(room.room_type)}
            </span>

            {room.match_score !== undefined && (
              <span className="bg-emerald-800/95 text-white text-[11px] font-semibold px-2 py-0.5 rounded-md tabular-nums">
                Phù hợp {room.match_score}%
              </span>
            )}
          </div>

          {/* Top right actions */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
            <button
              onClick={handleToggleCompare}
              title={inCompare ? 'Bỏ so sánh' : 'Thêm vào so sánh'}
              className={`p-1.5 rounded-lg backdrop-blur-xs transition cursor-pointer shadow-2xs ${
                inCompare
                  ? 'bg-emerald-700 text-white'
                  : 'bg-white/90 hover:bg-white text-stone-700'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={handleToggleFavorite}
              disabled={favLoading}
              title={isFavorite ? 'Bỏ lưu' : 'Lưu tin'}
              className={`p-1.5 rounded-lg backdrop-blur-xs transition cursor-pointer shadow-2xs ${
                isFavorite
                  ? 'bg-rose-500 text-white'
                  : 'bg-white/90 hover:bg-white text-stone-700'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
            </button>
          </div>
        </Link>

        {/* Content Body - Clean scannable real-estate layout */}
        <div className="p-3.5 sm:p-4 space-y-2">
          {/* Price & Area row */}
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1 min-w-0">
              <span className="text-base sm:text-[17px] font-bold tracking-tight text-emerald-800 tabular-nums">
                {formatPrice(room.price)}
              </span>
              <span className="text-[11px] font-medium text-stone-400">/tháng</span>
            </div>
            <span className="text-xs font-semibold text-stone-600 bg-stone-100 px-2 py-0.5 rounded-md tabular-nums shrink-0">
              {room.area} m²
            </span>
          </div>

          {/* Concise distance pill when filtering by location */}
          {travelEst ? (
            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200/70">
              <Footprints className="w-3 h-3 shrink-0" />
              <span>
                {travelEst.isCentroidMatch
                  ? `Tại ${targetLocationName || 'điểm mốc'}`
                  : travelEst.distanceKm < 0.1
                  ? `Sát ${targetLocationName || 'trường'}`
                  : `Cách ${targetLocationName || 'trường'} ~${travelEst.distanceKm.toFixed(1)} km`}
              </span>
            </div>
          ) : targetLocationName && !hasValidGps ? (
            <div className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500 bg-stone-100 px-2 py-0.5 rounded-md">
              <MapPinOff className="w-3 h-3 shrink-0" />
              <span>Chưa cập nhật GPS</span>
            </div>
          ) : null}

          <Link to={`/rooms/${room.id}`} className="block group-hover:text-emerald-800 transition">
            <h3 className="font-semibold text-stone-900 text-[15px] leading-snug line-clamp-2">
              {room.title}
            </h3>
          </Link>

          {/* Concise area */}
          <p className="text-xs text-stone-500 flex items-center gap-1 line-clamp-1">
            <MapPin className="w-3.5 h-3.5 text-stone-400 shrink-0" />
            <span>
              {room.ward}, {room.district}
            </span>
          </p>

          {/* Max 3 monochrome quiet amenity chips */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {[
              { code: 'air_conditioner', label: 'Điều hòa', icon: AirVent },
              { code: 'private_bathroom', label: 'Khép kín', icon: Bath },
              { code: 'water_heater', label: 'Nóng lạnh', icon: Flame },
              { code: 'wifi', label: 'Wifi', icon: Wifi },
              { code: 'parking', label: 'Chỗ xe', icon: Car },
            ]
              .filter((a) => room.amenities.includes(a.code))
              .slice(0, 3)
              .map(({ code, label, icon: Icon }) => (
                <span
                  key={code}
                  className="inline-flex items-center gap-1 text-[11px] text-stone-600 bg-stone-50 border border-stone-200/80 px-2 py-0.5 rounded-md"
                >
                  <Icon className="w-3 h-3 text-stone-400 shrink-0" />
                  {label}
                </span>
              ))}
          </div>
        </div>
      </div>
    </article>
  );
};
