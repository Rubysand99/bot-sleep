// Kiểm thử chuyển kênh sang danh mục Sold (chạy độc lập: node tests/sold-move.test.js)
const assert = require('assert');
const Module = require('module');
process.env.MONGODB_URI = 'mongodb://fake';
process.env.DATA_ENCRYPTION_KEY = 'test-key-test-key-test-key-1234';
process.env.LOG_LEVEL = 'error';
delete process.env.SOLD_CATEGORY_ID;
const { FakeMongoClient } = require('./fakeMongo');
const origLoad = Module._load;
Module._load = function (request, ...rest) { return request === 'mongodb' ? { MongoClient: FakeMongoClient } : origLoad.call(this, request, ...rest); };
const { ChannelType } = require('discord.js');
const db = require('../utils/db');
const runtime = require('../utils/runtime');
const { moveToSoldCategory, cleanSoldCategory } = require('../utils/soldMove');

const CAT = '111111111111111111';

function mkGuild({ cat = { id: CAT, name: 'Sold', type: ChannelType.GuildCategory }, children = 0, extraCats = [] } = {}) {
    runtime.clearOverrides();
    const cache = new Map();
    if (cat) cat = { ...cat, async setName(n) { this.name = n; return this; } };
    if (cat) cache.set(cat.id, cat);
    for (const c of extraCats) cache.set(c.id, c);
    for (let i = 0; i < children; i++) cache.set('c' + i, { id: 'c' + i, name: 'k' + i, parentId: CAT, type: ChannelType.GuildText, async delete() { cache.delete(this.id); } });
    const g = { id: 'g1', created: [], channels: { cache, fetch: async (id) => cache.get(id) || null } };
    let seq = 900;
    g.channels.create = async (opts) => {
        const c = { id: String(++seq), parentId: opts.parent || null, async setParent(p) { this.parentId = p; }, name: opts.name, type: opts.type, permissionOverwrites: { cache: new Map() }, opts, sent: [], async send(m) { this.sent.push(m); return { edit: async (x) => { this.sent[this.sent.length - 1] = x; } }; }, async setName(n) { this.name = n; return this; } };
        cache.set(c.id, c); g.created.push(c); return c;
    };
    return g;
}
function mkChannel(guild, { parentId = null, fail = null } = {}) {
    return { guild, parentId, calls: [], async setParent(id, o) { this.calls.push([id, o]); if (fail) throw fail; this.parentId = id; } };
}

let pass = 0;
const t = async (name, fn) => { await fn(); pass++; console.log('  ✅ ' + name); };

