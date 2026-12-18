import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { aiRoomsUrl } from '../../src/utils/aiRoomsUrl.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { test, after } from 'node:test';
import { fileURLToPath } from 'node:url';

// Run with a disposable database and no live provider credentials.
if (!process.env.AI_REGRESSION_CHILD) {
  const directory = mkdtempSync(path.join(tmpdir(), 'phongtro-ai-test-'));
  const result = spawnSync(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url)], {
    stdio: 'inherit', env: {
      ...process.env, AI_REGRESSION_CHILD: '1', SQLITE_DB_PATH: path.join(directory, 'test.sqlite'),
      API_HNQ_KEY: '', GEMINI_API_KEY: '', GOOGLE_API_KEY: '', GOOGLE_GENAI_API_KEY: '',
      SUPABASE_SERVICE_ROLE_KEY: '', SUPABASE_ANON_KEY: '', JWT_SECRET: 'ai-regression-secret',
    },
  });
  rmSync(directory, { recursive: true, force: true });
  process.exit(result.status ?? 1);
}

const service = await import('../../server/ai/service.js');
const database = await import('../../server/db.js');
const criteria = await import('../../server/ai/search.js');
const { withAiDeadline } = await import('../../server/ai/deadline.js');
const { default: app } = await import('../../server/app.js');
const { createAuthSession } = await import('../../server/auth/sessions.js');
function fixtureToken(user: any) { return createAuthSession(user, { cookie() {} } as any).token; }
const { parseVietnameseQuery: parse, detectIntent } = service;

await database.ensureDatabaseConnection();
for (const room of await database.listAllRooms()) await database.deleteRoom(room.id);
const owner = (await database.getAllUsers()).find(user => user.role === 'OWNER')!;
const location = (await database.listLocations()).find(item => item.short_name === 'ICTU')!;
const base = {
  owner_id: owner.id, title: 'Phòng mẫu', price: 1200000, area: 20, address: 'Quyết Thắng, Thái Nguyên',
  latitude: location.latitude + 0.002, longitude: location.longitude, max_people: 2,
  electricity_price: 3500, water_price: 25000, internet_price: 80000, service_fee: 20000, deposit: 1000000,
  amenities: ['wifi'],
};
for (const room of [
  { id: 'a', title: 'Phòng A', price: 1200000, area: 20 },
  { id: 'b', title: 'Phòng B', price: 1500000, area: 30, max_people: 3, amenities: ['air_conditioner'] },
  { id: 'c', title: 'Phòng C', price: 2000000, area: 35, max_people: 4, amenities: ['air_conditioner', 'wifi'] },
  { id: 'pending', price: 1000000, status: 'pending', amenities: ['air_conditioner'] },
  { id: 'rented', price: 800000, status: 'rented' },
  { id: 'hidden', price: 700000, status: 'hidden' },
  { id: 'no-gps', price: 900000, latitude: null, longitude: null, max_people: 1, amenities: ['air_conditioner', 'wifi'] },
  { id: 'far', price: 1800000, latitude: location.latitude + 0.2, amenities: ['air_conditioner', 'wifi'] },
  { id: 'female', title: 'Phòng nữ', price: 1400000, area: 24, max_people: 3, gender_requirement: 'female_only', amenities: ['air_conditioner', 'wifi'] },
]) await database.createRoom({ ...base, ...room } as any);

const http = app.listen(0, '127.0.0.1');
await new Promise<void>(resolve => http.once('listening', resolve));
const address = http.address() as { port: number };
const origin = `http://127.0.0.1:${address.port}`;
after(async () => {
  http.closeAllConnections();
  await new Promise<void>(resolve => http.close(() => resolve()));
});

