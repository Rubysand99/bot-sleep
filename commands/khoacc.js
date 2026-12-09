const { SlashCommandBuilder } = require('discord.js');
const db = require('../utils/db');
const { buildCardRow } = require('../utils/cardButtons');
const { checkStaffOrOwner } = require('../utils/permissions');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('khoacc')
        .setDescription('Khóa acc đang bán (không ai mua được) hoặc mở khóa lại')
        .addStringOption(o => o.setName('acc').setDescription('Username acc (acc không username: dùng mã non... bot báo lúc đăng)').setRequired(true).setAutocomplete(true))
        .addBooleanOption(o => o.setName('mokhoa').setDescription('true = mở khóa acc đang bị khóa (mặc định: khóa)')),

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
            const unlock = interaction.options.getBoolean('mokhoa') === true;
            const account = await db.getAccount(key);
            if (!account) return await interaction.editReply({ content: `❌ Không tìm thấy acc \`${key}\` trong kho.` });

            const ok = unlock ? await db.unlockAccount(key) : await db.lockAccount(key);
            if (!ok) {
                const why = account.status === 'SOLD' ? 'acc này đã bán'
                    : account.status === 'PROCESSING' ? 'acc này đang có đơn giao dịch'
                    : account.status === 'LOCKED' ? 'acc này đã bị khóa rồi (mở bằng `mokhoa:true`)'
                    : 'acc này không đang bị khóa';
                return await interaction.editReply({ content: `⚠️ Không ${unlock ? 'mở khóa' : 'khóa'} được: ${why}.` });
            }

            // Đổi nút trên card: khóa -> "Đã khóa", mở -> BUY
            let note = '';
            if (account.cardChannelId && account.cardMessageId) {
                const channel = await interaction.client.channels.fetch(account.cardChannelId).catch(() => null);
                const msg = channel ? await channel.messages.fetch(account.cardMessageId).catch(() => null) : null;
                if (msg) {
                    await msg.edit({ components: [buildCardRow(unlock ? 'available' : 'locked', account.username, interaction.guildId)] })
                        .catch(() => { note = '\n⚠️ Đã đổi trạng thái nhưng không sửa được nút trên card.'; });
                } else note = '\n⚠️ Không tìm thấy tin nhắn card (trạng thái đã đổi).';
            }
            await interaction.editReply({
                content: `${unlock ? '🔓 Đã mở khóa' : '🔐 Đã khóa'} acc \`${account.username}\`.${note}`,
                allowedMentions: { parse: [] }
            });
        } catch (err) {
            console.error('[LỖI KHOACC]:', err);
            await interaction.editReply({ content: `❌ Đã xảy ra lỗi: ${err.message}` }).catch(() => null);
        }
    }
};
