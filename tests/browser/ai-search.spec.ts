import { test, expect } from '@playwright/test';

test('floating support chat applies a short budget, then a location chip and household size', async ({ page }) => {
  await page.goto('/');
  await page.getByTitle('Trò chuyện với trợ lý tìm phòng Thái Nguyên').click({ force: true });
  const chat = page.getByRole('region', { name: 'Trợ lý Phòng trọ Thái Nguyên' });
  const input = chat.getByRole('textbox');
  const send = async (message: string) => {
    await input.fill(message);
    await input.press('Enter');
  };
  await send('Tìm phòng trọ tại Thái Nguyên');
  const nearHospital = chat.getByRole('button', { name: 'Gần Bệnh viện A', exact: true });
  await expect(nearHospital).toHaveCount(1);
  await send('tài chính 1tr');
  await expect(nearHospital).toHaveCount(2);
  await expect(chat.getByText(/chưa gồm điện nước/).last()).toBeVisible();
  await expect(chat.getByText(/Mình chưa bắt đúng ý/)).toHaveCount(0);
  await expect(chat.getByText(/chưa gồm điện nước/).last()).toBeInViewport({ ratio: 0.95 });
  await chat.screenshot({ path: `test-results/chat-budget-${test.info().project.name}.png`, animations: 'disabled' });
  await nearHospital.last().click();
  await expect(chat.getByText(/Bạn dự định ở mấy người/).last()).toBeVisible();
  await expect(chat.getByText(/đến Bệnh viện A/).first()).toBeVisible();
  await expect(chat.getByText(/BVA_TN/)).toHaveCount(0);
  await send('ở một mình');
  await expect(chat.getByText(/Bạn cần thêm tiện nghi nào/).last()).toBeVisible();
  const session = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ai-chat:p2:guest')!).sessionId);
  const { messages } = await (await page.request.get('/api/ai/chat/' + session)).json();
  const replies = messages.filter((message: any) => message.sender === 'bot');
  expect(replies).toHaveLength(4);
  expect(replies[1].rooms.some((room: any) => room.price === 1_000_000)).toBe(true);
  for (const reply of replies.slice(1)) {
    expect(reply.rooms.length).toBeGreaterThan(0);
    expect(reply.rooms.every((room: any) => room.price <= 1_000_000)).toBe(true);
  }
  expect(replies[3].structured_query).toMatchObject({ near_location: 'BVA_TN', max_price: 1_000_000, people: 1 });
});