async function request(endpoint: string, body?: unknown, token?: string, method = 'POST') {
  const result = await fetch(`${origin}${endpoint}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: result.status, data: await result.json() as any };
}

test('intent handles compound requests, origin city and directions before ordinals', () => {
  assert.equal(detectIntent('Xin chào, tìm phòng gần ICTU dưới 2 triệu'), 'ROOM_SEARCH');
  assert.equal(detectIntent('Tôi từ Hà Nội lên học ICTU, tìm phòng gần trường'), 'ROOM_SEARCH');
  assert.equal(detectIntent('Tìm phòng tại Hà Nội'), 'OUT_OF_SCOPE');
  assert.equal(detectIntent('Chỉ đường đến phòng thứ 2'), 'DIRECTIONS_REQUEST');
  assert.equal(detectIntent('Xin chào'), 'GREETING');
  assert.equal(detectIntent('Tôi đang buồn'), 'GENERAL_CONVERSATION');
});

test('natural Vietnamese occupancy, negation, nearest radius and initial budget parse without losing context', async () => {
  const { peopleReply, additionalPeopleCount } = await import('../../server/ai/conversation.js');
  const peopleCases: Array<[string, number]> = [
    ['Tôi ở một mình thôi, ngân sách vẫn vậy', 1], ['hai đứa mình ở chung', 2],
    ['Tôi ở cùng người yêu', 2], ['Tôi và hai người bạn nữa', 3], ['Bọn tôi có bốn người', 4],
    ['toi o mot minh thoi, ngan sach van vay', 1],
  ];
  for (const [text, count] of peopleCases) {
    assert.equal(peopleReply(text), count, text);
    assert.equal(detectIntent(text), 'ROOM_SEARCH', text);
  }
  assert.equal(additionalPeopleCount('Bớt một người'), -1);
  assert.equal(additionalPeopleCount('Thêm một người'), 1);
  const context = parse('Tôi ở một mình thôi, ngân sách vẫn vậy', { near_location: 'ICTU', max_price: 2_000_000, amenities: ['wifi'] });
  assert.equal(context.people, 1);
  assert.equal(context.near_location, 'ICTU');
  assert.equal(context.max_price, 2_000_000);
  assert.deepEqual(context.amenities, ['wifi']);
  const negated = parse('Tôi không muốn ở ký túc xá, chỉ muốn phòng trọ khép kín');
  assert.equal(negated.room_type, 'tro_khep_kin');
  assert.deepEqual(parse('Không cần điều hòa').amenities, []);
  assert.deepEqual(parse('Không muốn phòng có điều hòa').excluded_amenities, ['air_conditioner']);
  assert.deepEqual(parse('Phải có điều hòa').amenities, ['air_conditioner']);
  assert.deepEqual(parse('Có điều hòa nếu được').preferred_amenities, ['air_conditioner']);
  assert.equal(parse('Tìm phòng gần ICTU, tối đa 500m').max_distance_km, 0.5);
  assert.equal(parse('Tôi muốn ở gần trường nhất').sort_preference, 'nearest');
  assert.equal(detectIntent('Tôi muốn ở gần trường nhất, cách tối đa 500m'), 'ROOM_SEARCH');
  const nearest = parse('Tôi muốn ở gần trường nhất, cách tối đa 500m');
  assert.equal(nearest.max_distance_km, 0.5);
  assert.equal(nearest.sort_preference, 'nearest');
  const initial = parse('Tôi chỉ có 4 triệu để đóng cả tiền cọc và tháng đầu tiên. Có phòng nào phù hợp không?');
  assert.equal(initial.budget_scope, 'initial');
  assert.equal(initial.monthly_budget, 4_000_000);
});

test('multi-turn occupancy update keeps the previous ICTU and rent ceiling filters', async () => {
  const first = await request('/api/ai/chat', { message: 'Tìm phòng gần ICTU dưới 2 triệu' });
  assert.equal(first.data.structured_query.near_location, 'ICTU');
  assert.equal(first.data.structured_query.max_price, 2_000_000);
  const second = await request('/api/ai/chat', { message: 'Tôi ở cùng người yêu', session_id: first.data.session_id });
  assert.equal(second.data.intent, 'ROOM_SEARCH');
  assert.equal(second.data.structured_query.people, 2);
  assert.equal(second.data.structured_query.near_location, 'ICTU');
  assert.equal(second.data.structured_query.max_price, 2_000_000);
  assert.match(second.data.reply_text, /2 người/);
});

test('cost follow-up retains selected room and recalculates a changed electricity amount', async () => {
  const source = await database.getRoomById('a');
  assert.ok(source);
  const room = await database.createRoom({ ...source!, id: 'cost-followup-fixture', title: 'Phòng tính chi phí', price: 1_200_000, electricity_price: 3_200, water_price: 20_000, internet_price: 50_000, service_fee: 20_000, deposit: 1_000_000 });
  const context = { selected_room_id: room.id, last_rooms: [{ id: room.id }], structured_query: { province: 'Thái Nguyên', amenities: [], people: 2, electricity_kwh: 100 } };
  const first = await service.executeChatResponse('Tính tổng chi phí phòng này', context);
  assert.match(first.reply_text, /1\.630\.000 đ/);
  const followup = await service.executeChatResponse('Nếu chỉ dùng 60 số điện thì sao?', { ...context, structured_query: first.structured_query }, [
    { role: 'user', content: 'Tính tổng chi phí phòng này' }, { role: 'assistant', content: first.reply_text },
  ]);
  assert.equal(followup.structured_query.electricity_kwh, 60);
  assert.match(followup.reply_text, /1\.502\.000 đ/);
  assert.match(followup.reply_text, /751\.000 đ\/người/);
  const estimate = criteria.estimateRoomCost(room, { province: 'Thái Nguyên', amenities: [], people: 2, electricity_kwh: 60 });
  assert.equal(estimate.total, 1_502_000);
  assert.equal(estimate.per_person, 751_000);
  await database.deleteRoom(room.id);
});

test('viewing request is identified without falsely claiming a booking', async () => {
  assert.equal(detectIntent('Tôi muốn đặt lịch xem phòng vào ngày mai'), 'VIEWING_REQUEST');
  const response = await request('/api/ai/chat', { message: 'Tôi muốn đặt lịch xem phòng vào ngày mai' });
  assert.match(response.data.reply_text, /muốn xem phòng nào/i);
  assert.doesNotMatch(response.data.reply_text, /đã đặt lịch thành công/i);
});

test('unsupported listing criteria are not silently dropped and old landmark is cleared explicitly', async () => {
  const started = await request('/api/ai/chat', { message: 'Tìm phòng gần ICTU dưới 2 triệu' });
  const moved = await request('/api/ai/chat', { message: 'Tôi muốn ở khu Tân Thịnh chứ không cần gần ICTU nữa', session_id: started.data.session_id });
  assert.equal(moved.data.structured_query.near_location, undefined);
  assert.equal(moved.data.structured_query.address_area, 'Tân Thịnh');
  assert.deepEqual(moved.data.rooms, []);
  const extra = await request('/api/ai/chat', { message: 'Có phòng nào có gác xép không?' });
  assert.deepEqual(extra.data.rooms, []);
  assert.match(extra.data.reply_text, /chưa tìm thấy tin nào có mô tả xác nhận gác xép/i);
});

test('generic rental requests ask for location and budget without listing every room', async () => {
  const result = await request('/api/ai/chat', { message: 'Tôi muốn thuê trọ' });
  assert.equal(result.status, 200);
  assert.equal(result.data.intent, 'ROOM_SEARCH');
  assert.deepEqual(result.data.rooms, []);
  assert.deepEqual(result.data.suggest_rooms, []);
  assert.equal(result.data.pending_question.kind, 'location');
  assert.match(result.data.reply_text, /khu vực.*ngân sách/i);
  const refined = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu', session_id: result.data.session_id });
  assert.equal(refined.data.structured_query.near_location, 'ICTU');
  assert.equal(refined.data.structured_query.max_price, 2_000_000);
  assert.ok(refined.data.rooms.every((room: any) => room.price < 2_000_000));
  assert.equal(refined.data.pending_question.kind, 'people');
  const occupancyAndAmenity = await request('/api/ai/chat', {
    message: 'Có 2 người và cần điều hòa', session_id: result.data.session_id,
  });
  assert.equal(occupancyAndAmenity.data.intent, 'ROOM_SEARCH');
  assert.equal(occupancyAndAmenity.data.structured_query.near_location, 'ICTU');
  assert.equal(occupancyAndAmenity.data.structured_query.max_price, 2_000_000);
  assert.equal(occupancyAndAmenity.data.structured_query.people, 2);
  assert.ok(occupancyAndAmenity.data.structured_query.amenities.includes('air_conditioner'));
  assert.doesNotMatch(occupancyAndAmenity.data.reply_text, /Bạn đang muốn hỏi phòng nào/);
});

test('feature searches in accented and unaccented Vietnamese are distinct from room facts', async () => {
  for (const text of ['Có phòng nào có điều hòa không?', 'co phong nao co dh ko']) {
    assert.equal(detectIntent(text), 'ROOM_SEARCH', text);
    const result = await request('/api/ai/chat', { message: text });
    assert.equal(result.data.intent, 'ROOM_SEARCH');
    assert.ok(result.data.rooms.length > 0, text);
    assert.ok(result.data.rooms.every((room: any) => room.amenities.includes('air_conditioner')), text);
    assert.equal(result.data.pending_question.kind, 'location');
  }
  assert.equal(detectIntent('Phòng này có điều hòa không?'), 'ROOM_DETAIL_REQUEST');
  const specific = await service.executeChatResponse('Phòng này có điều hòa không?', { selected_room_id: 'a', last_rooms: [{ id: 'a' }] });
  assert.equal(specific.intent, 'ROOM_DETAIL_REQUEST');
  assert.match(specific.reply_text, /chưa ghi nhận điều hòa/i);
});

test('suggested cost and filter chips execute backend actions and preserve other criteria', async () => {
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu có điều hòa' });
  const cost = first.data.actions.find((item: any) => item.action.type === 'room_question' && item.action.topic === 'cost');
  assert.ok(cost);
  const costReply = await request('/api/ai/chat', { message: cost.label, action: cost.action, session_id: first.data.session_id });
  assert.match(costReply.data.reply_text, /Tổng ước tính/);

  const clearPrice = first.data.actions.find((item: any) => item.action.type === 'clear_filter' && item.action.filter.field === 'max_price');
  assert.ok(clearPrice);
  const cleared = await request('/api/ai/chat', { message: clearPrice.label, action: clearPrice.action, session_id: first.data.session_id });
  assert.equal(cleared.data.structured_query.max_price, undefined);
  assert.equal(cleared.data.structured_query.near_location, 'ICTU');
  assert.deepEqual(cleared.data.structured_query.amenities, ['air_conditioner']);
  assert.ok(cleared.data.rooms.every((room: any) => room.amenities.includes('air_conditioner')));
});

test('natural occupancy phrases parse in accented and unaccented Vietnamese and refine existing search', async () => {
  const existing = { near_location: 'ICTU', max_distance_km: 3, max_price: 2_000_000, amenities: ['wifi'], province: 'Thái Nguyên' };
  const examples: Array<[string, number]> = [
    ['Tôi ở một mình', 1], ['toi o mot minh', 1],
    ['Tôi ở cùng một người bạn nữa', 2], ['toi o cung mot nguoi ban nua', 2],
    ['Tôi ở cùng người yêu', 2], ['toi o cung nguoi yeu', 2],
    ['Hai đứa mình ở chung', 2], ['hai dua minh o chung', 2],
    ['Tôi và hai người bạn', 3], ['toi va hai nguoi ban', 3],
    ['Bọn mình có bốn người', 4], ['bon minh co bon nguoi', 4],
    ['Mình ở cùng một bạn', 2], ['minh o cung mot ban', 2],
    ['mk o cung ny', 2], ['2 dua mk o chung', 2],
    ['t va 2 bn', 3], ['bon mk co 4ng', 4],
  ];
  for (const [text, people] of examples) {
    assert.equal(parse(text, existing).people, people, text);
    const result = await service.executeChatResponse(text, { structured_query: existing as any });
    assert.equal(result.intent, 'ROOM_SEARCH', text);
    assert.equal(result.structured_query.people, people, text);
    assert.equal(result.structured_query.near_location, 'ICTU', text);
    assert.equal(result.structured_query.max_price, 2_000_000, text);
    assert.deepEqual(result.structured_query.amenities, ['wifi'], text);
    assert.ok(result.rooms.every(room => room.max_people >= people), text);
    assert.ok(result.reply_text.includes(String(people)), text);
  }
});

test('adding a person increments known occupancy once and asks when the base count is unknown', async () => {
  const context = { structured_query: { near_location: 'ICTU', max_distance_km: 3, max_price: 2_000_000, amenities: ['wifi'], people: 2 } as any };
  const added = await service.executeChatResponse('Thêm một người nữa', context);
  assert.equal(added.intent, 'ROOM_SEARCH');
  assert.equal(added.structured_query.people, 3);
  assert.equal(added.structured_query.near_location, 'ICTU');
  assert.equal(added.structured_query.max_price, 2_000_000);
  assert.deepEqual(added.structured_query.amenities, ['wifi']);
  assert.ok(added.rooms.every(room => room.max_people >= 3));
  assert.ok(added.reply_text.includes('3'));
  const abbreviated = await service.executeChatResponse('them 1 ng nua', context);
  assert.equal(abbreviated.intent, 'ROOM_SEARCH');
  assert.equal(abbreviated.structured_query.people, 3);

  const unknown = await service.executeChatResponse('Thêm một người nữa', { structured_query: { near_location: 'ICTU', max_price: 2_000_000, amenities: ['wifi'] } as any });
  assert.equal(unknown.intent, 'ROOM_SEARCH');
  assert.equal(unknown.structured_query.people, undefined);
  assert.equal(unknown.pending_question?.kind, 'people');
  assert.deepEqual(unknown.rooms, []);
});

test('replayed additive occupancy request is idempotent', async () => {
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu cho 2 người có wifi' });
  const payload = { session_id: first.data.session_id, client_request_id: randomUUID(), message: 'Thêm một người nữa' };
  const added = await request('/api/ai/chat', payload);
  const replay = await request('/api/ai/chat', payload);
  assert.equal(added.data.structured_query.people, 3);
  assert.equal(replay.data.structured_query.people, 3);
  assert.deepEqual(replay.data.structured_query, added.data.structured_query);
});

test('price operators survive follow-ups and update on explicit new bounds', () => {
  const first = parse('Gần ICTU dưới 2 triệu');
  const next = parse('Thêm wifi', first);
  assert.equal(next._price_strict_lt, true);
  assert.equal(next.near_location, 'ICTU');
  assert.equal(parse('Tối đa 2 triệu', next)._price_strict_lt, undefined);
  assert.equal(parse('Giá dưới 1.500.000đ').max_price, 1500000);
  assert.equal(parse('Có phòng rẻ hơn không?', { max_price: 900000 }).max_price, 900000);
});

test('amenity removal, exclusion and preferences have separate meanings', () => {
  assert.deepEqual(parse('Không cần wifi', { amenities: ['wifi'] }).amenities, []);
  assert.deepEqual(parse('Bỏ tiêu chí air_conditioner', { amenities: ['air_conditioner'] }).amenities, []);
  const next = parse('Không có điều hòa, ưu tiên wifi');
  assert.deepEqual(next.amenities, []);
  assert.deepEqual(next.excluded_amenities, ['air_conditioner']);
  assert.deepEqual(next.preferred_amenities, ['wifi']);
  assert.deepEqual(parse('Không cần điều hòa và wifi', { amenities: ['air_conditioner', 'wifi'] }).amenities, []);
  assert.deepEqual(parse('Ưu tiên điều hòa và wifi').preferred_amenities, ['air_conditioner', 'wifi']);
});

test('area units, explicit distance, hospital and clearing constraints', () => {
  assert.equal(parse('Phòng dưới 20 mét vuông').max_distance_km, undefined);
  assert.equal(parse('Phòng dưới 20 mét vuông').max_area, 20);
  assert.equal(parse('Phòng rộng 25,5m², đi bộ tối đa 1km').max_distance_km, 1);
  assert.equal(parse('Gần bệnh viện A').near_location, 'BVA_TN');
  assert.equal(parse('Không giới hạn mức giá tối đa', { max_price: 2000000 }).max_price, undefined);
  assert.equal(parse('Bỏ khoảng cách', { near_location: 'ICTU', max_distance_km: 3 }).max_distance_km, undefined);
  assert.equal(parse('Tìm mới gần ICTU', { max_price: 2000000 }).near_location, 'ICTU');
  assert.equal(parse('Tìm mới gần ICTU', { max_price: 2000000 }).max_price, undefined);
  assert.equal(parse('Tính 100 kWh điện', { max_price: 2000000, _price_strict_lt: true })._price_strict_lt, true);
});

test('mandatory filters exclude wrong amenities, area, price boundary, missing GPS and unpublished rooms', async () => {
  const result = await service.executeAiRoomSearch('Tìm phòng gần ICTU dưới 2 triệu, có điều hòa, rộng tối thiểu 25m²');
  assert.deepEqual(result.rooms.map(room => room.id), ['b']);
  assert.ok(result.rooms[0].match_reasons.some(reason => reason.includes('điều hòa')));
  const list = await database.listRoomsForSearch({});
  assert.ok(list.every(room => room.status === 'available'));
  const noWifi = await service.executeAiRoomSearch('Gần ICTU không có wifi');
  assert.deepEqual(noWifi.rooms.map(room => room.id), ['b']);
});

test('occupancy, gender and budget use recorded fees and stated assumptions', async () => {
  const query = parse('Tìm phòng gần ICTU cho 3 người, tổng cả điện nước dưới 3 triệu');
  assert.equal(query.max_price, undefined);
  assert.equal(query.monthly_budget, 3000000);
  const changedBudget = parse('Tăng lên tối đa 4 triệu', query);
  assert.equal(changedBudget.monthly_budget, 4000000);
  assert.equal(changedBudget.max_price, undefined);
  const result = await service.executeAiRoomSearch('Tìm phòng gần ICTU cho 3 người, tổng cả điện nước dưới 3 triệu');
  assert.ok(result.rooms.length > 0);
  assert.ok(result.rooms.every(room => room.max_people >= 3 && room.cost_estimate.total < 3000000));
  const room = (await database.getRoomById('b'))!;
  const costs = criteria.estimateRoomCost(room, { province: 'Thái Nguyên', amenities: [], people: 3, electricity_kwh: 100 });
  assert.equal(costs.total, 1500000 + 350000 + 75000 + 80000 + 20000);
  assert.equal(costs.per_person, 675000);
  const female = await service.executeAiRoomSearch('Tìm phòng gần ICTU cho nam, có điều hòa');
  assert.ok(female.rooms.every(room => room.gender_requirement !== 'female_only'));
});

test('chat exchange rolls back context and messages on partial write failure', async () => {
  const first = await request('/api/ai/chat', { message: 'Xin chào' });
  const session = (await database.getChatSession(first.data.session_id))!;
  const messages = await database.getChatMessages(session.id);
  const changed = structuredClone(session);
  changed.context.structured_query = { province: 'Thái Nguyên', amenities: ['wifi'] };
  assert.throws(() => database.saveChatExchange(changed, [
    { id: 'would-be-saved', sender: 'user', text: 'test', created_at: new Date().toISOString() },
    { id: messages[0].id, sender: 'bot', text: 'duplicate', created_at: new Date().toISOString() },
  ]));
  assert.deepEqual((await database.getChatSession(session.id))!.context, session.context);
  assert.equal((await database.getChatMessages(session.id)).length, messages.length);
});

test('zero stored utility fees remain zero', async () => {
  const zero = await database.createRoom({ ...base, id: 'zero-fees', electricity_price: 0, water_price: 0, internet_price: 0 });
  assert.equal(criteria.estimateRoomCost(zero, { province: 'Thái Nguyên', amenities: [] }).total, base.price + base.service_fee);
  await database.deleteRoom(zero.id);
});

test('clarification covers incompatible limits, missing landmark and per-person occupancy', async () => {
  assert.match((await service.executeAiRoomSearch('Dưới 2km')).reply_text, /địa điểm/);
  assert.match((await service.executeAiRoomSearch('Tìm phòng từ 3tr đến 2tr')).reply_text, /mâu thuẫn/);
  assert.match((await service.executeAiRoomSearch('Tìm phòng tổng mỗi người dưới 1 triệu')).reply_text, /mấy người/);
  assert.match((await service.executeAiRoomSearch('Tìm phòng 100k/ngày')).reply_text, /theo tháng/);
});

test('no-result advice reports actual mismatches and labels each alternative', async () => {
  const result = await service.executeAiRoomSearch('Tìm phòng gần ICTU dưới 2 triệu có thang máy');
  assert.equal(result.total_matched, 0);
  assert.ok(result.suggest_rooms.length > 0);
  assert.ok(result.suggest_rooms.every(room => room.unmet_criteria.includes('Thiếu thang máy')));
  assert.match(result.reply_text, /thang máy/);
  assert.doesNotMatch(result.reply_text, /không đủ|thấp nhất 900|5 sao|Inverter/);
});

test('API preserves criteria, applies structured clearing, references room 2 and resets', async () => {
  const first = await request('/api/ai/chat', { message: 'Xin chào, tìm phòng gần ICTU dưới 2 triệu' });
  assert.equal(first.status, 200);
  const id = first.data.session_id;
  assert.match(id, /^[\da-f-]{36}$/);
  const next = await request('/api/ai/chat', { message: 'Thêm điều hòa', session_id: id });
  assert.equal(next.data.structured_query._price_strict_lt, true);
  assert.ok(next.data.rooms.every((room: any) => room.amenities.includes('air_conditioner') && room.price < 2000000));
  const clear = await request('/api/ai/chat', { message: 'Bỏ điều hòa', session_id: id, clear_filter: { field: 'amenity', value: 'air_conditioner' } });
  assert.deepEqual(clear.data.structured_query.amenities, []);
  assert.equal(clear.data.structured_query.max_price, 2000000);
  const detail = await request('/api/ai/chat', { message: 'Cho xem phòng thứ 2', session_id: id });
  assert.equal(detail.data.rooms[0].id, clear.data.rooms[1].id);
  const directions = await request('/api/ai/chat', { message: 'Chỉ đường đến phòng thứ 2', session_id: id });
  assert.match(directions.data.reply_text, /google\.com\/maps/);
  assert.equal(directions.data.rooms[0].id, clear.data.rooms[1].id);
  const selected = await request('/api/ai/chat', { message: 'Phòng này có wifi không?', session_id: id });
  assert.equal(selected.data.rooms[0].id, detail.data.rooms[0].id);
  const cheaper = await request('/api/ai/chat', { message: 'Rẻ hơn nữa', session_id: id });
  assert.ok(cheaper.data.structured_query.max_price <= Math.min(...clear.data.rooms.map((room: any) => room.price)));
  assert.ok(cheaper.data.rooms.every((room: any) => room.price < cheaper.data.structured_query.max_price));
  assert.equal((await request(`/api/ai/chat/${id}`, undefined, undefined, 'DELETE')).status, 200);
  assert.equal(await database.getChatSession(id), null);
});

test('API serializes concurrent context updates for the same session', async () => {
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu' });
  const id = first.data.session_id;
  await Promise.all(['Thêm điều hòa', 'Thêm máy giặt'].map(message => request('/api/ai/chat', { message, session_id: id })));
  const session = await database.getChatSession(id);
  assert.deepEqual(new Set(session!.context.structured_query.amenities), new Set(['air_conditioner', 'washing_machine']));
  assert.equal(session!.context.structured_query._price_strict_lt, true);
});

test('API enforces session ownership and validates incoming messages and clear commands', async () => {
  const token = fixtureToken(owner);
  const first = await request('/api/ai/chat', { message: 'Xin chào' }, token);
  const id = first.data.session_id;
  assert.equal((await request('/api/ai/chat', { message: 'Thêm wifi', session_id: id })).status, 403);
  assert.equal((await request(`/api/ai/chat/${id}`, undefined, undefined, 'DELETE')).status, 403);
  assert.equal((await request('/api/ai/chat', { message: 'a'.repeat(2001) })).status, 400);
  assert.equal((await request('/api/ai/chat', { message: 'Tìm phòng', clear_filter: { field: '__proto__' } })).status, 400);
  assert.equal((await request('/api/ai/search', { query: 42 })).status, 400);
});

test('legacy one-shot API works and removed rooms do not shift ordinal references', async () => {
  assert.equal((await request('/api/ai/search', { query: 'Gần ICTU dưới 2 triệu' })).status, 200);
  const rooms = [{ id: 'a' }, { id: 'b' }];
  await database.updateRoom('a', { status: 'hidden' });
  const first = await service.executeChatResponse('Cho xem phòng thứ 1', { last_rooms: rooms });
  assert.equal(first.rooms.length, 0);
  const second = await service.executeChatResponse('Cho xem phòng thứ 2', { last_rooms: rooms });
  assert.equal(second.rooms[0].id, 'b');
  const named = await service.executeChatResponse('Chỉ đường đến Phòng C', { last_rooms: rooms });
  assert.equal(named.rooms[0].id, 'c');
  await database.updateRoom('a', { status: 'available' });
});

test('P0 remembers the budget while clarifying rental period', async () => {
  const first = await request('/api/ai/chat', { message: 'Tôi có 100k thuê phòng được không?' });
  assert.equal(first.data.pending_question.kind, 'rental_period');
  assert.equal(first.data.structured_query.max_price, 100000);
  const next = await request('/api/ai/chat', { message: 'Theo tháng', session_id: first.data.session_id });
  assert.equal(next.data.structured_query.max_price, 100000);
  assert.equal(next.data.structured_query.rental_period, 'month');
  assert.equal(next.data.total_matched, 0);
  const daily = await request('/api/ai/chat', { message: 'Tìm phòng 100k/ngày' });
  assert.equal(daily.data.pending_question.kind, 'rental_period');
  const monthly = await request('/api/ai/chat', { message: 'Có', session_id: daily.data.session_id });
  assert.equal(monthly.data.structured_query.max_price, 100000);
  assert.equal(monthly.data.structured_query.rental_period, 'month');
});

test('P0 consumes short numeric and Vietnamese answers to the pending question', async () => {
  for (const answer of ['2', 'hai người']) {
    const first = await request('/api/ai/chat', { message: 'Tìm phòng tổng mỗi người dưới 1 triệu' });
    assert.equal(first.data.pending_question.kind, 'people');
    const next = await request('/api/ai/chat', { message: answer, session_id: first.data.session_id });
    assert.equal(next.data.structured_query.people, 2);
    assert.equal(next.data.structured_query.monthly_budget, 1000000);
    assert.doesNotMatch(next.data.reply_text, /ở mấy người/);
    assert.equal(next.data.pending_question.kind, 'location');
    const outside = await request('/api/ai/chat', { message: 'Hà Nội', session_id: first.data.session_id });
    assert.equal(outside.data.intent, 'OUT_OF_SCOPE');
    assert.equal(outside.data.rooms.length, 0);
    const location = await request('/api/ai/chat', { message: 'ICTU', session_id: first.data.session_id });
    assert.equal(location.data.structured_query.near_location, 'ICTU');
    assert.equal(location.data.structured_query.people, 2);
  }
  const first = await request('/api/ai/chat', { message: 'Gần ICTU' });
  assert.equal(first.data.pending_question.kind, 'budget');
  const next = await request('/api/ai/chat', { message: '2,5', session_id: first.data.session_id });
  assert.equal(next.data.structured_query.max_price, 2500000);
  assert.equal(next.data.structured_query.near_location, 'ICTU');
  const rawBudget = await request('/api/ai/chat', { message: 'Gần ICTU' });
  const currency = await request('/api/ai/chat', { message: '2000000', session_id: rawBudget.data.session_id });
  assert.equal(currency.data.structured_query.max_price, 2000000);
});

test('chat applies a rent ceiling after showing a list and keeps alternatives separate', async () => {
  const first = await request('/api/ai/chat', { message: 'Tìm phòng trọ tại Thái Nguyên' });
  const session_id = first.data.session_id;
  assert.ok(first.data.rooms.some((room: any) => room.price > 1_000_000));
  const { data } = await request('/api/ai/chat', { session_id, message: 'tài chính 1tr' });
  assert.equal(data.intent, 'ROOM_SEARCH');
  assert.equal(data.structured_query.max_price, 1_000_000);
  assert.equal(data.structured_query.monthly_budget, undefined);
  assert.deepEqual(data.rooms.map((r: any) => r.id), ['no-gps']);
  assert.match(data.reply_text, /tối đa \*\*1 triệu\/tháng\*\*, chưa gồm điện nước/);
  assert.equal(data.pending_question.kind, 'location');
  assert.equal(data.reply_text.match(/\?/g)?.length, 1);
  const nearby = await request('/api/ai/chat', { session_id, message: 'gần ICTU' });
  assert.equal(nearby.data.structured_query.max_price, 1_000_000);
  assert.equal(nearby.data.total_matched, 0);
  assert.deepEqual(nearby.data.rooms, []);
  assert.match(nearby.data.reply_text, /Phương án tham khảo/);
  assert.ok(nearby.data.suggest_rooms.length > 0);
  assert.ok(nearby.data.suggest_rooms.every((r: any) => r.unmet_criteria.length));
});

test('short budget statements work with accents, compound amounts, rent and utilities', async () => {
  const previous = await service.executeChatResponse('Gần ICTU dưới 2 triệu');
  for (const message of ['tài chính 1tr5', 'tai chinh 1tr5', 'ngân sách của mình là 1,5 triệu', '1tr5',
    '1,5 triệu/tháng', 'em chỉ có 1 củ 5', 'budget 1500k', 'mình có 1.500.000đ', 'giá 1tr5']) {
    const result = await service.executeChatResponse(message, previous);
    assert.equal(result.intent, 'ROOM_SEARCH', message);
    assert.equal(result.structured_query.near_location, 'ICTU', message);
    assert.equal(result.structured_query.max_price, 1_500_000, message);
    assert.ok(!result.structured_query._price_strict_lt, message);
    assert.ok(result.rooms.some(room => room.price === 1_500_000), message);
    assert.ok(result.rooms.every(room => room.price <= 1_500_000), message);
    assert.equal(result.pending_question?.kind, 'people', message);
    assert.equal(result.reply_text.match(/\?/g)?.length, 1, message);
  }
  const strict = await service.executeChatResponse('tài chính dưới 1tr5', previous);
  assert.ok(strict.rooms.length && strict.rooms.every(room => room.price < 1_500_000));
  const reset = parse('tài chính 1tr', parse('gần ICTU tầm 2 triệu có wifi'));
  assert.equal(reset.min_price, undefined);
  assert.equal(reset.max_price, 1_000_000);
  assert.deepEqual(reset.amenities, ['wifi']);
  assert.equal(parse('tài chính 1tr 2 người').max_price, 1_000_000);
  assert.equal(parse('tài chính 1m').max_price, 1_000_000);
  const total = await service.executeChatResponse('tài chính 1tr5 cả điện nước');
  assert.equal(total.structured_query.budget_scope, 'total');
  assert.equal(total.structured_query.monthly_budget, 1_500_000);
  assert.ok(total.rooms.every(room => room.cost_estimate.total <= 1_500_000));
  assert.doesNotMatch(total.reply_text, /chưa gồm/);
  const rent = await service.executeChatResponse('tài chính 1tr chưa gồm điện nước', total);
  assert.equal(rent.structured_query.monthly_budget, undefined);
  assert.equal(rent.structured_query.max_price, 1_000_000);
  const split = await service.executeChatResponse('1tr/người');
  assert.equal(split.structured_query.budget_scope, 'per_person');
  assert.equal(split.pending_question?.kind, 'people');
  for (const [answer, count] of [['ở một mình', 1], ['em ở 2 người', 2], ['ở ghép hai người', 2]] as const) {
    const result = await service.executeChatResponse(answer, split);
    assert.equal(result.structured_query.people, count, answer);
    assert.equal(result.structured_query.monthly_budget, 1_000_000, answer);
  }
});

test('Vietnamese written-number budgets parse as exact VND limits, including without an LLM', async () => {
  const cases: Array<[string, number]> = [
    ['Tìm phòng gần ICTU giá dưới hai triệu', 2_000_000],
    ['Tìm phòng dưới hai triệu rưỡi', 2_500_000],
    ['Tìm phòng giá một triệu tám', 1_800_000],
    ['Tìm phòng giá 1 triệu 500 nghìn', 1_500_000],
    ['tim phong gia duoi hai trieu', 2_000_000],
    ['Tìm phòng dưới 1tr8', 1_800_000],
  ];
  for (const [text, expected] of cases) {
    const parsed = parse(text);
    assert.equal(parsed.max_price, expected, text);
    assert.equal(Boolean(parsed._price_strict_lt), /dưới|duoi/.test(text), text);
  }
  const fallback = await service.analyzeQueryWithGemini('Tìm phòng gần ICTU giá dưới hai triệu');
  assert.equal(fallback.max_price, 2_000_000);
  assert.equal(fallback.near_location, 'ICTU');
  const result = await service.executeAiRoomSearch('Tìm phòng gần ICTU giá dưới hai triệu');
  assert.equal(result.structured_query.max_price, 2_000_000);
  assert.equal(result.structured_query.near_location, 'ICTU');
  assert.ok(result.rooms.every(room => room.price < 2_000_000));
});

test('starting a new search clears old filters before applying new criteria', async () => {
  const context = { structured_query: {
    province: 'Thái Nguyên', near_location: 'ICTU', max_distance_km: 0.5, max_price: 1_000_000,
    amenities: ['air_conditioner'], room_type: 'ktx', people: 2,
  }, last_rooms: [{ id: 'a' }] } as any;
  const result = await service.executeChatResponse('Bắt đầu tìm phòng mới gần TNUT dưới 2 triệu', context);
  assert.equal(result.intent, 'ROOM_SEARCH');
  assert.equal(result.structured_query.near_location, 'TNUT');
  assert.equal(result.structured_query.max_price, 2_000_000);
  assert.equal(result.structured_query.max_distance_km, 3);
  assert.deepEqual(result.structured_query.amenities, []);
  assert.equal(result.structured_query.room_type, undefined);
  assert.equal(result.structured_query.people, undefined);
});

test('ward and neighborhood searches match only recorded room addresses', async () => {
  const areaRoom = await database.createRoom({
    ...base, id: 'tan-thinh-address-fixture', title: 'Phòng tại Tân Thịnh', price: 1_700_000,
    address: 'Số 99 Đường Tân Thịnh, Phường Tân Thịnh, TP. Thái Nguyên', ward: 'Phường Tân Thịnh', street: 'Đường Tân Thịnh',
  });
  try {
    const query = parse('Tìm phòng ở phường Tân Thịnh');
    assert.equal(query.address_area, 'Tân Thịnh');
    const result = await service.executeAiRoomSearch('Tìm phòng ở phường Tân Thịnh');
    assert.ok(result.rooms.some(room => room.id === areaRoom.id));
    assert.ok(result.rooms.every(room => /tân thịnh/i.test(room.address)));
    const missing = await service.executeAiRoomSearch('Tìm phòng ở xã Không Có Trong Tin');
    assert.equal(missing.total_matched, 0);
    assert.equal(missing.rooms.length, 0);
  } finally {
    await database.deleteRoom(areaRoom.id);
  }
});

test('initial cash budget is displayed as deposit plus first-month costs, not monthly rent', async () => {
  const query = parse('Tìm phòng có ngân sách ban đầu 4 triệu gồm tiền cọc và tháng đầu tiên');
  assert.equal(query.budget_scope, 'initial');
  assert.equal(query.monthly_budget, 4_000_000);
  const result = await service.executeAiRoomSearch('Tìm phòng có ngân sách ban đầu 4 triệu gồm tiền cọc và tháng đầu tiên');
  assert.match(result.reply_text, /chi phí ban đầu/i);
  assert.match(result.reply_text, /tiền thuê.*\/tháng/i);
  assert.match(result.reply_text, /tiền cọc/i);
  assert.match(result.reply_text, /tổng.*ban đầu/i);
  assert.doesNotMatch(result.reply_text, /ngân sách ban đầu[^.]*4 triệu\/tháng/i);
});

test('rooms that miss mandatory criteria are labeled as reference options, never suitable matches', async () => {
  const result = await service.executeAiRoomSearch('Tìm phòng dưới 1 triệu có điều hòa gần ICTU');
  assert.equal(result.rooms.length, 0);
  assert.ok(result.suggest_rooms.length > 0);
  for (const room of result.suggest_rooms) {
    assert.ok(room.unmet_criteria.length > 0);
    assert.ok(room.match_reasons.some(reason => /phương án tham khảo/i.test(reason)));
    assert.ok(room.match_reasons.every(reason => !/phòng phù hợp/i.test(reason)));
  }
  assert.match(result.reply_text, /Phương án tham khảo/i);
});

test('chat accepts location names, legacy codes and every location chip with a budget', async () => {
  const start = await service.executeChatResponse('tài chính 1tr');
  const locations = await database.listLocations();
  assert.equal(locations.length, 13);
  for (const location of locations) {
    for (const name of [location.short_name, location.name]) {
      const result = await service.executeChatResponse('Gần ' + name, start);
      assert.equal(result.structured_query.near_location, location.short_name, name);
      assert.equal(result.structured_query.max_price, 1_000_000, name);
    }
  }
  assert.equal(start.actions.length, 4);
  const hospitals = await service.executeChatResponse('gần bệnh viện', start);
  assert.equal(hospitals.pending_question?.kind, 'location');
  assert.equal(hospitals.structured_query.max_price, 1_000_000);
  assert.deepEqual(hospitals.actions.map(choice => choice.label), ['Gần Bệnh viện A', 'Gần Bệnh viện Trung ương']);
  for (const { label, action } of start.actions) {
    assert.doesNotMatch(label, /_/);
    assert.ok(action.type === 'answer');
    const clicked = await service.executeChatResponse(label, start, [], undefined, undefined, action);
    assert.equal(clicked.structured_query.near_location, action.value.slice(4));
    const typed = await service.executeChatResponse(label, start);
    assert.equal(typed.structured_query.near_location, clicked.structured_query.near_location);
  }
});

test('short amenities filter a list, answer about a selected room and allow changing the search', async () => {
  const start = await service.executeChatResponse('Gần ICTU dưới 2 triệu');
  for (const [text, code] of [['wifi', 'wifi'], ['điều hòa', 'air_conditioner'], ['thêm tủ lạnh', 'refrigerator'],
    ['thêm ban công', 'balcony'], ['phải có chỗ để xe', 'parking']]) {
    const updated = await service.executeChatResponse(text, start);
    assert.deepEqual(updated.structured_query.amenities, [code], text);
    assert.equal(updated.structured_query.near_location, 'ICTU');
    assert.ok(updated.structured_query._price_strict_lt);
    assert.ok(updated.rooms.every(r => r.amenities.includes(code)));
  }
  const selected = await service.executeChatResponse('Xem chi tiết', start, [], undefined, undefined, { type: 'select_room', room_id: 'b' });
  const both = await service.executeChatResponse('wifi và điều hòa', start);
  assert.deepEqual(both.structured_query.amenities.sort(), ['air_conditioner', 'wifi']);
  assert.match((await service.executeChatResponse('giá điện và tiền cọc', selected)).reply_text, /Giá điện.*\s+Tiền cọc/);
  for (const [text, answer] of [
    ['wifi', /chưa ghi nhận wifi/], ['điều hòa', /có điều hòa/], ['có tủ lạnh không', /chưa ghi nhận tủ lạnh/],
    ['tiền nước', /Giá nước.*25\.000/], ['còn nước thì sao', /Giá nước/], ['tiền cọc', /Tiền cọc 1\.000\.000/],
    ['phí wifi', /Phí internet/], ['giá bao nhiêu', /Giá thuê 1\.500\.000/], ['địa chỉ', /Địa chỉ/],
    ['tổng chi phí', /Tổng ước tính/], ['còn trống không', /đánh dấu còn phòng/],
    ['phòng này giá bao nhiêu', /Giá thuê 1\.500\.000/], ['tổng tiền 2 người', /100 kWh/],
  ] as const) {
    const result = await service.executeChatResponse(text, selected);
    assert.equal(result.selected_room_id, 'b', text);
    assert.deepEqual(result.structured_query, start.structured_query, text);
    assert.match(result.reply_text, answer, text);
  }
  const filtered = await service.executeChatResponse('thêm wifi', selected);
  const pending = await service.executeChatResponse('giá điện', filtered);
  assert.equal(pending.pending_question?.kind, 'room');
  const newBudget = await service.executeChatResponse('tài chính 1tr', pending);
  assert.equal(newBudget.intent, 'ROOM_SEARCH');
  assert.equal(newBudget.structured_query.max_price, 1_000_000);
  assert.deepEqual(newBudget.structured_query.amenities, ['wifi']);
  const newLocation = await service.executeChatResponse('gần TNUT', pending);
  assert.equal(newLocation.structured_query.near_location, 'TNUT');
  for (const message of ['tài chính 1tr mua điện thoại', 'mình có 1tr để mua sách']) {
    const unrelated = await service.executeChatResponse(message, pending);
    assert.equal(unrelated.intent, 'OFF_TOPIC');
    assert.deepEqual(unrelated.structured_query, pending.structured_query);
    assert.deepEqual(unrelated.pending_question, pending.pending_question);
  }
});

test('P0 answers follow-up room questions without modifying the search', async () => {
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu' });
  const selectedRoom = first.data.rooms[1];
  const id = first.data.session_id;
  await request('/api/ai/chat', { message: 'Phòng thứ 2 có wifi không?', session_id: id });
  for (const question of ['Còn điều hòa?', 'Giá điện bao nhiêu?', 'Tiền cọc bao nhiêu?']) {
    const result = await request('/api/ai/chat', { message: question, session_id: id });
    assert.equal(result.data.rooms.length, 1);
    assert.equal(result.data.rooms[0].id, selectedRoom.id);
    assert.deepEqual(result.data.structured_query, first.data.structured_query);
    assert.equal(result.data.selected_room_id, selectedRoom.id);
  }
  const changed = await request('/api/ai/chat', { message: 'Tìm phòng khác có điều hòa', session_id: id });
  assert.ok(changed.data.structured_query.amenities.includes('air_conditioner'));
  assert.ok(changed.data.rooms.every((room: any) => room.amenities.includes('air_conditioner')));
  assert.equal(changed.data.selected_room_id, undefined);
  const required = await request('/api/ai/chat', { message: 'Phải có wifi', session_id: id });
  assert.ok(required.data.structured_query.amenities.includes('wifi'));
});

test('P0 asks to select a room and applies short or named answers to the original question', async () => {
  for (const answer of ['2', 'Phòng B']) {
    const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu' });
    const question = await request('/api/ai/chat', { message: 'Giá điện bao nhiêu?', session_id: first.data.session_id });
    assert.equal(question.data.pending_question.kind, 'room');
    assert.equal(question.data.rooms.length, 0);
    const next = await request('/api/ai/chat', { message: answer, session_id: first.data.session_id });
    assert.equal(next.data.rooms[0].id, answer === '2' ? first.data.rooms[1].id : 'b');
    assert.match(next.data.reply_text, /Giá điện 3\.500 đ\/kWh/);
    assert.deepEqual(next.data.structured_query, first.data.structured_query);
    assert.equal(next.data.pending_question, undefined);
  }
});

test('P0 clarifies ambiguous amenity questions before selecting or filtering', async () => {
  for (const answer of ['lọc', '2', 'hỏi', 'Phòng B']) {
    const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu' });
    const id = first.data.session_id;
    const ambiguous = await request('/api/ai/chat', { message: 'Có điều hòa không?', session_id: id });
    assert.equal(ambiguous.data.pending_question.kind, 'action');
    assert.deepEqual(ambiguous.data.structured_query, first.data.structured_query);
    let next = await request('/api/ai/chat', { message: answer, session_id: id });
    if (answer === 'lọc') {
      assert.ok(next.data.structured_query.amenities.includes('air_conditioner'));
    } else {
      if (answer === 'hỏi') {
        assert.equal(next.data.pending_question.kind, 'room');
        next = await request('/api/ai/chat', { message: '2', session_id: id });
      }
      assert.equal(next.data.rooms[0].id, answer === 'Phòng B' ? 'b' : first.data.rooms[1].id);
      assert.deepEqual(next.data.structured_query, first.data.structured_query);
      assert.match(next.data.reply_text, /điều hòa/);
    }
  }
});

test('P0 uses current page context and checks room publication on every turn', async () => {
  const first = await request('/api/ai/chat', { message: 'Phòng này có wifi không?', page_room_id: 'b' });
  assert.equal(first.data.rooms[0].id, 'b');
  assert.match(first.data.reply_text, /chưa ghi nhận wifi/);
  const next = await request('/api/ai/chat', { message: 'Còn wifi?', session_id: first.data.session_id, page_room_id: 'c' });
  assert.equal(next.data.rooms[0].id, 'c');
  assert.match(next.data.reply_text, /có wifi/);
  const hidden = await request('/api/ai/chat', { message: 'Giá điện phòng này bao nhiêu?', page_room_id: 'hidden' });
  assert.equal(hidden.data.rooms.length, 0);
  assert.doesNotMatch(hidden.data.reply_text, /3\.500/);
  assert.equal((await request('/api/ai/chat', { message: 'Phòng này', page_room_id: { id: 'b' } })).status, 400);
});

test('P0 keeps named-room ambiguity resolvable by ordinal and supports old sessions', async () => {
  await database.createRoom({ ...base, id: 'duplicate-1', title: 'Nhà trọ Hoa Mai' });
  await database.createRoom({ ...base, id: 'duplicate-2', title: 'Nhà trọ Hoa Mai', amenities: ['air_conditioner'] });
  try {
    const first = await request('/api/ai/chat', { message: 'Nhà trọ Hoa Mai có wifi không?' });
    assert.equal(first.data.pending_question.kind, 'room');
    const candidate = first.data.pending_question.candidate_ids[1];
    const next = await request('/api/ai/chat', { message: '2', session_id: first.data.session_id });
    assert.equal(next.data.rooms[0].id, candidate);
    assert.equal(next.data.pending_question, undefined);
    const legacy = await service.executeChatResponse('Còn điều hòa?', { selected_room_id: 'b', last_rooms: [{ id: 'a' }, { id: 'b' }] });
    assert.equal(legacy.rooms[0].id, 'b');
    const partial = await service.executeChatResponse('Xin chào', { structured_query: {} as any });
    assert.deepEqual(partial.structured_query.amenities, []);
    assert.ok(Array.isArray(partial.actions));
  } finally {
    await database.deleteRoom('duplicate-1');
    await database.deleteRoom('duplicate-2');
  }
});

test('P0 permits canceling pending questions and starting a different search', async () => {
  const first = await request('/api/ai/chat', { message: 'Tìm phòng tổng mỗi người dưới 1 triệu' });
  const canceled = await request('/api/ai/chat', { message: 'Bỏ qua', session_id: first.data.session_id });
  assert.equal(canceled.data.pending_question, undefined);
  const different = await request('/api/ai/chat', { message: 'Tìm mới gần ICTU dưới 2 triệu', session_id: first.data.session_id });
  assert.equal(different.data.structured_query.monthly_budget, undefined);
  assert.equal(different.data.structured_query.max_price, 2000000);
  assert.equal(different.data.total_matched > 0, true);
});

test('P0 does not confuse occupancy with ordinals or replace an unavailable selected room', async () => {
  const occupancy = await service.executeChatResponse('Phòng 2 người gần ICTU dưới 2 triệu');
  assert.equal(occupancy.structured_query.people, 2);
  assert.equal(occupancy.intent, 'ROOM_SEARCH');
  const context = { selected_room_id: 'b', last_rooms: [{ id: 'a' }] };
  const location = await service.executeChatResponse('Phòng vừa xem ở đâu?', context);
  assert.equal(location.rooms[0].id, 'b');
  assert.match(location.reply_text, /Địa chỉ/);
  const initial = await request('/api/ai/chat', { message: 'Gần ICTU' });
  assert.equal(initial.data.pending_question.kind, 'budget');
  const explicitRoom = await request('/api/ai/chat', { message: 'Phòng thứ hai', session_id: initial.data.session_id });
  assert.equal(explicitRoom.data.rooms[0].id, initial.data.rooms[1].id);
  assert.equal(explicitRoom.data.structured_query.max_price, undefined);
  await database.updateRoom('b', { status: 'hidden' });
  try {
    const unavailable = await service.executeChatResponse('Còn điều hòa?', context);
    assert.equal(unavailable.rooms.length, 0);
    assert.equal(unavailable.pending_question?.kind, 'room');
  } finally {
    await database.updateRoom('b', { status: 'available' });
  }
});

test('P1 answers utility fees and multiple requested facts directly', async () => {
  const result = await request('/api/ai/chat', { message: 'Điện nước và internet tính thế nào?', page_room_id: 'b' });
  assert.equal(result.data.rooms[0].id, 'b');
  assert.match(result.data.reply_text, /Giá điện 3\.500 đ\/kWh/);
  assert.match(result.data.reply_text, /Giá nước.*25\.000 đ\/người\/tháng/);
  assert.match(result.data.reply_text, /Phí internet 80\.000 đ\/phòng\/tháng/);
  assert.doesNotMatch(result.data.reply_text, /Tìm thấy|Diện tích|Tổng ước tính/);
  const mixed = await request('/api/ai/chat', { message: 'Giá điện bao nhiêu và có wifi không?', page_room_id: 'b' });
  assert.match(mixed.data.reply_text, /Giá điện 3\.500/);
  assert.match(mixed.data.reply_text, /chưa ghi nhận wifi/);
  assert.doesNotMatch(mixed.data.reply_text, /Phí internet/);
  const area = await request('/api/ai/chat', { message: 'Diện tích bao nhiêu?', page_room_id: 'b' });
  assert.match(area.data.reply_text, /Diện tích 30 m²/);
  assert.doesNotMatch(area.data.reply_text, /Giá điện/);
  const capacity = await request('/api/ai/chat', { message: '4 người ở được không?', page_room_id: 'b' });
  assert.match(capacity.data.reply_text, /vượt giới hạn/);
  assert.equal(capacity.data.structured_query.people, undefined);
});

test('P1 keeps unknown policies and amenities distinct from recorded facts', async () => {
  const refund = await request('/api/ai/chat', { message: 'Cọc hoàn khi nào', page_room_id: 'b' });
  assert.match(refund.data.reply_text, /chưa lưu điều kiện hoàn cọc/);
  const safety = await request('/api/ai/chat', { message: 'Phòng này an ninh tốt không?', page_room_id: 'b' });
  assert.match(safety.data.reply_text, /chưa có dữ liệu xác minh/);
  const amenities = await request('/api/ai/chat', { message: 'Có wifi và máy giặt không?', page_room_id: 'b' });
  assert.match(amenities.data.reply_text, /chưa ghi nhận wifi/);
  assert.match(amenities.data.reply_text, /chưa ghi nhận máy giặt/);
  const listed = await request('/api/ai/chat', { message: 'Tiện nghi có wifi không?', page_room_id: 'b' });
  assert.match(listed.data.reply_text, /chưa ghi nhận wifi/);
  assert.doesNotMatch(listed.data.reply_text, /Phí internet/);
  const cost = await request('/api/ai/chat', { message: 'Tính tổng chi phí phòng này cho 3 người, 100 kWh', page_room_id: 'b' });
  assert.match(cost.data.reply_text, /2\.025\.000 đ\/phòng\/tháng/);
  assert.match(cost.data.reply_text, /100 kWh/);
  assert.equal(cost.data.structured_query.people, undefined);
});

test('P1 suggestions follow the pending question and reject stale answer chips', async () => {
  const first = await request('/api/ai/chat', { message: 'Tìm phòng tổng mỗi người dưới 1 triệu' });
  assert.ok(first.data.actions.every((suggestion: any) => suggestion.action.type === 'answer' && suggestion.action.question === 'people'));
  const choice = first.data.actions.find((suggestion: any) => suggestion.label === '2 người');
  const next = await request('/api/ai/chat', { message: choice.label, session_id: first.data.session_id, action: choice.action });
  assert.equal(next.data.structured_query.people, 2);
  assert.ok(next.data.actions.every((suggestion: any) => suggestion.action.question === 'location'));
  const before = (await database.getChatMessages(first.data.session_id)).length;
  const stale = await request('/api/ai/chat', { message: choice.label, session_id: first.data.session_id, action: choice.action });
  assert.equal(stale.status, 409);
  assert.equal((await database.getChatMessages(first.data.session_id)).length, before);
});

test('P1 stable room actions preserve filters after the displayed list changes', async () => {
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu' });
  const question = await request('/api/ai/chat', { message: 'Giá điện bao nhiêu?', session_id: first.data.session_id });
  const choice = question.data.actions.find((suggestion: any) => suggestion.action.room_id === 'b');
  assert.ok(choice);
  const changed = await request('/api/ai/chat', { message: 'Thêm wifi', session_id: first.data.session_id });
  assert.ok(changed.data.rooms.every((room: any) => room.id !== 'b'));
  const selected = await request('/api/ai/chat', { message: choice.label, session_id: first.data.session_id, action: choice.action });
  assert.equal(selected.data.rooms[0].id, 'b');
  assert.deepEqual(selected.data.structured_query, changed.data.structured_query);
  const electricity = selected.data.actions.find((suggestion: any) => suggestion.action.topic === 'electricity');
  assert.ok(electricity);
  const reply = await request('/api/ai/chat', { message: electricity.label, session_id: first.data.session_id, action: electricity.action, page_room_id: 'c' });
  assert.equal(reply.data.rooms[0].id, 'b');
  assert.match(reply.data.reply_text, /Giá điện/);
  assert.deepEqual(reply.data.structured_query, changed.data.structured_query);
});

test('P1 filter chips keep the location, strict price and other requirements', async () => {
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu' });
  const add = first.data.actions.find((suggestion: any) => suggestion.action.type === 'add_amenity');
  assert.ok(add);
  const next = await request('/api/ai/chat', { message: add.label, session_id: first.data.session_id, action: add.action });
  assert.equal(next.data.structured_query.near_location, 'ICTU');
  assert.equal(next.data.structured_query.max_price, 2000000);
  assert.equal(next.data.structured_query._price_strict_lt, true);
  assert.ok(next.data.structured_query.amenities.includes('air_conditioner'));
  assert.ok(next.data.rooms.every((room: any) => room.amenities.includes('air_conditioner')));
  assert.ok(!next.data.actions.some((suggestion: any) => suggestion.action.type === 'add_amenity'));
});

test('P1 compares real room attributes and follows up on the stated priority', async () => {
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 3 triệu' });
  const action = { type: 'compare', room_ids: ['a', 'b'] };
  const result = await request('/api/ai/chat', { message: 'So sánh hai phòng', session_id: first.data.session_id, action });
  assert.deepEqual(result.data.rooms.map((room: any) => room.id), ['a', 'b']);
  for (const label of ['Giá thuê/tháng', 'Tổng ước tính/phòng/tháng', 'Diện tích', 'Khoảng cách đường chim bay', 'Tiện nghi trên tin', 'Sức chứa tối đa', 'Tiền cọc ban đầu']) assert.ok(result.data.reply_text.includes(label));
  assert.equal(result.data.pending_question.kind, 'comparison_priority');
  assert.equal(result.data.actions.length, 5);
  assert.ok(result.data.actions.every((suggestion: any) => suggestion.action.type === 'compare'));
  const cost = await request('/api/ai/chat', { message: 'Tiết kiệm', session_id: first.data.session_id });
  assert.match(cost.data.reply_text, /Gợi ý chọn Phòng A/);
  assert.deepEqual(cost.data.structured_query, first.data.structured_query);
  const areaAction = result.data.actions.find((suggestion: any) => suggestion.action.priority === 'area');
  const area = await request('/api/ai/chat', { message: areaAction.label, session_id: first.data.session_id, action: areaAction.action });
  assert.match(area.data.reply_text, /Gợi ý chọn Phòng B/);
});

test('P1 comparison resolves requested names, indices and missing selections', async () => {
  const named = await request('/api/ai/chat', { message: 'So sánh Phòng A và Phòng B' });
  assert.deepEqual(named.data.rooms.map((room: any) => room.id), ['a', 'b']);
  const following = await request('/api/ai/chat', { message: 'Xem phòng thứ 2', session_id: named.data.session_id });
  assert.equal(following.data.rooms[0].id, 'b');
  assert.equal(following.data.comparison, undefined);
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 3 triệu' });
  const indexed = await request('/api/ai/chat', { message: 'So sánh phòng 1 và 3', session_id: first.data.session_id });
  assert.deepEqual(indexed.data.rooms.map((room: any) => room.id), [first.data.rooms[0].id, first.data.rooms[2].id]);
  const missing = await request('/api/ai/chat', { message: 'So sánh hai phòng' });
  assert.equal(missing.data.pending_question.kind, 'comparison_selection');
  assert.ok(!missing.data.actions.some((suggestion: any) => suggestion.action.type === 'compare'));
  const invalidIndex = await request('/api/ai/chat', { message: 'So sánh phòng 1 và 99', session_id: first.data.session_id });
  assert.equal(invalidIndex.data.rooms.length, 0);
});

test('P1 nearest comparison asks for a landmark and handles missing GPS honestly', async () => {
  const first = await request('/api/ai/chat', { message: 'So sánh', action: { type: 'compare', room_ids: ['a', 'b'], priority: 'distance' } });
  assert.equal(first.data.pending_question.kind, 'comparison_location');
  const location = first.data.actions.find((suggestion: any) => suggestion.action.question === 'comparison_location');
  assert.ok(location);
  const next = await request('/api/ai/chat', { message: 'ICTU', session_id: first.data.session_id });
  assert.equal(next.data.structured_query.near_location, 'ICTU');
  assert.match(next.data.reply_text, /bằng nhau theo ưu tiên khoảng cách/);
  const noGps = await request('/api/ai/chat', { message: 'So sánh', session_id: first.data.session_id, action: { type: 'compare', room_ids: ['a', 'no-gps'], priority: 'distance' } });
  assert.match(noGps.data.reply_text, /Chưa đủ GPS/);
  assert.doesNotMatch(noGps.data.reply_text, /Gợi ý chọn/);
});

test('P1 actions validate payloads and recheck public status on replay', async () => {
  for (const action of [
    { type: 'room_question', room_id: 'a', topic: '__proto__' },
    { type: 'compare', room_ids: ['a', 'a'] },
    { type: 'compare', room_ids: ['a', 'b'], priority: 'invented' },
    { type: 'add_amenity', amenity: 'invented' },
    { type: 'clear_filter', filter: { field: '__proto__' } },
    { type: 'message', text: 'x'.repeat(2001) },
  ]) assert.equal((await request('/api/ai/chat', { message: 'Action', action })).status, 400);
  const privateRoom = await request('/api/ai/chat', { message: 'Giá điện', action: { type: 'room_question', room_id: 'hidden', topic: 'electricity' } });
  assert.equal(privateRoom.data.rooms.length, 0);
  assert.doesNotMatch(privateRoom.data.reply_text, /3\.500/);
  const comparison = await request('/api/ai/chat', { message: 'So sánh', action: { type: 'compare', room_ids: ['a', 'hidden'] } });
  assert.equal(comparison.data.rooms.length, 0);
});

test('P1 recommendations respect required criteria and priorities stated in the comparison', async () => {
  const first = await request('/api/ai/chat', { message: 'Gần ICTU dưới 3 triệu cho 3 người' });
  const result = await request('/api/ai/chat', { message: 'So sánh Phòng A và Phòng B, ưu tiên tổng chi phí', session_id: first.data.session_id });
  assert.match(result.data.reply_text, /Gợi ý chọn Phòng B/);
  assert.match(result.data.reply_text, /đáp ứng đầy đủ các điều kiện bắt buộc/);
  const impossible = await request('/api/ai/chat', { message: 'Phải có wifi và điều hòa', session_id: first.data.session_id });
  const comparison = await request('/api/ai/chat', { message: 'So sánh', session_id: first.data.session_id, action: { type: 'compare', room_ids: ['a', 'b'], priority: 'cost' } });
  assert.match(comparison.data.reply_text, /Cả hai phòng đều chưa đáp ứng/);
  assert.doesNotMatch(comparison.data.reply_text, /Gợi ý chọn/);
  assert.deepEqual(comparison.data.structured_query, impossible.data.structured_query);
});

test('P1 comparison safely handles overlapping names, markdown cells and tied deposits', async () => {
  await database.createRoom({ ...base, id: 'long-title', title: 'Phòng A cao cấp | có ban công' });
  try {
    const named = await request('/api/ai/chat', { message: 'So sánh Phòng A cao cấp | có ban công và Phòng B' });
    assert.deepEqual(named.data.rooms.map((room: any) => room.id), ['long-title', 'b']);
    assert.ok(named.data.reply_text.includes('cao cấp \\| có ban công'));
    const tie = await request('/api/ai/chat', { message: 'So sánh', action: { type: 'compare', room_ids: ['a', 'b'], priority: 'deposit' } });
    assert.match(tie.data.reply_text, /bằng nhau theo ưu tiên tiền cọc/);
    assert.doesNotMatch(tie.data.reply_text, /Gợi ý chọn/);
  } finally {
    await database.deleteRoom('long-title');
  }
});

test('chat questions never default to a room search or unsolicited room cards', async () => {
  for (const message of ['Bạn đang làm gì?', 'Wifi là gì?', 'Bạn có hiểu tiếng Việt không?', 'Phòng trọ là gì?', 'Cách tìm phòng an toàn?', 'Tôi muốn hỏi phòng trọ là gì?', 'Tìm phòng hoạt động như thế nào?', 'Tôi chưa muốn tìm phòng']) {
    assert.equal(detectIntent(message), 'GENERAL_CONVERSATION', message);
    const result = await request('/api/ai/chat', { message });
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.rooms, [], message);
    assert.deepEqual(result.data.suggest_rooms, [], message);
    assert.equal(result.data.total_matched, 0, message);
    assert.doesNotMatch(result.data.reply_text, /Tìm thấy.*phòng|Đang hiển thị/);
  }
});

test('advice and unrelated questions preserve search context without sending another list', async () => {
  const first = await request('/api/ai/chat', { message: 'Tìm phòng gần ICTU dưới 2 triệu' });
  assert.ok(first.data.rooms.length);
  for (const message of ['Bạn đang làm gì?', 'Chi phí thuê trọ gồm những khoản nào?', 'Nên ở khu nào?', 'Giá trọ trung bình là bao nhiêu?', 'Thuê phòng cần chuẩn bị gì?']) {
    const result = await request('/api/ai/chat', { message, session_id: first.data.session_id });
    assert.equal(result.status, 200);
    assert.deepEqual(result.data.rooms, [], message);
    assert.deepEqual(result.data.suggest_rooms, [], message);
    assert.equal(result.data.total_matched, 0, message);
    assert.deepEqual(result.data.structured_query, first.data.structured_query, message);
    assert.deepEqual(result.data.last_rooms.map((r: any) => r.id), first.data.rooms.map((r: any) => r.id));
  }
  const next = await request('/api/ai/chat', { message: 'Thêm điều hòa', session_id: first.data.session_id });
  assert.ok(next.data.rooms.length);
  assert.equal(next.data.structured_query.max_price, 2000000);
  assert.ok(next.data.rooms.every((r: any) => r.amenities.includes('air_conditioner')));
});

test('unrelated questions do not answer a pending room or comparison clarification', async () => {
  const states = [
    { pending_question: { kind: 'room' as const, request: 'Giá điện bao nhiêu?' } },
    { pending_question: { kind: 'comparison_location' as const, room_ids: ['a', 'b'] as [string, string] } },
    { pending_question: { kind: 'comparison_selection' as const } },
    { pending_question: { kind: 'budget' as const } },
  ];
  for (const state of states) {
    const result = await service.executeChatResponse('Bạn đang làm gì?', state);
    assert.equal(result.intent, 'GENERAL_CONVERSATION');
    assert.deepEqual(result.rooms, []);
    assert.equal(result.total_matched, 0);
    assert.deepEqual(result.pending_question, state.pending_question);
  }
});

test('scope routes off-topic subjects before housing intent keywords and preserves all context', async () => {
  const initial = await request('/api/ai/chat', { message: 'Tìm phòng gần ICTU dưới 2 triệu' });
  await request('/api/ai/chat', { message: 'Xem chi tiết', session_id: initial.data.session_id, action: { type: 'select_room', room_id: 'b' } });
  const before = (await database.getChatSession(initial.data.session_id))!.context;
  for (const message of ['Thời tiết tháng này ở Hà Nội thế nào?', 'So sánh iPhone và Samsung Galaxy', 'Chi phí du lịch bao nhiêu?', 'Hợp đồng lao động cần gì?', 'Bản đồ thế giới ở đâu?', 'Giải phương trình 2x + 1 = 5', 'Hãy viết code Python quản lý phòng trọ']) {
    const result = await request('/api/ai/chat', { message, session_id: initial.data.session_id });
    assert.equal(result.status, 200);
    assert.equal(result.data.intent, 'OFF_TOPIC', message);
    assert.match(result.data.reply_text, /ngoài phạm vi/);
    assert.deepEqual(result.data.rooms, []);
    assert.deepEqual(result.data.suggest_rooms, []);
    assert.equal(result.data.total_matched, 0);
    assert.deepEqual((await database.getChatSession(initial.data.session_id))!.context, before);
    assert.ok(result.data.actions.some((s: any) => s.id === 'housing-procedure'));
    const costAction = result.data.actions.find((s: any) => s.id === 'housing-cost');
    const advice = await request('/api/ai/chat', { message: costAction.label, action: costAction.action, session_id: initial.data.session_id });
    assert.match(advice.data.reply_text, /Chi phí thuê trọ mỗi tháng gồm/);
    assert.equal(advice.data.rooms.length, 0);
    assert.deepEqual((await database.getChatSession(initial.data.session_id))!.context, before);
    const restored = await request(`/api/ai/chat/${initial.data.session_id}`, undefined, undefined, 'GET');
    assert.deepEqual(restored.data.messages.at(-3).actions, result.data.actions);
  }
  const resume = await request('/api/ai/chat', { message: 'Giá điện bao nhiêu?', session_id: initial.data.session_id });
  assert.equal(resume.data.rooms[0].id, 'b');
});

test('scope keeps pending questions intact and permits short replies and housing-related questions', async () => {
  const { chatScope } = await import('../../server/ai/scope.js');
  for (const text of ['Wifi là gì?', 'Thủ tục tạm trú cần giấy tờ gì?', 'Số điện thoại chủ trọ?', 'Tìm phòng cho người làm lập trình Python gần ICTU', 'Có được nấu ăn trong phòng trọ không?']) assert.equal(chatScope(text), 'housing', text);
  assert.equal(chatScope('Ý nghĩa của sự thành công?'), 'unclear');
  const first = await request('/api/ai/chat', { message: 'Tìm phòng 100k/ngày' });
  const before = (await database.getChatSession(first.data.session_id))!.context;
  for (const message of ['Thời tiết ngày mai thế nào?', 'Tháng này nên mua cổ phiếu gì?', 'Chào bạn', 'Ý nghĩa của sự thành công?']) {
    const next = await request('/api/ai/chat', { message, session_id: first.data.session_id });
    assert.equal(next.status, 200);
    assert.deepEqual((await database.getChatSession(first.data.session_id))!.context, before, message);
    assert.equal(next.data.rooms.length, 0);
  }
  const monthly = await request('/api/ai/chat', { message: 'Có', session_id: first.data.session_id });
  assert.equal(monthly.data.structured_query.rental_period, 'month');
  const action = await request('/api/ai/chat', { message: 'Chọn', action: { type: 'message', text: 'Chi phí du lịch bao nhiêu?' } });
  assert.equal(action.data.intent, 'OFF_TOPIC');
});

test('history client rejects stale-server HTML and malformed JSON instead of using empty history', async () => {
  const { api, ApiError } = await import('../../src/services/api.js');
  const originalFetch = globalThis.fetch;
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });
  try {
    for (const response of [
      new Response('<html>old server</html>', { headers: { 'Content-Type': 'text/html' } }),
      new Response('{bad', { headers: { 'Content-Type': 'application/json' } }),
      Response.json({}),
    ]) {
      globalThis.fetch = async () => response;
      await assert.rejects(api.getAiChat('test-session'), (error: unknown) => error instanceof ApiError && error.status === 502);
    }
    globalThis.fetch = async () => Response.json({ session_id: 'test-session', messages: [], context: {} });
    assert.deepEqual((await api.getAiChat('test-session')).messages, []);
  } finally {
    globalThis.fetch = originalFetch;
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('P2 restores narrative, criteria, room cards and actions without another chat request', async () => {
  const payload = { session_id: randomUUID(), client_request_id: randomUUID(), message: 'Tìm phòng gần ICTU dưới 2 triệu có điều hòa cho 3 người' };
  const first = await request('/api/ai/chat', payload);
  assert.equal(first.status, 200);
  assert.equal(first.data.session_id, payload.session_id);
  const history = await request(`/api/ai/chat/${payload.session_id}`, undefined, undefined, 'GET');
  assert.equal(history.status, 200);
  assert.equal(history.data.messages.length, 2);
  assert.deepEqual(history.data.messages.map((m: any) => m.id), [first.data.user_message_id, first.data.bot_message_id]);
  assert.ok(history.data.messages.every((m: any) => m.client_request_id === payload.client_request_id));
  assert.equal(history.data.messages[1].text, first.data.reply_text);
  assert.deepEqual(history.data.messages[1].structured_query, first.data.structured_query);
  assert.deepEqual(history.data.messages[1].rooms.map((r: any) => r.id), first.data.rooms.map((r: any) => r.id));
  assert.ok(history.data.messages[1].actions.length);
  assert.deepEqual(history.data.context.structured_query, first.data.structured_query);
  assert.equal((await database.getChatMessages(payload.session_id)).length, 2);
});

test('P2 concurrent retries and lost first responses commit exactly one exchange', async () => {
  const payload = { session_id: randomUUID(), client_request_id: randomUUID(), message: 'Tìm phòng gần ICTU dưới 2 triệu' };
  const results = await Promise.all(Array.from({ length: 3 }, () => request('/api/ai/chat', payload)));
  assert.ok(results.every(r => r.status === 200));
  assert.equal(results.filter(r => r.data.replayed).length, 2);
  assert.equal(new Set(results.map(r => r.data.bot_message_id)).size, 1);
  assert.equal((await database.getChatMessages(payload.session_id)).length, 2);
  const replay = await request('/api/ai/chat', payload);
  assert.equal(replay.data.replayed, true);
  assert.equal(replay.data.reply_text, results[0].data.reply_text);
  assert.equal((await request('/api/ai/chat', { ...payload, message: 'Nội dung khác' })).status, 409);
  assert.equal((await database.getChatMessages(payload.session_id)).length, 2);
});

test('P2 retries pending answers before checking the now changed question', async () => {
  const first = await request('/api/ai/chat', { message: 'Tìm phòng tổng mỗi người dưới 1 triệu' });
  const payload = { session_id: first.data.session_id, client_request_id: randomUUID(), message: '2 người', action: { type: 'answer', question: 'people', value: '2' } };
  const next = await request('/api/ai/chat', payload);
  assert.equal(next.status, 200);
  const replay = await request('/api/ai/chat', { ...payload, action: { value: '2', question: 'people', type: 'answer' } });
  assert.equal(replay.status, 200);
  assert.equal(replay.data.replayed, true);
  assert.equal((await database.getChatMessages(payload.session_id)).length, 4);
});

test('P2 history and retry enforce account ownership and reset removes cached responses', async () => {
  const users = await database.getAllUsers();
  const token = fixtureToken(owner);
  const other = users.find(user => user.id !== owner.id)!;
  const otherToken = fixtureToken(other);
  const payload = { session_id: randomUUID(), client_request_id: randomUUID(), message: 'Xin chào' };
  await request('/api/ai/chat', payload, token);
  for (const identity of [undefined, otherToken]) {
    assert.equal((await request(`/api/ai/chat/${payload.session_id}`, undefined, identity, 'GET')).status, 403);
    assert.equal((await request('/api/ai/chat', payload, identity)).status, 403);
  }
  assert.equal((await request(`/api/ai/chat/${payload.session_id}`, undefined, token, 'GET')).status, 200);
  assert.equal((await request(`/api/ai/chat/${payload.session_id}`, undefined, token, 'DELETE')).status, 200);
  assert.equal(database.getCompletedChatRequest(payload.session_id, payload.client_request_id), null);
  assert.equal((await request(`/api/ai/chat/${payload.session_id}`, undefined, token, 'GET')).status, 404);
  assert.equal((await request('/api/ai/chat', { message: 'Xin chào', client_request_id: 'invalid' })).status, 400);
});

test('P2 a cache write failure rolls back both context and messages', async () => {
  const first = await request('/api/ai/chat', { message: 'Xin chào' });
  const session = (await database.getChatSession(first.data.session_id))!;
  const completed = database.getCompletedChatRequest(session.id, first.data.client_request_id)!;
  const changed = structuredClone(session);
  changed.context.structured_query = { province: 'Thái Nguyên', amenities: ['wifi'] };
  assert.throws(() => database.saveChatExchange(changed, [
    { id: randomUUID(), sender: 'user', text: 'Should roll back', created_at: new Date().toISOString() },
    { id: randomUUID(), sender: 'bot', text: 'Should roll back', created_at: new Date().toISOString() },
  ], completed));
  assert.equal((await database.getChatMessages(session.id)).length, 2);
  assert.deepEqual((await database.getChatSession(session.id))!.context, session.context);
});

test('P2 restored history hides cards and room actions for unpublished rooms', async () => {
  const first = await request('/api/ai/chat', { message: 'Tìm phòng gần ICTU dưới 2 triệu' });
  assert.ok(first.data.rooms.some((room: any) => room.id === 'b'));
  await database.updateRoom('b', { status: 'hidden' });
  try {
    const history = await request(`/api/ai/chat/${first.data.session_id}`, undefined, undefined, 'GET');
    const bot = history.data.messages[1];
    assert.equal(bot.text, first.data.reply_text);
    assert.ok(!bot.rooms.some((room: any) => room.id === 'b'));
    assert.ok(bot.actions.every((s: any) => s.action.room_id !== 'b' && !s.action.room_ids?.includes('b')));
  } finally { await database.updateRoom('b', { status: 'available' }); }
});

test('P2 room list URL preserves every mandatory AI constraint and ranking metadata', async () => {
  const query = criteria.validateExtractedQuery({
    near_location: 'ICTU', max_distance_km: 3, max_price: 2000000, _price_strict_lt: true,
    min_area: 20, max_area: 32, amenities: ['air_conditioner'], excluded_amenities: ['wifi'],
    preferred_amenities: ['parking'], people: 3, gender: 'male', monthly_budget: 800000,
    budget_scope: 'per_person', electricity_kwh: 100, budget_strict: true, rental_period: 'month',
  });
  const url = aiRoomsUrl(query);
  assert.deepEqual(JSON.parse(new URL(url, origin).searchParams.get('ai_query')!), query);
  const result = await request(`/api${url}`, undefined, undefined, 'GET');
  assert.equal(result.status, 200);
  assert.deepEqual(result.data.data.map((r: any) => r.id), ['b']);
  assert.ok(result.data.data[0].cost_estimate);
  const invalid = await request('/api/rooms?ai_query=%7Bbad', undefined, undefined, 'GET');
  assert.equal(invalid.status, 400);
  for (const query of [{ rental_period: 'day' }, { max_distance_km: 2 }, { budget_scope: 'per_person', monthly_budget: 1000000 }]) {
    assert.equal((await request(`/api/rooms?ai_query=${encodeURIComponent(JSON.stringify(query))}`, undefined, undefined, 'GET')).status, 400);
  }
  const withId = { ...query, near_location: location.id };
  assert.equal((await request(`/api/rooms?ai_query=${encodeURIComponent(JSON.stringify(withId))}`, undefined, undefined, 'GET')).data.meta.total, 1);
});

test('P2 unlimited distance and strict price boundaries do not silently broaden criteria', async () => {
  const q = criteria.validateExtractedQuery({ near_location: 'ICTU', distance_unlimited: true, amenities: ['wifi'], max_price: 2000000, _price_strict_lt: true });
  const result = await request(`/api${aiRoomsUrl(q)}`, undefined, undefined, 'GET');
  const ids = result.data.data.map((r: any) => r.id);
  assert.ok(ids.includes('far') && ids.includes('no-gps'));
  assert.ok(!ids.includes('c') && !ids.includes('hidden') && !ids.includes('rented'));
  const finite = await request(`/api${aiRoomsUrl({ ...q, distance_unlimited: false, max_distance_km: 3 })}`, undefined, undefined, 'GET');
  assert.ok(finite.data.data.every((r: any) => !['far', 'no-gps'].includes(r.id)));
});

test('successful search narrative stays short while room cards retain details and reasons', async () => {
  const result = await service.executeChatResponse('Gần ICTU dưới 2 triệu');
  assert.ok(result.rooms.length);
  assert.ok(result.reply_text.length < 300);
  assert.ok(result.rooms.every((room: any) => room.match_reasons.length));
});

test('chat memory preserves older housing requests and authoritative state with a bounded recent window', async () => {
  const { buildChatMemory } = await import('../../server/ai/memory.js');
  const messages = [
    { sender: 'user', text: 'Tìm phòng cho sinh viên ICTU, ưu tiên yên tĩnh' },
    { sender: 'bot', text: 'UNVERIFIED_OLD_BOT_FACT' },
    { sender: 'user', text: 'Viết code Python' },
    ...Array.from({ length: 12 }, (_, i) => ({ sender: i % 2 ? 'bot' : 'user', text: `Phòng ${i}` })),
  ];
  const context = { structured_query: criteria.validateExtractedQuery({ max_price: 2000000, _price_strict_lt: true }), selected_room_id: 'b' };
  const memory = buildChatMemory(messages, context);
  assert.equal(memory.recent.length, 8);
  assert.match(memory.summary, /ưu tiên yên tĩnh/);
  assert.doesNotMatch(memory.summary, /UNVERIFIED_OLD_BOT_FACT|Viết code Python/);
  assert.equal(JSON.parse(memory.summary).selected_room_id, 'b');
  assert.equal(JSON.parse(memory.summary).current_criteria._price_strict_lt, true);
});

test('model-selected followups cannot introduce rooms, invalid actions or duplicate chips', async () => {
  const { chooseFollowups } = await import('../../server/ai/followups.js');
  const allowed = [1, 2, 3, 4].map(i => ({ id: `chip-${i}`, label: `Gợi ý ${i}`, action: { type: 'select_room' as const, room_id: String(i) } }));
  assert.deepEqual(chooseFollowups({ ids: ['chip-3', 'chip-1', 'chip-4'] }, allowed), [allowed[2], allowed[0], allowed[3]]);
  for (const ids of [['invented', 'chip-1', 'chip-2'], ['chip-1', 'chip-1', 'chip-2'], ['chip-1'], 'chip-1']) assert.throws(() => chooseFollowups({ ids }, allowed));
});

test('SSE chat commits once, replays across transports and validates ownership before streaming', async () => {
  const { readSse } = await import('../../shared/sse.js');
  const payload = { session_id: randomUUID(), client_request_id: randomUUID(), message: 'Tìm phòng gần ICTU dưới 2 triệu' };
  const token = fixtureToken(owner);
  const response = await fetch(`${origin}/api/ai/chat`, { method: 'POST', headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
  assert.match(response.headers.get('content-type')!, /text\/event-stream/);
  const events = [];
  for await (const event of readSse(response.body!)) events.push({ event: event.event, data: JSON.parse(event.data) });
  assert.deepEqual(events.map(event => event.event), ['start', 'delta', 'complete']);
  const completed = events.at(-1)!.data;
  assert.equal(events[1].data.text, completed.reply_text);
  assert.equal((await database.getChatMessages(payload.session_id)).length, 2);
  const replay = await request('/api/ai/chat', payload, token);
  assert.equal(replay.data.replayed, true);
  assert.equal(replay.data.bot_message_id, completed.bot_message_id);
  const forbidden = await fetch(`${origin}/api/ai/chat`, { method: 'POST', headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
  assert.equal(forbidden.status, 403);
  assert.match(forbidden.headers.get('content-type')!, /application\/json/);
});

test('browser stream parser handles byte-fragmented Vietnamese, resets and incomplete responses', async () => {
  const { api, ApiError } = await import('../../src/services/api.js');
  const originalFetch = globalThis.fetch;
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => null } });
  const requestId = randomUUID();
  const frame = (event: string, data: unknown) => `event: ${event}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`;
  const response = (text: string) => {
    const bytes = new TextEncoder().encode(text);
    return new Response(new ReadableStream({ start(controller) { for (const byte of bytes) controller.enqueue(new Uint8Array([byte])); controller.close(); } }), { headers: { 'Content-Type': 'text/event-stream' } });
  };
  try {
    let partial = '';
    globalThis.fetch = async () => response(frame('delta', { text: 'Dở dang' }) + frame('reset', {}) + frame('delta', { text: 'Tiếng Việt' }) + frame('complete', { session_id: 's', client_request_id: requestId, reply_text: 'Tiếng Việt', rooms: [] }));
    const result = await api.sendAiChat('Hỏi', 's', undefined, undefined, undefined, requestId, undefined, { onDelta: text => { partial += text; }, onReset: () => { partial = ''; } });
    assert.equal(partial, 'Tiếng Việt');
    assert.equal(result.reply_text, partial);
    globalThis.fetch = async () => response(frame('delta', { text: 'Chưa xong' }));
    await assert.rejects(api.sendAiChat('Hỏi', 's', undefined, undefined, undefined, requestId, undefined, { onDelta: () => {} }), (error: unknown) => error instanceof ApiError && error.status === 503);
    globalThis.fetch = async () => response(frame('error', { error: 'Thử lại', status: 503 }));
    await assert.rejects(api.sendAiChat('Hỏi', 's', undefined, undefined, undefined, requestId, undefined, { onDelta: () => {} }), /Thử lại/);
  } finally {
    globalThis.fetch = originalFetch;
    if (storage) Object.defineProperty(globalThis, 'localStorage', storage); else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('provider streams natural advice with memory, resets broken streams and ranks only valid chips', async () => {
  const { readSse } = await import('../../shared/sse.js');
  let mode = 'stream';
  let providerFinished = false;
  const bodies: any[] = [];
  const provider = createServer(async (req, res) => {
    if (req.url === '/models') { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ data: [{ id: 'p3-model' }] })); return; }
    let text = ''; for await (const chunk of req) text += chunk;
    const body = JSON.parse(text); bodies.push(body);
    if (body.stream) {
      providerFinished = false;
      res.setHeader('Content-Type', 'text/event-stream');
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Bạn nên ' } }] })}\n\n`);
      await new Promise(resolve => setTimeout(resolve, 40));
      if (mode === 'broken') { res.end(); return; }
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: 'kiểm tra hợp đồng thuê trọ trước khi đặt cọc.' } }] })}\n\n`);
      providerFinished = true;
      res.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
    } else {
      const prompt = JSON.parse(body.messages.at(-1).content);
      const ids = mode === 'bad-chips' ? ['invented'] : prompt.options.map((option: any) => option.id).reverse().slice(0, 3);
      res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ ids }) } }] }));
    }
  });
  provider.listen(0, '127.0.0.1'); await new Promise<void>(resolve => provider.once('listening', resolve));
  const keys = ['API_HNQ_BASE_URL', 'API_HNQ_KEY', 'API_HNQ_MODEL', 'LLM_PROVIDER'] as const;
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { API_HNQ_BASE_URL: `http://127.0.0.1:${(provider.address() as { port: number }).port}`, API_HNQ_KEY: 'mock-key', API_HNQ_MODEL: 'p3-model', LLM_PROVIDER: 'apihnq' });
  try {
    const parts: string[] = []; let firstArrivedEarly = false;
    const result = await service.executeChatResponse('Thủ tục thuê phòng cần những gì?', {}, [], undefined, undefined, undefined, { summary: 'OLD_MEMORY_MARKER', onDelta: text => { if (!parts.length) firstArrivedEarly = !providerFinished; parts.push(text); } });
    assert.ok(firstArrivedEarly);
    assert.equal(result.reply_text, parts.join(''));
    assert.match(bodies[0].messages[0].content, /OLD_MEMORY_MARKER/);
    mode = 'broken'; let resets = 0;
    const broken = await service.executeChatResponse('Thủ tục thuê phòng cần những gì?', {}, [], undefined, undefined, undefined, { onDelta: () => {}, onReset: () => { resets++; } });
    assert.equal(resets, 1);
    assert.doesNotMatch(broken.reply_text, /^Bạn nên $/);
    assert.match(broken.reply_text, /kiểm tra phòng/);
    const payload = { session_id: randomUUID(), client_request_id: randomUUID(), message: 'Thủ tục thuê phòng cần những gì?' };
    mode = 'stream';
    const response = await fetch(`${origin}/api/ai/chat`, { method: 'POST', headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    const events = []; for await (const event of readSse(response.body!)) events.push({ event: event.event, data: JSON.parse(event.data) });
    assert.equal(events.filter(event => event.event === 'delta').length, 2);
    const complete = events.at(-1)!.data;
    const history = await database.getChatMessages(payload.session_id);
    assert.equal(history[1].text, complete.reply_text);
    const calls = bodies.length;
    assert.equal((await request('/api/ai/chat', payload)).data.replayed, true);
    assert.equal(bodies.length, calls);
    const ranked = await service.executeChatResponse('Gần ICTU dưới 2 triệu');
    assert.equal(ranked.actions[0].id, 'require-ac');
    const rankedApi = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu' });
    const restored = await request(`/api/ai/chat/${rankedApi.data.session_id}`, undefined, undefined, 'GET');
    assert.deepEqual(restored.data.messages.at(-1).actions, rankedApi.data.actions);
    mode = 'bad-chips';
    const fallback = await service.executeChatResponse('Gần ICTU dưới 2 triệu');
    assert.ok(fallback.actions.every(suggestion => suggestion.id !== 'invented'));
  } finally {
    for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
    provider.closeAllConnections(); await new Promise<void>(resolve => provider.close(() => resolve()));
  }
});

