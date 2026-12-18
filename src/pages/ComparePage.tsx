import React from 'react';
import { Link } from 'react-router-dom';
import { Scale, Trash2, Check, X, ArrowLeft, ArrowRight } from 'lucide-react';
import { useCompare } from '../context/CompareContext';
import { formatPriceVND } from '../utils/formatPrice';

export const ComparePage: React.FC = () => {
  const { compareRooms, removeFromCompare, clearCompare } = useCompare();

  const comparisonAttributes = [
    { label: 'Giá thuê / tháng', key: 'price', format: (v: number) => formatPriceVND(v) },
    { label: 'Diện tích', key: 'area', format: (v: number) => `${v} m²` },
    { label: 'Tiền cọc', key: 'deposit', format: (v: number) => (v ? formatPriceVND(v) : 'Không cọc') },
    { label: 'Số người ở tối đa', key: 'max_people', format: (v: number) => `${v} người` },
    { label: 'Giá điện', key: 'electricity_price', format: (v: number) => `${v.toLocaleString('vi-VN')} đ/kWh` },
    { label: 'Giá nước', key: 'water_price', format: (v: number) => `${v.toLocaleString('vi-VN')} đ/tháng` },
    { label: 'Internet / Wifi', key: 'internet_price', format: (v: number) => `${v.toLocaleString('vi-VN')} đ/tháng` },
    { label: 'Phí dịch vụ chung', key: 'service_fee', format: (v: number) => (v ? `${v.toLocaleString('vi-VN')} đ` : 'Miễn phí') },
    { label: 'Phường/Xã', key: 'ward', format: (v: string) => v },
    { label: 'Điều hòa', isAmenity: true, code: 'air_conditioner' },
    { label: 'Wifi', isAmenity: true, code: 'wifi' },
    { label: 'Nóng lạnh', isAmenity: true, code: 'water_heater' },
    { label: 'Vệ sinh khép kín', isAmenity: true, code: 'private_bathroom' },
    { label: 'Chỗ để xe', isAmenity: true, code: 'parking' },
    { label: 'Máy giặt', isAmenity: true, code: 'washing_machine' },
    { label: 'Tủ lạnh', isAmenity: true, code: 'refrigerator' },
    { label: 'Cho nuôi thú cưng', isAmenity: true, code: 'pet_allowed' },
    { label: 'Giờ giấc tự do', isAmenity: true, code: 'free_hours' },
  ];

  if (compareRooms.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-stone-100 border border-stone-200 flex items-center justify-center mx-auto text-emerald-700">
          <Scale className="w-7 h-7" />
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-stone-900">Chưa có phòng nào trong danh sách so sánh</h2>
        <p className="text-stone-500 text-sm max-w-md mx-auto">
          Bấm biểu tượng chiếc cân trên mỗi thẻ phòng để thêm tối đa 3 phòng và đối chiếu chi tiết giá, điện nước, tiện nghi.
        </p>
        <Link
          to="/rooms"
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 text-white rounded-lg font-semibold text-sm hover:bg-emerald-800 transition"
        >
          Xem danh sách phòng trọ
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-stone-200">
        <div>
          <Link
            to="/rooms"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-500 hover:text-stone-900 transition mb-1"
          >
            <ArrowLeft className="w-4 h-4" /> Tiếp tục xem phòng
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold text-stone-900">
            So sánh phòng trọ ({compareRooms.length}/3)
          </h1>
        </div>

        <button
          onClick={clearCompare}
          className="text-xs text-rose-600 hover:text-rose-700 font-semibold flex items-center gap-1.5 px-3 py-2 bg-rose-50 hover:bg-rose-100 rounded-lg transition cursor-pointer"
        >
          <Trash2 className="w-4 h-4" /> Xóa tất cả
        </button>
      </div>

      {/* Comparison Table */}
      <div className="overflow-x-auto bg-white rounded-2xl border border-stone-200">
        <table className="w-full text-left border-collapse min-w-[650px]">
          <thead>
            <tr className="border-b border-stone-200 bg-stone-50/80">
              <th className="p-4 w-1/4 text-xs font-bold uppercase text-stone-500">Tiêu chí so sánh</th>
              {compareRooms.map((room) => (
                <th key={room.id} className="p-4 w-1/4 align-top">
                  <div className="space-y-3">
                    <div className="relative aspect-16/10 rounded-xl overflow-hidden bg-stone-100">
                      <img src={room.images[0]} alt={room.title} className="w-full h-full object-cover" />
                      <button
                        onClick={() => removeFromCompare(room.id)}
                        className="absolute top-2 right-2 p-1.5 bg-black/60 hover:bg-rose-600 text-white rounded-lg backdrop-blur-xs transition cursor-pointer"
                        title="Bỏ so sánh"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div>
                      <h4 className="font-bold text-sm text-stone-900 line-clamp-2">{room.title}</h4>
                      <p className="text-xs font-bold text-emerald-800 mt-1 tabular-nums">
                        {formatPriceVND(room.price)}/tháng
                      </p>
                    </div>
                    <Link
                      to={`/rooms/${room.id}`}
                      className="block text-center py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-semibold transition"
                    >
                      Xem chi tiết
                    </Link>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
            {comparisonAttributes.map((attr, idx) => (
              <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/50'}>
                <td className="p-4 font-bold text-slate-800">{attr.label}</td>
                {compareRooms.map((room) => {
                  if (attr.isAmenity && attr.code) {
                    const has = room.amenities.includes(attr.code);
                    return (
                      <td key={room.id} className="p-4">
                        {has ? (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-600">
                            <Check className="w-4 h-4 text-emerald-500" /> Có
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-400">
                            <X className="w-4 h-4 text-slate-300" /> Không
                          </span>
                        )}
                      </td>
                    );
                  }

                  const val = (room as any)[attr.key!];
                  return (
                    <td key={room.id} className="p-4 font-semibold text-slate-800">
                      {attr.format ? (attr.format as (v: any) => string)(val) : String(val ?? '')}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
