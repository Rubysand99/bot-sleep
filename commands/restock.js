const { SlashCommandBuilder, ChannelType, AttachmentBuilder } = require('discord.js');
const { buildRestockEmbed, loadBanner, BANNER_NAME } = require('../utils/restock');
const { checkStaffOrOwner } = require('../utils/permissions');
const { cfg } = require('../utils/runtime');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('restock')
        .setDescription('Thông báo danh sách các kênh trong kho stock')
        .addStringOption(o => o.setName('noidung').setDescription('Lời nhắn thay cho câu mặc định dưới tiêu đề').setMaxLength(300))
        .addBooleanOption(o => o.setName('everyone').setDescription('Ping @everyone kèm thông báo (mặc định: không)')),

    async execute(interaction) {
        if (!checkStaffOrOwner(interaction.member)) {
            return await interaction.reply({ content: '❌ Lệnh này chỉ dành cho Staff hoặc Owner!', allowedMentions: { parse: [] } });
        }
        // Phản hồi tạm trong lúc xử lý
        await interaction.deferReply();

        const stockCategoryId = cfg('STOCK_ID', interaction.guild);

        if (!stockCategoryId || !/^\d{17,20}$/.test(stockCategoryId.trim())) {
            return await interaction.editReply({
                content: '❌ Biến `STOCK_ID` chưa được thiết lập đúng trong file `.env`!'
            });
        }

        const guild = interaction.guild;
        if (!guild) {
            return await interaction.editReply({ content: '❌ Lệnh chỉ khả dụng trong máy chủ!' });
        }

        // Lấy danh mục STOCK_ID
        const category = guild.channels.cache.get(stockCategoryId.trim());
        if (!category || category.type !== ChannelType.GuildCategory) {
            return await interaction.editReply({
                content: `❌ Không tìm thấy danh mục có ID \`${stockCategoryId}\`!`
            });
        }

        // Lấy tất cả các kênh text bên trong danh mục, sắp xếp theo thứ tự hiển thị
        const stockChannels = guild.channels.cache
            .filter(ch => ch.parentId === category.id && ch.type === ChannelType.GuildText)
            .sort((a, b) => a.position - b.position);

        const banner = await loadBanner(interaction.client);
        const embed = buildRestockEmbed({
            guild,
            channelIds: [...stockChannels.values()].map(ch => ch.id),
            text: interaction.options.getString('noidung') || '',
            hasBanner: Boolean(banner),
            botAvatarUrl: interaction.client.user?.displayAvatarURL?.() || null
        });
        const ping = interaction.options.getBoolean('everyone') === true;

        // 1. Gửi Embed độc lập trực tiếp vào kênh hiện tại (tin nhắn bình thường, không phải tin reply)
        await interaction.channel.send({
            content: ping ? '@everyone' : undefined,
            embeds: [embed],
            files: banner ? [new AttachmentBuilder(banner, { name: BANNER_NAME })] : [],
            allowedMentions: ping ? { parse: ['everyone'] } : { parse: [] }
        });

        // 2. Xóa bỏ phản hồi lệnh slash để không hiện vết bot rep bạn
        await interaction.deleteReply().catch(() => null);
    }
};