test('provider output rejects invalid shapes, codes and ranges', () => {
  for (const value of [[], { max_price: '2000000' }, { max_area: -1 }, { amenities: ['invented'] }, { near_location: 'HANOI' }, { people: 1.5 }]) assert.throws(() => criteria.validateExtractedQuery(value));
  const value = criteria.validateExtractedQuery({ max_price: 2000000, _price_strict_lt: true, amenities: ['wifi'] });
  assert.equal(value._price_strict_lt, true);
});

test('Gemini request timeout respects the provider minimum without exceeding the AI deadline', async () => {
  const previousTimeout = process.env.AI_REQUEST_TIMEOUT_MS;
  try {
    process.env.AI_REQUEST_TIMEOUT_MS = '12000';
    await withAiDeadline(async () => {
      const timeout = service.getGeminiRequestTimeoutMs();
      assert.ok(timeout >= 10000 && timeout <= 12000);
    });

    process.env.AI_REQUEST_TIMEOUT_MS = '9000';
    await withAiDeadline(async () => {
      assert.throws(service.getGeminiRequestTimeoutMs, /deadline/);
    });
  } finally {
    if (previousTimeout === undefined) delete process.env.AI_REQUEST_TIMEOUT_MS;
    else process.env.AI_REQUEST_TIMEOUT_MS = previousTimeout;
  }
});

