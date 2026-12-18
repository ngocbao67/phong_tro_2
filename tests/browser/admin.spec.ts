import { test, expect, type Page } from "@playwright/test";
async function login(
  page: Page,
  email = "admin@example.com",
  password = "Admin@123",
) {
  await page.goto("/admin");
  await page.evaluate(
    async ({ email, password }) => {
      const { api } = await import(String("/src/services/api.ts"));
      await api.login(email, password);
    },
    { email, password },
  );
  if (email === "admin@example.com")
    await expect(
      page.getByRole("heading", { name: "Hàng đợi kiểm duyệt" }),
    ).toBeVisible();
}
const tab = (page: Page, name: RegExp) =>
  page
    .getByRole("navigation", { name: "Chức năng quản trị" })
    .getByRole("button", { name });
test("admin workspace blocks guests and ordinary users without loading private data", async ({
  page,
}) => {
  let requests = 0;
  page.on("request", (request) => {
    if (request.url().includes("/api/admin/")) requests++;
  });
  await page.goto("/admin");
  await expect(
    page.getByRole("heading", { name: "Khu vực dành cho quản trị viên" }),
  ).toBeVisible();
  expect(requests).toBe(0);
  await page.evaluate(async () => {
    const { api } = await import(String("/src/services/api.ts"));
    await api.login("user@example.com", "User@123");
  });
  await expect(
    page.getByText("Tài khoản của bạn không có quyền truy cập trang quản trị."),
  ).toBeVisible();
  expect(requests).toBe(0);
});
test("overview counts reports correctly and room search, filters, pagination and moderation work", async ({
  page,
}) => {
  await login(page);
  await expect(
    page.getByRole("button", { name: /Báo cáo chờ xử lý 7/ }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/admin-overview-${test.info().project.name}.png`,
    fullPage: true,
  });
  await tab(page, /Phòng trọ/).click();
  await expect(page.getByText("Trang 1 / 3", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Trang sau", exact: true }).click();
  await expect(page.getByText("Trang 2 / 3", { exact: true })).toBeVisible();
  await page
    .getByRole("textbox", { name: "Tìm kiếm phòng trọ" })
    .fill("can kiem duyet");
  await expect(page.locator("main article")).toHaveCount(1);
  await expect(page.getByText("Trang 1 / 1", { exact: true })).toBeVisible();
  await page
    .getByRole("combobox", { name: "Lọc trạng thái" })
    .selectOption("pending");
  const room = page
    .locator("main article")
    .filter({ hasText: "Phòng cần kiểm duyệt kiểm thử" });
  await expect(room).toBeVisible();
  await page.screenshot({
    path: `test-results/admin-rooms-${test.info().project.name}.png`,
    fullPage: true,
  });
  await room.getByRole("button", { name: "Ẩn", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Hủy", exact: true })
    .click();
  await expect(room.getByText("Chờ duyệt", { exact: true })).toBeVisible();
  await room.getByRole("button", { name: "Ẩn", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Ẩn bài đăng", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Không có kết quả phù hợp")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Lọc trạng thái" })
    .selectOption("hidden");
  await expect(room.getByText("Đã ẩn", { exact: true })).toBeVisible();
  await room.getByRole("button", { name: "Duyệt", exact: true }).click();
  await expect(page.getByText("Không có kết quả phù hợp")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Lọc trạng thái" })
    .selectOption("available");
  await expect(room.getByText("Còn phòng", { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    const { api } = await import(String("/src/services/api.ts"));
    await api.updateRoomStatus("admin-review-room", "pending");
  });
});
test("failed lock shows the server error and preserves account; successful lock can be reversed", async ({
  page,
}) => {
  await login(page);
  await tab(page, /Tài khoản/).click();
  await page
    .getByRole("textbox", { name: "Tìm kiếm tài khoản" })
    .fill("moderation@example.com");
  const account = page.locator("main article");
  await page
    .getByRole("combobox", { name: "Lọc vai trò" })
    .selectOption("USER");
  await expect(account).toHaveCount(1);
  await account
    .getByRole("button", { name: "Khóa tài khoản", exact: true })
    .click();
  await page.route("**/api/admin/users/admin-test-user/status", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Chưa thể khóa tài khoản kiểm thử" },
    }),
  );
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Xác nhận khóa" })
    .click();
  await expect(
    page.getByText("Chưa thể khóa tài khoản kiểm thử", { exact: true }),
  ).toBeVisible();
  await expect(account.getByText("Hoạt động", { exact: true })).toBeVisible();
  await page.unroute("**/api/admin/users/admin-test-user/status");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Xác nhận khóa" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(account.getByText("Đã khóa", { exact: true })).toBeVisible();
  await account.getByRole("button", { name: "Mở khóa", exact: true }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Mở khóa", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(account.getByText("Hoạt động", { exact: true })).toBeVisible();
});
test("report details show actual names and full text; resolve, dismiss and reopen persist", async ({
  page,
}) => {
  await login(page);
  await tab(page, /Báo cáo/).click();
  await page
    .getByRole("textbox", { name: "Tìm kiếm báo cáo" })
    .fill("Phản ánh kiểm thử 1");
  await expect(page.locator("main article")).toHaveCount(1);
  await page
    .locator("main article")
    .getByRole("button", { name: "Chi tiết", exact: true })
    .click();
  const dialog = page.getByRole("dialog", { name: "Chi tiết báo cáo" });
  await expect(
    dialog.getByText("Phòng cần kiểm duyệt kiểm thử", { exact: true }),
  ).toBeVisible();
  await expect(dialog.getByText(/Nguyễn Minh Kiểm Thử/)).toBeVisible();
  await expect(dialog.getByText(/Đơn giá điện cần xác nhận lại/)).toBeVisible();
  await dialog.getByRole("button", { name: "Đánh dấu đã xử lý" }).click();
  await expect(dialog.getByText("Đã xử lý", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Bỏ qua báo cáo" }).click();
  await expect(dialog.getByText("Đã bỏ qua", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Mở lại báo cáo" }).click();
  await expect(dialog.getByText("Chờ xử lý", { exact: true })).toBeVisible();
  await page.screenshot({
    path: `test-results/admin-report-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await tab(page, /Báo cáo/).click();
  await page
    .getByRole("textbox", { name: "Tìm kiếm báo cáo" })
    .fill("Phản ánh kiểm thử 1");
  await expect(
    page.locator("main article").getByText("Chờ xử lý", { exact: true }),
  ).toBeVisible();
});
test("load failure has recovery and editing preserves zero utility fees", async ({
  page,
}) => {
  await page.route("**/api/admin/rooms", (route) =>
    route.fulfill({
      status: 503,
      json: { error: "Dữ liệu tạm thời gián đoạn" },
    }),
  );
  await page.goto("/admin");
  await page.evaluate(async () => {
    const { api } = await import(String("/src/services/api.ts"));
    await api.login("admin@example.com", "Admin@123");
  });
  await expect(page.getByRole("alert")).toContainText(
    "Dữ liệu tạm thời gián đoạn",
  );
  await page.unroute("**/api/admin/rooms");
  await page.getByRole("button", { name: "Thử tải lại" }).click();
  await expect(
    page.getByRole("heading", { name: "Hàng đợi kiểm duyệt" }),
  ).toBeVisible();
  await tab(page, /Phòng trọ/).click();
  await page
    .getByRole("textbox", { name: "Tìm kiếm phòng trọ" })
    .fill("can kiem duyet");
  await page
    .locator("main article")
    .getByRole("button", { name: "Sửa", exact: true })
    .click();
  for (const label of [
    "Tiền điện (đ/kWh)",
    "Tiền nước (đ/người)",
    "Internet (đ/tháng)",
  ])
    await expect(page.getByLabel(label, { exact: true })).toHaveValue("0");
  await page
    .getByRole("button", { name: "Lưu thay đổi bài đăng", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: /Chỉnh sửa thông tin bài đăng/ }),
  ).toHaveCount(0);
  const room = await page.evaluate(async () => {
    const { api } = await import(String("/src/services/api.ts"));
    return api.getRoomDetail("admin-review-room");
  });
  expect([
    room.electricity_price,
    room.water_price,
    room.internet_price,
  ]).toEqual([0, 0, 0]);
});
