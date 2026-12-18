import crypto from 'crypto';
import type { AiChatResponse } from '../shared/ai.js';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { normalizeEmail, validPassword } from './auth/validation.js';

dotenv.config();

export type UserRole = 'USER' | 'OWNER' | 'ADMIN';
export type UserStatus = 'active' | 'locked';
export type RoomStatus = 'available' | 'rented' | 'pending' | 'rejected' | 'hidden';

export interface User {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  password_hash: string;
  avatar: string;
  role: UserRole;
  status: UserStatus;
  created_at: string;
  updated_at: string;
}

export interface LocationItem {
  id: string;
  name: string;
  short_name: string;
  type: 'university' | 'college' | 'hospital' | 'industrial_zone' | 'landmark' | 'other';
  address: string;
  latitude: number;
  longitude: number;
}

export interface Amenity {
  id: string;
  name: string;
  code: string;
  icon: string;
}

export interface RoomImage {
  id: string;
  room_id: string;
  storage_path?: string;
  image_url: string;
  url?: string;
  is_cover: boolean;
  sort_order: number;
  created_at: string;
}

export interface Room {
  id: string;
  owner_id: string;
  owner_name?: string;
  owner_phone?: string;
  owner_zalo?: string;
  title: string;
  description: string;
  price: number;
  area: number;
  floor?: number;
  roommate_needed?: boolean;
  room_type: 'ktx' | 'tro_khep_kin' | 'chung_cu_mini' | 'nha_nguyen_can' | 'homestay';
  province: string;
  district: string;
  ward: string;
  street: string;
  address: string;
  latitude: number;
  longitude: number;
  max_people: number;
  gender_requirement: 'all' | 'male_only' | 'female_only';
  deposit: number;
  electricity_price: number;
  water_price: number;
  internet_price: number;
  service_fee: number;
  status: RoomStatus;
  view_count: number;
  contact_count: number;
  amenities: string[];
  images: string[];
  image_items?: RoomImage[];
  created_at: string;
  updated_at: string;
  location_verified?: boolean;
  location_updated_at?: string;
  distances?: Array<{ location: LocationItem; distance_km: number }>;
}

export interface Favorite {
  id: string;
  user_id: string;
  room_id: string;
  created_at: string;
}

export interface Review {
  id: string;
  user_id: string;
  user_name: string;
  user_avatar?: string;
  room_id: string;
  rating: number;
  comment: string;
  created_at: string;
}

export interface Report {
  id: string;
  user_id: string;
  user_name: string;
  room_id: string;
  room_title: string;
  reason: string;
  details: string;
  status: 'pending' | 'resolved' | 'dismissed';
  created_at: string;
}

export interface ChatSession {
  id: string;
  user_id?: string;
  context: {
    near_location?: string;
    max_distance_km?: number;
    min_price?: number;
    max_price?: number;
    min_area?: number;
    max_area?: number;
    room_type?: string;
    amenities?: string[];
    province?: string;
    structured_query?: any;
    last_rooms?: any[];
    [key: string]: any;
  };
  messages: Array<{
    id: string;
    sender: 'user' | 'bot';
    text: string;
    structured_query?: any;
    matched_rooms?: any[];
    created_at: string;
  }>;
  created_at: string;
  updated_at: string;
}

export interface ContactInquiry {
  id: string;
  room_id: string;
  user_id?: string;
  name: string;
  phone: string;
  note: string;
  created_at: string;
}

export const db = {
  users: [] as User[],
  locations: [] as LocationItem[],
  amenities: [] as Amenity[],
  rooms: [] as Room[],
  favorites: [] as Favorite[],
  reviews: [] as Review[],
  reports: [] as Report[],
  chatSessions: [] as ChatSession[],
  contacts: [] as ContactInquiry[],
};

export function getSqliteDbPath(): string {
  const custom = process.env.SQLITE_DB_PATH?.trim();
  if (custom) {
    return path.isAbsolute(custom) ? custom : path.resolve(process.cwd(), custom);
  }
  return path.resolve(process.cwd(), 'data', 'phongtro.sqlite');
}

export function getDatabaseConnectionString(): { connString: string; source: string } {
  const dbPath = getSqliteDbPath();
  return {
    connString: `sqlite://${dbPath}`,
    source: process.env.SQLITE_DB_PATH ? 'SQLITE_DB_PATH' : 'default (data/phongtro.sqlite)',
  };
}

export interface SanitizedDbInfo {
  host: string;
  port: number;
  user: string;
  database: string;
  isLocal: boolean;
  ssl: boolean;
  source: string;
}