test('mock provider enforces total timeout, model cap, auth stop and invalid JSON fallback', async () => {
  let mode = 'invalid';
  let calls = 0;
  let aborted = 0;
  let allCalls = 0;
  const provider = createServer((req, res) => {
    allCalls++;
    if (req.url === '/models') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ data: ['model-one', 'model-two', 'model-three'].map(id => ({ id })) }));
      return;
    }
    calls++;
    if (mode === 'slow') {
      res.on('close', () => { if (!res.writableEnded) aborted++; });
      return;
    }
    if (mode === 'auth') { res.writeHead(403).end('private provider details'); return; }
    if (mode === 'error') { res.writeHead(500).end('private provider details'); return; }
    res.setHeader('Content-Type', 'application/json');
    const content = mode === 'invalid' ? '{"max_price":"bad"}' : 'Phản hồi thử nghiệm';
    res.end(JSON.stringify({ choices: [{ message: { content } }] }));
  });
  provider.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => provider.once('listening', resolve));
  process.env.API_HNQ_BASE_URL = `http://127.0.0.1:${(provider.address() as { port: number }).port}`;
  process.env.API_HNQ_KEY = 'test-key';
  process.env.LLM_PROVIDER = 'apihnq';
  process.env.API_HNQ_MODEL = '';
  try {
    for (const text of ['Viết code Python giúp tôi', 'Thời tiết thế nào?', 'Ý nghĩa của sự thành công?', 'Chào bạn', 'Tôi đang buồn']) {
      const result = await service.executeChatResponse(text);
      assert.equal(result.rooms.length, 0);
      assert.equal('scope_restricted' in result && result.scope_restricted, true);
    }
    assert.equal(allCalls, 0, 'Out-of-domain, unclear and social messages must not call the provider');
    const budget = await service.executeChatResponse('tài chính 1tr');
    assert.equal(budget.structured_query.max_price, 1_000_000);
    assert.equal(allCalls, 0, 'An explicit budget with location pending needs no provider call');
    const parsed = await service.analyzeQueryWithGemini('Tìm phòng');
    assert.equal(parsed.max_price, undefined);
    mode = 'error'; calls = 0;
    await assert.rejects(service.callGeminiCascade('Chào'));
    assert.equal(calls, 2);
    mode = 'auth'; calls = 0;
    await assert.rejects(service.callGeminiCascade('Chào'));
    assert.equal(calls, 1);
    mode = 'slow'; calls = 0;
    process.env.AI_REQUEST_TIMEOUT_MS = '150';
    const start = Date.now();
    const reply = await service.executeChatResponse('Phòng trọ là gì?');
    assert.match(reply.reply_text, /Phòng trọ là chỗ ở cho thuê/);
    assert.ok(Date.now() - start < 1500);
    await new Promise(resolve => setTimeout(resolve, 30));
    assert.ok(aborted > 0);
    mode = 'ok';
    await withAiDeadline(async () => {
      await new Promise(resolve => setTimeout(resolve, 160));
      await assert.rejects(service.callGeminiCascade('Chào'), /deadline/);
    });
  } finally {
    process.env.API_HNQ_KEY = '';
    delete process.env.AI_REQUEST_TIMEOUT_MS;
    provider.closeAllConnections();
    await new Promise<void>(resolve => provider.close(() => resolve()));
  }
});

