import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  Filter,
  MapPin,
  Sparkles,
  RotateCcw,
  SlidersHorizontal,
  Grid,
  List,
  Map,
  ChevronLeft,
  ChevronRight,
  Check,
} from 'lucide-react';
import { Room, LocationItem, Amenity } from '../types';
import { api } from '../services/api';
import { RoomCard } from '../components/rooms/RoomCard';
import { RoomCardSkeleton } from '../components/rooms/RoomCardSkeleton';
import { ScrollReveal } from '../components/layout/ScrollReveal';
import { LeafletMap } from '../components/rooms/LeafletMap';

export const RoomsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const lastUrl = useRef(searchParams.toString());
  const externalNavigation = lastUrl.current !== searchParams.toString();
  const [aiQuery, setAiQuery] = useState(searchParams.get('ai_query') || '');
  const [fetchError, setFetchError] = useState('');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [amenitiesList, setAmenitiesList] = useState<Amenity[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'list' | 'map'>('grid');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Filter states
  const [keyword, setKeyword] = useState(searchParams.get('keyword') || '');
  const [nearLocation, setNearLocation] = useState(searchParams.get('near_location') || '');
  const [radius, setRadius] = useState<number>(
    searchParams.get('radius') ? parseFloat(searchParams.get('radius')!) : 3
  );
  const [roomType, setRoomType] = useState(searchParams.get('room_type') || '');
  const [minPrice, setMinPrice] = useState(searchParams.get('min_price') || '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('max_price') || '');
  const [minArea, setMinArea] = useState(searchParams.get('min_area') || '');
  const [sort, setSort] = useState(searchParams.get('sort') || 'newest');
  const [page, setPage] = useState(Number(searchParams.get('page')) || 1);
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>(
    searchParams.get('amenities') ? searchParams.get('amenities')!.split(',') : []
  );

  const [targetLocationObj, setTargetLocationObj] = useState<LocationItem | null>(null);

  useEffect(() => {
    if (!externalNavigation) return;
    lastUrl.current = searchParams.toString();
    setKeyword(searchParams.get('keyword') || '');
    setNearLocation(searchParams.get('near_location') || '');
    setRadius(Number(searchParams.get('radius') ?? 3));
    setRoomType(searchParams.get('room_type') || '');
    setMinPrice(searchParams.get('min_price') || '');
    setMaxPrice(searchParams.get('max_price') || '');
    setMinArea(searchParams.get('min_area') || '');
    setSort(searchParams.get('sort') || 'newest');
    setPage(Number(searchParams.get('page')) || 1);
    setSelectedAmenities(searchParams.get('amenities')?.split(',') || []);
    setAiQuery(searchParams.get('ai_query') || '');
  }, [searchParams]);

  const mergedAiQuery = () => {
    if (!aiQuery) return '';
    try {
      const query = JSON.parse(aiQuery);
      if (!query || typeof query !== 'object' || Array.isArray(query)) return aiQuery;
      if (query.min_price !== (minPrice ? Number(minPrice) : undefined)) {
        delete query._price_strict_gt; delete query._min_price_strict_gt;
      }
      if (query.max_price !== (maxPrice ? Number(maxPrice) : undefined)) delete query._price_strict_lt;
      for (const [field, value] of Object.entries({ near_location: nearLocation || undefined, room_type: roomType || undefined,
        min_price: minPrice ? Number(minPrice) : undefined, max_price: maxPrice ? Number(maxPrice) : undefined,
        min_area: minArea ? Number(minArea) : undefined, amenities: selectedAmenities,
        max_distance_km: nearLocation && radius > 0 ? radius : undefined, distance_unlimited: radius === 0 })) {
        if (value === undefined) delete query[field]; else query[field] = value;
      }
      return JSON.stringify(query);
    } catch { return aiQuery; }
  };

  // Load locations and amenities metadata
  useEffect(() => {
    async function loadMeta() {
      try {
        const [locs, ams] = await Promise.all([api.getLocations(), api.getAmenities()]);
        setLocations(locs);
        setAmenitiesList(ams);
      } catch (err) {
        console.error(err);
      }
    }
    loadMeta();
  }, []);

  // Fetch rooms based on filters with AbortController and URL synchronization
  useEffect(() => {
    if (externalNavigation) return;
    const controller = new AbortController();
    let isCancelled = false;

    async function fetchRooms() {
      setLoading(true);
      setFetchError('');
      try {
        const params: Record<string, any> = {
          page,
          limit: viewMode === 'map' ? 100 : 9,
          sort,
        };

        if (keyword.trim()) params.keyword = keyword.trim();
        if (nearLocation) {
          params.near_location = nearLocation;
          params.radius = radius;
        }
        if (roomType) params.room_type = roomType;
        if (minPrice) params.min_price = minPrice;
        if (maxPrice) params.max_price = maxPrice;
        if (minArea) params.min_area = minArea;
        if (selectedAmenities.length > 0) params.amenities = selectedAmenities.join(',');

        if (aiQuery) params.ai_query = mergedAiQuery();
        const res = await api.getRooms(params, controller.signal);
        if (!isCancelled) {
          setRooms(res.data);
          setTotal(res.meta.total);
          setTotalPages(res.meta.totalPages);
          setTargetLocationObj(res.target_location || null);
        }
      } catch (err: any) {
        if (err.name !== 'AbortError' && !isCancelled) {
          setFetchError(err.message || 'Chưa thể tải phòng.');
          setRooms([]); setTotal(0);
        }
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    fetchRooms();

    // Synchronize searchParams into URL
    const nextParams: Record<string, string> = {};
    if (keyword.trim()) nextParams.keyword = keyword.trim();
    if (nearLocation) {
      nextParams.near_location = nearLocation;
      nextParams.radius = String(radius);
    }
    if (roomType) nextParams.room_type = roomType;
    if (minPrice) nextParams.min_price = minPrice;
    if (maxPrice) nextParams.max_price = maxPrice;
    if (minArea) nextParams.min_area = minArea;
    if (sort !== 'newest') nextParams.sort = sort;
    if (page > 1) nextParams.page = String(page);
    if (selectedAmenities.length > 0) nextParams.amenities = selectedAmenities.join(',');
    if (aiQuery) { nextParams.ai_query = mergedAiQuery(); if (nextParams.ai_query !== aiQuery) setAiQuery(nextParams.ai_query); }
    lastUrl.current = new URLSearchParams(nextParams).toString();
    if (lastUrl.current !== searchParams.toString()) setSearchParams(nextParams, { replace: true });

    return () => {
      isCancelled = true;
      controller.abort();
    };
  }, [keyword, nearLocation, radius, roomType, minPrice, maxPrice, minArea, selectedAmenities, sort, page, viewMode, aiQuery, searchParams]);

  const toggleAmenity = (code: string) => {
    setSelectedAmenities((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleResetFilters = () => {
    setAiQuery('');
    setKeyword('');
    setNearLocation('');
    setRadius(3);
    setRoomType('');
    setMinPrice('');
    setMaxPrice('');
    setMinArea('');
    setSelectedAmenities([]);
    setSort('newest');
    setPage(1);

  };

  const activeFilterCount =
    (keyword.trim() ? 1 : 0) +
    (nearLocation ? 1 : 0) +
    (roomType ? 1 : 0) +
    (minPrice ? 1 : 0) +
    (maxPrice ? 1 : 0) +
    (minArea ? 1 : 0) +
    selectedAmenities.length;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {fetchError && <div role="alert" className="p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-sm">{fetchError}</div>}
      {aiQuery && <div className="p-4 bg-emerald-50/80 border border-emerald-200/80 rounded-xl text-sm space-y-1.5">
        <p className="font-semibold text-emerald-900">Đang áp dụng bộ lọc từ gợi ý tìm phòng</p>
        <p className="text-xs text-emerald-800/80">Các điều kiện về ngân sách, sức chứa và tiện ích vẫn được giữ khi đổi cách xem hoặc chuyển trang.</p>
        <details className="text-xs text-emerald-900"><summary className="cursor-pointer font-medium">Xem tiêu chí bổ sung</summary><AiCriteria query={mergedAiQuery()} /></details>
      </div>}
      {/* Compact Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-stone-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-stone-900">
            Tìm phòng trọ tại Thái Nguyên
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
            {nearLocation && targetLocationObj ? (
              <span>
                Tìm thấy <strong className="text-emerald-700 font-semibold">{total}</strong> phòng trong bán kính{' '}
                <strong className="text-slate-900 font-semibold">{radius === 0.5 ? '500m' : radius === 0 ? 'Không giới hạn' : `${radius} km`}</strong> quanh{' '}
                <strong>{targetLocationObj.short_name}</strong>
              </span>
            ) : (
              <span>
                Tìm thấy <strong className="text-emerald-700 font-semibold">{total}</strong> phòng phù hợp
              </span>
            )}
          </p>
        </div>

        {/* View Mode Toggle & Sort */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Mobile Filter Toggle */}
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className="lg:hidden inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-stone-300 rounded-lg text-xs font-semibold text-stone-800 hover:bg-stone-50 transition cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-700" />
            <span>Bộ lọc</span>
            {activeFilterCount > 0 && (
              <span className="bg-emerald-700 text-white text-[10px] font-bold px-1.5 py-0.2 rounded-full tabular-nums">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Sorting */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-stone-500 font-medium">Sắp xếp:</span>
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="bg-white border border-stone-200 rounded-lg px-3 py-2 font-semibold text-stone-800 text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600"
            >
              {aiQuery && <option value="best_match">Phù hợp nhất</option>}
              <option value="newest">Mới nhất</option>
              <option value="price_asc">Giá thấp → cao</option>
              <option value="price_desc">Giá cao → thấp</option>
              {nearLocation && <option value="nearest">Khoảng cách gần nhất</option>}
            </select>
          </div>

          {/* View toggle */}
          <div className="flex items-center bg-stone-100 p-1 rounded-lg border border-stone-200">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
                viewMode === 'grid' ? 'bg-white shadow-2xs text-emerald-800' : 'text-stone-600'
              }`}
              title="Xem dạng lưới"
            >
              <Grid className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
                viewMode === 'list' ? 'bg-white shadow-2xs text-emerald-800' : 'text-stone-600'
              }`}
              title="Xem danh sách"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('map')}
              className={`p-1.5 rounded-md text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
                viewMode === 'map' ? 'bg-white shadow-2xs text-emerald-800' : 'text-stone-600'
              }`}
              title="Xem trên bản đồ"
            >
              <Map className="w-4 h-4" />
              <span className="hidden sm:inline">Bản đồ</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 items-start">
        {/* SIDEBAR FILTERS */}
        <aside className={`${mobileFiltersOpen ? 'block' : 'hidden'} lg:block bg-white p-5 rounded-2xl border border-stone-200/90 space-y-6 lg:sticky lg:top-24`}>
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
              <SlidersHorizontal className="w-4 h-4 text-emerald-600" />
              Bộ lọc tìm kiếm
            </div>
            <button
              onClick={handleResetFilters}
              className="text-xs text-rose-600 hover:underline flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Đặt lại
            </button>
          </div>

          {/* Keyword Search */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Từ khóa tìm kiếm
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
                placeholder="Tên đường, phường, phòng..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>
          </div>

          {/* Near Location (Universities, Hospitals, KCN) */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
              <span>Gần trường / Địa điểm</span>
              <span className="text-[10px] text-emerald-600 font-semibold">Thái Nguyên</span>
            </label>
            <select
              value={nearLocation}
              onChange={(e) => {
                setNearLocation(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Tất cả địa điểm</option>
              <optgroup label="Trường Đại học / Cao đẳng">
                {locations
                  .filter((l) => l.type === 'university' || l.type === 'college')
                  .map((loc) => (
                    <option key={loc.id} value={loc.short_name}>
                      {loc.short_name} - {loc.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Khu công nghiệp (KCN)">
                {locations
                  .filter((l) => l.type === 'industrial_zone')
                  .map((loc) => (
                    <option key={loc.id} value={loc.short_name}>
                      {loc.short_name} - {loc.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Bệnh viện / Khác">
                {locations
                  .filter((l) => l.type === 'hospital' || l.type === 'landmark')
                  .map((loc) => (
                    <option key={loc.id} value={loc.short_name}>
                      {loc.short_name} - {loc.name}
                    </option>
                  ))}
              </optgroup>
            </select>
          </div>

          {/* Radius selector if location selected */}
          {nearLocation && (
            <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                <span>Bán kính tìm kiếm:</span>
                <span className="text-emerald-700 font-bold bg-white px-2 py-0.5 rounded-lg border border-emerald-200">
                  {radius === 0.5 ? '500m' : radius === 0 ? 'Không giới hạn' : `${radius} km`}
                </span>
              </div>

              {/* Quick Select Buttons for 500m, 1km, 2km, 3km, 5km */}
              <div className="grid grid-cols-3 gap-1">
                {[0, 0.5, 1, 2, 3, 5].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setRadius(val);
                      setPage(1);
                    }}
                    className={`py-1 text-[11px] font-semibold rounded-lg border transition cursor-pointer ${
                      radius === val
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50'
                    }`}
                  >
                    {val === 0 ? 'Tất cả' : val === 0.5 ? '500m' : `${val}km`}
                  </button>
                ))}
              </div>

              <input
                type="range"
                min="0.5"
                max="5"
                step="0.5"
                value={radius || 0.5}
                onChange={(e) => {
                  setRadius(parseFloat(e.target.value));
                  setPage(1);
                }}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <div className="flex justify-between text-[10px] font-medium text-slate-500 px-0.5">
                <span>0.5km</span>
                <span>1km</span>
                <span>2km</span>
                <span>3km</span>
                <span>5km</span>
              </div>
            </div>
          )}

          {/* Price Range */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              Khoảng giá (VND/tháng)
            </label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                placeholder="Từ (VD: 1000000)"
                value={minPrice}
                onChange={(e) => {
                  setMinPrice(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
              <input
                type="number"
                placeholder="Đến (VD: 3000000)"
                value={maxPrice}
                onChange={(e) => {
                  setMaxPrice(e.target.value);
                  setPage(1);
                }}
                className="px-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>
          </div>

          {/* Room Type */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">Loại phòng</label>
            <select
              value={roomType}
              onChange={(e) => {
                setRoomType(e.target.value);
                setPage(1);
              }}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">Tất cả loại phòng</option>
              <option value="tro_khep_kin">Phòng trọ khép kín</option>
              <option value="chung_cu_mini">Chung cư mini</option>
              <option value="ktx">Ký túc xá</option>
              <option value="nha_nguyen_can">Nhà nguyên căn</option>
              <option value="homestay">Homestay</option>
            </select>
          </div>

          {/* Amenities Checklist */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-2">Tiện nghi cần có</label>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {amenitiesList.map((am) => {
                const checked = selectedAmenities.includes(am.code);
                return (
                  <label
                    key={am.id}
                    className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer hover:text-slate-900"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAmenity(am.code)}
                      className="rounded text-emerald-600 focus:ring-emerald-500 accent-emerald-600"
                    />
                    <span>{am.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </aside>

        {/* ROOMS CONTENT AREA */}
        <div className="lg:col-span-3 space-y-6">
          {/* Target location active alert */}
          {targetLocationObj && (
            <div className="p-4 bg-purple-50 border border-purple-200 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  📍
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-purple-950">
                    Đang lọc phòng trong bán kính {radius === 0.5 ? '500m' : radius === 0 ? 'Không giới hạn' : `${radius} km`} (đường chim bay) quanh: {targetLocationObj.short_name} ({targetLocationObj.name})
                  </h4>
                  <p className="text-[11px] text-purple-700">{targetLocationObj.address}</p>
                </div>
              </div>
              <button
                onClick={() => setNearLocation('')}
                className="text-xs font-bold text-purple-700 hover:text-purple-900 bg-purple-100 hover:bg-purple-200 px-3 py-1 rounded-lg transition"
              >
                Xóa lọc địa điểm
              </button>
            </div>
          )}

          {/* MAP VIEW */}
          {viewMode === 'map' && (
            <div className="space-y-4">
              <LeafletMap
                rooms={rooms}
                selectedLocation={targetLocationObj}
                radiusKm={radius || undefined}
                height="560px"
              />
              <p className="text-xs text-slate-500 text-center">
                * Nhấn vào marker để xem thông tin phòng hoặc liên kết trực tiếp tới trang chi tiết.
              </p>
            </div>
          )}

          {/* GRID OR LIST VIEW */}
          {viewMode !== 'map' && (
            <>
              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <RoomCardSkeleton key={n} />
                  ))}
                </div>
              ) : rooms.length === 0 ? (
                <div className="p-12 text-center bg-white rounded-3xl border border-slate-200 space-y-3">
                  <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-xl">
                    🔍
                  </div>
                  <h3 className="text-base font-extrabold text-slate-800">
                    Không tìm thấy phòng trọ phù hợp tại Thái Nguyên
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Bạn có thể thử nới rộng khoảng giá, thay đổi bán kính hoặc thử tính năng tìm kiếm bằng AI Chatbot!
                  </p>
                  <button
                    onClick={handleResetFilters}
                    className="px-4 py-2 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition"
                  >
                    Xóa tất cả bộ lọc
                  </button>
                </div>
              ) : (
                <div
                  className={
                    viewMode === 'grid'
                      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'
                      : 'space-y-4'
                  }
                >
                  {rooms.map((room, idx) => (
                    <ScrollReveal key={room.id} delayMs={(idx % 3) * 55}>
                      <RoomCard
                        room={room}
                        targetLocationName={targetLocationObj?.short_name}
                      />
                    </ScrollReveal>
                  ))}
                </div>
              )}

              {/* PAGINATION */}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 pt-6">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="p-2 border border-slate-200 rounded-xl bg-white disabled:opacity-40 hover:bg-slate-50 transition"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div className="flex items-center gap-1 text-xs font-bold text-slate-700">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((num) => (
                      <button
                        key={num}
                        onClick={() => setPage(num)}
                        className={`w-8 h-8 rounded-xl transition ${
                          page === num
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'hover:bg-slate-100 text-slate-600'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="p-2 border border-slate-200 rounded-xl bg-white disabled:opacity-40 hover:bg-slate-50 transition"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

function AiCriteria({ query }: { query: string }) {
  try {
    const q = JSON.parse(query);
    const labels: Record<string, string> = { max_area: 'Diện tích tối đa (m²)', people: 'Số người', gender: 'Giới tính',
      excluded_amenities: 'Tiện ích loại trừ', preferred_amenities: 'Tiện ích ưu tiên', monthly_budget: 'Ngân sách (đ)',
      budget_scope: 'Cách tính ngân sách', electricity_kwh: 'Điện tiêu thụ (kWh)', rental_period: 'Kỳ thuê' };
    const values: Record<string, string> = { male: 'Nam', female: 'Nữ', rent: 'Tiền thuê', total: 'Tổng chi phí', per_person: 'Mỗi người', month: 'Tháng', day: 'Ngày',
      air_conditioner: 'Điều hòa', wifi: 'Wifi', parking: 'Chỗ để xe', water_heater: 'Nóng lạnh', private_bathroom: 'Vệ sinh riêng',
      washing_machine: 'Máy giặt', refrigerator: 'Tủ lạnh', kitchen: 'Bếp', balcony: 'Ban công', elevator: 'Thang máy', pet_allowed: 'Cho nuôi thú cưng', free_hours: 'Giờ giấc tự do' };
    return <ul className="mt-2 space-y-1">
      {q._price_strict_lt && <li>Giá thuê phải nhỏ hơn {q.max_price?.toLocaleString('vi-VN')} đ</li>}
      {(q._price_strict_gt || q._min_price_strict_gt) && <li>Giá thuê phải lớn hơn {q.min_price?.toLocaleString('vi-VN')} đ</li>}
      {q.budget_strict && <li>Chi phí phải nhỏ hơn ngân sách</li>}
      {Object.entries(labels).filter(([key]) => q[key] !== undefined && String(q[key]) !== '').map(([key, label]) => <li key={key}>{label}: {Array.isArray(q[key]) ? q[key].map((v: string) => values[v] || v).join(', ') : values[q[key]] || String(q[key])}</li>)}
    </ul>;
  } catch { return <p>Bộ lọc không hợp lệ. Hãy đặt lại.</p>; }
}