export function parseSanitizedDbInfo(connStr: string, source: string): SanitizedDbInfo {
  const dbPath = connStr.replace(/^sqlite:\/\//, '') || getSqliteDbPath();
  return {
    host: 'sqlite-local',
    port: 0,
    user: 'local',
    database: path.basename(dbPath),
    isLocal: true,
    ssl: false,
    source,
  };
}

let sqliteInstance: DatabaseSync | null = null;
let isDatabaseInitialized = false;

export function getSqlite(): DatabaseSync {
  if (!sqliteInstance) {
    const dbPath = getSqliteDbPath();
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    sqliteInstance = new DatabaseSync(dbPath);
    sqliteInstance.exec('PRAGMA foreign_keys = ON;');
    sqliteInstance.exec('PRAGMA busy_timeout = 5000;');
    sqliteInstance.exec('PRAGMA journal_mode = WAL;');
  }
  return sqliteInstance;
}

function nowIso(): string {
  return new Date().toISOString();
}

function initSchema(sqlite: DatabaseSync): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      avatar TEXT DEFAULT '',
      role TEXT NOT NULL DEFAULT 'USER',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS locations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      type TEXT NOT NULL,
      address TEXT DEFAULT '',
      latitude REAL NOT NULL,
      longitude REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS amenities (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      icon TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT DEFAULT '',
      price REAL NOT NULL,
      area REAL NOT NULL,
      floor INTEGER,
      roommate_needed INTEGER DEFAULT 0,
      room_type TEXT NOT NULL DEFAULT 'tro_khep_kin',
      province TEXT NOT NULL DEFAULT 'Thái Nguyên',
      district TEXT DEFAULT 'TP. Thái Nguyên',
      ward TEXT DEFAULT '',
      street TEXT DEFAULT '',
      address TEXT NOT NULL,
      latitude REAL,
      longitude REAL,
      max_people INTEGER DEFAULT 2,
      gender_requirement TEXT DEFAULT 'all',
      deposit REAL DEFAULT 0,
      electricity_price REAL DEFAULT 3500,
      water_price REAL DEFAULT 25000,
      internet_price REAL DEFAULT 80000,
      service_fee REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'available',
      view_count INTEGER DEFAULT 0,
      contact_count INTEGER DEFAULT 0,
      location_verified INTEGER DEFAULT 0,
      location_updated_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS room_amenities (
      room_id TEXT NOT NULL,
      amenity_id TEXT NOT NULL,
      PRIMARY KEY (room_id, amenity_id),
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
      FOREIGN KEY (amenity_id) REFERENCES amenities(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS room_images (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      url TEXT DEFAULT '',
      image_url TEXT DEFAULT '',
      storage_path TEXT DEFAULT '',
      is_primary INTEGER DEFAULT 0,
      is_cover INTEGER DEFAULT 0,
      sort_order INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      room_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, room_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      room_id TEXT NOT NULL,
      rating INTEGER NOT NULL,
      comment TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      room_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      details TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      user_id TEXT,
      sender_name TEXT NOT NULL,
      sender_phone TEXT DEFAULT '',
      sender_email TEXT,
      message TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new',
      created_at TEXT NOT NULL,
      FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      context_json TEXT DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      sender TEXT NOT NULL,
      text TEXT NOT NULL,
      structured_query_json TEXT,
      matched_rooms_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chat_requests (
      session_id TEXT NOT NULL,
      client_request_id TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      user_message_id TEXT NOT NULL,
      bot_message_id TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (session_id, client_request_id),
      FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
    );
  `);
}

function seedInitialData(sqlite: DatabaseSync): void {
  const renderDemoMode = process.env.RENDER_DEMO === 'true';
  const userCountRow = sqlite.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (userCountRow && Number(userCountRow.count) > 0) {
    return;
  }

  console.log('🌱 [Database] Seeding initial Thai Nguyen data into SQLite...');
  const ts = nowIso();

  sqlite.exec('BEGIN TRANSACTION');
  try {
    // 1. Seed Users
    const insertUser = sqlite.prepare(
      `INSERT INTO users (id, full_name, email, phone, password_hash, avatar, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertUser.run(
      'u-admin-1',
      renderDemoMode ? 'Quản trị viên mẫu' : 'Quản trị viên Hệ thống Thái Nguyên',
      renderDemoMode ? 'admin@demo.invalid' : 'admin@example.com',
      renderDemoMode ? '' : '0988111222',
      bcrypt.hashSync(renderDemoMode ? crypto.randomBytes(32).toString('base64url') : 'Admin@123', 10),
      'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
      'ADMIN',
      'active',
      ts,
      ts
    );
    insertUser.run(
      'u-owner-1',
      renderDemoMode ? 'Chủ trọ mẫu' : 'Bác Nguyễn Văn Thành (Chủ trọ)',
      renderDemoMode ? 'owner@demo.invalid' : 'owner@example.com',
      renderDemoMode ? '' : '0912345678',
      bcrypt.hashSync(renderDemoMode ? crypto.randomBytes(32).toString('base64url') : 'Owner@123', 10),
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
      'OWNER',
      'active',
      ts,
      ts
    );
    insertUser.run(
      'u-user-1',
      renderDemoMode ? 'Người thuê mẫu' : 'Trần Thị Mai Phương (Sinh viên)',
      renderDemoMode ? 'tenant@demo.invalid' : 'user@example.com',
      renderDemoMode ? '' : '0977889900',
      bcrypt.hashSync(renderDemoMode ? crypto.randomBytes(32).toString('base64url') : 'User@123', 10),
      'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
      'USER',
      'active',
      ts,
      ts
    );

    // 2. Seed Amenities
    const amenitiesData: Array<[string, string, string, string]> = [
      ['am-1', 'Wifi cáp quang tốc độ cao', 'wifi', 'Wifi'],
      ['am-2', 'Điều hòa 2 chiều Inverter', 'air_conditioner', 'AirVent'],
      ['am-3', 'Bình nóng lạnh', 'water_heater', 'Flame'],
      ['am-4', 'Chỗ để xe máy an toàn', 'parking', 'Car'],
      ['am-5', 'Vệ sinh khép kín riêng biệt', 'private_bathroom', 'Bath'],
      ['am-6', 'Máy giặt dùng chung/riêng', 'washing_machine', 'Shirt'],
      ['am-7', 'Tủ lạnh 2 cánh', 'refrigerator', 'Refrigerator'],
      ['am-8', 'Khu bếp nấu ăn riêng', 'kitchen', 'Utensils'],
      ['am-9', 'Ban công thoáng mát đón nắng', 'balcony', 'Sun'],
      ['am-10', 'Thang máy tốc độ cao', 'elevator', 'ArrowUpDown'],
      ['am-11', 'Cho phép nuôi thú cưng (chó/mèo)', 'pet_allowed', 'Dog'],
      ['am-12', 'Giờ giấc tự do (Khóa vân tay 24/7)', 'free_hours', 'Key'],
    ];
    const amenityCodeToId = new Map<string, string>();
    const insertAmenity = sqlite.prepare('INSERT INTO amenities (id, name, code, icon) VALUES (?, ?, ?, ?)');
    for (const [id, name, code, icon] of amenitiesData) {
      insertAmenity.run(id, name, code, icon);
      amenityCodeToId.set(code, id);
    }

    // 3. Seed Locations in Thai Nguyen
    const locationsData: Array<[string, string, string, string, string, number, number]> = [
      ['loc-1', 'Đại học Công nghệ Thông tin & Truyền thông Thái Nguyên', 'ICTU', 'university', 'Đường Z115, Xã Quyết Thắng, TP. Thái Nguyên', 21.5855, 105.8066],
      ['loc-2', 'Đại học Kỹ thuật Công nghiệp Thái Nguyên', 'TNUT', 'university', 'Số 666 Đường 3/2, P. Tích Lương, TP. Thái Nguyên', 21.5542, 105.8458],
      ['loc-3', 'Đại học Y - Dược Thái Nguyên', 'TUMP', 'university', 'Số 284 Lương Ngọc Quyến, P. Quang Trung, TP. Thái Nguyên', 21.5960, 105.8320],
      ['loc-4', 'Đại học Sư phạm Thái Nguyên', 'TNUE', 'university', 'Số 20 Lương Ngọc Quyến, P. Quang Trung, TP. Thái Nguyên', 21.5975, 105.8272],
      ['loc-5', 'Đại học Kinh tế & Quản trị Kinh doanh Thái Nguyên', 'TUEBA', 'university', 'Phường Thịnh Đán, TP. Thái Nguyên', 21.5790, 105.8125],
      ['loc-6', 'Đại học Nông Lâm Thái Nguyên', 'TUAF', 'university', 'Phường Quyết Thắng, TP. Thái Nguyên', 21.5880, 105.8240],
      ['loc-7', 'Đại học Khoa học Thái Nguyên', 'TNUS', 'university', 'Phường Tân Thịnh, TP. Thái Nguyên', 21.5820, 105.8190],
      ['loc-8', 'KCN Yên Bình (Tổ hợp Samsung Thái Nguyên SEVT)', 'SAMSUNG', 'industrial_zone', 'P. Đồng Tiến, TP. Phổ Yên, Thái Nguyên', 21.4420, 105.8890],
      ['loc-9', 'Khu công nghiệp Sông Công I & II', 'KCN_SONGCONG', 'industrial_zone', 'TP. Sông Công, Tỉnh Thái Nguyên', 21.4880, 105.8450],
      ['loc-10', 'Khu công nghiệp Điềm Thụy', 'KCN_DIEMTHUY', 'industrial_zone', 'Huyện Phú Bình, Tỉnh Thái Nguyên', 21.4650, 105.9320],
      ['loc-11', 'Bệnh viện Trung ương Thái Nguyên', 'BVTW_TN', 'hospital', 'Số 479 Lương Ngọc Quyến, TP. Thái Nguyên', 21.5920, 105.8360],
      ['loc-12', 'Bệnh viện A Thái Nguyên', 'BVA_TN', 'hospital', 'Đường Quang Trung, P. Thịnh Đán, TP. Thái Nguyên', 21.5780, 105.8080],
      ['loc-13', 'Trung tâm Thành phố Thái Nguyên (Quảng trường Võ Nguyên Giáp)', 'TT_TPTN', 'landmark', 'P. Trưng Vương, TP. Thái Nguyên', 21.5950, 105.8440],
    ];
    const insertLocation = sqlite.prepare(
      'INSERT INTO locations (id, name, short_name, type, address, latitude, longitude) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const loc of locationsData) {
      insertLocation.run(...loc);
    }

    // 4. Seed 20 Demo Rooms
    const roomsSpecs: Array<[
      string, string, string, number, number, string, string, string, string, string,
      number, number, number, string, number, number, number, number, number, string,
      string[], string[]
    ]> = [
      [
        'room-1',
        'Phòng trọ cao cấp full đồ ngay sau cổng trường ICTU',
        'Phòng trọ mới xây 100%, cách cổng sau ICTU 400m, ngõ rộng ô tô vào tận cửa. Trang bị điều hòa Daikin mới, nóng lạnh Rossi, wifi tốc độ cao riêng từng phòng, khóa cửa vân tay bảo mật 24/7. Rất phù hợp cho sinh viên ICTU chuyên ngành CNTT học tập làm đồ án.',
        2200000, 25, 'tro_khep_kin', 'TP. Thái Nguyên', 'Xã Quyết Thắng', 'Đường Z115',
        'Số 42 Ngõ 12 Đường Z115, Xã Quyết Thắng, TP. Thái Nguyên',
        21.5872, 105.8085, 2, 'all', 2200000, 3500, 25000, 80000, 50000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'free_hours'],
        [
          'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=800',
          'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800',
        ],
      ],
      [
        'room-2',
        'Phòng trọ khép kín sạch sẽ gần Đại học CNTT (ICTU) 1.5km',
        'Phòng trọ giá sinh viên, an ninh tốt, gần chợ sinh viên Quyết Thắng, có gác xép để đồ rộng rãi, sân phơi quần áo có mái che.',
        1600000, 20, 'tro_khep_kin', 'TP. Thái Nguyên', 'Xã Quyết Thắng', 'Đường Z115',
        'Số 88 Đường Z115, Xã Quyết Thắng, TP. Thái Nguyên',
        21.5830, 105.8040, 2, 'all', 1000000, 3500, 25000, 70000, 30000, 'available',
        ['wifi', 'water_heater', 'parking', 'private_bathroom', 'free_hours'],
        [
          'https://images.unsplash.com/photo-1598928506311-c55ded91a20c?w=800',
          'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=800',
        ],
      ],
      [
        'room-3',
        'Chung cư mini view đẹp gần trường Đại học Sư phạm & Y Dược',
        'Căn hộ mini ban công thoáng mát, view ngắm trọn thành phố, thang máy thẻ từ, máy giặt riêng, tủ lạnh, bếp từ âm hiện đại.',
        3200000, 32, 'chung_cu_mini', 'TP. Thái Nguyên', 'Phường Quang Trung', 'Đường Lương Ngọc Quyến',
        'Số 15 Ngõ 198 Lương Ngọc Quyến, P. Quang Trung, TP. Thái Nguyên',
        21.5980, 105.8290, 3, 'all', 3200000, 3800, 28000, 100000, 100000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'washing_machine', 'refrigerator', 'kitchen', 'balcony', 'elevator', 'free_hours'],
        [
          'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800',
          'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=800',
        ],
      ],
      [
        'room-4',
        'Phòng trọ sinh viên giá rẻ gần ĐH Kỹ thuật Công nghiệp (TNUT)',
        'Phòng trọ bình dân chỉ 500m đến cổng trường Kỹ thuật Công nghiệp, điện nước giá nhà nước, chủ trọ hiền lành, an ninh tuyệt đối.',
        1300000, 18, 'tro_khep_kin', 'TP. Thái Nguyên', 'Phường Tích Lương', 'Đường 3/2',
        'Ngõ 45 Đường 3/2, P. Tích Lương, TP. Thái Nguyên',
        21.5520, 105.8430, 2, 'all', 1300000, 3200, 20000, 50000, 20000, 'available',
        ['wifi', 'parking', 'private_bathroom', 'free_hours'],
        ['https://images.unsplash.com/photo-1536376072261-38c75010e6c9?w=800'],
      ],
      [
        'room-5',
        'Ký túc xá cao cấp Homestay giường tầng gần ĐH Kinh Tế (TUEBA)',
        'Mô hình SleepBox KTX cao cấp điều hòa mở 24/24, có rèm che riêng tư, tủ đồ cá nhân khóa số, máy giặt máy sấy tự động.',
        900000, 45, 'ktx', 'TP. Thái Nguyên', 'Phường Thịnh Đán', 'Đường Quang Trung',
        'Số 20 Đường Thịnh Đán, P. Thịnh Đán, TP. Thái Nguyên',
        21.5775, 105.8110, 1, 'all', 900000, 0, 0, 0, 0, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'washing_machine', 'refrigerator', 'kitchen', 'elevator', 'free_hours'],
        [
          'https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=800',
          'https://images.unsplash.com/photo-1595526114035-0d45ed16cfbf?w=800',
        ],
      ],
      [
        'room-6',
        'Phòng trọ gia đình - công nhân gần KCN Yên Bình Samsung Thái Nguyên',
        'Cụm phòng trọ liền kề mới khang trang gần cổng KCN Samsung Yên Bình, sạch sẽ, xe đưa đón công nhân đón tận cửa.',
        1800000, 28, 'tro_khep_kin', 'TP. Phổ Yên', 'Phường Đồng Tiến', 'Đường Lý Nam Đế',
        'Khu dân cư Samsung Phổ Yên, P. Đồng Tiến, TP. Phổ Yên, Thái Nguyên',
        21.4440, 105.8870, 3, 'all', 1800000, 3000, 22000, 60000, 30000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'kitchen', 'free_hours'],
        ['https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=800'],
      ],
      [
        'room-7',
        'Căn hộ mini 1 phòng ngủ cao cấp gần Bệnh viện A Thái Nguyên',
        'Căn hộ thiết kế hiện đại theo phong cách Scandinavian, sàn gỗ, tủ bếp trên dưới hút mùi, sofa bàn trà nhỏ, smart TV.',
        2800000, 35, 'chung_cu_mini', 'TP. Thái Nguyên', 'Phường Thịnh Đán', 'Đường Quang Trung',
        'Số 68 Đường Quang Trung, P. Thịnh Đán, TP. Thái Nguyên',
        21.5760, 105.8070, 2, 'all', 2800000, 3500, 25000, 80000, 80000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'washing_machine', 'refrigerator', 'kitchen', 'balcony', 'free_hours', 'pet_allowed'],
        ['https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=800'],
      ],
      [
        'room-8',
        'Phòng trọ giá sinh viên 1 triệu gần ĐH Nông Lâm Thái Nguyên',
        'Phòng trọ yên tĩnh, khuôn viên nhiều cây xanh bóng mát, gần thư viện trường Nông Lâm, chi phí sinh hoạt cực kỳ rẻ.',
        1000000, 16, 'tro_khep_kin', 'TP. Thái Nguyên', 'Xã Quyết Thắng', 'Đường Mỏ Bạch',
        'Tổ 5 Xã Quyết Thắng, TP. Thái Nguyên',
        21.5890, 105.8220, 2, 'all', 1000000, 3000, 15000, 40000, 20000, 'available',
        ['wifi', 'parking', 'private_bathroom'],
        ['https://images.unsplash.com/photo-1505691938895-1758d7feb511?w=800'],
      ],
      [
        'room-9',
        'Phòng trọ khép kín mới xây gần ĐH Y Khoa Thái Nguyên 500m',
        'Phòng trọ thoáng mát, trần thạch cao, cửa sổ rộng, có bình nóng lạnh và điều hòa mới, thích hợp cho sinh viên Y Dược học trực đêm.',
        2400000, 24, 'tro_khep_kin', 'TP. Thái Nguyên', 'Phường Quang Trung', 'Đường Lương Ngọc Quyến',
        'Số 35 Ngõ 300 Lương Ngọc Quyến, P. Quang Trung, TP. Thái Nguyên',
        21.5945, 105.8305, 2, 'all', 2400000, 3500, 25000, 80000, 40000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'balcony', 'free_hours'],
        ['https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=800'],
      ],
      [
        'room-10',
        'Phòng khép kín giá rẻ cho sinh viên ICTU - TUEBA',
        'Phòng cách ICTU 1.2km, giá tốt, có gác xép, giờ giấc tự do, chủ trọ không ở chung, xe để trong nhà có camera giám sát.',
        1500000, 22, 'tro_khep_kin', 'TP. Thái Nguyên', 'Xã Quyết Thắng', 'Khu Đồi Chè',
        'Khu Đồi Chè, Xã Quyết Thắng, TP. Thái Nguyên',
        21.5810, 105.8115, 2, 'all', 1000000, 3500, 25000, 60000, 20000, 'available',
        ['wifi', 'water_heater', 'parking', 'private_bathroom', 'free_hours'],
        ['https://images.unsplash.com/photo-1598928506311-c55ded91a20c?w=800'],
      ],
      [
        'room-11',
        'Nhà nguyên căn 2 tầng cho nhóm sinh viên thuê chung gần TNUT',
        'Nhà 2 tầng 3 phòng ngủ riêng biệt, phòng khách, phòng bếp rộng, sân để xe 10 chiếc, cổng khóa riêng biệt, thích hợp nhóm 4-6 bạn.',
        4500000, 85, 'nha_nguyen_can', 'TP. Thái Nguyên', 'Phường Tích Lương', 'Đường 3/2',
        'Số 12 Ngõ 500 Đường 3/2, P. Tích Lương, TP. Thái Nguyên',
        21.5560, 105.8470, 6, 'all', 4500000, 3000, 20000, 100000, 0, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'washing_machine', 'refrigerator', 'kitchen', 'balcony', 'free_hours', 'pet_allowed'],
        ['https://images.unsplash.com/photo-1512917774080-9991f1c4c750?w=800'],
      ],
      [
        'room-12',
        'Phòng trọ cao cấp có gác lửng đúc bê tông gần ĐH Khoa Học',
        'Phòng thiết kế hiện đại kiểu Studio gác lửng cao không đụng đầu, cầu thang tay vịn gỗ, kệ bếp đá hoa cương, tủ quần áo âm tường.',
        2300000, 26, 'tro_khep_kin', 'TP. Thái Nguyên', 'Phường Tân Thịnh', 'Đường Z115',
        'Số 99 Đường Tân Thịnh, P. Tân Thịnh, TP. Thái Nguyên',
        21.5835, 105.8165, 2, 'all', 2000000, 3500, 25000, 70000, 50000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'kitchen', 'free_hours'],
        ['https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800'],
      ],
      [
        'room-13',
        'Phòng trọ giá rẻ gần KCN Sông Công 1 & 2',
        'Phòng trọ công nhân gần KCN Sông Công, đường bê tông rộng rãi, an ninh tốt, gần chợ và trường mầm non.',
        1400000, 22, 'tro_khep_kin', 'TP. Sông Công', 'Phường Bách Quang', 'Đường Cách Mạng Tháng 8',
        'Tổ dân phố Làng Sắn, P. Bách Quang, TP. Sông Công, Thái Nguyên',
        21.4850, 105.8420, 2, 'all', 1000000, 3200, 20000, 50000, 20000, 'available',
        ['wifi', 'water_heater', 'parking', 'private_bathroom'],
        ['https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=800'],
      ],
      [
        'room-14',
        'Studio cao cấp trung tâm TP Thái Nguyên gần Vincom & Quảng Trường',
        'Căn hộ Studio tầng 5 thang máy, view quảng trường Võ Nguyên Giáp, full nội thất cao cấp chuẩn khách sạn 3 sao.',
        3500000, 38, 'chung_cu_mini', 'TP. Thái Nguyên', 'Phường Trưng Vương', 'Đường Hoàng Văn Thụ',
        'Số 28 Đường Hoàng Văn Thụ, P. Trưng Vương, TP. Thái Nguyên',
        21.5930, 105.8410, 2, 'all', 3500000, 4000, 30000, 100000, 120000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'washing_machine', 'refrigerator', 'kitchen', 'balcony', 'elevator', 'free_hours'],
        ['https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?w=800'],
      ],
      [
        'room-15',
        'Phòng trọ khép kín sạch sẽ gần Bệnh viện Đa khoa Trung ương Thái Nguyên',
        'Phòng tiện nghi sạch sẽ, gần viện trung ương và các trường đại học, khu vực dân trí cao, an ninh nghiêm ngặt.',
        2000000, 24, 'tro_khep_kin', 'TP. Thái Nguyên', 'Phường Phan Đình Phùng', 'Đường Lương Ngọc Quyến',
        'Ngõ 112 Lương Ngọc Quyến, P. Phan Đình Phùng, TP. Thái Nguyên',
        21.5910, 105.8380, 2, 'all', 2000000, 3500, 25000, 70000, 40000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'free_hours'],
        ['https://images.unsplash.com/photo-1598928506311-c55ded91a20c?w=800'],
      ],
      [
        'room-16',
        'Phòng trọ cho phép nuôi mèo cún gần trường Đại học Sư phạm',
        'Chủ trọ trẻ trung thân thiện, cho phép nuôi thú cưng nhỏ, có sân thượng rộng trồng cây cảnh ngắm hoàng hôn.',
        2100000, 25, 'tro_khep_kin', 'TP. Thái Nguyên', 'Phường Quang Trung', 'Đường Quang Trung',
        'Số 45 Ngõ 12 Đường Quang Trung, P. Quang Trung, TP. Thái Nguyên',
        21.5985, 105.8250, 2, 'all', 2100000, 3500, 25000, 80000, 50000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'balcony', 'pet_allowed', 'free_hours'],
        ['https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800'],
      ],
      [
        'room-17',
        'Phòng trọ khép kín an ninh tốt gần KCN Điềm Thụy Phú Bình',
        'Phòng trọ xây kiên cố, nền lát gạch men sạch bong, cửa nhôm kính cách âm, giá điện nước bình dân phục vụ công nhân viên.',
        1500000, 25, 'tro_khep_kin', 'Huyện Phú Bình', 'Xã Điềm Thụy', 'Đường Tỉnh lộ 266',
        'Cổng chào KCN Điềm Thụy, Xã Điềm Thụy, Huyện Phú Bình, Thái Nguyên',
        21.4670, 105.9300, 2, 'all', 1000000, 3000, 20000, 60000, 20000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'free_hours'],
        ['https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?w=800'],
      ],
      [
        'room-18',
        'Phòng trọ giá rẻ 1.2 triệu gần trường CĐ Y tế Thái Nguyên',
        'Phòng phù hợp 1-2 bạn sinh viên, gần bến xe Thái Nguyên và siêu thị Go!, đi lại thuận tiện nhiều tuyến xe bus.',
        1200000, 18, 'tro_khep_kin', 'TP. Thái Nguyên', 'Phường Đồng Quang', 'Đường Ga Thái Nguyên',
        'Số 8 Ngõ 19 Ga Thái Nguyên, P. Đồng Quang, TP. Thái Nguyên',
        21.5870, 105.8350, 2, 'all', 1000000, 3200, 20000, 50000, 20000, 'available',
        ['wifi', 'water_heater', 'parking', 'private_bathroom'],
        ['https://images.unsplash.com/photo-1536376072261-38c75010e6c9?w=800'],
      ],
      [
        'room-19',
        'Chung cư mini 2 phòng ngủ cho gia đình trẻ tại P. Phan Đình Phùng',
        'Căn hộ thiết kế gồm 2 phòng ngủ, 1 phòng khách, bếp ăn rộng, ban công phơi đồ view sông Cầu, khóa vân tay và camera 24/7.',
        4000000, 48, 'chung_cu_mini', 'TP. Thái Nguyên', 'Phường Phan Đình Phùng', 'Đường Cách Mạng Tháng 8',
        'Số 55 Đường Cách Mạng Tháng 8, P. Phan Đình Phùng, TP. Thái Nguyên',
        21.5900, 105.8420, 4, 'all', 4000000, 3800, 26000, 100000, 80000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'washing_machine', 'refrigerator', 'kitchen', 'balcony', 'elevator', 'free_hours'],
        ['https://images.unsplash.com/photo-1493809842364-78817add7ffb?w=800'],
      ],
      [
        'room-20',
        'Phòng trọ khép kín mới 100% đường Z115 sát cổng KTX trường ICTU',
        'Vị trí đắc địa cách cổng ký túc xá Đại học CNTT & Truyền thông đúng 200 mét. Đầy đủ điều hòa Inverter, nóng lạnh, wifi cáp quang riêng từng phòng, khóa vân tay, camera an ninh, không chung chủ.',
        2300000, 26, 'tro_khep_kin', 'TP. Thái Nguyên', 'Xã Quyết Thắng', 'Đường Z115',
        'Số 16 Ngõ 8 Đường Z115, Xã Quyết Thắng, TP. Thái Nguyên',
        21.5862, 105.8078, 2, 'all', 2300000, 3500, 25000, 80000, 50000, 'available',
        ['wifi', 'air_conditioner', 'water_heater', 'parking', 'private_bathroom', 'washing_machine', 'balcony', 'free_hours'],
        [
          'https://images.unsplash.com/photo-1522771739844-6a9f6d5f14af?w=800',
          'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800',
        ],
      ],
    ];

    const insertRoom = sqlite.prepare(
      `INSERT INTO rooms (
        id, owner_id, title, description, price, area, room_type, province, district, ward, street, address,
        latitude, longitude, max_people, gender_requirement, deposit, electricity_price, water_price,
        internet_price, service_fee, status, view_count, contact_count, location_verified, location_updated_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertRoomAmenity = sqlite.prepare(
      'INSERT OR IGNORE INTO room_amenities (room_id, amenity_id) VALUES (?, ?)'
    );
    const insertRoomImage = sqlite.prepare(
      `INSERT INTO room_images (id, room_id, url, image_url, storage_path, is_primary, is_cover, sort_order, created_at)
       VALUES (?, ?, ?, ?, '', ?, ?, ?, ?)`
    );

    for (const spec of roomsSpecs) {
      const [
        rId, rTitle, rDesc, rPrice, rArea, rType, rDist, rWard, rStreet, rAddr,
        rLat, rLng, rMax, rGender, rDeposit, rElec, rWater, rNet, rServ, rStatus,
        rAmenities, rImages,
      ] = spec;

      insertRoom.run(
        rId, 'u-owner-1', rTitle, rDesc, rPrice, rArea, rType, 'Thái Nguyên', rDist, rWard, rStreet, rAddr,
        rLat, rLng, rMax, rGender, rDeposit, rElec, rWater, rNet, rServ, rStatus, 120, 15, 1, ts, ts, ts
      );

      for (const code of rAmenities) {
        const amId = amenityCodeToId.get(code);
        if (amId) {
          insertRoomAmenity.run(rId, amId);
        }
      }

      rImages.forEach((imgUrl, idx) => {
        const isCover = idx === 0 ? 1 : 0;
        insertRoomImage.run(`img-${rId}-${idx}`, rId, imgUrl, imgUrl, isCover, isCover, idx, ts);
      });
    }

    // 5. Seed Sample Reviews, Favorites, Contacts, Chat
    sqlite.prepare(
      'INSERT INTO reviews (id, user_id, room_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('rev-1', 'u-user-1', 'room-1', 5, 'Phòng rất sạch đẹp, điều hòa mát rượi, bác chủ trọ dễ tính hỗ trợ sinh viên nhiệt tình!', ts);
    sqlite.prepare(
      'INSERT INTO reviews (id, user_id, room_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run('rev-2', 'u-user-1', 'room-20', 5, 'Gần trường ICTU đi bộ vài bước chân là đến giảng đường, wifi cáp quang làm đồ án rất mượt.', ts);

    sqlite.prepare(
      'INSERT INTO favorites (id, user_id, room_id, created_at) VALUES (?, ?, ?, ?)'
    ).run('fav-1', 'u-user-1', 'room-1', ts);

    sqlite.prepare(
      `INSERT INTO contacts (id, room_id, user_id, sender_name, sender_phone, sender_email, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)`
    ).run(
      'ct-1',
      'room-1',
      'u-user-1',
      renderDemoMode ? 'Người thuê mẫu' : 'Trần Thị Mai Phương',
      renderDemoMode ? '' : '0977889900',
      renderDemoMode ? null : 'user@example.com',
      renderDemoMode ? 'Người thuê mẫu muốn hẹn xem phòng.' : 'Em là sinh viên K21 ICTU, em muốn hẹn xem phòng vào chiều mai lúc 15h được không ạ?',
      ts
    );

    sqlite.prepare(
      'INSERT INTO chat_sessions (id, user_id, context_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run('cs-demo-1', 'u-user-1', '{"province": "Thái Nguyên", "near_location": "ICTU", "max_price": 2500000}', ts, ts);

    sqlite.prepare(
      'INSERT INTO chat_messages (id, session_id, sender, text, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run('cm-1', 'cs-demo-1', 'user', 'Tôi là sinh viên ICTU, muốn tìm phòng dưới 2,5 triệu gần trường', ts);

    sqlite.prepare(
      'INSERT INTO chat_messages (id, session_id, sender, text, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run('cm-2', 'cs-demo-1', 'bot', 'Chào bạn! Mình đã tìm thấy các phòng trọ phù hợp nhất gần trường ICTU tại xã Quyết Thắng.', ts);

    sqlite.exec('COMMIT');
    console.log('✅ [Database] SQLite seeded successfully (3 users, 12 amenities, 13 locations, 20 rooms).');
  } catch (err) {
    sqlite.exec('ROLLBACK');
    console.error('❌ [Database] SQLite seed failed:', err);
    throw err;
  }
}

function configureRenderDemoAccounts(sqlite: DatabaseSync): void {
  if (process.env.RENDER_DEMO !== 'true') return;

  const accounts = [
    { id: 'u-admin-1', role: 'ADMIN', name: 'Quản trị viên demo', prefix: 'DEMO_ADMIN' },
    { id: 'u-owner-1', role: 'OWNER', name: 'Chủ trọ demo', prefix: 'DEMO_OWNER' },
  ] as const;
  const configured = accounts.flatMap((account) => {
    const rawEmail = process.env[`${account.prefix}_EMAIL`]?.trim() || '';
    const password = process.env[`${account.prefix}_PASSWORD`] || '';
    if (!rawEmail && !password) return [];
    const email = normalizeEmail(rawEmail);
    if (!email || !password || password.length < 12 || !validPassword(password)) {
      console.warn(`[Database] Skipping ${account.prefix} demo account: email/password pair is incomplete or does not meet validation requirements.`);
      return [];
    }
    return [{ ...account, email, password }];
  });
  if (!configured.length) return;

  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const now = nowIso();
    for (const account of configured) {
      const existing = sqlite.prepare('SELECT id FROM users WHERE LOWER(TRIM(email)) = ?').get(account.email) as { id: string } | undefined;
      if (existing && existing.id !== account.id) {
        console.warn(`[Database] Skipping ${account.prefix} demo account: email is already assigned to another account.`);
        continue;
      }
      const passwordHash = bcrypt.hashSync(account.password, 10);
      const result = sqlite.prepare(
        `UPDATE users SET full_name = ?, email = ?, phone = '', password_hash = ?, role = ?, status = 'active', updated_at = ? WHERE id = ?`
      ).run(account.name, account.email, passwordHash, account.role, now, account.id);
      if (Number(result.changes) === 0) {
        sqlite.prepare(
          `INSERT INTO users (id, full_name, email, phone, password_hash, avatar, role, status, created_at, updated_at)
           VALUES (?, ?, ?, '', ?, '', ?, 'active', ?, ?)`
        ).run(account.id, account.name, account.email, passwordHash, account.role, now, now);
      }
    }
    sqlite.exec('COMMIT');
    console.log('✅ [Database] Render demo role accounts configured (email and password values hidden).');
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}

function migrateAuth(sqlite: DatabaseSync): void {
  if (sqlite.prepare("SELECT name FROM sqlite_master WHERE name = 'users_email_normalized'").get()) return;
  const conflicts = sqlite.prepare('SELECT LOWER(TRIM(email)) FROM users GROUP BY LOWER(TRIM(email)) HAVING COUNT(*) > 1').all();
  if (conflicts.length) throw new Error('Email normalization conflicts: resolve duplicate accounts before migration.');
  const backup = getSqliteDbPath() + '.before-auth-' + Date.now() + '.sqlite';
  sqlite.exec("VACUUM INTO '" + backup.replace(/'/g, "''") + "'");
  try { sqlite.exec(`BEGIN IMMEDIATE;
    UPDATE users SET email = LOWER(TRIM(email));
    CREATE UNIQUE INDEX users_email_normalized ON users(LOWER(TRIM(email)));
    CREATE TABLE auth_sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, revoked_at INTEGER);
    CREATE TABLE refresh_tokens (hash TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE, used_at INTEGER, replacement_hash TEXT);
    CREATE INDEX refresh_session ON refresh_tokens(session_id);
    COMMIT;`); } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
}

export async function ensureDatabaseConnection(): Promise<void> {
  if (isDatabaseInitialized) {
    return;
  }

  const sqlite = getSqlite();
  initSchema(sqlite);
  migrateAuth(sqlite);
  seedInitialData(sqlite);
  configureRenderDemoAccounts(sqlite);
  await refreshStaticData();
  isDatabaseInitialized = true;
  console.log(`✅ [Database] SQLite ready at ${getSqliteDbPath()}`);
}

export async function refreshStaticData(): Promise<void> {
  const sqlite = getSqlite();
  const locationsRows = sqlite.prepare('SELECT * FROM locations ORDER BY name ASC').all() as any[];
  const amenitiesRows = sqlite.prepare('SELECT * FROM amenities ORDER BY name ASC').all() as any[];

  db.locations = locationsRows.map((row) => ({
    id: row.id,
    name: row.name,
    short_name: row.short_name,
    type: row.type,
    address: row.address,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));

  db.amenities = amenitiesRows.map((row) => ({
    id: row.id,
    name: row.name,
    code: row.code,
    icon: row.icon || '',
  }));
}

export function isValidCoordinate(lat?: number | null, lng?: number | null): boolean {
  if (lat === undefined || lat === null || lng === undefined || lng === null) {
    return false;
  }
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (isNaN(nLat) || isNaN(nLng)) {
    return false;
  }
  if (nLat === 0 && nLng === 0) {
    return false;
  }
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) {
    return false;
  }
  if (nLat < 8 || nLat > 25 || nLng < 100 || nLng > 112) {
    return false;
  }
  return true;
}

export function calculateHaversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = Math.PI / 180;
  const phi1 = lat1 * toRad;
  const phi2 = lat2 * toRad;
  const deltaPhi = (lat2 - lat1) * toRad;
  const deltaLambda = (lon2 - lon1) * toRad;

  const sinHalfDeltaPhi = Math.sin(deltaPhi / 2);
  const sinHalfDeltaLambda = Math.sin(deltaLambda / 2);

  const a =
    sinHalfDeltaPhi * sinHalfDeltaPhi +
    Math.cos(phi1) * Math.cos(phi2) * sinHalfDeltaLambda * sinHalfDeltaLambda;

  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));

  return R * c;
}

export function calculateHaversineDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  return calculateHaversineKm(lat1, lon1, lat2, lon2);
}

export function calculateMatchScore(
  room: Room,
  query: {
    near_location?: string;
    max_distance_km?: number;
    min_price?: number;
    max_price?: number;
    min_area?: number;
    max_area?: number;
    room_type?: string;
    amenities?: string[];
  },
  locationObj?: LocationItem
): { score: number; distance?: number; breakdown: Record<string, number> } {
  let distanceScore = 30;
  let priceScore = 25;
  let amenitiesScore = 20;
  let areaScore = 10;
  let roomTypeScore = 10;
  let otherScore = 5;
  let dist: number | undefined = undefined;

  if (
    locationObj &&
    isValidCoordinate(locationObj.latitude, locationObj.longitude) &&
    isValidCoordinate(room.latitude, room.longitude)
  ) {
    dist = calculateHaversineKm(locationObj.latitude, locationObj.longitude, room.latitude, room.longitude);
    const maxDist = query.max_distance_km || 3;
    if (dist <= maxDist * 0.5) {
      distanceScore = 30;
    } else if (dist <= maxDist) {
      distanceScore = Math.max(15, 30 - ((dist - maxDist * 0.5) / (maxDist * 0.5)) * 15);
    } else if (dist <= maxDist * 1.5) {
      distanceScore = Math.max(5, 15 - ((dist - maxDist) / (maxDist * 0.5)) * 10);
    } else {
      distanceScore = 2;
    }
  } else {
    dist = undefined;
    distanceScore = locationObj ? 0 : 20;
  }

  if (query.max_price) {
    if (room.price <= query.max_price) {
      priceScore = 25;
    } else if (room.price <= query.max_price * 1.15) {
      priceScore = 15;
    } else {
      priceScore = 5;
    }
  }
  if (query.min_price && room.price < query.min_price) {
    priceScore = Math.max(10, priceScore - 10);
  }

  if (query.amenities && query.amenities.length > 0) {
    const matched = query.amenities.filter((a) => room.amenities.some((ra) => ra.toLowerCase() === a.toLowerCase()));
    const ratio = matched.length / query.amenities.length;
    amenitiesScore = Math.round(ratio * 20);
  }

  if (query.min_area) {
    if (room.area >= query.min_area) {
      areaScore = 10;
    } else {
      areaScore = Math.max(3, Math.round((room.area / query.min_area) * 10));
    }
  }

  if (query.room_type) {
    if (room.room_type === query.room_type) {
      roomTypeScore = 10;
    } else {
      roomTypeScore = 3;
    }
  }

  const totalScore = Math.min(
    100,
    Math.round(distanceScore + priceScore + amenitiesScore + areaScore + roomTypeScore + otherScore)
  );

  return {
    score: totalScore,
    distance: dist,
    breakdown: {
      distance: Math.round(distanceScore),
      price: Math.round(priceScore),
      amenities: Math.round(amenitiesScore),
      area: Math.round(areaScore),
      roomType: Math.round(roomTypeScore),
    },
  };
}

function toIsoDate(value: Date | string | null | undefined): string {
  return value ? new Date(value).toISOString() : new Date().toISOString();
}

function buildRoomFromRow(
  row: any,
  amenityCodes: string[] = [],
  imagesData: { urls: string[]; items: RoomImage[] } | string[] = { urls: [], items: [] }
): Room {
  const images = Array.isArray(imagesData) ? imagesData : imagesData.urls || [];
  const imageItems = Array.isArray(imagesData) ? undefined : imagesData.items || [];
  return {
    id: row.id,
    owner_id: row.owner_id,
    owner_name: row.owner_name,
    owner_phone: row.owner_phone,
    owner_zalo: row.owner_zalo,
    title: row.title,
    description: row.description || '',
    price: Number(row.price),
    area: Number(row.area),
    floor: row.floor ?? undefined,
    roommate_needed: Boolean(row.roommate_needed),
    room_type: row.room_type,
    province: row.province,
    district: row.district,
    ward: row.ward,
    street: row.street || '',
    address: row.address,
    latitude: row.latitude !== null && row.latitude !== undefined && row.latitude !== '' && !isNaN(Number(row.latitude)) ? Number(row.latitude) : (null as any),
    longitude: row.longitude !== null && row.longitude !== undefined && row.longitude !== '' && !isNaN(Number(row.longitude)) ? Number(row.longitude) : (null as any),
    max_people: Number(row.max_people || 2),
    gender_requirement: row.gender_requirement || 'all',
    deposit: Number(row.deposit || 0),
    electricity_price: Number(row.electricity_price ?? 3500),
    water_price: Number(row.water_price ?? 25000),
    internet_price: Number(row.internet_price ?? 80000),
    service_fee: Number(row.service_fee || 0),
    status: row.status,
    view_count: Number(row.view_count || 0),
    contact_count: Number(row.contact_count || 0),
    amenities: Array.isArray(amenityCodes) ? amenityCodes : [],
    images: Array.isArray(images) ? images : [],
    image_items: imageItems,
    created_at: toIsoDate(row.created_at),
    updated_at: toIsoDate(row.updated_at),
    location_verified: Boolean(row.location_verified),
    location_updated_at: row.location_updated_at ? toIsoDate(row.location_updated_at) : undefined,
  };
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const row = getSqlite().prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) LIMIT 1').get(email) as any;
  return row ? ({ ...row } as User) : null;
}

export async function getUserById(id: string): Promise<User | null> {
  const row = getSqlite().prepare('SELECT * FROM users WHERE id = ? LIMIT 1').get(id) as any;
  return row ? ({ ...row } as User) : null;
}

export async function getAllUsers(): Promise<User[]> {
  const rows = getSqlite().prepare('SELECT * FROM users ORDER BY created_at DESC').all() as any[];
  return rows.map((r) => ({ ...r } as User));
}

export async function createUser(input: Partial<User> & { password_hash: string; full_name: string; email: string; role?: UserRole; status?: UserStatus }): Promise<User> {
  const id = input.id || crypto.randomUUID();
  const ts = nowIso();
  getSqlite()
    .prepare(
      `INSERT INTO users (id, full_name, email, phone, password_hash, avatar, role, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      id,
      input.full_name,
      input.email,
      input.phone || '',
      input.password_hash,
      input.avatar || `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(input.full_name)}`,
      input.role || 'USER',
      input.status || 'active',
      ts,
      ts
    );
  return (await getUserById(id)) as User;
}