test('Vietnamese shorthand, slang currency, dash ranges, and unaccented queries parse accurately', () => {
  const cases: Array<[string, Partial<Record<string, unknown>>]> = [
    ['Tìm phòng 3000k gần ICTU', { max_price: 3_000_000, near_location: 'ICTU' }],
    ['Tìm phòng dưới 3.000k', { max_price: 3_000_000, _price_strict_lt: true }],
    ['duoi 2500k gan tnut', { max_price: 2_500_000, _price_strict_lt: true, near_location: 'TNUT' }],
    ['3000k quay đầu', { max_price: 3_000_000, _price_strict_lt: undefined }],
    ['2tr5 đổ lại', { max_price: 2_500_000, _price_strict_lt: undefined }],
    ['Phòng 2 củ 5', { max_price: 2_500_000 }],
    ['Phòng 2m5 gần ICTU', { max_price: 2_500_000, near_location: 'ICTU' }],
    ['dưới 2 củ rưỡi', { max_price: 2_500_000, _price_strict_lt: true }],
    ['phòng dưới 8 lít', { max_price: 800_000, _price_strict_lt: true }],
    ['phòng 15 lít', { max_price: 1_500_000 }],
    ['dưới 9 xị', { max_price: 900_000, _price_strict_lt: true }],
    ['dưới 2000 cành', { max_price: 2_000_000, _price_strict_lt: true }],
    ['phòng 1tr5-2tr5', { min_price: 1_500_000, max_price: 2_500_000 }],
    ['phòng 2-3tr', { min_price: 2_000_000, max_price: 3_000_000 }],
    ['phòng 1500-2500k', { min_price: 1_500_000, max_price: 2_500_000 }],
    ['trên 1tr5', { min_price: 1_500_000, _price_strict_gt: true }],
    ['tìm phòng 2m cách ICTU 500m', { max_price: 2_000_000, max_distance_km: 0.5, near_location: 'ICTU' }],
  ];

  for (const [text, expected] of cases) {
    assert.equal(service.detectIntent(text), 'ROOM_SEARCH', `Intent should be ROOM_SEARCH for "${text}"`);
    const parsed = service.parseVietnameseQuery(text);
    for (const [key, val] of Object.entries(expected)) {
      assert.equal((parsed as any)[key], val, `Field "${key}" mismatch for "${text}"`);
    }
  }

  const slangAmenities = service.parseVietnameseQuery('tim phong gan ictu duoi 3000k co dh, nl, kk, kcc');
  assert.equal(slangAmenities.near_location, 'ICTU');
  assert.equal(slangAmenities.max_price, 3_000_000);
  assert.equal(slangAmenities._price_strict_lt, true);
  assert.deepEqual(
    new Set(slangAmenities.amenities),
    new Set(['air_conditioner', 'water_heater', 'private_bathroom', 'free_hours'])
  );

  const removed = service.parseVietnameseQuery('ko can dieu hoa', slangAmenities);
  assert.ok(!removed.amenities.includes('air_conditioner'));
});

