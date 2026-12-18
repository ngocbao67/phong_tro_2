import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

export const Footer: React.FC = () => {
  return (
    <footer className="bg-white text-stone-600 pt-12 pb-8 border-t border-stone-200/90">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 pb-10 border-b border-stone-200/80">
          {/* Brand info */}
          <div className="lg:col-span-2 space-y-3">
            <Link to="/" className="inline-flex items-center">
              <BrandLogo variant="full" theme="light" size="md" />
            </Link>
            <p className="text-xs sm:text-sm text-stone-500 leading-relaxed max-w-sm">
              Kênh tìm phòng trọ, nhà nguyên căn và chung cư mini dành cho sinh viên, người đi làm tại <span className="font-semibold text-stone-700">Tỉnh Thái Nguyên</span>.
            </p>
            <div className="flex items-center gap-1.5 pt-1 text-xs text-stone-500">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>Thông tin minh bạch, liên hệ trực tiếp chính chủ</span>
            </div>
          </div>

          {/* Universities in Thai Nguyen */}
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Gần trường ĐH
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to="/rooms?near_location=ICTU" className="hover:text-emerald-700 transition">
                  ĐH CNTT & Truyền thông (ICTU)
                </Link>
              </li>
              <li>
                <Link to="/rooms?near_location=TUMP" className="hover:text-emerald-700 transition">
                  ĐH Y - Dược Thái Nguyên
                </Link>
              </li>
              <li>
                <Link to="/rooms?near_location=TNUE" className="hover:text-emerald-700 transition">
                  ĐH Sư phạm Thái Nguyên
                </Link>
              </li>
              <li>
                <Link to="/rooms?near_location=TUEBA" className="hover:text-emerald-700 transition">
                  ĐH Kinh tế & QTKD
                </Link>
              </li>
              <li>
                <Link to="/rooms?near_location=TUAF" className="hover:text-emerald-700 transition">
                  ĐH Nông Lâm Thái Nguyên
                </Link>
              </li>
            </ul>
          </div>

          {/* Industrial Zones */}
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Khu công nghiệp
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to="/rooms?near_location=SAMSUNG" className="hover:text-emerald-700 transition">
                  Samsung Yên Bình (Phổ Yên)
                </Link>
              </li>
              <li>
                <Link to="/rooms?near_location=KCN_SONGCONG" className="hover:text-emerald-700 transition">
                  KCN Sông Công 1 & 2
                </Link>
              </li>
              <li>
                <Link to="/rooms?near_location=KCN_DIEMTHUY" className="hover:text-emerald-700 transition">
                  KCN Điềm Thụy (Phú Bình)
                </Link>
              </li>
              <li>
                <Link to="/rooms?near_location=BVTW_TN" className="hover:text-emerald-700 transition">
                  BV Trung ương Thái Nguyên
                </Link>
              </li>
              <li>
                <Link to="/rooms?near_location=BVA_TN" className="hover:text-emerald-700 transition">
                  Bệnh viện A Thái Nguyên
                </Link>
              </li>
            </ul>
          </div>

          {/* Quick links */}
          <div>
            <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
              Khám phá
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <Link to="/rooms" className="hover:text-emerald-700 transition">
                  Tất cả phòng trọ
                </Link>
              </li>
              <li>
                <Link to="/ai-search" className="hover:text-emerald-700 transition font-medium text-emerald-700">
                  Gợi ý phòng theo nhu cầu
                </Link>
              </li>
              <li>
                <Link to="/compare" className="hover:text-emerald-700 transition">
                  So sánh phòng trọ
                </Link>
              </li>
              <li>
                <Link to="/favorites" className="hover:text-emerald-700 transition">
                  Phòng đã lưu
                </Link>
              </li>
              <li>
                <Link to="/owner" className="hover:text-emerald-700 transition">
                  Đăng tin cho thuê
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between text-xs text-slate-400 gap-2">
          <p>© {new Date().getFullYear()} PhongTroThaiNguyen.vn · Tìm phòng trọ tại Tỉnh Thái Nguyên.</p>
          <p>Hỗ trợ sinh viên & người lao động Thái Nguyên</p>
        </div>
      </div>
    </footer>
  );
};
