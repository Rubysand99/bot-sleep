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
const { moveToSoldCategory, rotateSoldCategory } = require('../utils/soldMove');

const CAT = '111111111111111111';

function mkGuild({ cat = { id: CAT, name: 'Sold', type: ChannelType.GuildCategory }, children = 0, extraCats = [] } = {}) {
    runtime.clearOverrides();
    const cache = new Map();
    if (cat) cat = { ...cat, async setName(n) { this.name = n; return this; } };
    if (cat) cache.set(cat.id, cat);
    for (const c of extraCats) cache.set(c.id, c);
    for (let i = 0; i < children; i++) cache.set('c' + i, { id: 'c' + i, parentId: CAT, type: ChannelType.GuildText });
    const g = { id: 'g1', created: [], channels: { cache, fetch: async (id) => cache.get(id) || null } };
    let seq = 900;
    g.channels.create = async (opts) => {
        const c = { id: String(++seq), name: opts.name, type: opts.type, permissionOverwrites: { cache: new Map() }, opts, async setName(n) { this.name = n; return this; }, async delete() { cache.delete(this.id); } };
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
    await t('đầy 50 kênh: cũ đổi thành "Sold 1", tạo "Sold" mới cùng quyền làm danh mục Sold', async () => {
        const g = mkGuild({ children: 50 });
        const old = g.channels.cache.get(CAT);
        old.permissionOverwrites = { cache: new Map([['r1', { id: 'r1', type: 0, allow: 1n, deny: 2n }]]) };
        const ch = mkChannel(g);
        const r = await moveToSoldCategory(ch, CAT);
        assert.ok(r.ok && r.moved && r.created);
        assert.strictEqual(old.name, 'Sold 1');
        assert.strictEqual(g.created[0].name, 'Sold');
        assert.deepStrictEqual(g.created[0].opts.permissionOverwrites, [{ id: 'r1', type: 0, allow: 1n, deny: 2n }]);
        assert.strictEqual(ch.parentId, g.created[0].id);
        assert.strictEqual(runtime.cfg('SOLD_CATEGORY_ID', 'g1'), g.created[0].id);
    });
    await t('đã có Sold 1 thì danh mục cũ thành "Sold 2"', async () => {
        const g = mkGuild({ children: 50, extraCats: [{ id: '222222222222222222', name: 'Sold 1', type: ChannelType.GuildCategory }] });
        await moveToSoldCategory(mkChannel(g), CAT);
        assert.strictEqual(g.channels.cache.get(CAT).name, 'Sold 2');
    });
    await t('kênh trong "Sold 1" không chuyển lại; 5 đơn cùng lúc khi đầy chỉ tạo 1 danh mục', async () => {
        const s1 = { id: '222222222222222222', name: 'Sold 1', type: ChannelType.GuildCategory };
        const g = mkGuild({ children: 50, extraCats: [s1] });
        const inS1 = mkChannel(g, { parentId: s1.id });
        const r = await moveToSoldCategory(inS1, CAT);
        assert.ok(r.ok && !r.moved); assert.strictEqual(inS1.calls.length, 0);
        const g2 = mkGuild({ children: 50 });
        const chs = [1, 2, 3, 4, 5].map(() => mkChannel(g2));
        const rs = await Promise.all(chs.map(c => moveToSoldCategory(c, CAT)));
        assert.ok(rs.every(x => x.ok)); assert.strictEqual(g2.created.length, 1);
        assert.ok(chs.every(c => c.parentId === g2.created[0].id));
    });
    await t('/removecategory: dọn khi chưa đầy; danh mục trống thì từ chối', async () => {
        const g = mkGuild({ children: 3 });
        const r = await rotateSoldCategory(g, CAT);
        assert.ok(r.ok); assert.strictEqual(r.archivedName, 'Sold 1'); assert.strictEqual(r.category.name, 'Sold');
        assert.strictEqual(runtime.cfg('SOLD_CATEGORY_ID', 'g1'), r.category.id);
        const again = await rotateSoldCategory(g, r.category.id);
        assert.ok(!again.ok); assert.match(again.problem, /trống/);
        assert.strictEqual(g.created.length, 1);
    });
    await t('đổi tên thất bại: xóa danh mục vừa tạo, giữ nguyên cấu hình', async () => {
        const g = mkGuild({ children: 3 });
        g.channels.cache.get(CAT).setName = async () => { throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
        const r = await rotateSoldCategory(g, CAT);
        assert.ok(!r.ok); assert.match(r.problem, /Manage Channels/);
        assert.ok(!g.channels.cache.has(g.created[0].id));
        assert.strictEqual(runtime.cfg('SOLD_CATEGORY_ID', 'g1'), '');
    });
    await t('đầy mà bot thiếu quyền tạo danh mục: báo rõ lý do', async () => {
        const g = mkGuild({ children: 50 });
        g.channels.create = async () => { throw Object.assign(new Error('Missing Permissions'), { code: 50013 }); };
        const r = await moveToSoldCategory(mkChannel(g), CAT);
        assert.ok(!r.ok); assert.match(r.problem, /Manage Channels/);
    });
    await t('Discord báo đầy dù bộ nhớ đệm đếm thiếu: tự sang danh mục mới', async () => {
        const g = mkGuild();
        const ch = mkChannel(g, { fail: Object.assign(new Error('Maximum number of channels in category reached'), { code: 50035 }) });
        const orig = ch.setParent.bind(ch); let n = 0;
        ch.setParent = async (id, o) => { if (++n === 1) return orig(id, o); ch.calls.push([id, o]); ch.parentId = id; };
        const r = await moveToSoldCategory(ch, CAT);
        assert.ok(r.ok && r.moved && r.created); assert.strictEqual(g.created[0].name, 'Sold');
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
