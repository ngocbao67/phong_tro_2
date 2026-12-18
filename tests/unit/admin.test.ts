import assert from "node:assert/strict";
import { test, after } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const directory = mkdtempSync(path.join(tmpdir(), "phongtro-admin-"));
process.env.SQLITE_DB_PATH = path.join(directory, "test.sqlite");
process.env.JWT_SECRET = "admin-tests-secret";
process.env.NODE_ENV = "test";
const { default: app } = await import("../../server/app.js");
const db = await import("../../server/db.js");
const { createAuthSession } = await import("../../server/auth/sessions.js");
await db.ensureDatabaseConnection();
const accounts = await db.getAllUsers();
const admin = accounts.find((user) => user.role === "ADMIN")!;
const owner = accounts.find((user) => user.role === "OWNER")!;
const user = accounts.find((user) => user.role === "USER")!;
const adminToken = createAuthSession(admin, { cookie() {} } as any).token;
const userToken = createAuthSession(user, { cookie() {} } as any).token;
const ownerToken = createAuthSession(owner, { cookie() {} } as any).token;
const server = app.listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", resolve));
const origin = `http://127.0.0.1:${(server.address() as any).port}`;
after(() => {
  server.closeAllConnections();
  server.close();
  db.getSqlite().close();
  rmSync(directory, { recursive: true, force: true });
});
async function request(
  endpoint: string,
  token: string | null = adminToken,
  body?: unknown,
  method = body ? "PUT" : "GET",
) {
  const res = await fetch(origin + "/api" + endpoint, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, data: await res.json(), headers: res.headers };
}
test("all admin endpoints enforce role and anonymous requests cannot access data", async () => {
  for (const endpoint of [
    "/admin/dashboard",
    "/admin/users",
    "/admin/rooms",
    "/admin/reports",
  ]) {
    assert.equal((await request(endpoint, null)).status, 401);
    assert.equal((await request(endpoint, userToken)).status, 403);
    assert.equal((await request(endpoint, ownerToken)).status, 403);
  }
  for (const endpoint of [
    `/admin/users/${user.id}/status`,
    "/admin/rooms/room-1/status",
    "/admin/reports/not-found",
  ])
    assert.equal(
      (await request(endpoint, userToken, { status: "hidden" })).status,
      403,
    );
  const result = await request("/admin/users");
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.ok(result.data.every((account: any) => !("password_hash" in account)));
});
test("dashboard counts every pending report and reports show real user and room names", async () => {
  for (let i = 0; i < 8; i++)
    await db.createReport({
      user_id: user.id,
      room_id: "room-1",
      reason: `Sai thông tin ${i}`,
      details: "Nội dung đầy đủ của báo cáo",
    });
  const reports = await request("/admin/reports");
  assert.equal(reports.data.length, 8);
  assert.ok(
    reports.data.every((report: any) => report.user_name === user.full_name),
  );
  assert.ok(
    reports.data.every(
      (report: any) =>
        report.room_title ===
        "Phòng trọ cao cấp full đồ ngay sau cổng trường ICTU",
    ),
  );
  const dashboard = await request("/admin/dashboard");
  assert.equal(dashboard.data.stats.pending_reports, 8);
  assert.equal(dashboard.data.stats.total_reports, 8);
  assert.equal(dashboard.data.stats.total_accounts, accounts.length);
  assert.equal(dashboard.data.recent_reports.length, 5);
  assert.equal(dashboard.data.recent_reports[0].user_name, user.full_name);
});
test("invalid states are rejected without changing rooms, accounts or reports; admin accounts are protected", async () => {
  const report = (await db.getAllReports())[0];
  for (const invalid of ["", "nonsense", 1, {}, null]) {
    assert.equal(
      (
        await request("/admin/rooms/room-1/status", adminToken, {
          status: invalid,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(`/admin/users/${user.id}/status`, adminToken, {
          status: invalid,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(`/admin/reports/${report.id}`, adminToken, {
          status: invalid,
        })
      ).status,
      400,
    );
  }
  assert.equal(
    (await request(`/admin/reports/${report.id}`, adminToken, {})).status,
    400,
  );
  assert.equal(
    (await request("/rooms/room-1", adminToken, { status: "invalid" }, "PATCH"))
      .status,
    400,
  );
  assert.equal((await db.getRoomById("room-1"))!.status, "available");
  assert.equal((await db.getUserById(user.id))!.status, "active");
  assert.equal((await db.getAllReports())[0].status, "pending");
  assert.equal(
    (
      await request(`/admin/users/${admin.id}/status`, adminToken, {
        status: "locked",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/admin/rooms/not-found/status", adminToken, {
        status: "hidden",
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request("/admin/reports/not-found", adminToken, {
        status: "resolved",
      })
    ).status,
    404,
  );
});
test("room moderation, report resolve/dismiss/reopen and account lock persist and invalidate sessions", async () => {
  for (const status of ["pending", "rejected", "hidden", "available"]) {
    const result = await request("/admin/rooms/room-1/status", adminToken, {
      status,
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.status, status);
    assert.equal((await db.getRoomById("room-1"))!.status, status);
  }
  const report = (await db.getAllReports())[0];
  for (const status of ["resolved", "dismissed", "pending"]) {
    const result = await request(`/admin/reports/${report.id}`, adminToken, {
      status,
    });
    assert.equal(result.status, 200);
    assert.equal(result.data.status, status);
    assert.equal(result.data.user_name, user.full_name);
    assert.equal(
      (await request("/admin/dashboard")).data.stats.pending_reports,
      status === "pending" ? 8 : 7,
    );
  }
  assert.equal(
    (
      await request(`/admin/users/${user.id}/status`, adminToken, {
        status: "locked",
      })
    ).status,
    200,
  );
  assert.equal((await request("/auth/me", userToken)).status, 401);
  assert.equal((await request("/admin/dashboard")).data.stats.locked_users, 1);
  assert.equal(
    (
      await request(`/admin/users/${user.id}/status`, adminToken, {
        status: "active",
      })
    ).status,
    200,
  );
  assert.equal((await db.getUserById(user.id))!.status, "active");
  assert.equal((await request("/auth/me", userToken)).status, 401);
});
test("moderating or editing a room preserves zero utility fees", async () => {
  const room = await db.createRoom({
    id: "zero-fees",
    title: "Phòng miễn phí dịch vụ",
    owner_id: owner.id,
    price: 2000000,
    area: 20,
    address: "Thái Nguyên",
    electricity_price: 0,
    water_price: 0,
    internet_price: 0,
  });
  const moderated = await request(
    `/admin/rooms/${room.id}/status`,
    adminToken,
    { status: "hidden" },
  );
  assert.equal(moderated.status, 200);
  assert.deepEqual(
    [
      moderated.data.electricity_price,
      moderated.data.water_price,
      moderated.data.internet_price,
    ],
    [0, 0, 0],
  );
  const edited = await request(
    `/rooms/${room.id}`,
    adminToken,
    {
      title: "Phòng đã sửa",
      electricity_price: 0,
      water_price: 0,
      internet_price: 0,
    },
    "PATCH",
  );
  assert.equal(edited.status, 200);
  assert.deepEqual(
    [
      edited.data.electricity_price,
      edited.data.water_price,
      edited.data.internet_price,
    ],
    [0, 0, 0],
  );
});
