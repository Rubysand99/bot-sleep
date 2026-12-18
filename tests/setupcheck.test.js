// Kiểm thử /kiemtra: phát hiện thiếu cấu hình, quyền, kênh sai loại
const assert = require('assert');
const Module = require('module');
const { FakeMongoClient } = require('./fakeMongo');
const origLoad = Module._load;
Module._load = function (request, ...rest) { return request === 'mongodb' ? { MongoClient: FakeMongoClient } : origLoad.call(this, request, ...rest); };
process.env.OWNER_ID = '800000000000000001'; process.env.BOT_PROFILE = 'cartone';
process.env.MONGODB_URI = 'mongodb://fake'; process.env.DATA_ENCRYPTION_KEY = 'x'.repeat(32);
const db = require('../utils/db');
const { ChannelType } = require('discord.js');
const { runSetupCheck, summarize } = require('../utils/setupCheck');
const runtime = require('../utils/runtime');
let pass = 0;
const t = async (n, f) => { await f(); pass++; console.log(`  ✅ ${n}`); };
const perms = (has) => ({ has: (p) => has === 'all' || has.includes(p) });
(async () => {
    await db.connect();
    const textCh = { id: '800000000000000100', type: ChannelType.GuildText, permissionsFor: () => perms('all') };
    const textNoPerm = { id: '800000000000000101', type: ChannelType.GuildText, permissionsFor: () => perms([]) };
    const cat = { id: '800000000000000102', type: ChannelType.GuildCategory, permissionsFor: () => perms('all') };
    const chans = new Map([[textCh.id, textCh], [textNoPerm.id, textNoPerm], [cat.id, cat]]);
    const guild = { id: '800000000000000200', name: 'G', mfaLevel: 1, roles: { cache: new Map() }, channels: { cache: chans, fetch: async () => null },
        members: { me: { permissions: perms([]) } } };
    const client = { user: {}, emojis: { cache: new Map() } };

    await t('server trống: báo thiếu kênh, thiếu quyền, 2FA', async () => {
        const s = await runSetupCheck(client, guild);
        const text = JSON.stringify(s);
        assert.ok(text.includes('chưa đặt'), 'kênh chưa đặt');
        assert.ok(text.includes('Bot thiếu quyền'), 'thiếu quyền');
        assert.ok(text.includes('Two factor'), 'cảnh báo 2FA');
        assert.ok(summarize(s).bad > 0);
    });
    await t('kênh sai loại / thiếu quyền được phát hiện; cấu hình đúng thì ✅', async () => {
        runtime.setOverride('TICKET_CATEGORY_ID@' + guild.id, textCh.id);     // kênh thường thay vì danh mục
        runtime.setOverride('BILL_ID@' + guild.id, textNoPerm.id);            // thiếu quyền gửi
        runtime.setOverride('TRANSCRIPT_ID@' + guild.id, textCh.id);          // đúng
        const lines = (await runSetupCheck(client, guild))[2].lines.join('\n');
        assert.ok(/Danh mục chứa ticket\*\*: <#\d+> phải là DANH MỤC/.test(lines));
        assert.ok(/Kênh gửi bill\*\*: <#\d+> bot thiếu quyền/.test(lines));
        assert.ok(/✅ \*\*Kênh lưu transcript/.test(lines));
    });
    await t('quyền Administrator: đủ quyền; không có OWNER_ID thì báo lỗi', async () => {
        guild.members.me.permissions = { has: () => true };
        assert.ok((await runSetupCheck(client, guild))[1].lines.some(l => l.includes('Administrator')));
        delete process.env.OWNER_ID;
        assert.ok((await runSetupCheck(client, guild))[0].lines.some(l => l.includes('OWNER_ID')));
    });
    console.log(`\n${pass} kiểm thử /kiemtra đạt`);
    process.exit(0);
})().catch(e => { console.error('❌', e); process.exit(1); });
