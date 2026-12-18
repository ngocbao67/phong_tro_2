import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Search, LogIn } from 'lucide-react';
import { api } from '../services/api';
import { Room } from '../types';
import { useAuth } from '../context/AuthContext';
import { RoomCard } from '../components/rooms/RoomCard';
import { RoomCardSkeleton } from '../components/rooms/RoomCardSkeleton';
import { AuthModal } from '../components/auth/AuthModal';

export const FavoritesPage: React.FC = () => {
  const { user } = useAuth();
  const [favorites, setFavorites] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const fetchFavorites = async () => {
    if (!user) {
      setFavorites([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await api.getFavorites();
      setFavorites(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchFavorites();
  }, [user]);

  const handleFavoriteChange = (roomId: string, isFav: boolean) => {
    if (!isFav) {
      setFavorites((prev) => prev.filter((r) => r.id !== roomId));
    }
  };

  if (!user) {
    return (
      <>
        <div className="max-w-md mx-auto px-4 py-20 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-500 border border-rose-100 flex items-center justify-center mx-auto">
            <Heart className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-stone-900">Đăng nhập để xem phòng đã lưu</h2>
          <p className="text-sm text-stone-500">
            Lưu các phòng trọ quan tâm để dễ dàng xem lại và so sánh bất cứ lúc nào.
          </p>
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg text-sm transition cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Đăng nhập ngay
          </button>
        </div>
        <AuthModal isOpen={authModalOpen} initialMode="login" onClose={() => setAuthModalOpen(false)} />
      </>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="pb-4 border-b border-stone-200">
        <h1 className="text-xl sm:text-2xl font-bold text-stone-900">
          Phòng trọ đã lưu ({favorites.length})
        </h1>
        <p className="text-xs sm:text-sm text-stone-500 mt-1">
          Danh sách phòng bạn đã đánh dấu quan tâm trên tài khoản này.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <RoomCardSkeleton key={n} />
          ))}
        </div>
      ) : favorites.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-stone-200 space-y-4 max-w-lg mx-auto">
          <Heart className="w-11 h-11 text-stone-300 mx-auto" />
          <h3 className="text-base font-bold text-stone-800">
            Bạn chưa lưu phòng trọ nào
          </h3>
          <p className="text-xs sm:text-sm text-stone-500">
            Bấm biểu tượng trái tim trên mỗi phòng trọ để lưu lại danh sách xem sau.
          </p>
          <Link
            to="/rooms"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg text-sm transition"
          >
            <Search className="w-4 h-4" /> Khám phá phòng trọ
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {favorites.map((room) => (
            <RoomCard
              key={room.id}
              room={room}
              isInitialFavorite={true}
              onFavoriteChange={handleFavoriteChange}
            />
          ))}
        </div>
      )}
    </div>
  );
};
