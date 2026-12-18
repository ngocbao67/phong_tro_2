import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Shield,
  Users,
  Building2,
  Flag,
  Search,
  RefreshCw,
  ArrowRight,
  Check,
  X,
  Eye,
  Pencil,
  LockKeyhole,
  UnlockKeyhole,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  MapPin,
  Clock3,
  Inbox,
  LoaderCircle,
} from "lucide-react";
import { api } from "../services/api";
import type { AdminStats, Room, User, Report } from "../types";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { RoomEditModal } from "../components/rooms/RoomEditModal";
import { formatPriceVND } from "../utils/formatPrice";

type Tab = "overview" | "rooms" | "users" | "reports";
type Confirmation = {
  title: string;
  description: string;
  label: string;
  action: () => Promise<boolean>;
};
const roomLabels: Record<Room["status"], string> = {
  available: "Còn phòng",
  pending: "Chờ duyệt",
  rented: "Đã thuê",
  hidden: "Đã ẩn",
  rejected: "Từ chối",
};
const reportLabels: Record<Report["status"], string> = {
  pending: "Chờ xử lý",
  resolved: "Đã xử lý",
  dismissed: "Đã bỏ qua",
};
const roleLabels: Record<User["role"], string> = {
  USER: "Người thuê",
  OWNER: "Chủ trọ",
  ADMIN: "Quản trị viên",
};
const buttonClass =
  "inline-flex whitespace-nowrap items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition";
const controlClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500";
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
const date = (value: string) => new Date(value).toLocaleDateString("vi-VN");
function Badge({
  status,
  children,
}: {
  status: string;
  children: React.ReactNode;
}) {
  const color = ["active", "available", "resolved"].includes(status)
    ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
    : status === "pending"
      ? "bg-amber-50 text-amber-800 ring-amber-200"
      : ["locked", "rejected"].includes(status)
        ? "bg-rose-50 text-rose-700 ring-rose-200"
        : "bg-slate-100 text-slate-600 ring-slate-200";
  return (
    <span
      className={`inline-flex shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${color}`}
    >
      {children}
    </span>
  );
}
function Empty({ title, description }: { title: string; description: string }) {
  return (
    <div className="col-span-full rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center">
      <Inbox className="mx-auto mb-3 h-8 w-8 text-slate-300" />
      <p className="font-semibold text-slate-800">{title}</p>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
    </div>
  );
}
function AdminDialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyRef.current) closeRef.current();
      if (event.key !== "Tab") return;
      const nodes = ref.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], input, select, [tabindex="0"]',
      );
      if (!nodes?.length) {
        event.preventDefault();
        return;
      }
      const first = nodes[0],
        last = nodes[nodes.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === ref.current)
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          document.activeElement === ref.current)
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = oldOverflow;
      document.removeEventListener("keydown", handleKey);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl outline-none sm:p-6"
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button
            aria-label="Đóng hộp thoại"
            disabled={busy}
            onClick={onClose}
            className={buttonClass}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const AdminDashboard: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <div role="status" className="p-16 text-center text-slate-500">
        Đang kiểm tra quyền truy cập...
      </div>
    );
  if (!user || user.role !== "ADMIN")
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <Shield className="mx-auto mb-4 h-12 w-12 text-slate-300" />
        <h1 className="text-xl font-bold text-slate-900">
          Khu vực dành cho quản trị viên
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          {user
            ? "Tài khoản của bạn không có quyền truy cập trang quản trị."
            : "Vui lòng đăng nhập bằng tài khoản quản trị viên để tiếp tục."}
        </p>
        <Link to="/" className={`${buttonClass} mt-6`}>
          Về trang chủ <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  return <AdminWorkspace key={user.id} />;
};
function AdminWorkspace() {
  const { showToast } = useToast();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [role, setRole] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const actionLock = useRef(false),
    mounted = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const load = async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    setLoading(true);
    setError("");
    try {
      const [dashboard, roomList, userList, reportList] = await Promise.all([
        api.getAdminDashboard(abort.signal),
        api.getAdminRooms(abort.signal),
        api.getAdminUsers(abort.signal),
        api.getAdminReports(abort.signal),
      ]);
      if (!mounted.current || abort.signal.aborted) return;
      setStats(dashboard.stats);
      setRooms(roomList);
      setUsers(userList);
      setReports(reportList);
      setUpdatedAt(new Date());
    } catch (cause) {
      if (mounted.current && !abort.signal.aborted)
        setError(
          cause instanceof Error
            ? cause.message
            : "Chưa thể tải dữ liệu quản trị.",
        );
    } finally {
      if (mounted.current && controller.current === abort) setLoading(false);
    }
  };
  useEffect(() => {
    mounted.current = true;
    void load();
    return () => {
      mounted.current = false;
      controller.current?.abort();
    };
  }, []);
  const navigate = (next: Tab, filter = "all") => {
    setTab(next);
    setStatus(filter);
    setQuery("");
    setRole("all");
    setSort("newest");
    setPage(1);
  };
  const run = async (
    key: string,
    action: () => Promise<() => void>,
    success: string,
  ) => {
    if (actionLock.current || loading) return false;
    actionLock.current = true;
    setPending(key);
    try {
      const apply = await action();
      if (!mounted.current) return false;
      apply();
      showToast(success, "success");
      await load();
      return true;
    } catch (cause) {
      if (mounted.current)
        showToast(
          cause instanceof Error
            ? cause.message
            : "Chưa thể hoàn tất thao tác. Vui lòng thử lại.",
          "error",
        );
      return false;
    } finally {
      actionLock.current = false;
      if (mounted.current) setPending(null);
    }
  };
  const roomStatus = (room: Room, next: Room["status"]) =>
    run(
      `room:${room.id}`,
      async () => {
        const updated = await api.updateRoomStatus(room.id, next);
        return () =>
          setRooms((previous) =>
            previous.map((item) => (item.id === room.id ? updated : item)),
          );
      },
      `Đã cập nhật phòng: ${roomLabels[next].toLowerCase()}.`,
    );
  const reportStatus = (report: Report, next: Report["status"]) =>
    run(
      `report:${report.id}`,
      async () => {
        const updated = await api.updateReportStatus(report.id, next);
        return () => {
          setReports((previous) =>
            previous.map((item) => (item.id === report.id ? updated : item)),
          );
          setSelectedReport((current) =>
            current?.id === report.id ? updated : current,
          );
        };
      },
      `Báo cáo: ${reportLabels[next].toLowerCase()}.`,
    );
  const toggleUser = (account: User) => {
    const next = account.status === "active" ? "locked" : "active";
    setConfirmation({
      title: next === "locked" ? "Khóa tài khoản?" : "Mở khóa tài khoản?",
      description:
        next === "locked"
          ? `${account.full_name} (${account.email}) sẽ bị khóa và mọi phiên đăng nhập sẽ bị thu hồi. Các tin đăng của tài khoản được giữ nguyên.`
          : `${account.full_name} (${account.email}) có thể đăng nhập lại sau khi được mở khóa.`,
      label: next === "locked" ? "Xác nhận khóa" : "Mở khóa",
      action: () =>
        run(
          `user:${account.id}`,
          async () => {
            await api.toggleUserStatus(account.id, next);
            return () =>
              setUsers((previous) =>
                previous.map((item) =>
                  item.id === account.id ? { ...item, status: next } : item,
                ),
              );
          },
          next === "locked"
            ? "Đã khóa tài khoản và thu hồi các phiên đăng nhập."
            : "Đã mở khóa tài khoản.",
        ),
    });
  };
  const changeRoom = (room: Room, next: Room["status"]) => {
    if (next === "available") {
      void roomStatus(room, next);
      return;
    }
    setConfirmation({
      title: next === "hidden" ? "Ẩn bài đăng?" : "Từ chối bài đăng?",
      description: `“${room.title}” sẽ không xuất hiện trong kết quả tìm phòng. Bạn có thể duyệt lại bài đăng sau.`,
      label: next === "hidden" ? "Ẩn bài đăng" : "Từ chối bài đăng",
      action: () => roomStatus(room, next),
    });
  };
  const disabled = loading || pending !== null;
  const search = normalize(query.trim());
  const filtered = useMemo(() => {
    let items: (Room | User | Report)[] =
      tab === "rooms" ? rooms : tab === "users" ? users : reports;
    items = items.filter(
      (item) =>
        (status === "all" || item.status === status) &&
        (tab !== "users" || role === "all" || (item as User).role === role) &&
        (!search ||
          normalize(
            tab === "rooms"
              ? `${(item as Room).title} ${(item as Room).owner_name || ""} ${(item as Room).address} ${(item as Room).ward}`
              : tab === "users"
                ? `${(item as User).full_name} ${(item as User).email} ${(item as User).phone || ""}`
                : `${(item as Report).room_title} ${(item as Report).user_name} ${(item as Report).reason} ${(item as Report).details}`,
          ).includes(search)),
    );
    return [...items].sort((a, b) =>
      sort === "price" && tab === "rooms"
        ? (a as Room).price - (b as Room).price
        : sort === "oldest"
          ? a.created_at.localeCompare(b.created_at)
          : b.created_at.localeCompare(a.created_at),
    );
  }, [tab, rooms, users, reports, status, role, search, sort]);
  const pageSize = 9,
    pages = Math.max(1, Math.ceil(filtered.length / pageSize)),
    currentPage = Math.min(page, pages);
  const visible = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const pendingRooms = rooms.filter((room) => room.status === "pending");
  const pendingReports = reports.filter(
    (report) => report.status === "pending",
  );
  const filterChanged = () => setPage(1);
  const tabs = [
    { key: "overview" as const, label: "Tổng quan", icon: Shield, count: null },
    {
      key: "rooms" as const,
      label: "Phòng trọ",
      icon: Building2,
      count: rooms.length,
    },
    {
      key: "users" as const,
      label: "Tài khoản",
      icon: Users,
      count: users.length,
    },
    {
      key: "reports" as const,
      label: "Báo cáo",
      icon: Flag,
      count: reports.length,
    },
  ];
  const metricCards = stats
    ? [
        {
          label: "Tổng số phòng",
          value: stats.total_rooms,
          note: `${stats.active_rooms} phòng đang còn trống`,
          icon: Building2,
          target: "rooms" as Tab,
          filter: "all",
        },
        {
          label: "Phòng chờ duyệt",
          value: stats.pending_rooms,
          note: "Cần kiểm tra nội dung",
          icon: Clock3,
          target: "rooms" as Tab,
          filter: "pending",
        },
        {
          label: "Báo cáo chờ xử lý",
          value: stats.pending_reports,
          note: `${stats.total_reports} báo cáo đã tiếp nhận`,
          icon: Flag,
          target: "reports" as Tab,
          filter: "pending",
        },
        {
          label: "Tổng tài khoản",
          value: stats.total_accounts,
          note: `${stats.total_users} người thuê · ${stats.total_owners} chủ trọ`,
          icon: Users,
          target: "users" as Tab,
          filter: "all",
        },
      ]
    : [];
  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="rounded-2xl bg-slate-900 p-6 text-white sm:p-8">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <p className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-emerald-300">
              <Shield className="h-4 w-4" /> Không gian quản trị
            </p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Quản trị phòng trọ Thái Nguyên
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">
              Theo dõi tin đăng, tài khoản và phản ánh của người thuê tại Thái
              Nguyên.
            </p>
          </div>
          <button
            onClick={() => void load()}
            disabled={disabled}
            className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-xl border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-semibold hover:bg-slate-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />{" "}
            Làm mới dữ liệu
          </button>
        </div>
        <p className="mt-5 flex items-center gap-2 text-xs text-slate-400">
          <span
            className={`h-1.5 w-1.5 rounded-full ${error ? "bg-amber-400" : "bg-emerald-400"}`}
          />
          {pending
            ? "Đang lưu thay đổi..."
            : loading
              ? "Đang tải dữ liệu..."
              : updatedAt
                ? `Cập nhật lúc ${updatedAt.toLocaleTimeString("vi-VN")}`
                : "Chưa tải được dữ liệu"}
        </p>
      </header>
      <nav
        aria-label="Chức năng quản trị"
        className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-white p-1.5 sm:flex"
      >
        {tabs.map((item) => (
          <button
            key={item.key}
            aria-current={tab === item.key ? "page" : undefined}
            onClick={() => navigate(item.key)}
            className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold sm:px-5 ${tab === item.key ? "bg-emerald-50 text-emerald-700" : "text-slate-500 hover:bg-slate-50"}`}
          >
            <item.icon className="h-4 w-4" />
            {item.label}
            {item.count !== null && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                {item.count}
              </span>
            )}
          </button>
        ))}
      </nav>
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {error}
            {stats ? " Dữ liệu bên dưới có thể chưa được cập nhật." : ""}
          </span>
          <button
            disabled={disabled}
            className={buttonClass}
            onClick={() => void load()}
          >
            Thử tải lại
          </button>
        </div>
      )}
      {loading && !stats ? (
        <div role="status" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <span className="sr-only">Đang tải dữ liệu quản trị...</span>
          {[1, 2, 3, 4].map((item) => (
            <div
              key={item}
              className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-slate-100"
            />
          ))}
        </div>
      ) : !stats ? (
        <Empty
          title="Chưa có dữ liệu để hiển thị"
          description="Hãy thử tải lại khi kết nối ổn định."
        />
      ) : tab === "overview" ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {metricCards.map((metric) => (
              <button
                key={metric.label}
                onClick={() => navigate(metric.target, metric.filter)}
                className="group rounded-2xl border border-slate-200 bg-white p-5 text-left transition hover:border-emerald-300 hover:shadow-sm"
              >
                <div className="flex items-center justify-between text-sm text-slate-500">
                  <span>{metric.label}</span>
                  <metric.icon className="h-5 w-5 text-slate-400" />
                </div>
                <p className="my-3 text-3xl font-bold tracking-tight text-slate-900">
                  {metric.value.toLocaleString("vi-VN")}
                </p>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>{metric.note}</span>
                  <ArrowRight className="h-4 w-4 text-emerald-600 transition group-hover:translate-x-1" />
                </div>
              </button>
            ))}
          </div>
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-5 flex items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900">
                  Hàng đợi kiểm duyệt
                </h2>
                <button
                  className="text-xs font-semibold text-emerald-700"
                  onClick={() => navigate("rooms", "pending")}
                >
                  Xem tất cả ({pendingRooms.length})
                </button>
              </div>
              {pendingRooms.length ? (
                <div className="divide-y divide-slate-100">
                  {pendingRooms.slice(0, 4).map((room) => (
                    <div
                      key={room.id}
                      className="flex items-start justify-between gap-3 py-4 first:pt-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900">
                          {room.title}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {room.owner_name || "Chủ trọ"} ·{" "}
                          {date(room.created_at)}
                        </p>
                        <p className="mt-2 text-xs font-semibold text-emerald-700">
                          {formatPriceVND(room.price)}
                        </p>
                      </div>
                      <button
                        className={buttonClass}
                        disabled={disabled}
                        onClick={() => setEditingRoom(room)}
                      >
                        Kiểm tra
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty
                  title="Đã duyệt hết tin đăng"
                  description="Các tin mới chờ duyệt sẽ xuất hiện tại đây."
                />
              )}
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="mb-5 flex items-center justify-between gap-2">
                <h2 className="font-bold text-slate-900">Phản ánh cần xử lý</h2>
                <button
                  className="text-xs font-semibold text-emerald-700"
                  onClick={() => navigate("reports", "pending")}
                >
                  Xem tất cả ({pendingReports.length})
                </button>
              </div>
              {pendingReports.length ? (
                <div className="divide-y divide-slate-100">
                  {pendingReports.slice(0, 4).map((report) => (
                    <button
                      key={report.id}
                      onClick={() => setSelectedReport(report)}
                      className="block w-full py-4 text-left first:pt-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {report.reason}
                        </span>
                        <Badge status="pending">Chờ xử lý</Badge>
                      </div>
                      <p className="mt-1 break-words text-xs text-slate-500">
                        {report.room_title}
                      </p>
                      <p className="mt-2 text-xs text-slate-400">
                        {report.user_name} · {date(report.created_at)}
                      </p>
                    </button>
                  ))}
                </div>
              ) : (
                <Empty
                  title="Không có phản ánh đang chờ"
                  description="Mọi báo cáo hiện tại đã được xử lý hoặc bỏ qua."
                />
              )}
            </section>
          </div>
          <section className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="mb-4 font-bold text-slate-900">
              Tình trạng tin đăng
            </h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              {Object.entries(roomLabels).map(([key, label]) => {
                const count = rooms.filter(
                  (room) => room.status === key,
                ).length;
                return (
                  <button
                    key={key}
                    onClick={() => navigate("rooms", key)}
                    className="text-left"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span>{label}</span>
                      <span className="font-semibold text-slate-900">
                        {count}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${key === "available" ? "bg-emerald-500" : key === "pending" ? "bg-amber-400" : "bg-slate-400"}`}
                        style={{
                          width: `${rooms.length ? (count / rooms.length) * 100 : 0}%`,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        </>
      ) : (
        <section className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="font-bold text-slate-900">
                {tab === "rooms"
                  ? "Danh sách phòng trọ"
                  : tab === "users"
                    ? "Quản lý tài khoản"
                    : "Báo cáo từ người thuê"}
              </h2>
              <span className="text-xs text-slate-500" aria-live="polite">
                {filtered.length} kết quả
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="relative block lg:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <span className="sr-only">
                  Tìm kiếm{" "}
                  {tab === "rooms"
                    ? "phòng trọ"
                    : tab === "users"
                      ? "tài khoản"
                      : "báo cáo"}
                </span>
                <input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    filterChanged();
                  }}
                  placeholder={
                    tab === "rooms"
                      ? "Tên phòng, chủ trọ hoặc địa chỉ..."
                      : tab === "users"
                        ? "Họ tên, email hoặc số điện thoại..."
                        : "Tên phòng, người báo cáo, nội dung..."
                  }
                  className={`${controlClass} pl-10`}
                />
              </label>
              <label>
                <span className="sr-only">Lọc trạng thái</span>
                <select
                  aria-label="Lọc trạng thái"
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    filterChanged();
                  }}
                  className={controlClass}
                >
                  <option value="all">Mọi trạng thái</option>
                  {Object.entries(
                    tab === "rooms"
                      ? roomLabels
                      : tab === "reports"
                        ? reportLabels
                        : { active: "Hoạt động", locked: "Đã khóa" },
                  ).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {tab === "users" ? (
                <select
                  aria-label="Lọc vai trò"
                  value={role}
                  onChange={(event) => {
                    setRole(event.target.value);
                    filterChanged();
                  }}
                  className={controlClass}
                >
                  <option value="all">Mọi vai trò</option>
                  {Object.entries(roleLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              ) : (
                <select
                  aria-label="Sắp xếp"
                  value={sort}
                  onChange={(event) => {
                    setSort(event.target.value);
                    filterChanged();
                  }}
                  className={controlClass}
                >
                  <option value="newest">Mới nhất trước</option>
                  <option value="oldest">Cũ nhất trước</option>
                  {tab === "rooms" && (
                    <option value="price">Giá từ thấp đến cao</option>
                  )}
                </select>
              )}
            </div>
            {(query || status !== "all" || role !== "all") && (
              <button
                className="mt-3 text-xs font-semibold text-emerald-700"
                onClick={() => {
                  setQuery("");
                  setStatus("all");
                  setRole("all");
                  setPage(1);
                }}
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
          <div
            className={`grid gap-4 ${tab === "rooms" ? "md:grid-cols-2 xl:grid-cols-3" : tab === "reports" ? "lg:grid-cols-2" : ""}`}
          >
            {!visible.length && (
              <Empty
                title="Không có kết quả phù hợp"
                description="Thử đổi từ khóa hoặc xóa bộ lọc để xem thêm dữ liệu."
              />
            )}
            {tab === "rooms" &&
              (visible as Room[]).map((room) => (
                <article
                  key={room.id}
                  className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <Badge status={room.status}>
                      {roomLabels[room.status]}
                    </Badge>
                    <span className="text-[11px] text-slate-400">
                      {date(room.created_at)}
                    </span>
                  </div>
                  <h3 className="mb-2 break-words text-sm font-bold leading-relaxed text-slate-900">
                    {room.title}
                  </h3>
                  <p className="text-sm font-bold text-emerald-700">
                    {formatPriceVND(room.price)}{" "}
                    <span className="font-normal text-slate-400">
                      · {room.area} m²
                    </span>
                  </p>
                  <p className="mt-3 flex items-start gap-1.5 break-words text-xs leading-relaxed text-slate-500">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {room.address || room.ward}
                  </p>
                  <p className="mb-4 mt-2 text-xs text-slate-500">
                    Chủ trọ:{" "}
                    <span className="font-medium text-slate-700">
                      {room.owner_name || "Chưa cập nhật"}
                    </span>
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    <Link className={buttonClass} to={`/rooms/${room.id}`}>
                      <Eye className="h-3.5 w-3.5" /> Xem
                    </Link>
                    <button
                      className={buttonClass}
                      disabled={disabled}
                      onClick={() => setEditingRoom(room)}
                    >
                      <Pencil className="h-3.5 w-3.5" /> Sửa
                    </button>
                    {room.status !== "available" && (
                      <button
                        className={`${buttonClass} !border-emerald-200 !text-emerald-700`}
                        disabled={disabled}
                        onClick={() => changeRoom(room, "available")}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Duyệt
                      </button>
                    )}
                    {room.status !== "hidden" && (
                      <button
                        className={buttonClass}
                        disabled={disabled}
                        onClick={() => changeRoom(room, "hidden")}
                      >
                        Ẩn
                      </button>
                    )}
                    {room.status === "pending" && (
                      <button
                        className={`${buttonClass} !text-rose-700`}
                        disabled={disabled}
                        onClick={() => changeRoom(room, "rejected")}
                      >
                        Từ chối
                      </button>
                    )}
                  </div>
                </article>
              ))}
            {tab === "users" &&
              (visible as User[]).map((account) => (
                <article
                  key={account.id}
                  className="grid items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 md:grid-cols-[1.5fr_1.5fr_1fr_auto]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 font-bold text-emerald-700">
                      {account.full_name.charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-semibold text-slate-900">
                        {account.full_name}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500">
                        {roleLabels[account.role]}
                      </p>
                    </div>
                  </div>
                  <div className="min-w-0 text-xs text-slate-500">
                    <p className="break-all text-slate-700">{account.email}</p>
                    <p className="mt-1">
                      {account.phone || "Chưa có số điện thoại"}
                    </p>
                  </div>
                  <div>
                    <Badge status={account.status}>
                      {account.status === "active" ? "Hoạt động" : "Đã khóa"}
                    </Badge>
                    <p className="mt-2 text-[11px] text-slate-400">
                      Tham gia {date(account.created_at)}
                    </p>
                  </div>
                  <div>
                    {account.role === "ADMIN" ? (
                      <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                        <Shield className="h-3.5 w-3.5" />
                        Được bảo vệ
                      </span>
                    ) : (
                      <button
                        className={`${buttonClass} ${account.status === "active" ? "!text-rose-700" : "!text-emerald-700"}`}
                        disabled={disabled}
                        onClick={() => toggleUser(account)}
                      >
                        {account.status === "active" ? (
                          <LockKeyhole className="h-3.5 w-3.5" />
                        ) : (
                          <UnlockKeyhole className="h-3.5 w-3.5" />
                        )}
                        {account.status === "active"
                          ? "Khóa tài khoản"
                          : "Mở khóa"}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            {tab === "reports" &&
              (visible as Report[]).map((report) => (
                <article
                  key={report.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <Badge status={report.status}>
                      {reportLabels[report.status]}
                    </Badge>
                    <span className="text-[11px] text-slate-400">
                      {date(report.created_at)}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {report.reason}
                  </h3>
                  <p className="mt-2 break-words text-sm text-slate-600">
                    {report.room_title}
                  </p>
                  <p className="mt-2 line-clamp-2 break-words text-xs leading-relaxed text-slate-500">
                    {report.details || "Không có nội dung bổ sung."}
                  </p>
                  <p className="mt-3 text-xs text-slate-400">
                    Người báo cáo: {report.user_name}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                    <button
                      className={buttonClass}
                      onClick={() => setSelectedReport(report)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Chi tiết
                    </button>
                    {report.status === "pending" && (
                      <button
                        className={`${buttonClass} !border-emerald-200 !text-emerald-700`}
                        disabled={disabled}
                        onClick={() => void reportStatus(report, "resolved")}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Đánh dấu đã xử lý
                      </button>
                    )}
                  </div>
                </article>
              ))}
          </div>
          {filtered.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <p className="text-xs text-slate-500">
                Hiển thị {(currentPage - 1) * pageSize + 1}–
                {Math.min(currentPage * pageSize, filtered.length)} /{" "}
                {filtered.length}
              </p>
              <div className="flex items-center gap-3">
                <button
                  className={buttonClass}
                  aria-label="Trang trước"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs text-slate-600">
                  Trang {currentPage} / {pages}
                </span>
                <button
                  className={buttonClass}
                  aria-label="Trang sau"
                  disabled={currentPage === pages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      )}
      {editingRoom && (
        <RoomEditModal
          room={editingRoom}
          isOpen
          onClose={() => setEditingRoom(null)}
          onSaved={() => {
            setEditingRoom(null);
            void load();
          }}
        />
      )}
      {selectedReport && (
        <AdminDialog
          title="Chi tiết báo cáo"
          onClose={() => setSelectedReport(null)}
          busy={!!pending}
        >
          <div className="space-y-4 text-sm">
            <Badge status={selectedReport.status}>
              {reportLabels[selectedReport.status]}
            </Badge>
            <div>
              <p className="text-xs text-slate-500">Phòng được báo cáo</p>
              <p className="mt-1 font-semibold text-slate-900">
                {selectedReport.room_title}
              </p>
              <Link
                className="mt-1 inline-block text-xs font-semibold text-emerald-700"
                to={`/rooms/${selectedReport.room_id}`}
              >
                Mở tin đăng <ArrowRight className="inline h-3 w-3" />
              </Link>
            </div>
            <div>
              <p className="text-xs text-slate-500">Người báo cáo · Ngày gửi</p>
              <p className="mt-1 text-slate-700">
                {selectedReport.user_name} · {date(selectedReport.created_at)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="mb-2 font-semibold text-slate-900">
                {selectedReport.reason}
              </p>
              <p className="whitespace-pre-wrap break-words leading-relaxed text-slate-600">
                {selectedReport.details || "Không có nội dung bổ sung."}
              </p>
            </div>
            <p className="text-xs leading-relaxed text-slate-500">
              Đánh dấu đã xử lý chỉ cập nhật báo cáo. Nếu cần ẩn tin đăng, hãy
              thao tác trong mục Phòng trọ.
            </p>
            <div className="flex flex-wrap gap-2">
              {selectedReport.status !== "resolved" && (
                <button
                  disabled={disabled}
                  className={`${buttonClass} !border-emerald-200 !text-emerald-700`}
                  onClick={() => void reportStatus(selectedReport, "resolved")}
                >
                  Đánh dấu đã xử lý
                </button>
              )}
              {selectedReport.status !== "dismissed" && (
                <button
                  disabled={disabled}
                  className={buttonClass}
                  onClick={() => void reportStatus(selectedReport, "dismissed")}
                >
                  Bỏ qua báo cáo
                </button>
              )}
              {selectedReport.status !== "pending" && (
                <button
                  disabled={disabled}
                  className={buttonClass}
                  onClick={() => void reportStatus(selectedReport, "pending")}
                >
                  Mở lại báo cáo
                </button>
              )}
            </div>
          </div>
        </AdminDialog>
      )}
      {confirmation && (
        <AdminDialog
          title={confirmation.title}
          onClose={() => setConfirmation(null)}
          busy={!!pending}
        >
          <p className="break-words text-sm leading-relaxed text-slate-600">
            {confirmation.description}
          </p>
          <div className="mt-6 flex justify-end gap-2">
            <button
              className={buttonClass}
              disabled={!!pending}
              onClick={() => setConfirmation(null)}
            >
              Hủy
            </button>
            <button
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              disabled={disabled}
              onClick={async () => {
                const success = await confirmation.action();
                if (success && mounted.current) setConfirmation(null);
              }}
            >
              {pending && <LoaderCircle className="h-4 w-4 animate-spin" />}
              {pending ? "Đang cập nhật..." : confirmation.label}
            </button>
          </div>
        </AdminDialog>
      )}
    </div>
  );
}