export async function updateUser(input: { id: string; full_name?: string; phone?: string; avatar?: string; new_password?: string; status?: UserStatus }): Promise<User | null> {
  const current = await getUserById(input.id);
  if (!current) return null;

  const nextName = input.full_name ?? current.full_name;
  const nextPhone = input.phone ?? current.phone;
  const nextAvatar = input.avatar ?? current.avatar;
  const nextStatus = input.status ?? current.status;
  const nextPasswordHash = input.new_password ? input.new_password : current.password_hash;

  getSqlite()
    .prepare(
      `UPDATE users
       SET full_name = ?, phone = ?, avatar = ?, password_hash = ?, status = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(nextName, nextPhone, nextAvatar, nextPasswordHash, nextStatus, nowIso(), input.id);

  if (input.new_password || input.status === 'locked') getSqlite().prepare('UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ?').run(Date.now(), input.id);
  return getUserById(input.id);
}

export async function updateUserStatus(userId: string, status: UserStatus): Promise<User | null> {
  getSqlite()
    .prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?')
    .run(status, nowIso(), userId);
  if (status === 'locked') getSqlite().prepare('UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ?').run(Date.now(), userId);
  return getUserById(userId);
}

export async function listLocations(): Promise<LocationItem[]> {
  const rows = getSqlite().prepare('SELECT * FROM locations ORDER BY name ASC').all() as any[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    short_name: row.short_name,
    type: row.type,
    address: row.address,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  }));
}

export async function findLocationByShortName(shortName: string): Promise<LocationItem | null> {
  const row = getSqlite()
    .prepare('SELECT * FROM locations WHERE LOWER(short_name) = LOWER(?) OR LOWER(id) = LOWER(?) LIMIT 1')
    .get(shortName, shortName) as any;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    short_name: row.short_name,
    type: row.type,
    address: row.address,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
  };
}

export async function listAmenities(): Promise<Amenity[]> {
  const rows = getSqlite().prepare('SELECT * FROM amenities ORDER BY name ASC').all() as any[];
  return rows.map((row) => ({ id: row.id, name: row.name, code: row.code, icon: row.icon || '' }));
}

async function getRoomAmenityCodes(roomIds: string[]): Promise<Map<string, string[]>> {
  if (!roomIds.length) return new Map();
  const placeholders = roomIds.map(() => '?').join(', ');
  const rows = getSqlite()
    .prepare(
      `SELECT ra.room_id, a.code
       FROM room_amenities ra
       JOIN amenities a ON a.id = ra.amenity_id
       WHERE ra.room_id IN (${placeholders})`
    )
    .all(...roomIds) as any[];
  const map = new Map<string, string[]>();
  for (const row of rows) {
    if (!map.has(row.room_id)) map.set(row.room_id, []);
    map.get(row.room_id)!.push(row.code);
  }
  return map;
}

async function getRoomImages(roomIds: string[]): Promise<Map<string, { urls: string[]; items: RoomImage[] }>> {
  if (!roomIds.length) return new Map();
  const placeholders = roomIds.map(() => '?').join(', ');
  const rows = getSqlite()
    .prepare(
      `SELECT * FROM room_images
       WHERE room_id IN (${placeholders})
       ORDER BY COALESCE(is_cover, is_primary, 0) DESC, COALESCE(sort_order, 0) ASC, created_at ASC`
    )
    .all(...roomIds) as any[];
  const map = new Map<string, { urls: string[]; items: RoomImage[] }>();
  for (const row of rows) {
    if (!map.has(row.room_id)) map.set(row.room_id, { urls: [], items: [] });
    const imgUrl = row.image_url || row.url;
    const isCover = Boolean(row.is_cover ?? row.is_primary ?? 0);
    const item: RoomImage = {
      id: row.id,
      room_id: row.room_id,
      storage_path: row.storage_path || '',
      image_url: imgUrl,
      url: imgUrl,
      is_cover: isCover,
      sort_order: Number(row.sort_order || 0),
      created_at: toIsoDate(row.created_at),
    };
    map.get(row.room_id)!.items.push(item);
    map.get(row.room_id)!.urls.push(imgUrl);
  }
  return map;
}

export interface RoomSearchFilters {
  max_price?: number;
  min_price?: number;
  strict_max?: boolean;
  strict_min?: boolean;
  room_type?: string;
}

export async function listRoomsForSearch(filters?: RoomSearchFilters): Promise<Room[]> {
  const conditions: string[] = ["r.province = 'Thái Nguyên'", "r.status = 'available'"];
  const params: any[] = [];

  if (filters?.max_price !== undefined && !isNaN(filters.max_price)) {
    params.push(Math.round(filters.max_price));
    const op = filters.strict_max ? '<' : '<=';
    conditions.push(`r.price ${op} ?`);
  }

  if (filters?.min_price !== undefined && !isNaN(filters.min_price)) {
    params.push(Math.round(filters.min_price));
    const op = filters.strict_min ? '>' : '>=';
    conditions.push(`r.price ${op} ?`);
  }

  if (filters?.room_type) {
    params.push(filters.room_type);
    conditions.push('r.room_type = ?');
  }

  const queryText = `
    SELECT r.*, u.full_name AS owner_name, u.phone AS owner_phone, u.avatar AS owner_avatar
    FROM rooms r
    LEFT JOIN users u ON u.id = r.owner_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY r.created_at DESC
  `;

  const rows = getSqlite().prepare(queryText).all(...params) as any[];
  const roomIds = rows.map((row) => row.id);

  const [amenityMap, imageMap] = await Promise.all([
    getRoomAmenityCodes(roomIds),
    getRoomImages(roomIds),
  ]);

  return rows.map((row) => buildRoomFromRow(row, amenityMap.get(row.id) || [], imageMap.get(row.id) || []));
}

export async function getRoomById(roomId: string): Promise<Room | null> {
  const row = getSqlite()
    .prepare(
      `SELECT r.*, u.full_name AS owner_name, u.phone AS owner_phone, u.avatar AS owner_avatar
       FROM rooms r
       LEFT JOIN users u ON u.id = r.owner_id
       WHERE r.id = ? LIMIT 1`
    )
    .get(roomId) as any;
  if (!row) return null;
  const roomIds = [row.id];
  const [amenityMap, imageMap] = await Promise.all([
    getRoomAmenityCodes(roomIds),
    getRoomImages(roomIds),
  ]);
  return buildRoomFromRow(row, amenityMap.get(row.id) || [], imageMap.get(row.id) || []);
}

export async function listRoomsByOwner(ownerId: string): Promise<Room[]> {
  const rows = getSqlite()
    .prepare(
      `SELECT r.*, u.full_name AS owner_name, u.phone AS owner_phone, u.avatar AS owner_avatar
       FROM rooms r
       LEFT JOIN users u ON u.id = r.owner_id
       WHERE r.owner_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(ownerId) as any[];
  const roomIds = rows.map((row) => row.id);
  const [amenityMap, imageMap] = await Promise.all([
    getRoomAmenityCodes(roomIds),
    getRoomImages(roomIds),
  ]);
  return rows.map((row) => buildRoomFromRow(row, amenityMap.get(row.id) || [], imageMap.get(row.id) || []));
}

export async function listAllRooms(): Promise<Room[]> {
  const rows = getSqlite()
    .prepare(
      `SELECT r.*, u.full_name AS owner_name, u.phone AS owner_phone, u.avatar AS owner_avatar
       FROM rooms r
       LEFT JOIN users u ON u.id = r.owner_id
       ORDER BY r.created_at DESC`
    )
    .all() as any[];
  const roomIds = rows.map((row) => row.id);
  const [amenityMap, imageMap] = await Promise.all([
    getRoomAmenityCodes(roomIds),
    getRoomImages(roomIds),
  ]);
  return rows.map((row) => buildRoomFromRow(row, amenityMap.get(row.id) || [], imageMap.get(row.id) || []));
}

export async function createRoom(input: Partial<Room> & { owner_id: string; title: string; price: number; area: number; address: string; province?: string; amenities?: string[]; images?: string[] }): Promise<Room> {
  const sqlite = getSqlite();
  const id = input.id || `room-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const ts = nowIso();
  const hasValidCoords = isValidCoordinate(input.latitude, input.longitude);

  sqlite
    .prepare(
      `INSERT INTO rooms (
        id, owner_id, title, description, price, area, room_type, province, district, ward, street, address,
        latitude, longitude, max_people, gender_requirement, deposit, electricity_price, water_price,
        internet_price, service_fee, status, view_count, contact_count, location_verified, location_updated_at,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)`
    )
    .run(
      id,
      input.owner_id,
      input.title,
      input.description || '',
      Number(input.price),
      Number(input.area),
      input.room_type || 'tro_khep_kin',
      input.province || 'Thái Nguyên',
      input.district || 'TP. Thái Nguyên',
      input.ward || 'Xã Quyết Thắng',
      input.street || '',
      input.address,
      hasValidCoords ? Number(input.latitude) : null,
      hasValidCoords ? Number(input.longitude) : null,
      Number(input.max_people ?? 2),
      input.gender_requirement || 'all',
      Number(input.deposit ?? 0),
      Number(input.electricity_price ?? 3500),
      Number(input.water_price ?? 25000),
      Number(input.internet_price ?? 80000),
      Number(input.service_fee ?? 0),
      input.status || 'available',
      hasValidCoords ? 1 : 0,
      hasValidCoords ? ts : null,
      ts,
      ts
    );

  const amenities = Array.isArray(input.amenities) ? input.amenities : [];
  if (amenities.length) {
    const lowerCodes = amenities.map((a) => a.toLowerCase());
    const placeholders = lowerCodes.map(() => '?').join(', ');
    const amenityRows = sqlite
      .prepare(`SELECT id, code FROM amenities WHERE LOWER(code) IN (${placeholders})`)
      .all(...lowerCodes) as any[];
    const insertRa = sqlite.prepare('INSERT OR IGNORE INTO room_amenities (room_id, amenity_id) VALUES (?, ?)');
    for (const row of amenityRows) {
      insertRa.run(id, row.id);
    }
  }

  const images = Array.isArray(input.images) && input.images.length > 0 ? input.images : [];
  if (images.length) {
    const insertImg = sqlite.prepare(
      `INSERT INTO room_images (id, room_id, url, image_url, storage_path, is_primary, is_cover, sort_order, created_at)
       VALUES (?, ?, ?, ?, '', ?, ?, ?, ?)`
    );
    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      const isCover = i === 0 ? 1 : 0;
      insertImg.run(`${id}-${crypto.randomUUID().slice(0, 8)}`, id, img, img, isCover, isCover, i, ts);
    }
  }

  return (await getRoomById(id)) as Room;
}

export async function updateRoom(roomId: string, updates: Partial<Room> & { amenities?: string[]; images?: string[] }): Promise<Room | null> {
  const current = await getRoomById(roomId);
  if (!current) return null;

  const sqlite = getSqlite();
  const next = { ...current, ...updates };
  const ts = nowIso();
  const hasValidCoords = isValidCoordinate(next.latitude, next.longitude);

  sqlite
    .prepare(
      `UPDATE rooms SET
        title = ?, description = ?, price = ?, area = ?, room_type = ?, province = ?, district = ?, ward = ?,
        street = ?, address = ?, latitude = ?, longitude = ?, max_people = ?, gender_requirement = ?,
        deposit = ?, electricity_price = ?, water_price = ?, internet_price = ?, service_fee = ?,
        status = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(
      next.title,
      next.description || '',
      Number(next.price),
      Number(next.area),
      next.room_type,
      next.province,
      next.district,
      next.ward,
      next.street || '',
      next.address,
      hasValidCoords ? Number(next.latitude) : null,
      hasValidCoords ? Number(next.longitude) : null,
      Number(next.max_people || 2),
      next.gender_requirement || 'all',
      Number(next.deposit || 0),
      Number(next.electricity_price ?? 3500),
      Number(next.water_price ?? 25000),
      Number(next.internet_price ?? 80000),
      Number(next.service_fee || 0),
      next.status || 'available',
      ts,
      roomId
    );

  if (updates.amenities) {
    sqlite.prepare('DELETE FROM room_amenities WHERE room_id = ?').run(roomId);
    if (updates.amenities.length) {
      const lowerCodes = updates.amenities.map((item) => item.toLowerCase());
      const placeholders = lowerCodes.map(() => '?').join(', ');
      const amenityRows = sqlite
        .prepare(`SELECT id, code FROM amenities WHERE LOWER(code) IN (${placeholders})`)
        .all(...lowerCodes) as any[];
      const insertRa = sqlite.prepare('INSERT OR IGNORE INTO room_amenities (room_id, amenity_id) VALUES (?, ?)');
      for (const row of amenityRows) {
        insertRa.run(roomId, row.id);
      }
    }
  }

  if (updates.images !== undefined) {
    const images = updates.images ?? [];
    sqlite.prepare('DELETE FROM room_images WHERE room_id = ?').run(roomId);
    const insertImg = sqlite.prepare(
      `INSERT INTO room_images (id, room_id, url, image_url, storage_path, is_primary, is_cover, sort_order, created_at)
       VALUES (?, ?, ?, ?, '', ?, ?, ?, ?)`
    );
    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      const isCover = i === 0 ? 1 : 0;
      insertImg.run(`${roomId}-${crypto.randomUUID().slice(0, 8)}`, roomId, img, img, isCover, isCover, i, ts);
    }
  }

  return (await getRoomById(roomId)) as Room;
}

