import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  MapPin,
  Maximize2,
  Users,
  ShieldCheck,
  Heart,
  Scale,
  Share2,
  AlertTriangle,
  Phone,
  MessageSquare,
  Sparkles,
  Star,
  Check,
  ArrowLeft,
  Calendar,
  Building,
  Calculator,
  Footprints,
  Bike,
  Navigation,
  Edit,
  ChevronLeft,
  ChevronRight,
  X,
  Copy,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../services/api';
import { Room, Review } from '../types';
import { useAuth } from '../context/AuthContext';
import { useCompare } from '../context/CompareContext';
import { useToast } from '../context/ToastContext';
import { LeafletMap } from '../components/rooms/LeafletMap';
import { ContactModal } from '../components/rooms/ContactModal';
import { ReportModal } from '../components/rooms/ReportModal';
import { RoomCard } from '../components/rooms/RoomCard';
import { RoomEditModal } from '../components/rooms/RoomEditModal';
import { RoomLocationPicker } from '../components/rooms/RoomLocationPicker';
import { estimateTravelTime } from '../utils/travelEstimates';

export const RoomDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { isInCompare, addToCompare, removeFromCompare } = useCompare();

  const [room, setRoom] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<string>('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);

  // Lightbox modal states
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  // Cost calculator states
  const [calcElectricityKwh, setCalcElectricityKwh] = useState(80);
  const [calcWaterPeople, setCalcWaterPeople] = useState(2);
  const [calcSplitPeople, setCalcSplitPeople] = useState(2);

  // Review form states
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // GPS Location states
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [pendingCoords, setPendingCoords] = useState<{ latitude: number | null; longitude: number | null }>({
    latitude: null,
    longitude: null,
  });
  const [savingLocation, setSavingLocation] = useState(false);
  const [copiedCoords, setCopiedCoords] = useState(false);

  const handleCopyCoords = () => {
    if (!room?.latitude || !room?.longitude) return;
    const text = `${room.latitude}, ${room.longitude}`;
    navigator.clipboard.writeText(text);
    setCopiedCoords(true);
    showToast(`Đã sao chép tọa độ: ${text}`, 'success');
    setTimeout(() => setCopiedCoords(false), 2500);
  };

  const handleOpenDirections = () => {
    if (!room?.latitude || !room?.longitude) return;
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${room.latitude},${room.longitude}`)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleOpenGoogleMaps = () => {
    if (!room?.latitude || !room?.longitude) return;
    const url = `https://www.google.com/maps?q=${encodeURIComponent(`${room.latitude},${room.longitude}`)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleOpenLocationEditor = () => {
    setPendingCoords({
      latitude: room?.latitude ?? null,
      longitude: room?.longitude ?? null,
    });
    setLocationModalOpen(true);
  };

  const handleSaveLocation = async () => {
    if (!room) return;
    try {
      setSavingLocation(true);
      const updated = await api.updateRoomLocation(room.id, pendingCoords);
      setRoom((prev: any) => ({
        ...prev,
        latitude: updated.latitude,
        longitude: updated.longitude,
        location_verified: updated.location_verified,
        location_updated_at: updated.location_updated_at,
        distances: updated.distances || prev.distances,
      }));
      setLocationModalOpen(false);
      showToast(
        pendingCoords.latitude && pendingCoords.longitude
          ? 'Đã cập nhật vị trí GPS phòng trọ thành công!'
          : 'Đã gỡ vị trí GPS của phòng trọ!',
        'success'
      );
    } catch (err: any) {
      showToast(err.message || 'Lỗi cập nhật vị trí', 'error');
    } finally {
      setSavingLocation(false);
    }
  };

  const loadRoom = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getRoomDetail(id);
      setRoom(data);
      if (data && data.images && data.images.length > 0) {
        setSelectedImage(data.images[0]);
      }
    } catch (err: any) {
      console.error('[RoomDetailPage] Error loading room detail:', err);
      setError(err?.message || 'Không thể tải dữ liệu phòng trọ.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRoom();
  }, [id]);

  const displayImages: string[] = room && room.images && room.images.length > 0
    ? room.images
    : ['https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=800'];

  const openLightbox = (index: number) => {
    setLightboxIndex(index >= 0 ? index : 0);
    setLightboxOpen(true);
  };

  const nextLightboxImage = () => {
    setLightboxIndex((prev) => (prev + 1) % displayImages.length);
  };

  const prevLightboxImage = () => {
    setLightboxIndex((prev) => (prev - 1 + displayImages.length) % displayImages.length);
  };

  // Keyboard navigation for lightbox - must be defined before any returns to satisfy Rules of Hooks
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!lightboxOpen) return;
      if (e.key === 'Escape') setLightboxOpen(false);
      if (e.key === 'ArrowRight') nextLightboxImage();
      if (e.key === 'ArrowLeft') prevLightboxImage();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxOpen, displayImages.length]);

  const inCompare = room ? isInCompare(room.id) : false;

  const handleToggleFavorite = async () => {
    if (!room) return;
    if (!user) {
      showToast('Vui lòng đăng nhập để lưu phòng trọ yêu thích!', 'info');
      return;
    }
    try {
      await api.toggleFavorite(room.id, isFavorite);
      const next = !isFavorite;
      setIsFavorite(next);
      showToast(next ? 'Đã thêm phòng vào danh sách yêu thích' : 'Đã bỏ lưu phòng', 'success');
    } catch (err) {
      showToast('Không thể cập nhật danh sách yêu thích', 'error');
    }
  };

  const handleToggleCompare = () => {
    if (!room) return;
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

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    showToast('Đã sao chép liên kết phòng trọ vào bộ nhớ tạm!', 'success');
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room) return;
    if (!user) {
      showToast('Vui lòng đăng nhập để gửi đánh giá phòng!', 'info');
      return;
    }
    if (!comment.trim()) return;

    setSubmittingReview(true);
    try {
      const newRev = await api.submitReview(room.id, rating, comment);
      setRoom((prev: any) => ({
        ...prev,
        reviews: [newRev, ...(prev?.reviews || [])],
      }));
      setComment('');
      showToast('Cảm ơn bạn đã gửi đánh giá phòng trọ!', 'success');
    } catch (err) {
      showToast('Lỗi khi gửi đánh giá', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const formatPrice = (p: number) => {
    if (typeof p !== 'number' || isNaN(p)) return 'Liên hệ';
    if (p >= 1000000) {
      return `${(p / 1000000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} triệu/tháng`;
    }
    return `${p.toLocaleString('vi-VN')} đ/tháng`;
  };

  // Safe checks for conditional renders
  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8 animate-pulse">
        <div className="h-6 w-48 bg-slate-200 rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="aspect-16/9 bg-slate-200 rounded-3xl" />
            <div className="h-32 bg-slate-200 rounded-3xl" />
          </div>
          <div className="h-96 bg-slate-200 rounded-3xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 bg-rose-50 text-rose-600 rounded-3xl flex items-center justify-center mx-auto border border-rose-200 shadow-xs">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-extrabold text-slate-800">Không thể tải thông tin phòng</h2>
        <p className="text-slate-500 text-sm leading-relaxed">{error}</p>
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={loadRoom}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold shadow-md shadow-emerald-600/20 transition cursor-pointer"
          >
            Thử tải lại
          </button>
          <Link
            to="/rooms"
            className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-sm font-semibold transition"
          >
            Xem phòng khác
          </Link>
        </div>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 bg-amber-50 text-amber-600 rounded-3xl flex items-center justify-center mx-auto border border-amber-200 shadow-xs">
          <AlertTriangle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-extrabold text-slate-800">Không tìm thấy phòng trọ</h2>
        <p className="text-slate-500 text-sm leading-relaxed">
          Phòng trọ này có thể đã được gỡ xuống hoặc liên kết không chính xác.
        </p>
        <Link
          to="/rooms"
          className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold inline-block shadow-md shadow-emerald-600/20 transition"
        >
          Quay lại danh sách phòng
        </Link>
      </div>
    );
  }

  // Calculator computations (now room is guaranteed non-null)
  const roomPrice = Number(room.price) || 0;
  const elecPrice = Number(room.electricity_price) || 3500;
  const waterPrice = Number(room.water_price) || 25000;
  const totalInternet = Number(room.internet_price) || 80000;
  const totalService = Number(room.service_fee) || 0;

  const totalElec = calcElectricityKwh * elecPrice;
  const totalWater = calcWaterPeople * waterPrice;
  const totalMonthlyCost = roomPrice + totalElec + totalWater + totalInternet + totalService;
  const costPerPerson = Math.round(totalMonthlyCost / (calcSplitPeople || 1));

  const canEdit = Boolean(user && (user.role === 'ADMIN' || user.id === room.owner_id));
  const currentDisplayImage = selectedImage || displayImages[0];
  const activeImageIndex = Math.max(0, displayImages.indexOf(currentDisplayImage));


  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Link
          to="/rooms"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition"
        >
          <ArrowLeft className="w-4 h-4" /> Quay lại danh sách phòng Thái Nguyên
        </Link>
        <div className="flex items-center gap-2">
          {canEdit && (
            <button
              onClick={() => setEditModalOpen(true)}
              className="px-3.5 py-1.5 rounded-xl border border-emerald-500 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 text-xs font-extrabold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
            >
              <Edit className="w-3.5 h-3.5 text-emerald-600" /> Chỉnh sửa bài đăng
            </button>
          )}

          <button
            onClick={handleShare}
            className="px-3 py-1.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Share2 className="w-3.5 h-3.5" /> Chia sẻ
          </button>
        </div>
      </div>

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        {/* Left Column: Media & Specs & Calculator */}
        <div className="lg:col-span-2 space-y-8">
          {/* PHOTO GALLERY */}
          <div className="space-y-3">
            <div
              onClick={() => openLightbox(activeImageIndex)}
              className="aspect-16/9 rounded-2xl overflow-hidden bg-stone-900 relative cursor-pointer group border border-stone-200/60"
            >
              <img
                src={currentDisplayImage}
                alt={room.title}
                className="w-full h-full object-cover group-hover:scale-102 transition duration-500"
              />
              <div className="absolute top-3.5 left-3.5 bg-stone-900/80 backdrop-blur-md text-white text-xs font-semibold px-3 py-1 rounded-lg">
                {room.district}, Thái Nguyên
              </div>
              <div className="absolute bottom-3.5 right-3.5 bg-stone-900/80 backdrop-blur-md text-white text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 opacity-90 group-hover:opacity-100 transition">
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Xem toàn màn hình ({displayImages.length} ảnh)</span>
              </div>
            </div>

            {displayImages.length > 1 && (
              <div className="flex gap-2.5 overflow-x-auto pb-2 pt-1">
                {displayImages.map((img: string, idx: number) => (
                  <button
                    key={idx}
                    onClick={() => setSelectedImage(img)}
                    onDoubleClick={() => openLightbox(idx)}
                    className={`relative w-24 h-18 rounded-xl overflow-hidden shrink-0 border-2 transition cursor-pointer ${
                      currentDisplayImage === img ? 'border-emerald-700 shadow-xs' : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={img} alt="thumbnail" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* BASIC ROOM OVERVIEW */}
          <div className="bg-white p-6 sm:p-7 rounded-2xl border border-stone-200/90 space-y-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                  {room.room_type === 'tro_khep_kin'
                    ? 'Phòng trọ khép kín'
                    : room.room_type === 'chung_cu_mini'
                    ? 'Chung cư mini'
                    : room.room_type === 'ktx'
                    ? 'Ký túc xá'
                    : room.room_type === 'nha_nguyen_can'
                    ? 'Nhà nguyên căn'
                    : room.room_type === 'homestay'
                    ? 'Homestay sinh viên'
                    : 'Phòng trọ'}
                </span>
                <span className="text-stone-400">·</span>
                <span className="text-stone-500 font-medium tabular-nums">Mã tin: #{room.id}</span>
                <span className="text-stone-400">·</span>
                <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" /> Chính chủ đăng tin
                </span>
              </div>

              <h1 className="text-xl sm:text-2xl font-bold text-stone-900 leading-snug">
                {room.title}
              </h1>

              <p className="text-xs sm:text-sm text-stone-600 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-stone-400 shrink-0" />
                <span>{room.address}</span>
              </p>
            </div>

            {/* Main Stats Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-stone-100">
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/70">
                <span className="text-[11px] text-stone-500 font-medium">Giá thuê hàng tháng</span>
                <p className="text-lg sm:text-xl font-bold text-emerald-800 tabular-nums mt-0.5">
                  {formatPrice(room.price)}
                </p>
              </div>
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/70">
                <span className="text-[11px] text-stone-500 font-medium">Diện tích</span>
                <p className="text-lg sm:text-xl font-bold text-stone-900 tabular-nums mt-0.5">{room.area} m²</p>
              </div>
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/70">
                <span className="text-[11px] text-stone-500 font-medium">Sức chứa</span>
                <p className="text-lg sm:text-xl font-bold text-stone-900 tabular-nums mt-0.5">Tối đa {room.max_people} người</p>
              </div>
              <div className="p-3.5 bg-stone-50 rounded-xl border border-stone-200/70">
                <span className="text-[11px] text-stone-500 font-medium">Tiền cọc</span>
                <p className="text-lg sm:text-xl font-bold text-stone-900 tabular-nums mt-0.5">
                  {room.deposit ? `${(room.deposit / 1000000).toFixed(1)} triệu` : 'Không cọc'}
                </p>
              </div>
            </div>

            {/* Description */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <h3 className="text-sm font-bold text-slate-900">Mô tả chi tiết từ chủ phòng:</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                {room.description}
              </p>
            </div>

            {/* Amenities Grid */}
            <div className="pt-4 border-t border-slate-100 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Tiện nghi phòng trọ:</h3>
              {room.amenities && Array.isArray(room.amenities) && room.amenities.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs text-slate-700">
                  {room.amenities.map((am: string, i: number) => {
                    const amenityLabels: Record<string, string> = {
                      wifi: 'Wifi tốc độ cao',
                      air_conditioner: 'Điều hòa',
                      water_heater: 'Bình nóng lạnh',
                      parking: 'Chỗ để xe',
                      private_bathroom: 'Vệ sinh khép kín',
                      washing_machine: 'Máy giặt',
                      refrigerator: 'Tủ lạnh',
                      kitchen: 'Khu bếp nấu ăn',
                      balcony: 'Ban công',
                      elevator: 'Thang máy',
                      pet_allowed: 'Cho nuôi thú cưng',
                      free_hours: 'Giờ giấc tự do',
                    };
                    const label = amenityLabels[am.toLowerCase()] || am.replace(/_/g, ' ');
                    return (
                      <div key={i} className="flex items-center gap-2 p-2.5 bg-slate-50 rounded-xl border border-slate-200/80">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="font-medium">{label}</span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">Chưa có thông tin tiện nghi chi tiết.</p>
              )}
            </div>
          </div>

          {/* INTERACTIVE MONTHLY STUDENT COST ESTIMATOR - LIGHT COHESIVE SURFACE */}
          <div className="bg-white text-slate-900 p-5 sm:p-6 rounded-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
                  <Calculator className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Bảng tính chi phí hàng tháng cho sinh viên
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dự toán tổng tiền phòng, điện nước, internet và chia theo số người ở
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {/* Electricity Slider */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
                <div className="flex justify-between text-xs font-medium text-slate-600">
                  <span>Số điện dùng:</span>
                  <span className="text-emerald-700 font-bold">{calcElectricityKwh} kWh</span>
                </div>
                <input
                  type="range"
                  min="20"
                  max="250"
                  step="10"
                  value={calcElectricityKwh}
                  onChange={(e) => setCalcElectricityKwh(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
                <p className="text-[11px] text-slate-500">
                  {room.electricity_price?.toLocaleString('vi-VN')} đ/kWh ={' '}
                  <strong className="text-slate-900">{totalElec.toLocaleString('vi-VN')} đ</strong>
                </p>
              </div>

              {/* Water Slider */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
                <div className="flex justify-between text-xs font-medium text-slate-600">
                  <span>Tiền nước:</span>
                  <span className="text-emerald-700 font-bold">{calcWaterPeople} người</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="4"
                  value={calcWaterPeople}
                  onChange={(e) => setCalcWaterPeople(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
                <p className="text-[11px] text-slate-500">
                  {room.water_price?.toLocaleString('vi-VN')} đ/người ={' '}
                  <strong className="text-slate-900">{totalWater.toLocaleString('vi-VN')} đ</strong>
                </p>
              </div>

              {/* Split between roommates */}
              <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80 space-y-2">
                <div className="flex justify-between text-xs font-medium text-slate-600">
                  <span>Số người chia tiền:</span>
                  <span className="text-emerald-700 font-bold">{calcSplitPeople} người</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max={Math.max(2, room.max_people)}
                  value={calcSplitPeople}
                  onChange={(e) => setCalcSplitPeople(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
                <p className="text-[11px] text-slate-500">
                  Internet: <strong className="text-slate-900">{totalInternet.toLocaleString('vi-VN')} đ</strong>/phòng
                </p>
              </div>
            </div>

            {/* Total Display */}
            <div className="p-4 bg-emerald-50/70 rounded-xl border border-emerald-200 flex flex-col sm:flex-row items-center justify-between gap-3">
              <div>
                <span className="text-xs text-slate-600">Tổng chi phí ước tính cả phòng:</span>
                <p className="text-lg font-bold text-slate-900">
                  {totalMonthlyCost.toLocaleString('vi-VN')} đ/tháng
                </p>
              </div>
              <div className="text-center sm:text-right">
                <span className="text-xs text-emerald-700 font-semibold">Mỗi bạn chỉ cần đóng:</span>
                <p className="text-2xl font-extrabold text-emerald-700">
                  {costPerPerson.toLocaleString('vi-VN')} đ/người
                </p>
              </div>
            </div>
          </div>

          {/* DISTANCE & TRAVEL TIME TO THAI NGUYEN UNIVERSITIES */}
          {room.distances && Array.isArray(room.distances) && room.distances.length > 0 && (
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-slate-200 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-emerald-600" />
                    Khoảng cách & Thời gian di chuyển đến các trường ĐH
                  </h3>
                  <p className="text-xs text-slate-500">
                    Ước tính theo tốc độ đi bộ 4,5 km/h và xe máy 25 km/h tại Thái Nguyên
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {room.distances.slice(0, 6).map((dist: any) => {
                  const est = estimateTravelTime(dist.distance_km);
                  const kmVal = Number(dist.distance_km);
                  const formattedDist = isNaN(kmVal)
                    ? ''
                    : kmVal < 1
                    ? `${Math.round(kmVal * 1000)} m`
                    : `${kmVal.toFixed(1).replace('.', ',')} km`;
                  return (
                    <div
                      key={dist.location_id}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-xs text-slate-900">{dist.short_name}</span>
                        <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200 whitespace-nowrap">
                          {formattedDist}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 line-clamp-1">{dist.location_name}</p>
                      {est && (
                        <div className="flex items-center gap-3 pt-1 text-[11px] text-slate-600 font-medium">
                          <span className="flex items-center gap-1">
                            <Footprints className="w-3 h-3 text-emerald-600" />
                            {est.walkingMinutes} phút đi bộ
                          </span>
                          <span>·</span>
                          <span className="flex items-center gap-1">
                            <Bike className="w-3 h-3 text-slate-500" />
                            {est.motorbikeMinutes} phút xe máy
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* GPS INTERACTIVE MAP SECTION */}
          {(() => {
            const hasValidGPS = Boolean(
              room.latitude &&
              room.longitude &&
              Number(room.latitude) !== 0 &&
              Number(room.longitude) !== 0 &&
              !isNaN(Number(room.latitude)) &&
              !isNaN(Number(room.longitude))
            );

            return (
              <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                        <MapPin className="w-5 h-5 text-emerald-600" />
                        Vị trí phòng trọ trên bản đồ GPS
                      </h3>
                      {hasValidGPS ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          {room.location_verified ? 'Vị trí đã xác thực' : 'Đã có GPS'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                          Chưa có GPS chính xác
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {room.address ? `${room.address}, ${room.ward || ''}, ${room.district || 'Thái Nguyên'}` : 'Địa chỉ đang cập nhật'}
                    </p>
                  </div>

                  {/* Actions Bar */}
                  <div className="flex flex-wrap items-center gap-2">
                    {hasValidGPS && (
                      <>
                        <button
                          type="button"
                          onClick={handleOpenDirections}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                          title="Mở Google Maps dẫn đường từ vị trí của bạn"
                        >
                          <Navigation className="w-3.5 h-3.5" />
                          <span>Chỉ đường đến phòng</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleCopyCoords}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition cursor-pointer"
                          title="Sao chép tọa độ vĩ độ, kinh độ"
                        >
                          {copiedCoords ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Đã chép!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-slate-500" />
                              <span>Tọa độ</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={handleOpenGoogleMaps}
                          className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 rounded-xl text-xs transition cursor-pointer"
                          title="Mở trên ứng dụng Google Maps"
                        >
                          <ExternalLink className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    {canEdit && (
                      <button
                        type="button"
                        onClick={handleOpenLocationEditor}
                        className="inline-flex items-center gap-1.5 px-3 py-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl text-xs font-semibold transition cursor-pointer"
                        title="Chỉnh sửa hoặc ghim lại vị trí GPS cho phòng trọ này"
                      >
                        <Edit className="w-3.5 h-3.5 text-amber-600" />
                        <span>{hasValidGPS ? 'Chỉnh sửa GPS' : 'Ghim vị trí'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Map or GPS Warning */}
                {hasValidGPS ? (
                  <div className="space-y-2">
                    <LeafletMap
                      rooms={[room]}
                      center={[Number(room.latitude), Number(room.longitude)]}
                      zoom={16}
                      height="380px"
                    />
                    <div className="flex flex-wrap items-center justify-between text-[11px] text-slate-500 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                      <span>
                        📍 Tọa độ GPS: <strong>{Number(room.latitude).toFixed(6)}</strong>, <strong>{Number(room.longitude).toFixed(6)}</strong>
                      </span>
                      {room.location_updated_at && (
                        <span>
                          Cập nhật: {new Date(room.location_updated_at).toLocaleDateString('vi-VN')}
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-6 bg-gradient-to-br from-amber-50/80 to-orange-50/50 rounded-2xl border border-amber-200 space-y-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                        <AlertTriangle className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-sm font-bold text-amber-900">
                          Chủ trọ chưa cập nhật vị trí GPS chính xác
                        </h4>
                        <p className="text-xs text-amber-800 leading-relaxed">
                          Hệ thống không hiển thị vị trí giả định để tránh gây nhầm lẫn đường đi cho người thuê. Bạn có thể xem địa chỉ mô tả: <strong className="font-semibold text-slate-900">{room.address || `${room.ward || ''}, Thái Nguyên`}</strong>.
                        </p>
                        <p className="text-[11px] text-amber-700 pt-0.5">
                          💡 Vui lòng bấm &quot;Liên hệ chủ trọ&quot; qua số điện thoại để được hướng dẫn đón hoặc chỉ đường chi tiết.
                        </p>
                      </div>
                    </div>

                    {canEdit && (
                      <div className="pt-2 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={handleOpenLocationEditor}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 transition cursor-pointer flex items-center gap-2"
                        >
                          <MapPin className="w-4 h-4" />
                          <span>Bạn là chủ phòng? Cập nhật vị trí GPS ngay</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* REVIEWS SECTION */}
          <div className="bg-white p-6 sm:p-8 rounded-3xl border border-slate-200 shadow-xs space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Đánh giá từ khách thuê</h3>
                <p className="text-xs text-slate-500">
                  Điểm trung bình: <strong className="text-amber-500">{room.average_rating || 5.0} ★</strong> ({room.reviews?.length || 0} lượt đánh giá)
                </p>
              </div>
            </div>

            {/* Write review */}
            <form onSubmit={handleReviewSubmit} className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <span className="text-xs font-bold text-slate-800">Gửi đánh giá của bạn:</span>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1 text-amber-400 hover:scale-110 transition"
                  >
                    <Star className={`w-5 h-5 ${star <= rating ? 'fill-current' : 'text-slate-300'}`} />
                  </button>
                ))}
                <span className="text-xs font-bold text-slate-600">{rating} sao</span>
              </div>
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Chia sẻ trải nghiệm của bạn về căn phòng này..."
                className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={submittingReview || !comment.trim()}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition disabled:opacity-50"
              >
                {submittingReview ? 'Đang gửi...' : 'Đăng đánh giá'}
              </button>
            </form>

            {/* Reviews List */}
            <div className="space-y-3">
              {room.reviews && room.reviews.length > 0 ? (
                room.reviews.map((rev: Review) => (
                  <div key={rev.id} className="p-4 bg-slate-50/60 rounded-2xl border border-slate-100 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <img
                          src={rev.user_avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100'}
                          alt={rev.user_name}
                          className="w-7 h-7 rounded-full object-cover"
                        />
                        <span className="text-xs font-bold text-slate-800">{rev.user_name}</span>
                      </div>
                      <div className="flex items-center text-amber-400 text-xs font-bold">
                        {Array.from({ length: rev.rating }).map((_, i) => (
                          <Star key={i} className="w-3.5 h-3.5 fill-current" />
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{rev.comment}</p>
                  </div>
                ))
              ) : (
                <p className="text-xs text-slate-400 italic">Chưa có đánh giá nào cho phòng này.</p>
              )}
            </div>
          </div>
        </div>

        {/* Right Column: Landlord card & Actions */}
        <div className="space-y-6 lg:sticky lg:top-24">
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-md space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 font-bold flex items-center justify-center text-lg">
                🏠
              </div>
              <div>
                <p className="text-xs text-slate-500 font-medium">Chủ nhà trọ</p>
                <h4 className="font-extrabold text-base text-slate-900">{room.owner_name}</h4>
                <p className="text-[11px] text-emerald-600 font-semibold">Chủ trọ uy tín Thái Nguyên</p>
              </div>
            </div>

            <div className="p-3.5 bg-emerald-50 rounded-2xl border border-emerald-200/80 text-center space-y-1">
              <span className="text-xs text-emerald-800">Số điện thoại liên hệ:</span>
              <p className="text-xl font-extrabold text-emerald-700 tracking-wider">
                {room.owner_phone || '0912345678'}
              </p>
            </div>

            <div className="space-y-2">
              <a
                href={`tel:${room.owner_phone || '0912345678'}`}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-600/30 transition"
              >
                <Phone className="w-4 h-4" />
                Gọi trực tiếp cho chủ trọ
              </a>

              <a
                href={`https://zalo.me/${room.owner_phone || '0912345678'}`}
                target="_blank"
                rel="noreferrer"
                className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-semibold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 transition"
              >
                <MessageSquare className="w-4 h-4 text-emerald-600" />
                Chat qua Zalo với chủ phòng
              </a>

              <button
                onClick={() => setContactModalOpen(true)}
                className="w-full py-2.5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-semibold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <Calendar className="w-4 h-4 text-slate-600" />
                Hẹn lịch xem phòng trực tiếp
              </button>

              {/* Owner / Admin direct edit button */}
              {canEdit && (
                <button
                  onClick={() => setEditModalOpen(true)}
                  className="w-full py-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-extrabold rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow-xs cursor-pointer"
                >
                  <Edit className="w-4 h-4 text-emerald-600" />
                  Chỉnh sửa bài đăng & Quản lý ảnh
                </button>
              )}
            </div>

            {/* Quick Action buttons */}
            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
              <button
                onClick={handleToggleFavorite}
                className={`py-2 px-1 text-xs font-semibold rounded-xl border flex items-center justify-center gap-1.5 transition ${
                  isFavorite ? 'bg-rose-50 text-rose-600 border-rose-200' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
                <span>{isFavorite ? 'Đã lưu' : 'Lưu tin'}</span>
              </button>

              <button
                onClick={handleToggleCompare}
                className={`py-2 px-1 text-xs font-semibold rounded-xl border flex items-center justify-center gap-1.5 transition ${
                  inCompare ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Scale className="w-4 h-4" />
                <span>{inCompare ? 'Đang so sánh' : 'So sánh'}</span>
              </button>
            </div>

            <div className="text-center pt-2">
              <button
                onClick={() => setReportModalOpen(true)}
                className="text-xs text-slate-400 hover:text-rose-600 transition flex items-center justify-center gap-1 mx-auto"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Báo cáo bài đăng sai thông tin
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SIMILAR ROOMS */}
      {room.similar_rooms && room.similar_rooms.length > 0 && (
        <div className="pt-8 space-y-6 border-t border-slate-200">
          <h3 className="text-xl font-extrabold text-slate-900">Phòng trọ tương tự tại Thái Nguyên</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {room.similar_rooms.map((simRoom: Room) => (
              <RoomCard key={simRoom.id} room={simRoom} />
            ))}
          </div>
        </div>
      )}

      {/* FULLSCREEN LIGHTBOX MODAL */}
      {lightboxOpen && (
        <div className="fixed inset-0 z-50 bg-black/95 flex flex-col justify-between p-4 sm:p-6 backdrop-blur-md">
          {/* Lightbox Header */}
          <div className="flex items-center justify-between text-white shrink-0">
            <span className="text-xs sm:text-sm font-bold bg-white/10 px-3.5 py-1.5 rounded-xl">
              Ảnh {lightboxIndex + 1} / {displayImages.length}
            </span>
            <button
              onClick={() => setLightboxOpen(false)}
              className="p-2 text-white/70 hover:text-white rounded-full hover:bg-white/10 transition cursor-pointer"
              title="Đóng (Esc)"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          {/* Lightbox Main Image & Arrows */}
          <div className="relative flex-1 flex items-center justify-center my-4 overflow-hidden">
            {displayImages.length > 1 && (
              <button
                onClick={prevLightboxImage}
                className="absolute left-2 sm:left-4 z-10 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition cursor-pointer"
                title="Ảnh trước (Mũi tên trái)"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <img
              src={displayImages[lightboxIndex]}
              alt={`Room image ${lightboxIndex + 1}`}
              className="max-h-[75vh] max-w-full object-contain rounded-2xl shadow-2xl transition duration-300 select-none"
            />

            {displayImages.length > 1 && (
              <button
                onClick={nextLightboxImage}
                className="absolute right-2 sm:right-4 z-10 p-3 rounded-full bg-white/10 hover:bg-white/20 text-white backdrop-blur-md transition cursor-pointer"
                title="Ảnh sau (Mũi tên phải)"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          {/* Lightbox Bottom Thumbnails */}
          {displayImages.length > 1 && (
            <div className="flex justify-center gap-2 overflow-x-auto py-2 shrink-0">
              {displayImages.map((img: string, idx: number) => (
                <button
                  key={idx}
                  onClick={() => setLightboxIndex(idx)}
                  className={`w-16 h-12 rounded-xl overflow-hidden shrink-0 border-2 transition cursor-pointer ${
                    lightboxIndex === idx
                      ? 'border-emerald-500 scale-105'
                      : 'border-transparent opacity-50 hover:opacity-100'
                  }`}
                >
                  <img src={img} alt="thumb" className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Room Modal */}
      {canEdit && (
        <RoomEditModal
          room={room}
          isOpen={editModalOpen}
          onClose={() => setEditModalOpen(false)}
          onSaved={(updated) => {
            setRoom(updated);
            loadRoom();
          }}
        />
      )}

      {/* Quick GPS Location Editor Modal */}
      {locationModalOpen && canEdit && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-extrabold text-slate-900 text-base">
                    Ghim vị trí phòng trọ trên bản đồ GPS
                  </h3>
                  <p className="text-xs text-slate-500">
                    Kéo thả ghim, click trực tiếp bản đồ, hoặc bấm GPS của tôi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLocationModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <RoomLocationPicker
              initialLatitude={pendingCoords.latitude}
              initialLongitude={pendingCoords.longitude}
              addressHint={room.address || room.ward || 'Thái Nguyên'}
              onChange={(coords) => setPendingCoords(coords)}
              height="340px"
            />

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setLocationModalOpen(false)}
                disabled={savingLocation}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleSaveLocation}
                disabled={savingLocation}
                className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 transition disabled:opacity-50 flex items-center gap-2"
              >
                {savingLocation ? 'Đang lưu vị trí...' : 'Lưu vị trí GPS'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <ContactModal room={room} isOpen={contactModalOpen} onClose={() => setContactModalOpen(false)} />
      <ReportModal room={room} isOpen={reportModalOpen} onClose={() => setReportModalOpen(false)} />
    </div>
  );
};