(async () => {
    await db.connect();
    console.log('\nChuyển kênh sang danh mục Sold:');
    await t('chuyển thành công và giữ nguyên quyền kênh (lockPermissions: false)', async () => {
        const ch = mkChannel(mkGuild());
        const r = await moveToSoldCategory(ch, CAT);
        assert.ok(r.ok && r.moved);
        assert.deepStrictEqual(ch.calls[0], [CAT, { lockPermissions: false }]);
    });
    await t('đã ở trong danh mục Sold thì không gọi lại', async () => {
        const ch = mkChannel(mkGuild(), { parentId: CAT });
        const r = await moveToSoldCategory(ch, CAT);
        assert.ok(r.ok && !r.moved); assert.strictEqual(ch.calls.length, 0);
    });
    await t('chưa đặt danh mục / danh mục không thuộc server / không phải category', async () => {
        assert.match((await moveToSoldCategory(mkChannel(mkGuild()), null)).problem, /Chưa đặt/);
        assert.match((await moveToSoldCategory(mkChannel(mkGuild({ cat: null })), CAT)).problem, /không thuộc server/);
        const textCh = { id: CAT, name: 'x', type: ChannelType.GuildText };
        assert.match((await moveToSoldCategory(mkChannel(mkGuild({ cat: textCh })), CAT)).problem, /không phải là danh mục/);
    });
    const left = (g) => [...g.channels.cache.values()].filter(c => c.parentId === CAT && !String(c.name).startsWith('sold-')).length;
    const list = (m) => m.embeds[0].toJSON().description;
    const reset = async () => { await db.saveSetting('SOLD_LOG_CHANNEL@g1', null); await db.saveSetting('SOLD_CLEANED@g1', null); };

    await t('đầy 50 kênh: xóa hết, ghi tên vào kênh sold-50, giữ danh mục và chuyển kênh mới vào', async () => {
        await reset();
        const g = mkGuild({ children: 50 });
        const ch = mkChannel(g);
        const r = await moveToSoldCategory(ch, CAT);
        assert.ok(r.ok && r.moved); assert.strictEqual(r.cleaned, 50); assert.strictEqual(ch.parentId, CAT);
        assert.strictEqual(left(g), 0); assert.ok(g.channels.cache.has(CAT));
        assert.strictEqual(g.created.length, 1); assert.strictEqual(g.created[0].name, 'sold-50');
        assert.strictEqual(g.created[0].opts.parent, undefined); assert.strictEqual(g.created[0].parentId, CAT);
        assert.strictEqual(g.created[0].sent.length, 1); assert.match(list(g.created[0].sent[0]), /k49/);
    });
    await t('lần dọn sau dùng lại kênh cũ, thêm 1 embed, số cộng dồn; trống thì từ chối', async () => {
        await reset();
        const g = mkGuild({ children: 3 });
        const r = await cleanSoldCategory(g, CAT);
        assert.ok(r.ok); assert.strictEqual(r.count, 3); assert.strictEqual(g.created[0].opts.parent, CAT);
        g.channels.cache.set('x', { id: 'x', name: 'x', parentId: CAT, type: ChannelType.GuildText, async delete() { g.channels.cache.delete('x'); } });
        const r2 = await cleanSoldCategory(g, CAT);
        assert.ok(r2.ok); assert.strictEqual(r2.total, 4); assert.strictEqual(g.created.length, 1);
        assert.strictEqual(g.created[0].sent.length, 2); assert.strictEqual(g.created[0].name, 'sold-4');
        assert.match((await cleanSoldCategory(g, CAT)).problem, /không có kênh/);
    });
    await t('5 đơn cùng lúc khi đầy chỉ dọn 1 lần; kênh xóa lỗi không bị ghi là đã dọn', async () => {
        await reset();
        const g = mkGuild({ children: 50 });
        g.channels.cache.get('c0').delete = async () => { throw new Error('x'); };
        const chs = [1, 2, 3, 4, 5].map(() => mkChannel(g));
        const rs = await Promise.all(chs.map(c => moveToSoldCategory(c, CAT)));
        assert.ok(rs.every(x => x.ok));
        assert.strictEqual(g.created[0].sent.length, 1);
        assert.doesNotMatch(list(g.created[0].sent[0]), /k0\n/);
    });
    await t('chọn danh mục khác: chỉ xóa kênh ở đó, nhật ký vẫn nằm trong Sold; chặn danh mục ticket', async () => {
        await reset();
        const other = { id: '333333333333333333', name: 'Cũ', type: ChannelType.GuildCategory };
        const g = mkGuild({ children: 2, extraCats: [other] });
        g.channels.cache.set('o1', { id: 'o1', name: 'o1', parentId: other.id, type: ChannelType.GuildText, async delete() { g.channels.cache.delete('o1'); } });
        runtime.setOverride('TICKET_CATEGORY_ID@g1', other.id);
        assert.match((await cleanSoldCategory(g, CAT, other.id)).problem, /ticket/);
        runtime.clearOverrides();
        const r = await cleanSoldCategory(g, CAT, other.id);
        assert.ok(r.ok); assert.strictEqual(r.count, 1); assert.strictEqual(left(g), 2);
        assert.strictEqual(g.created[0].parentId, CAT);
    });
    await t('không tạo được kênh ghi nhật ký thì KHÔNG xóa gì', async () => {
        await reset();
        const g = mkGuild({ children: 3 });
        g.channels.create = async () => { throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
        const r = await cleanSoldCategory(g, CAT);
        assert.ok(!r.ok); assert.match(r.problem, /Manage Channels/); assert.strictEqual(left(g), 3);
    });
    await reset();
    await t('đầy mà bot thiếu quyền tạo danh mục: báo rõ lý do', async () => {
        const g = mkGuild({ children: 50 });
        g.channels.create = async () => { throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
        const r = await moveToSoldCategory(mkChannel(g), CAT);
        assert.ok(!r.ok); assert.match(r.problem, /Manage Channels/);
    });
    await t('Discord báo đầy dù bộ nhớ đệm đếm thiếu: dọn rồi thử lại', async () => {
        await reset();
        const g = mkGuild({ children: 2 });
        const ch = mkChannel(g); let n = 0;
        ch.setParent = async (id) => { if (++n === 1) throw Object.assign(new Error('Maximum number of channels in category reached'), { code: 50035 }); ch.parentId = id; };
        const r = await moveToSoldCategory(ch, CAT);
        assert.ok(r.ok && r.moved); assert.strictEqual(r.cleaned, 2); assert.strictEqual(ch.parentId, CAT);
    });
    await t('lỗi từ Discord: thiếu quyền (50013) và đầy (50035) được dịch ra lý do', async () => {
        const perm = await moveToSoldCategory(mkChannel(mkGuild(), { fail: Object.assign(new Error('Missing Permissions'), { code: 50013 }) }), CAT);
        assert.match(perm.problem, /Manage Channels/); assert.ok(perm.err);
        const gFull = mkGuild(); gFull.channels.create = async () => { throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
        const full = await moveToSoldCategory(mkChannel(gFull, { fail: Object.assign(new Error('Maximum number of channels in category reached'), { code: 50035 }) }), CAT);
        assert.ok(!full.ok); assert.match(full.problem, /đầy|Manage Channels/);
    });
    console.log(`\n${pass} kiểm thử đạt.`);
})().catch(e => { console.error('❌', e.message); process.exit(1); });
