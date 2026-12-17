// Kiểm thử luồng /editaccount mới: embed chọn + nút Tài khoản / Minecraft + form điền sẵn
const assert = require('assert');
const Module = require('module');
const { FakeMongoClient } = require('./fakeMongo');
const origLoad = Module._load;
Module._load = function (request, ...rest) { return request === 'mongodb' ? { MongoClient: FakeMongoClient } : origLoad.call(this, request, ...rest); };
const OWNER = '111111111111111111';
process.env.MONGODB_URI = 'mongodb://fake'; process.env.DATA_ENCRYPTION_KEY = 'khoa-test-khoa-test-khoa-test-123';
process.env.GUILD_ID = process.env.GUILD_ID || '1'; process.env.OWNER_ID = OWNER;
const db = require('../utils/db');
const cmd = require('../commands/editaccount');

let pass = 0;
const t = async (n, f) => { await f(); pass++; console.log(`  ✅ ${n}`); };
const guild = { id: '1', members: { cache: new Map(), fetch: async (id) => ({ id, guild, roles: { cache: new Map() } }) }, channels: { cache: new Map() } };
const member = { id: OWNER, guild, roles: { cache: new Map() } };
const client = { user: { username: 'BOT' }, channels: { fetch: async () => null } };
const base = () => {
    const it = { member, guild, guildId: '1', client, user: { id: OWNER }, replies: [] };
    it.reply = async (x) => { it.replies.push(x); };
    it.deferReply = async (o) => { it.deferOpts = o; };
    it.editReply = async (x) => { it.replies.push(x); };
    it.showModal = async (m) => { it.modal = m.toJSON(); };
    return it;
};
const modalSubmit = (customId, values) => Object.assign(base(), { customId, fields: { getTextInputValue: (id) => values[id] ?? '' } });
const fieldsOf = (m) => Object.fromEntries(m.components.map(r => [r.components[0].custom_id, r.components[0].value]));

(async () => {
    await db.connect();
    await db.upsertAccount({ username: 'RauzVN', price: '170k', rank: 'NON', capes: '', sellerId: OWNER, status: 'AVAILABLE' },
        { primaryEmail: 'a@outlook.com', recoveryCode: 'VLX2F', password: 'sài reco' });

    await t('lệnh chỉ có ô username; trả embed CHỈNH SỬA TÀI KHOẢN + 2 nút, chỉ mình người dùng thấy', async () => {
        const opts = cmd.data.toJSON().options;
        assert.deepStrictEqual(opts.map(o => o.name), ['username']);
        assert.ok(opts[0].autocomplete);
        const it = Object.assign(base(), { options: { getString: () => 'RauzVN' } });
        await cmd.execute(it);
        const r = it.replies[0];
        assert.ok(it.deferOpts && it.deferOpts.flags, 'chỉ mình người dùng thấy');
        const e = r.embeds[0].toJSON();
        assert.strictEqual(e.title, '📝 CHỈNH SỬA TÀI KHOẢN: RauzVN');
        assert.ok(e.description.includes('Nút Tài khoản') && e.description.includes('Nút Minecraft'));
        assert.ok(e.footer.text.endsWith('• Account Editor'));
        const btns = r.components[0].toJSON().components;
        assert.deepStrictEqual(btns.map(b => b.label), ['Tài khoản', 'Minecraft']);
    });
    await t('nút Tài khoản: form 5 ô điền sẵn, ô trống hiện NON', async () => {
        const it = Object.assign(base(), { customId: `${cmd.BTN_PREFIX}cred:RauzVN` });
        await cmd.handleButton(it);
        assert.deepStrictEqual(fieldsOf(it.modal), { primaryEmail: 'a@outlook.com', recoveryCode: 'VLX2F', securityEmail: 'NON', password: 'sài reco', secretKey: 'NON' });
    });
    await t('nút Minecraft: form Username / Giá / Capes / Rank / Seller điền sẵn', async () => {
        const it = Object.assign(base(), { customId: `${cmd.BTN_PREFIX}mc:RauzVN` });
        await cmd.handleButton(it);
        assert.deepStrictEqual(fieldsOf(it.modal), { username: 'RauzVN', price: '170k', capes: 'NON', rank: 'NON', seller: OWNER });
    });
    await t('gửi form Tài khoản: chỉ lưu ô bị đổi, NON = xóa', async () => {
        const it = modalSubmit(`${cmd.MODAL_PREFIX}cred:RauzVN`, { primaryEmail: 'a@outlook.com', recoveryCode: 'VLX2F', securityEmail: 'sec@x.com', password: 'NON', secretKey: 'NON' });
        await cmd.handleModal(it);
        assert.ok(it.replies.at(-1).content.includes('thông tin đăng nhập'));
        const c = await db.getAccountCredentials('RauzVN');
        assert.strictEqual(c.securityEmail, 'sec@x.com');
        assert.ok(!c.password);
        assert.strictEqual(c.primaryEmail, 'a@outlook.com');
    });
    await t('gửi form Minecraft không đổi gì: báo không có thay đổi', async () => {
        const it = modalSubmit(`${cmd.MODAL_PREFIX}mc:RauzVN`, { username: 'RauzVN', price: '170k', capes: 'NON', rank: 'NON', seller: OWNER });
        await cmd.handleModal(it);
        assert.ok(it.replies.at(-1).content.includes('Không có gì thay đổi'));
    });
    await t('gửi form Minecraft: đổi giá, cape, rank, username', async () => {
        const it = modalSubmit(`${cmd.MODAL_PREFIX}mc:RauzVN`, { username: 'RauzNew', price: '180k', capes: 'Pan, Common', rank: 'MVP+', seller: OWNER });
        await cmd.handleModal(it);
        assert.ok(/giá, rank, capes, username/.test(it.replies.at(-1).content), it.replies.at(-1).content);
        const a = await db.getAccount('RauzNew');
        assert.ok(a.price === '180k' && a.capes === 'Pan, Common' && a.rank === 'MVP+');
        assert.strictEqual((await db.getAccountCredentials('RauzNew')).securityEmail, 'sec@x.com');
    });
    await t('giá sai hoặc seller không phải ID: báo lỗi, không lưu', async () => {
        let it = modalSubmit(`${cmd.MODAL_PREFIX}mc:RauzNew`, { username: 'RauzNew', price: 'abc', capes: 'NON', rank: 'NON', seller: OWNER });
        await cmd.handleModal(it);
        assert.ok(it.replies.at(-1).content.includes('Giá bán không hợp lệ'));
        it = modalSubmit(`${cmd.MODAL_PREFIX}mc:RauzNew`, { username: 'RauzNew', price: '180k', capes: 'NON', rank: 'NON', seller: 'abc' });
        await cmd.handleModal(it);
        assert.ok(it.replies.at(-1).content.includes('ID Discord'));
        assert.strictEqual((await db.getAccount('RauzNew')).price, '180k');
    });
    await t('acc đã bán / đang có đơn: không mở được', async () => {
        await db.claimAccount('RauzNew', {});
        const it = Object.assign(base(), { customId: `${cmd.BTN_PREFIX}mc:RauzNew` });
        await cmd.handleButton(it);
        assert.ok(!it.modal && it.replies[0].content.includes('đang có đơn'));
    });
    console.log(`\n${pass} kiểm thử luồng /editaccount đạt`);
    process.exit(0);
})().catch(e => { console.error('❌', e); process.exit(1); });