test('AI search streams, restores history, separates widgets, and retains latest search during advice', async ({ page }) => {
  const calls: string[] = [];
  page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/api/ai/chat')) calls.push(request.postData()!); });
  await page.goto('/ai-search?q=Gần%20ICTU');
  const input = page.locator('main textarea');
  await expect(input).toHaveValue('Gần ICTU');
  expect(calls).toHaveLength(0);
  await input.fill('Gần ICTU dưới 2 triệu');
  await page.getByRole('button', { name: 'Tìm phòng bằng AI', exact: true }).click();
  await expect(page.getByText('Tiêu chí đang áp dụng', { exact: false })).toBeVisible();
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(1);
  const roomCount = await page.locator('main').getByText(/Danh sách phòng/).innerText();
  await input.fill('Thủ tục thuê phòng cần những gì?');
  await page.getByRole('button', { name: 'Tìm phòng bằng AI', exact: true }).click();
  await expect(page.locator('main [role="status"]').filter({ hasText: 'Bạn nên kiểm tra' })).toBeVisible();
  await expect(page.getByText('Đang trả lời', { exact: true })).toBeVisible();
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(2);
  await expect(page.locator('main').getByText(/Danh sách phòng/)).toHaveText(roomCount);
  expect(calls).toHaveLength(2);
  await page.reload();
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(2);
  expect(calls).toHaveLength(2);
  await expect(input).toHaveValue('');
  const stored = await page.evaluate(() => ({ page: JSON.parse(sessionStorage.getItem('ai-search:p2:guest')!), widget: sessionStorage.getItem('ai-chat:p2:guest') }));
  expect(stored.page.sessionId).toBeTruthy();
  expect(stored.widget && JSON.parse(stored.widget).sessionId).toBeFalsy();
  await page.screenshot({ path: `test-results/ai-search-${test.info().project.name}.png`, fullPage: true });
});
test('reload during a stream preserves request ID and retry creates one exchange', async ({ page }) => {
  await page.goto('/ai-search');
  await page.locator('main textarea').fill('Thủ tục thuê phòng cần những gì?');
  await page.getByRole('button', { name: 'Tìm phòng bằng AI', exact: true }).click();
  await expect(page.getByText('Đang trả lời', { exact: true })).toBeVisible();
  const before = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ai-search:p2:guest')!));
  await page.reload();
  const retry = page.getByRole('button', { name: 'Gửi lại lượt chưa hoàn tất' });
  if (await retry.isVisible()) await retry.click();
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(1);
  const history = await page.request.get(`/api/ai/chat/${before.sessionId}`);
  const messages = (await history.json()).messages;
  expect(messages).toHaveLength(2);
  expect(messages[0].client_request_id).toBe(before.pending.id);
});
test('identity switch isolates transcripts and logout waits for server confirmation', async ({ page }) => {
  await page.goto('/ai-search');
  await page.locator('main textarea').fill('Xin chào');
  await page.getByRole('button', { name: 'Tìm phòng bằng AI', exact: true }).click();
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(1);
  await page.evaluate(async () => { const { api } = await import(String('/src/services/api.ts')); await api.login('user@example.com', 'User@123'); });
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(0);
  await page.locator('main textarea').fill('Thủ tục thuê phòng cần những gì?');
  await page.getByRole('button', { name: 'Tìm phòng bằng AI', exact: true }).click();
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(1);
  await page.route('**/api/auth/logout', route => route.fulfill({ status: 503, json: { error: 'temporary' } }));
  await page.evaluate(async () => { const { logoutAuth } = await import(String('/src/services/auth.ts')); await logoutAuth().catch(() => {}); });
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(1);
  await page.unroute('**/api/auth/logout');
  await page.evaluate(async () => { const { logoutAuth } = await import(String('/src/services/auth.ts')); await logoutAuth(); });
  await expect(page.locator('main').getByText('Xin chào', { exact: true })).toBeVisible();
  const keys = await page.evaluate(() => Object.keys(sessionStorage));
  expect(keys.some(key => key.startsWith('ai-search:p2:user:'))).toBeTruthy();
  expect(await page.evaluate(() => localStorage.getItem('phongtro_tn_token'))).toBeNull();
});
test('incomplete stream keeps pending turn and reset removes draft output before fallback', async ({ page }) => {
  await page.goto('/ai-search');
  let requests = 0;
  await page.route('**/api/ai/chat', async route => {
    if (++requests === 1) await route.fulfill({ contentType: 'text/event-stream', body: 'event: delta\ndata: {"text":"Bản nháp bị ngắt"}\n\n' });
    else await route.continue();
  });
  await page.locator('main textarea').fill('Thủ tục thuê phòng cần những gì?');
  await page.getByRole('button', { name: 'Tìm phòng bằng AI', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Gửi lại lượt chưa hoàn tất' })).toBeVisible();
  const pending = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ai-search:p2:guest')!).pending);
  await page.request.post('/__test/provider', { data: { mode: 'broken' } });
  await page.getByRole('button', { name: 'Gửi lại lượt chưa hoàn tất' }).click();
  await expect(page.locator('main').getByText('Trợ lý', { exact: true })).toHaveCount(1);
  const result = await page.request.get(`/api/ai/chat/${pending.sessionId}`);
  const history = await result.json();
  expect(history.messages[0].client_request_id).toBe(pending.id);
  expect(history.messages[1].text).not.toBe('Bạn nên kiểm tra ');
  await expect(page.getByText('Bản nháp bị ngắt', { exact: true })).toHaveCount(0);
  await page.request.post('/__test/provider', { data: { mode: 'stream' } });
});
test('voice ownership prevents late recognition after reset and page cleanup leaves widget speech running', async ({ page }) => {
  await page.addInitScript(() => {
    const state: any = (window as any).__voice = { recognitions: [], spoken: [], cancellations: 0 };
    class Recognition {
      onstart?: () => void; onresult?: (event: any) => void;
      start() { state.recognitions.push(this); this.onstart?.(); }
      abort() {}
    }
    (window as any).SpeechRecognition = Recognition;
    (window as any).SpeechSynthesisUtterance = class { constructor(public text: string) {} };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak: (utterance: any) => state.spoken.push(utterance), cancel: () => state.cancellations++ } });
  });
  let calls = 0;
  page.on('request', request => { if (request.method() === 'POST' && request.url().endsWith('/api/ai/chat')) calls++; });
  await page.goto('/ai-search');
  await page.getByTitle('Nói bằng giọng nói tiếng Việt').click();
  await page.evaluate(() => { const state = (window as any).__voice; state.late = state.recognitions[0].onresult; });
  await page.locator('main').getByRole('button', { name: /Làm mới/ }).click();
  await page.evaluate(() => (window as any).__voice.late({ results: [[{ transcript: 'Tin nhắn đến muộn' }]] }));
  expect(calls).toBe(0);
  await page.getByTitle('Trò chuyện với trợ lý tìm phòng Thái Nguyên').click({ force: true });
  const read = page.getByTitle('Nghe đọc phản hồi');
  await read.first().click();
  const before = await page.evaluate(() => (window as any).__voice.cancellations);
  // Navigate within the SPA so only AiSearchContent unmounts.
  await page.evaluate(() => { history.pushState({}, '', '/compare'); dispatchEvent(new PopStateEvent('popstate')); });
  expect(await page.evaluate(() => (window as any).__voice.cancellations)).toBe(before);
});
