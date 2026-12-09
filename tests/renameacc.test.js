// Kiểm thử db.renameAccount (đổi username acc) bằng Mongo giả lập
const assert = require('assert');
const Module = require('module');
const { FakeMongoClient } = require('./fakeMongo');
const origLoad = Module._load;
Module._load = function (request, ...rest) { return request === 'mongodb' ? { MongoClient: FakeMongoClient } : origLoad.call(this, request, ...rest); };
process.env.MONGODB_URI = 'mongodb://fake'; process.env.DATA_ENCRYPTION_KEY = 'khoa-test-khoa-test-khoa-test-123'; process.env.GUILD_ID = process.env.GUILD_ID || '1';
const db = require('../utils/db');
let pass = 0;
const t = async (n, f) => { await f(); pass++; console.log(`  ✅ ${n}`); };
(async () => {
    await db.connect();
    await db.upsertAccount({ username: 'Old', price: '100k', sellerId: '9', status: 'AVAILABLE' }, { password: 'bimat' });
    await t('đổi tên: giữ giá / người bán / mật khẩu, mất tên cũ', async () => {
        const r = await db.renameAccount('Old', 'NewName');
        assert.deepStrictEqual(r, { ok: true, status: 'AVAILABLE' });
        assert.strictEqual(await db.getAccount('Old'), null);
        const a = await db.getAccount('NewName');
        assert.ok(a && a.username === 'NewName' && a.price === '100k' && a.sellerId === '9' && a.status === 'AVAILABLE');
        assert.strictEqual((await db.getAccountCredentials('NewName')).password, 'bimat');
    });
    await t('trùng tên: báo exists, acc cũ giữ nguyên trạng thái', async () => {
        await db.upsertAccount({ username: 'Other', price: '1k', sellerId: '9', status: 'AVAILABLE' });
        const r = await db.renameAccount('Other', 'newname');
        assert.deepStrictEqual(r, { ok: false, reason: 'exists' });
        assert.strictEqual((await db.getAccount('Other')).status, 'AVAILABLE');
    });
    await t('acc đang khóa đổi tên vẫn khóa; acc đang có đơn / đã bán thì không đổi', async () => {
        await db.lockAccount('NewName');
        assert.deepStrictEqual(await db.renameAccount('NewName', 'Locked1'), { ok: true, status: 'LOCKED' });
        assert.strictEqual((await db.getAccount('Locked1')).status, 'LOCKED');
        await db.claimAccount('Other', {});
        assert.strictEqual((await db.renameAccount('Other', 'Zzz')).reason, 'busy');
        assert.strictEqual((await db.renameAccount('khongco', 'Zzz')).reason, 'busy');
    });
    console.log(`\n${pass} kiểm thử đổi username đạt`);
    process.exit(0);
})().catch(e => { console.error('❌', e); process.exit(1); });
