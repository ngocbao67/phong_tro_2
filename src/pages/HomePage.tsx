import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  MapPin,
  GraduationCap,
  Building,
  ChevronRight,
  Compass,
} from 'lucide-react';
import { Room, LocationItem } from '../types';
import { api } from '../services/api';
import { RoomCard } from '../components/rooms/RoomCard';
import { RoomCardSkeleton } from '../components/rooms/RoomCardSkeleton';
import { ScrollReveal } from '../components/layout/ScrollReveal';

export const HomePage: React.FC = () => {
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const [selectedNearLocation, setSelectedNearLocation] = useState('');
  const [featuredRooms, setFeaturedRooms] = useState<Room[]>([]);
  const [totalRooms, setTotalRooms] = useState<number>(0);
  const [budgetRooms, setBudgetRooms] = useState<Room[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeUniTab, setActiveUniTab] = useState('ICTU');
  const [uniRooms, setUniRooms] = useState<Room[]>([]);
  const [uniLoading, setUniLoading] = useState(false);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const [locs, allRooms, cheapRooms, ictuRes] = await Promise.all([
          api.getLocations(),
          api.getRooms({ limit: 6, sort: 'newest' }),
          api.getRooms({ max_price: 2000000, limit: 6 }),
          api.getRooms({ near_location: 'ICTU', limit: 4 }),
        ]);

        setLocations(locs);
        setFeaturedRooms(allRooms.data);
        setTotalRooms(allRooms.meta.total);
        setBudgetRooms(cheapRooms.data);
        setUniRooms(ictuRes.data);
      } catch (err) {
        console.error('Failed to load home page data:', err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const handleUniTabChange = async (shortName: string) => {
    setActiveUniTab(shortName);
    setUniLoading(true);
    try {
      const res = await api.getRooms({ near_location: shortName, limit: 4 });
      setUniRooms(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setUniLoading(false);
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (keyword.trim()) params.append('keyword', keyword.trim());
    if (selectedNearLocation) params.append('near_location', selectedNearLocation);
    navigate(`/rooms?${params.toString()}`);
  };

  const handleGuidedSearch = () => {
    if (keyword.trim()) {
      navigate(`/ai-search?q=${encodeURIComponent(keyword.trim())}`);
    } else {
      navigate('/ai-search');
    }
  };

  const quickFilterLinks = [
    { label: 'Dưới 2 triệu', params: 'max_price=2000000' },
    { label: '2–3 triệu', params: 'min_price=2000000&max_price=3000000' },
    { label: 'Gần ICTU', params: 'near_location=ICTU' },
    { label: 'Có điều hòa', params: 'amenities=air_conditioner' },
    { label: 'Phòng khép kín', params: 'room_type=tro_khep_kin' },
  ];

  const popularAreas = [
    {
      name: 'Quyết Thắng',
      desc: 'Đường Z115 · ĐH CNTT, Nông Lâm',
      tag: 'Khu sinh viên',
      img: 'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=500',
      query: 'keyword=Quyết Thắng',
    },
    {
      name: 'Quang Trung',
      desc: 'Lương Ngọc Quyến · ĐH Y, Sư Phạm',
      tag: 'Trung tâm TP',
      img: 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=500',
      query: 'keyword=Quang Trung',
    },
    {
      name: 'Tân Thịnh',
      desc: 'Gần ĐH Kinh tế, ĐH Khoa học',
      tag: 'Nhiều phòng mới',
      img: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=500',
      query: 'keyword=Tân Thịnh',
    },
    {
      name: 'Tích Lương',
      desc: 'Đường 3/2 · ĐH Kỹ thuật CN',
      tag: 'Giá sinh viên',
      img: 'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?w=500',
      query: 'keyword=Tích Lương',
    },
    {
      name: 'Yên Bình – Phổ Yên',
      desc: 'Gần Samsung SEVT, KCN Yên Bình',
      tag: 'Khu công nghiệp',
      img: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?w=500',
      query: 'near_location=SAMSUNG',
    },
  ];

  return (
    <div className="space-y-10 sm:space-y-12 pb-16">
      {/* HERO & SEARCH */}
      <section className="bg-gradient-to-br from-[#0B3B2E] via-[#0F4C3B] to-[#145C47] text-white border-b border-emerald-950/20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-11 space-y-5">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-xs font-medium text-emerald-200/90 tracking-wide uppercase">
              Thái Nguyên · Sinh viên & Người đi làm
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-snug">
              Tìm phòng trọ gần trường, gần chỗ làm
            </h1>
            <p className="text-sm text-emerald-100/80">
              Tra cứu theo tuyến đường, bán kính thực tế quanh ĐH Thái Nguyên và các khu công nghiệp.
            </p>
          </div>

          {/* SEARCH BAR */}
          <form
            onSubmit={handleSearch}
            className="bg-white p-1.5 rounded-xl shadow-lg shadow-emerald-950/20 flex flex-col md:flex-row items-stretch md:items-center gap-1.5 text-stone-800"
          >
            <div className="flex-1 flex items-center gap-2.5 px-3 py-0.5 rounded-lg min-w-0">
              <Search className="w-4 h-4 text-stone-400 shrink-0" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="Nhập đường, phường hoặc tên trường (VD: Z115, Quang Trung, ICTU...)"
                className="w-full py-2 bg-transparent text-sm text-stone-900 placeholder-stone-400 focus:outline-hidden"
              />
            </div>

            <div className="hidden md:block w-px h-7 bg-stone-200 shrink-0" />

            {/* Near Landmark Select */}
            <div className="w-full md:w-56 flex items-center gap-2 px-3 py-0.5 border-t md:border-t-0 border-stone-100">
              <MapPin className="w-4 h-4 text-stone-400 shrink-0" />
              <select
                value={selectedNearLocation}
                onChange={(e) => setSelectedNearLocation(e.target.value)}
                aria-label="Chọn trường hoặc khu công nghiệp gần phòng"
                className="w-full bg-transparent text-xs sm:text-sm text-stone-700 py-2 focus:outline-hidden font-medium cursor-pointer"
              >
                <option value="">Tất cả khu vực</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.short_name}>
                    {loc.short_name} — {loc.name.length > 24 ? loc.name.slice(0, 24) + '...' : loc.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1.5 w-full md:w-auto shrink-0 pt-1 md:pt-0">
              <button
                type="submit"
                className="flex-1 md:flex-none px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg text-sm transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Search className="w-4 h-4 shrink-0" />
                <span>Tìm phòng</span>
              </button>

              <button
                type="button"
                onClick={handleGuidedSearch}
                className="flex-1 md:flex-none px-3.5 py-2.5 bg-stone-100 hover:bg-stone-200/80 text-stone-700 font-medium rounded-lg text-sm transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Gợi ý theo nhu cầu</span>
              </button>
            </div>
          </form>

          {/* Quick Filters */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-emerald-200/80 font-medium">Lọc nhanh:</span>
            {quickFilterLinks.map((f, i) => (
              <Link
                key={i}
                to={`/rooms?${f.params}`}
                className="px-3 py-1 bg-white/10 hover:bg-white/20 text-white rounded-full transition border border-white/15 font-medium"
              >
                {f.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 1: PHÒNG MỚI ĐĂNG */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-2 mb-5">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-stone-900">
              Phòng trọ mới cập nhật
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              Tin đăng còn phòng tại TP. Thái Nguyên, Sông Công và Phổ Yên
            </p>
          </div>
          <Link
            to="/rooms"
            className="inline-flex items-center gap-1 font-semibold text-sm text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
          >
            Xem tất cả{totalRooms > 0 ? ` (${totalRooms})` : ''} <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        {loading && featuredRooms.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3, 4, 5, 6].map((idx) => (
              <RoomCardSkeleton key={idx} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {featuredRooms.map((room) => (
              <RoomCard key={room.id} room={room} />
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: TÌM PHÒNG GẦN TRƯỜNG ĐẠI HỌC */}
      <ScrollReveal>
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-5 pb-4 border-b border-stone-100">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 mb-1">
                  <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                  Đo khoảng cách thực tế tới cổng trường
                </div>
                <h2 className="text-lg sm:text-xl font-bold text-stone-900">
                  Phòng trọ gần các trường Đại học
                </h2>
              </div>

              {/* University tabs */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { name: 'ICTU', code: 'ICTU' },
                  { name: 'Kỹ thuật CN (TNUT)', code: 'TNUT' },
                  { name: 'Y - Dược (TUMP)', code: 'TUMP' },
                  { name: 'Sư phạm (TNUE)', code: 'TNUE' },
                  { name: 'Kinh tế (TUEBA)', code: 'TUEBA' },
                ].map((tab) => (
                  <button
                    key={tab.code}
                    type="button"
                    onClick={() => handleUniTabChange(tab.code)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                      activeUniTab === tab.code
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {tab.name}
                  </button>
                ))}
              </div>
            </div>

            {(loading && uniRooms.length === 0) || uniLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((idx) => (
                  <RoomCardSkeleton key={idx} />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {uniRooms.map((room) => (
                  <RoomCard key={room.id} room={room} targetLocationName={activeUniTab} />
                ))}
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-stone-100">
              <p className="text-xs text-stone-500">
                Muốn lọc thêm theo giá phòng, điều hòa hoặc bán kính đi bộ?
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/rooms?near_location=${activeUniTab}`}
                  className="inline-flex items-center gap-1 px-4 py-2 bg-white hover:bg-stone-50 text-stone-800 font-semibold text-xs rounded-lg border border-stone-300 transition"
                >
                  <span>Xem tất cả phòng gần {activeUniTab}</span>
                  <ChevronRight className="w-4 h-4 text-stone-500" />
                </Link>
                <Link
                  to={`/ai-search?q=${encodeURIComponent(`Tìm phòng gần ${activeUniTab} dưới 2,5 triệu, có điều hòa và chỗ để xe`)}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-emerald-800 bg-emerald-50 hover:bg-emerald-100/80 font-semibold text-xs rounded-lg transition"
                >
                  <Compass className="w-3.5 h-3.5 shrink-0" />
                  <span>Gợi ý phòng quanh {activeUniTab}</span>
                </Link>
              </div>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* SECTION 3: PHÒNG GIÁ TỐT DƯỚI 2 TRIỆU */}
      <ScrollReveal>
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-end justify-between mb-5">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-stone-900">
                Phòng tiết kiệm dưới 2 triệu
              </h2>
              <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
                Phù hợp sinh viên ở ghép hoặc người mới đi làm
              </p>
            </div>
            <Link
              to="/rooms?max_price=2000000"
              className="inline-flex items-center gap-1 font-semibold text-sm text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
            >
              Xem thêm <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          {loading && budgetRooms.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3].map((idx) => (
                <RoomCardSkeleton key={idx} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {budgetRooms.slice(0, 3).map((room) => (
                <RoomCard key={room.id} room={room} />
              ))}
            </div>
          )}
        </section>
      </ScrollReveal>

      {/* SECTION 4: KHU VỰC PHỔ BIẾN */}
      <ScrollReveal>
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="mb-5">
            <h2 className="text-lg sm:text-xl font-bold text-stone-900">
              Khu vực được tìm nhiều
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              Chọn nhanh theo phường, xã hoặc cụm khu công nghiệp trọng điểm
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            {popularAreas.map((area, i) => (
              <Link
                key={i}
                to={`/rooms?${area.query}`}
                className="group relative rounded-xl overflow-hidden aspect-4/5 border border-stone-200 bg-stone-100 hover:shadow-md transition"
              >
                <img
                  src={area.img}
                  alt={area.name}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-stone-950/85 via-stone-950/25 to-transparent" />
                <div className="absolute top-2.5 left-2.5">
                  <span className="text-[10px] font-semibold bg-white/90 text-stone-800 px-2 py-0.5 rounded-md">
                    {area.tag}
                  </span>
                </div>
                <div className="absolute bottom-3 left-3 right-3 text-white">
                  <h4 className="font-bold text-sm group-hover:text-emerald-300 transition">{area.name}</h4>
                  <p className="text-[11px] text-stone-200/90 mt-0.5 leading-snug">{area.desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </ScrollReveal>

      {/* SECTION 5: CTA CHỦ TRỌ */}
      <ScrollReveal>
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="bg-stone-100/90 border border-stone-200 rounded-2xl p-6 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <h2 className="text-base sm:text-lg font-bold text-stone-900">
                Bạn có phòng trọ đang trống tại Thái Nguyên?
              </h2>
              <p className="text-xs sm:text-sm text-stone-600">
                Đăng tin miễn phí, ghim vị trí bản đồ và nhận liên hệ trực tiếp từ sinh viên, công nhân quanh khu vực.
              </p>
            </div>
            <Link
              to="/owner"
              className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg text-sm transition inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Building className="w-4 h-4" />
              Đăng tin cho thuê
            </Link>
          </div>
        </section>
      </ScrollReveal>
    </div>
  );
};