export async function updateRoomLocation(
  roomId: string,
  latitude: number | null,
  longitude: number | null,
  verified = true
): Promise<Room | null> {
  const ts = nowIso();
  getSqlite()
    .prepare(
      `UPDATE rooms SET
        latitude = ?, longitude = ?, location_verified = ?, location_updated_at = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(latitude, longitude, verified ? 1 : 0, ts, ts, roomId);
  return getRoomById(roomId);
}

export async function getRoomImagesByRoom(roomId: string): Promise<RoomImage[]> {
  const rows = getSqlite()
    .prepare(
      `SELECT * FROM room_images
       WHERE room_id = ?
       ORDER BY COALESCE(is_cover, is_primary, 0) DESC, COALESCE(sort_order, 0) ASC, created_at ASC`
    )
    .all(roomId) as any[];
  return rows.map((row) => ({
    id: row.id,
    room_id: row.room_id,
    storage_path: row.storage_path || '',
    image_url: row.image_url || row.url,
    url: row.image_url || row.url,
    is_cover: Boolean(row.is_cover ?? row.is_primary ?? 0),
    sort_order: Number(row.sort_order || 0),
    created_at: toIsoDate(row.created_at),
  }));
}

export async function addRoomImage(input: {
  room_id: string;
  image_url: string;
  storage_path?: string;
  is_cover?: boolean;
  sort_order?: number;
}): Promise<RoomImage> {
  const sqlite = getSqlite();
  const id = `img-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const ts = nowIso();

  const existingRow = sqlite
    .prepare('SELECT COUNT(*) AS count FROM room_images WHERE room_id = ?')
    .get(input.room_id) as { count: number };
  const count = Number(existingRow?.count || 0);
  const isCover = input.is_cover !== undefined ? input.is_cover : count === 0;
  const sortOrder = input.sort_order !== undefined ? input.sort_order : count;

  if (isCover) {
    sqlite.prepare('UPDATE room_images SET is_cover = 0, is_primary = 0 WHERE room_id = ?').run(input.room_id);
  }

  sqlite
    .prepare(
      `INSERT INTO room_images (
         id, room_id, url, image_url, storage_path, is_primary, is_cover, sort_order, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(id, input.room_id, input.image_url, input.image_url, input.storage_path || '', isCover ? 1 : 0, isCover ? 1 : 0, sortOrder, ts);

  return {
    id,
    room_id: input.room_id,
    storage_path: input.storage_path || '',
    image_url: input.image_url,
    url: input.image_url,
    is_cover: isCover,
    sort_order: sortOrder,
    created_at: ts,
  };
}

export async function deleteRoomImage(
  imageId: string,
  roomId: string
): Promise<{ success: boolean; storage_path?: string }> {
  const sqlite = getSqlite();
  const image = sqlite
    .prepare('SELECT * FROM room_images WHERE id = ? AND room_id = ? LIMIT 1')
    .get(imageId, roomId) as any;
  if (!image) {
    return { success: false };
  }

  const storagePath = image.storage_path || '';
  const wasCover = Boolean(image.is_cover ?? image.is_primary ?? 0);

  sqlite.prepare('DELETE FROM room_images WHERE id = ? AND room_id = ?').run(imageId, roomId);

  if (wasCover) {
    const nextImg = sqlite
      .prepare(
        `SELECT id FROM room_images
         WHERE room_id = ?
         ORDER BY COALESCE(sort_order, 0) ASC, created_at ASC
         LIMIT 1`
      )
      .get(roomId) as any;
    if (nextImg) {
      sqlite.prepare('UPDATE room_images SET is_cover = 1, is_primary = 1 WHERE id = ?').run(nextImg.id);
    }
  }

  return { success: true, storage_path: storagePath };
}

export async function reorderRoomImages(roomId: string, imageIds: string[]): Promise<RoomImage[]> {
  const stmt = getSqlite().prepare('UPDATE room_images SET sort_order = ? WHERE id = ? AND room_id = ?');
  for (let i = 0; i < imageIds.length; i++) {
    stmt.run(i, imageIds[i], roomId);
  }
  return getRoomImagesByRoom(roomId);
}

export async function setRoomCoverImage(roomId: string, imageId: string): Promise<RoomImage[]> {
  const sqlite = getSqlite();
  sqlite.prepare('UPDATE room_images SET is_cover = 0, is_primary = 0 WHERE room_id = ?').run(roomId);
  sqlite.prepare('UPDATE room_images SET is_cover = 1, is_primary = 1, sort_order = 0 WHERE id = ? AND room_id = ?').run(imageId, roomId);
  return getRoomImagesByRoom(roomId);
}

export async function deleteRoom(roomId: string): Promise<boolean> {
  const res = getSqlite().prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
  return Number(res.changes || 0) > 0;
}

export async function createFavorite(userId: string, roomId: string): Promise<boolean> {
  const sqlite = getSqlite();
  const existing = sqlite
    .prepare('SELECT id FROM favorites WHERE user_id = ? AND room_id = ? LIMIT 1')
    .get(userId, roomId);
  if (existing) return true;
  sqlite
    .prepare('INSERT INTO favorites (id, user_id, room_id, created_at) VALUES (?, ?, ?, ?)')
    .run(`fav-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`, userId, roomId, nowIso());
  return true;
}

export async function removeFavorite(userId: string, roomId: string): Promise<boolean> {
  const res = getSqlite().prepare('DELETE FROM favorites WHERE user_id = ? AND room_id = ?').run(userId, roomId);
  return Number(res.changes || 0) > 0;
}

export async function listFavoritesForUser(userId: string): Promise<Room[]> {
  const rows = getSqlite()
    .prepare(
      `SELECT r.*, u.full_name AS owner_name, u.phone AS owner_phone, u.avatar AS owner_avatar
       FROM favorites f
       JOIN rooms r ON r.id = f.room_id
       LEFT JOIN users u ON u.id = r.owner_id
       WHERE f.user_id = ?
       ORDER BY f.created_at DESC`
    )
    .all(userId) as any[];
  const roomIds = rows.map((row) => row.id);
  const [amenityMap, imageMap] = await Promise.all([
    getRoomAmenityCodes(roomIds),
    getRoomImages(roomIds),
  ]);
  return rows.map((row) => buildRoomFromRow(row, amenityMap.get(row.id) || [], imageMap.get(row.id) || []));
}

export async function createReview(input: { user_id: string; room_id: string; rating: number; comment: string; user_name?: string; user_avatar?: string }): Promise<Review> {
  const id = `rev-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const ts = nowIso();
  getSqlite()
    .prepare('INSERT INTO reviews (id, user_id, room_id, rating, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, input.user_id, input.room_id, Number(input.rating), input.comment, ts);
  return {
    id,
    user_id: input.user_id,
    user_name: input.user_name || 'Khách thuê',
    user_avatar: input.user_avatar,
    room_id: input.room_id,
    rating: Number(input.rating),
    comment: input.comment,
    created_at: ts,
  };
}

export async function createReport(input: { user_id: string; room_id: string; reason: string; details?: string; user_name?: string; room_title?: string }): Promise<Report> {
  const room = await getRoomById(input.room_id);
  const id = `rep-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const ts = nowIso();
  getSqlite()
    .prepare("INSERT INTO reports (id, user_id, room_id, reason, details, status, created_at) VALUES (?, ?, ?, ?, ?, 'pending', ?)")
    .run(id, input.user_id, input.room_id, input.reason, input.details || '', ts);
  return {
    id,
    user_id: input.user_id,
    user_name: input.user_name || 'Người dùng',
    room_id: input.room_id,
    room_title: input.room_title || room?.title || 'Phòng trọ',
    reason: input.reason,
    details: input.details || '',
    status: 'pending',
    created_at: ts,
  };
}

export async function createContact(input: { room_id: string; user_id?: string; name: string; phone: string; note: string }): Promise<ContactInquiry> {
  const id = `ct-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const ts = nowIso();
  getSqlite()
    .prepare(
      `INSERT INTO contacts (id, room_id, user_id, sender_name, sender_phone, sender_email, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?)`
    )
    .run(id, input.room_id, input.user_id || null, input.name || 'Khách liên hệ', input.phone || '', null, input.note || '', ts);
  return {
    id,
    room_id: input.room_id,
    user_id: input.user_id || undefined,
    name: input.name || 'Khách liên hệ',
    phone: input.phone || '',
    note: input.note || '',
    created_at: ts,
  };
}

export async function incrementRoomView(roomId: string): Promise<void> {
  getSqlite()
    .prepare('UPDATE rooms SET view_count = COALESCE(view_count, 0) + 1, updated_at = ? WHERE id = ?')
    .run(nowIso(), roomId);
}

export async function incrementRoomContact(roomId: string): Promise<void> {
  getSqlite()
    .prepare('UPDATE rooms SET contact_count = COALESCE(contact_count, 0) + 1, updated_at = ? WHERE id = ?')
    .run(nowIso(), roomId);
}

export async function getOwnerDashboard(ownerId: string): Promise<{ stats: Record<string, number>; rooms: Room[] }> {
  const rows = getSqlite()
    .prepare('SELECT * FROM rooms WHERE owner_id = ? ORDER BY created_at DESC')
    .all(ownerId) as any[];
  const roomIds = rows.map((row) => row.id);
  const [amenityMap, imageMap] = await Promise.all([
    getRoomAmenityCodes(roomIds),
    getRoomImages(roomIds),
  ]);
  const rooms = rows.map((row) => buildRoomFromRow(row, amenityMap.get(row.id) || [], imageMap.get(row.id) || []));
  const stats = {
    total_rooms: rows.length,
    available_rooms: rows.filter((row) => row.status === 'available').length,
    rented_rooms: rows.filter((row) => row.status === 'rented').length,
    total_views: rows.reduce((sum, row) => sum + Number(row.view_count || 0), 0),
    total_contacts: rows.reduce((sum, row) => sum + Number(row.contact_count || 0), 0),
  };
  return { stats, rooms };
}

export async function getAdminDashboard(): Promise<{ stats: Record<string, number>; recent_reports: Report[]; recent_rooms: Room[] }> {
  const sqlite = getSqlite();
  const usersRows = sqlite.prepare('SELECT * FROM users').all() as any[];
  const allReports = await getAllReports();
  const rooms = await listAllRooms();
  const recentRooms = rooms.slice(0, 5);
  const recentReports = allReports.slice(0, 5);

  const stats = {
    total_users: usersRows.filter((row) => row.role === 'USER').length,
    total_owners: usersRows.filter((row) => row.role === 'OWNER').length,
    total_rooms: rooms.length,
    active_rooms: rooms.filter((row) => row.status === 'available').length,
    pending_rooms: rooms.filter((row) => row.status === 'pending').length,
    pending_reports: allReports.filter((row) => row.status === 'pending').length,
    total_accounts: usersRows.length,
    locked_users: usersRows.filter((row) => row.status === 'locked').length,
    total_reports: allReports.length,
  };

  return { stats, recent_reports: recentReports, recent_rooms: recentRooms };
}

export async function getAllReports(): Promise<Report[]> {
  const rows = getSqlite().prepare(`SELECT r.*, u.full_name AS user_name, rooms.title AS room_title FROM reports r LEFT JOIN users u ON u.id = r.user_id LEFT JOIN rooms ON rooms.id = r.room_id ORDER BY r.created_at DESC, r.id DESC`).all() as any[];
  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    user_name: row.user_name || 'Tài khoản không còn tồn tại',
    room_id: row.room_id,
    room_title: row.room_title || 'Phòng không còn tồn tại',
    reason: row.reason,
    details: row.details || '',
    status: row.status,
    created_at: toIsoDate(row.created_at),
  }));
}