test('troll and absurd housing queries respond gracefully with real DB range and preserve session context', async () => {
  const trollInputs = [
    ['Tìm phòng 0 đồng', /0 đồng|miễn phí/i],
    ['tìm phòng miễn phí ở chùa', /0 đồng|miễn phí/i],
    ['Tìm phòng -500k', /giá thuê âm/i],
    ['Tìm phòng 5k', /chưa đủ thuê/i],
    ['Tìm phòng 100 triệu', /100 triệu|vượt xa/i],
    ['Tìm phòng 1 tỷ', /1 tỷ|vượt xa/i],
    ['Tìm phòng dưới 100 triệu', /100 triệu|vượt xa/i],
    ['Tìm phòng rộng 1000m2', /diện tích/i],
    ['Tìm phòng cho 100 người', /sức chứa/i],
    ['Tìm phòng cách ICTU 500km', /bán kính/i],
    ['Tìm phòng trọ ở sao Hỏa', /Thái Nguyên/i],
  ] as const;

  for (const [text, pattern] of trollInputs) {
    const res = await request('/api/ai/chat', { message: text });
    assert.equal(res.status, 200, `Expected 200 for "${text}"`);
    assert.equal(res.data.rooms.length, 0, `Expected 0 rooms for troll "${text}"`);
    assert.equal(res.data.total_matched, 0, `Expected 0 total_matched for troll "${text}"`);
    assert.match(res.data.reply_text, pattern, `Unexpected reply for "${text}": ${res.data.reply_text}`);
    assert.ok(Array.isArray(res.data.actions) && res.data.actions.length >= 2, `Expected recovery chips for "${text}"`);
  }

  // Ensure a troll turn does NOT poison an existing valid search context
  const valid = await request('/api/ai/chat', { message: 'Gần ICTU dưới 2 triệu' });
  const sid = valid.data.session_id;
  const trollTurn = await request('/api/ai/chat', { message: 'Tìm phòng 0 đồng', session_id: sid });
  assert.equal(trollTurn.data.rooms.length, 0);
  assert.equal(trollTurn.data.structured_query.near_location, 'ICTU');
  assert.equal(trollTurn.data.structured_query.max_price, 2_000_000);

  const followUp = await request('/api/ai/chat', { message: 'Thêm wifi', session_id: sid });
  assert.equal(followUp.data.structured_query.near_location, 'ICTU');
  assert.equal(followUp.data.structured_query.max_price, 2_000_000);
  assert.ok(followUp.data.structured_query.amenities.includes('wifi'));
  assert.ok(followUp.data.rooms.length > 0);
});
