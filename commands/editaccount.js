const {
    SlashCommandBuilder, EmbedBuilder, AttachmentBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
    ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags
} = require('discord.js');
const cardGif = require('../utils/cardGif');
const db = require('../utils/db');
const emojis = require('../utils/emojis');
const { formatPriceDisplay } = require('../utils/money');
const { buildCardRow } = require('../utils/cardButtons');
const { buildStockDescription } = require('../utils/stockNote');
const { checkStaffOrOwner, canSell } = require('../utils/permissions');
const profile = require('../utils/profile');
const { buildEditPatch, CRED_FIELDS, stockChannelName, STOCK_NAME_RE, USERNAME_RE } = require('../utils/editAccount');

const NON_KEY_RE = /^non[0-9a-f]{6}$/;
const displayUsername = (name) => (NON_KEY_RE.test(String(name || '')) ? 'NON' : String(name || 'N/A'));

const EPHEMERAL = MessageFlags.Ephemeral;
// customId: nút editacc_btn:<cred|mc>:<acc>, form editacc_modal:<cred|mc>:<acc>
const BTN_PREFIX = 'editacc_btn:';
const MODAL_PREFIX = 'editacc_modal:';
const CRED_LABELS = { primaryEmail: 'Primary Email', recoveryCode: 'Recovery Code', securityEmail: 'Security Email', password: 'Password', secretKey: 'Secret Key' };
const orNon = (v) => (String(v ?? '').trim() || 'NON');

// Màn hình chọn: embed CHỈNH SỬA TÀI KHOẢN + 2 nút Tài khoản / Minecraft
function buildEditorPayload(account) {
    const key = account.username;
    const embed = new EmbedBuilder()
        .setColor('#5865F2')
        .setTitle(`📝 CHỈNH SỬA TÀI KHOẢN: ${displayUsername(key)}`)
        .setDescription(
            'Vui lòng chọn tính năng cần chỉnh sửa:\n\n' +
            '• 🔐 **Nút Tài khoản:** Sửa Email, Password, Recovery Code, Secret Key...\n' +
            '• ✨ **Nút Minecraft:** Sửa Username, Giá bán, Capes, Rank, Seller...'
        )
        .setFooter({ text: `${profile.brand()} • Account Editor` });
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`${BTN_PREFIX}cred:${key}`).setLabel('Tài khoản').setEmoji('🔐').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`${BTN_PREFIX}mc:${key}`).setLabel('Minecraft').setEmoji('✨').setStyle(ButtonStyle.Primary)
    );
    return { embeds: [embed], components: [row] };
}

const input = (id, label, value, { required = false, max = 200 } = {}) => new ActionRowBuilder().addComponents(
    new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short)
        .setRequired(required).setMaxLength(max).setValue(String(value ?? '').slice(0, max))
);

// Form điền sẵn giá trị hiện tại. Xóa trống hoặc ghi NON = xóa ô đó
function buildModal(kind, account, creds = {}) {
    const key = account.username;
    const modal = new ModalBuilder().setCustomId(`${MODAL_PREFIX}${kind}:${key}`);
    if (kind === 'cred') {
        modal.setTitle(`Tài khoản: ${displayUsername(key)}`.slice(0, 45));
        for (const f of CRED_FIELDS) modal.addComponents(input(f, CRED_LABELS[f], orNon(creds[f])));
    } else {
        modal.setTitle(`Minecraft: ${displayUsername(key)}`.slice(0, 45));
        modal.addComponents(
            input('username', 'Username', displayUsername(key) === 'NON' ? '' : key, { max: 16 }),
            input('price', 'Giá bán (vd: 160k, 1.2M)', account.price || '', { required: true, max: 20 }),
            input('capes', 'Capes (cách nhau dấu phẩy, NON = không có)', orNon(account.capes), { max: 400 }),
            input('rank', 'Rank (NON = không có)', orNon(account.rank), { max: 100 }),
            input('seller', 'Seller (ID Discord)', account.sellerId || '', { required: true, max: 30 })
        );
    }
    return modal;
}