export async function updateReportStatus(reportId: string, status: 'pending' | 'resolved' | 'dismissed'): Promise<Report | null> {
  const sqlite = getSqlite();
  sqlite.prepare('UPDATE reports SET status = ? WHERE id = ?').run(status, reportId);
  return (await getAllReports()).find(report => report.id === reportId) || null;
}

export async function getReviewByRoom(roomId: string): Promise<Review[]> {
  const rows = getSqlite()
    .prepare(
      `SELECT r.*, u.full_name AS user_name, u.avatar AS user_avatar
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       WHERE r.room_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(roomId) as any[];
  return rows.map((row) => ({
    id: row.id,
    user_id: row.user_id,
    user_name: row.user_name,
    user_avatar: row.user_avatar,
    room_id: row.room_id,
    rating: Number(row.rating),
    comment: row.comment,
    created_at: toIsoDate(row.created_at),
  }));
}

export async function getChatSession(sessionId: string): Promise<ChatSession | null> {
  const row = getSqlite().prepare('SELECT * FROM chat_sessions WHERE id = ? LIMIT 1').get(sessionId) as any;
  if (!row) return null;
  return {
    id: row.id,
    user_id: row.user_id || undefined,
    context: row.context_json ? JSON.parse(row.context_json || '{}') : {},
    messages: [],
    created_at: toIsoDate(row.created_at),
    updated_at: toIsoDate(row.updated_at),
  };
}

export async function saveChatSession(session: ChatSession): Promise<ChatSession> {
  const sqlite = getSqlite();
  const existing = await getChatSession(session.id);
  const ts = nowIso();
  if (existing) {
    sqlite
      .prepare('UPDATE chat_sessions SET user_id = ?, context_json = ?, updated_at = ? WHERE id = ?')
      .run(session.user_id || null, JSON.stringify(session.context || {}), ts, session.id);
    return session;
  }

  sqlite
    .prepare('INSERT INTO chat_sessions (id, user_id, context_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
    .run(session.id, session.user_id || null, JSON.stringify(session.context || {}), ts, ts);
  return session;
}

export async function appendChatMessage(sessionId: string, message: { id: string; sender: 'user' | 'bot'; text: string; structured_query?: any; matched_rooms?: any[]; created_at: string }): Promise<void> {
  getSqlite()
    .prepare(
      `INSERT INTO chat_messages (id, session_id, sender, text, structured_query_json, matched_rooms_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      message.id,
      sessionId,
      message.sender,
      message.text,
      message.structured_query ? JSON.stringify(message.structured_query) : null,
      message.matched_rooms ? JSON.stringify(message.matched_rooms) : null,
      message.created_at || nowIso()
    );
}

export interface CompletedChatRequest {
  client_request_id: string;
  request_hash: string;
  user_message_id: string;
  bot_message_id: string;
  response: AiChatResponse<Room, LocationItem>;
}

export function saveChatExchange(session: ChatSession, messages: ChatSession['messages'], request?: CompletedChatRequest): void {
  const sqlite = getSqlite();
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    sqlite.prepare(`INSERT INTO chat_sessions (id, user_id, context_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET context_json = excluded.context_json, updated_at = excluded.updated_at`)
      .run(session.id, session.user_id || null, JSON.stringify(session.context), session.created_at, nowIso());
    const insert = sqlite.prepare(`INSERT INTO chat_messages (id, session_id, sender, text, structured_query_json, matched_rooms_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const message of messages) {
      insert.run(message.id, session.id, message.sender, message.text,
        message.structured_query ? JSON.stringify(message.structured_query) : null,
        message.matched_rooms ? JSON.stringify(message.matched_rooms) : null, message.created_at);
    }
    if (request) {
      sqlite.prepare(`INSERT INTO chat_requests (session_id, client_request_id, request_hash, user_message_id, bot_message_id, response_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(session.id, request.client_request_id, request.request_hash, request.user_message_id, request.bot_message_id, JSON.stringify(request.response), nowIso());
    }
    sqlite.exec('COMMIT');
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
}

export async function getChatMessages(sessionId: string): Promise<any[]> {
  const rows = getSqlite()
    .prepare('SELECT * FROM chat_messages WHERE session_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(sessionId) as any[];
  return rows.map((row) => ({
    id: row.id,
    sender: row.sender,
    text: row.text,
    structured_query: row.structured_query_json ? JSON.parse(row.structured_query_json) : undefined,
    matched_rooms: row.matched_rooms_json ? JSON.parse(row.matched_rooms_json) : undefined,
    created_at: toIsoDate(row.created_at),
  }));
}

export function getCompletedChatRequest(sessionId: string, requestId: string): CompletedChatRequest | null {
  const row = getSqlite().prepare('SELECT * FROM chat_requests WHERE session_id = ? AND client_request_id = ?').get(sessionId, requestId) as any;
  if (!row) return null;
  return {
    client_request_id: row.client_request_id, request_hash: row.request_hash,
    user_message_id: row.user_message_id, bot_message_id: row.bot_message_id,
    response: JSON.parse(row.response_json),
  };
}

export function listCompletedChatRequests(sessionId: string): CompletedChatRequest[] {
  const rows = getSqlite().prepare('SELECT * FROM chat_requests WHERE session_id = ? ORDER BY created_at, rowid').all(sessionId) as any[];
  return rows.map(row => ({
    client_request_id: row.client_request_id, request_hash: row.request_hash,
    user_message_id: row.user_message_id, bot_message_id: row.bot_message_id,
    response: JSON.parse(row.response_json),
  }));
}

export async function clearChatSession(sessionId: string): Promise<void> {
  const sqlite = getSqlite();
  sqlite.prepare('DELETE FROM chat_messages WHERE session_id = ?').run(sessionId);
  sqlite.prepare('DELETE FROM chat_sessions WHERE id = ?').run(sessionId);
}

export async function hasDatabase(): Promise<boolean> {
  try {
    getSqlite().prepare('SELECT 1').get();
    return true;
  } catch {
    return false;
  }
}

export { crypto };
