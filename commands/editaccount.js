const { SlashCommandBuilder, EmbedBuilder, AttachmentBuilder } = require('discord.js');
const cardGif = require('../utils/cardGif');
const db = require('../utils/db');
const emojis = require('../utils/emojis');
const { formatPriceDisplay } = require('../utils/money');
const { buildCardRow } = require('../utils/cardButtons');
const { buildStockDescription } = require('../utils/stockNote');
const { checkStaffOrOwner, canSell } = require('../utils/permissions');
const { buildEditPatch, CRED_FIELDS, stockChannelName, STOCK_NAME_RE, USERNAME_RE } = require('../utils/editAccount');

const NON_KEY_RE = /^non[0-9a-f]{6}$/;
const displayUsername = (name) => (NON_KEY_RE.test(String(name || '')) ? 'NON' : String(name || 'N/A'));

module.exports = {
    data: new SlashCommandBuilder()
        .setName('editaccount')
        .setDescription('Sửa thông tin acc đang bán (giá, rank, capes, người bán, đăng nhập) và cập nhật lại card')
        .addStringOption(o => o.setName('acc').setDescription('Username acc cần sửa (acc không username: dùng mã non... bot báo lúc đăng)').setRequired(true).setAutocomplete(true))
        .addStringOption(o => o.setName('sotien').setDescription('Giá mới (vd: 100k, 1.2M)'))
        .addStringOption(o => o.setName('username').setDescription('Username mới của acc (1-16 ký tự: chữ, số, _)'))
        .addUserOption(o => o.setName('seller').setDescription('Người bán mới (Owner, Staff hoặc Seller)'))
        .addStringOption(o => o.setName('rank').setDescription('Rank mới (NON = xóa rank)'))
        .addStringOption(o => o.setName('capes').setDescription('Cape mới, cách nhau bằng dấu phẩy (NON = xóa hết)'))
        .addStringOption(o => o.setName('primaryemail').setDescription('Primary Email mới (NON = xóa)'))
        .addStringOption(o => o.setName('recoverycode').setDescription('Recovery Code mới (NON = xóa)'))
        .addStringOption(o => o.setName('securityemail').setDescription('Security Email mới (NON = xóa)'))
        .addStringOption(o => o.setName('password').setDescription('Password mới (NON = xóa)'))
        .addStringOption(o => o.setName('secretkey').setDescription('Secret Key mới (NON = xóa)')),

    async autocomplete(interaction) {
        const focused = interaction.options.getFocused();
        const accounts = await db.findAccounts({ status: { $in: ['AVAILABLE', 'LOCKED'] } });
        await interaction.respond(require('../utils/listAcc').suggest(accounts, focused));
    },

    async execute(interaction) {
        if (!checkStaffOrOwner(interaction.member)) {
            return await interaction.reply({ content: '❌ Lệnh này chỉ dành cho Staff hoặc Owner!', allowedMentions: { parse: [] } });
        }
        await interaction.deferReply();
        try {
            const key = (interaction.options.getString('acc') || '').trim();
            const account = await db.getAccount(key);
            if (!account) return await interaction.editReply({ content: `❌ Không tìm thấy acc \`${key}\` trong kho.` });
            if (account.status === 'PROCESSING') return await interaction.editReply({ content: '⏳ Acc này đang có đơn giao dịch, chưa sửa được.' });
            if (account.status === 'SOLD') return await interaction.editReply({ content: '❌ Acc này đã bán, không sửa được.' });

            const sellerUser = interaction.options.getUser('seller');
            if (sellerUser) {
                const m = await interaction.guild.members.fetch(sellerUser.id).catch(() => null);
                if (!canSell(m)) return await interaction.editReply({ content: `❌ <@${sellerUser.id}> không phải Owner / Staff / Seller nên không thể đứng bán!`, allowedMentions: { parse: [] } });
            }
            const input = {
                price: interaction.options.getString('sotien'),
                rank: interaction.options.getString('rank'),
                capes: interaction.options.getString('capes'),
                sellerId: sellerUser?.id || null
            };
            for (const f of CRED_FIELDS) input[f] = interaction.options.getString(f.toLowerCase());
            const { patch, credentials, changed } = buildEditPatch(account, input);
            const newName = (interaction.options.getString('username') || '').trim();
            if (!changed.length && !newName) return await interaction.editReply({ content: '⚠️ Bạn chưa nhập gì để sửa. Điền ít nhất 1 ô (sotien, username, seller, rank, capes, password...).' });

            // Đổi username: đổi mã acc (nút BUY, kho, thông tin đăng nhập đi theo)
            let acctKey = account.username;
            if (newName && newName !== account.username) {
                if (!USERNAME_RE.test(newName)) return await interaction.editReply({ content: '❌ Username mới chỉ gồm chữ, số, dấu _ và dài 1-16 ký tự.' });
                const res = await db.renameAccount(account.username, newName);
                if (!res.ok) {
                    return await interaction.editReply({ content: res.reason === 'exists' ? `❌ Username \`${newName}\` đã có trong kho.` : '⏳ Acc vừa có người mở đơn hoặc đã bán, chưa đổi tên được.' });
                }
                acctKey = newName;
                changed.push('username');
            }

            // Đăng nhập: trộn với thông tin đã lưu (ô nào không nhập thì giữ nguyên)
            if (credentials) {
                const old = (await db.getAccountCredentials(acctKey).catch(() => null)) || {};
                const merged = { ...old, ...credentials };
                const ok = await db.upsertAccount({ username: acctKey }, merged);
                if (!ok) return await interaction.editReply({ content: '⏳ Acc vừa có người mở đơn, chưa sửa được.' });
                // Ô bị xóa hết (NON cho mọi ô): upsertAccount bỏ qua object rỗng, nên ghi lại cờ cho đúng
                if (!Object.values(merged).some(Boolean)) await db.updateAccount(acctKey, { hasCredentials: false });
            }
            if (Object.keys(patch).length) await db.updateAccount(acctKey, patch);

            // Vẽ lại card + sửa tin nhắn card (nếu thay đổi phần hiển thị)
            const view = changed.filter(c => ['price', 'rank', 'capes', 'seller', 'username'].includes(c));
            let cardNote = '';
            if (view.length && account.cardChannelId && account.cardMessageId) {
                const fresh = { ...account, ...patch, username: acctKey };
                try {
                    const botUser = interaction.client.user;
                    const card = await cardGif.renderStockCard({
                        username: displayUsername(fresh.username), price: fresh.price || '', rank: fresh.rank || 'NON', capes: fresh.capes || '',
                        botName: botUser?.displayName || botUser?.username || 'BOT',
                        botAvatarUrl: botUser?.displayAvatarURL?.({ extension: 'png', size: 128 }) || null
                    });
                    const channel = await interaction.client.channels.fetch(account.cardChannelId).catch(() => null);
                    const msg = channel ? await channel.messages.fetch(account.cardMessageId).catch(() => null) : null;
                    if (!msg) {
                        cardNote = '\n⚠️ Không tìm thấy tin nhắn card cũ nên chưa cập nhật ảnh (dữ liệu đã lưu).';
                    } else {
                        const embed = new EmbedBuilder()
                            .setDescription(buildStockDescription({
                                guild: interaction.guild, username: displayUsername(fresh.username), price: fresh.price,
                                capes: fresh.capes, rank: fresh.rank, sellerId: fresh.sellerId
                            }))
                            .setImage(`attachment://${card.name}`)
                            .setColor('#2b2d31');
                        await msg.edit({ embeds: [embed], files: [new AttachmentBuilder(card.buffer, { name: card.name })], attachments: [], components: view.includes('username') ? [buildCardRow(account.status === 'LOCKED' ? 'locked' : 'available', acctKey, interaction.guildId)] : msg.components });
                        // Tên kênh dạng ✅・160k・4-username account mc: đổi theo giá / số cape / username mới
                        if (channel && STOCK_NAME_RE.test(channel.name || '') && (view.includes('price') || view.includes('capes') || view.includes('username'))) {
                            const icon = channel.name.startsWith('⌛') ? '⌛' : '✅';
                            channel.setName(stockChannelName(icon, formatPriceDisplay(fresh.price), emojisCount(fresh.capes), fresh.username)).catch(() => null);
                        }
                    }
                } catch (err) {
                    console.error('[LỖI EDITACCOUNT CARD]:', err);
                    cardNote = '\n⚠️ Đã lưu thay đổi nhưng cập nhật ảnh card bị lỗi.';
                }
            }
            const names = { price: 'giá', rank: 'rank', capes: 'capes', seller: 'người bán', credentials: 'thông tin đăng nhập', username: 'username' };
            await interaction.editReply({
                content: `✅ Đã sửa acc \`${acctKey}\`: ${changed.map(c => names[c] || c).join(', ')}.${cardNote}`,
                allowedMentions: { parse: [] }
            });
        } catch (err) {
            console.error('[LỖI EDITACCOUNT]:', err);
            await interaction.editReply({ content: `❌ Đã xảy ra lỗi: ${err.message}` }).catch(() => null);
        }
    }
};

function emojisCount(capes) {
    const t = String(capes || '').trim();
    if (!t) return 0;
    const em = t.match(/<a?:[a-zA-Z0-9_]+:[0-9]+>/g);
    return em ? new Set(em).size : t.split(/[,\n]+/).map(x => x.trim()).filter(Boolean).length;
}