async function loadEditable(key) {
    const account = key ? await db.getAccount(key) : null;
    if (!account) return { error: `❌ Không tìm thấy acc \`${key}\` trong kho.` };
    if (account.status === 'PROCESSING') return { error: '⏳ Acc này đang có đơn giao dịch, chưa sửa được.' };
    if (account.status === 'SOLD') return { error: '❌ Acc này đã bán, không sửa được.' };
    return { account };
}

// Áp dụng thay đổi: lưu DB, đổi tên, vẽ lại card, đổi tên kênh. -> { error } | { acctKey, changed, cardNote }
async function applyEdit(interaction, account, input, newName) {
    const { patch, credentials, changed } = buildEditPatch(account, input);
    let acctKey = account.username;
    if (newName && newName !== account.username) {
        if (!USERNAME_RE.test(newName)) return { error: '❌ Username mới chỉ gồm chữ, số, dấu _ và dài 1-16 ký tự.' };
        const res = await db.renameAccount(account.username, newName);
        if (!res.ok) return { error: res.reason === 'exists' ? `❌ Username \`${newName}\` đã có trong kho.` : '⏳ Acc vừa có người mở đơn hoặc đã bán, chưa đổi tên được.' };
        acctKey = newName;
        changed.push('username');
    }
    if (!changed.length) return { acctKey, changed, cardNote: '' };

        // Đăng nhập: trộn với thông tin đã lưu (ô nào không nhập thì giữ nguyên)
        if (credentials) {
            const old = (await db.getAccountCredentials(acctKey).catch(() => null)) || {};
            const merged = { ...old, ...credentials };
            const ok = await db.upsertAccount({ username: acctKey }, merged);
            if (!ok) return { error: '⏳ Acc vừa có người mở đơn, chưa sửa được.' };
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
                    // Tên kênh dạng ✅・160k・username: đổi theo giá / username mới (kênh tên kiểu cũ cũng đổi sang kiểu mới)
                    if (channel && STOCK_NAME_RE.test(channel.name || '') && (view.includes('price') || view.includes('capes') || view.includes('username'))) {
                        const icon = channel.name.startsWith('⌛') ? '⌛' : '✅';
                        channel.setName(stockChannelName(icon, formatPriceDisplay(fresh.price), fresh.username)).catch(() => null);
                    }
                }
            } catch (err) {
                console.error('[LỖI EDITACCOUNT CARD]:', err);
                cardNote = '\n⚠️ Đã lưu thay đổi nhưng cập nhật ảnh card bị lỗi.';
            }
        }
        return { acctKey, changed, cardNote };
}

const NAMES = { price: 'giá', rank: 'rank', capes: 'capes', seller: 'người bán', credentials: 'thông tin đăng nhập', username: 'username' };

