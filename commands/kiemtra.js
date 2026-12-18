const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { isOwnerId } = require('../utils/permissions');
const { runSetupCheck, summarize } = require('../utils/setupCheck');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('kiemtra')
        .setDescription('Kiểm tra biến, cấu hình, quyền của bot trong server này để bot chạy đúng (chỉ Owner)'),

    async execute(interaction) {
        if (!isOwnerId(interaction.user.id, interaction.guild)) {
            return await interaction.reply({ content: '❌ Lệnh này chỉ dành riêng cho Owner!', allowedMentions: { parse: [] } });
        }
        if (!interaction.guild) return await interaction.reply({ content: '❌ Hãy dùng lệnh này trong server cần kiểm tra.', allowedMentions: { parse: [] } });
        await interaction.deferReply();
        const sections = await runSetupCheck(interaction.client, interaction.guild);
        const { bad, warn } = summarize(sections);
        const embed = new EmbedBuilder()
            .setTitle(`🔎 Kiểm tra cài đặt · ${interaction.guild.name}`)
            .setColor(bad ? 0xed4245 : warn ? 0xfee75c : 0x57f287)
            .setDescription(bad ? `❌ **${bad} lỗi** cần sửa${warn ? `, ⚠️ ${warn} cảnh báo` : ''}. Sửa xong chạy lại \`/kiemtra\`.`
                : warn ? `⚠️ Bot chạy được nhưng có **${warn} cảnh báo** nên xem lại.` : '✅ Mọi thứ đã sẵn sàng, bot chạy đúng ở server này.');
        for (const s of sections) {
            let v = s.lines.join('\n');
            if (v.length > 1020) v = v.slice(0, 1015).replace(/\n[^\n]*$/, '') + '\n…';
            embed.addFields({ name: s.title, value: v || '—' });
        }
        await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
    }
};