module.exports = {
    BTN_PREFIX, MODAL_PREFIX, buildEditorPayload, buildModal,
    data: new SlashCommandBuilder()
        .setName('editaccount')
        .setDescription('Chỉnh sửa acc đang bán: thông tin đăng nhập hoặc Username / Giá / Capes / Rank / Seller')
        .addStringOption(o => o.setName('username').setDescription('Chọn tài khoản Minecraft cần sửa').setRequired(true).setAutocomplete(true)),

    async autocomplete(interaction) {
        const focused = interaction.options.getFocused();
        const accounts = await db.findAccounts({ status: { $in: ['AVAILABLE', 'LOCKED'] } });
        // Chỉ acc còn stock: bỏ acc đã bán (kể cả bán tay mà kho chưa ghi SOLD)
        const { cfg } = require('../utils/runtime');
        await interaction.respond(require('../utils/listAcc').suggest(accounts, focused, {
            onlyStocked: true,
            channels: interaction.client.channels.cache,
            soldCatIdOf: ch => String(cfg('SOLD_CATEGORY_ID', ch.guild) || '').trim() || null
        }));
    },

    async execute(interaction) {
        if (!checkStaffOrOwner(interaction.member)) {
            return await interaction.reply({ content: '❌ Lệnh này chỉ dành cho Staff hoặc Owner!', allowedMentions: { parse: [] } });
        }
        const key = (interaction.options.getString('username') || '').trim();
        await interaction.deferReply({ flags: EPHEMERAL });
        const { account, error } = await loadEditable(key);
        if (error) return await interaction.editReply({ content: error });
        return await interaction.editReply(buildEditorPayload(account));
    },

    // Bấm nút Tài khoản / Minecraft: mở form điền sẵn
    async handleButton(interaction) {
        if (!checkStaffOrOwner(interaction.member)) return await interaction.reply({ content: '❌ Chỉ Staff hoặc Owner được sửa acc!', flags: EPHEMERAL });
        const rest = interaction.customId.slice(BTN_PREFIX.length);
        const kind = rest.startsWith('cred:') ? 'cred' : 'mc';
        const key = rest.slice(kind.length + 1);
        const { account, error } = await loadEditable(key);
        if (error) return await interaction.reply({ content: error, flags: EPHEMERAL });
        const creds = kind === 'cred' ? ((await db.getAccountCredentials(key).catch(() => null)) || {}) : {};
        return await interaction.showModal(buildModal(kind, account, creds));
    },

    // Gửi form: chỉ ô bị đổi mới được lưu
    async handleModal(interaction) {
        if (!checkStaffOrOwner(interaction.member)) return await interaction.reply({ content: '❌ Chỉ Staff hoặc Owner được sửa acc!', flags: EPHEMERAL });
        await interaction.deferReply({ flags: EPHEMERAL });
        try {
            const rest = interaction.customId.slice(MODAL_PREFIX.length);
            const kind = rest.startsWith('cred:') ? 'cred' : 'mc';
            const key = rest.slice(kind.length + 1);
            const { account, error } = await loadEditable(key);
            if (error) return await interaction.editReply({ content: error });
            const val = (id) => String(interaction.fields.getTextInputValue(id) ?? '').trim();

            const input = {};
            let newName = '';
            if (kind === 'cred') {
                const old = (await db.getAccountCredentials(key).catch(() => null)) || {};
                for (const f of CRED_FIELDS) {
                    const v = val(f);
                    const next = !v || v.toUpperCase() === 'NON' ? '' : v;
                    if (next !== String(old[f] || '')) input[f] = next || 'NON';
                }
            } else {
                const price = val('price');
                if (price && !(require('../utils/money').parseAmount(price) > 0)) return await interaction.editReply({ content: '❌ Giá bán không hợp lệ (vd: 160k, 160000, 1.2M).' });
                input.price = price;
                input.capes = val('capes') || 'NON';
                input.rank = val('rank') || 'NON';
                const sellerId = (val('seller').match(/\d{17,20}/) || [])[0] || '';
                if (!sellerId) return await interaction.editReply({ content: '❌ Seller phải là ID Discord (17-20 chữ số).' });
                if (sellerId !== account.sellerId) {
                    const m = await interaction.guild.members.fetch(sellerId).catch(() => null);
                    if (!canSell(m)) return await interaction.editReply({ content: `❌ <@${sellerId}> không phải Owner / Staff / Seller nên không thể đứng bán!`, allowedMentions: { parse: [] } });
                    input.sellerId = sellerId;
                }
                newName = val('username');
                if (displayUsername(key) === 'NON' && (!newName || newName.toUpperCase() === 'NON')) newName = '';
            }

            const res = await applyEdit(interaction, account, input, newName);
            if (res.error) return await interaction.editReply({ content: res.error });
            if (!res.changed.length) return await interaction.editReply({ content: 'ℹ️ Không có gì thay đổi.' });
            return await interaction.editReply({
                content: `✅ Đã sửa acc \`${res.acctKey}\`: ${res.changed.map(c => NAMES[c] || c).join(', ')}.${res.cardNote}`,
                allowedMentions: { parse: [] }
            });
        } catch (err) {
            console.error('[LỖI EDITACCOUNT]:', err);
            await interaction.editReply({ content: `❌ Đã xảy ra lỗi: ${err.message}` }).catch(() => null);
        }
    }
};

