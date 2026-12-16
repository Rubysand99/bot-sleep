const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const emojis = require('./emojis');

// Emoji custom trên NÚT chỉ hợp lệ khi bot đang ở server chứa emoji đó (và emoji chưa bị xóa); nếu không Discord từ chối
// cả tin nhắn (lỗi 50035 COMPONENT_INVALID_EMOJI). Emoji cố định trong code, bot không thấy thì dùng emoji thường (emojis.fx).
const E = {
    buy: ['<a:fr_cardpepe1:1582230747845234878>', '🛒'],
    ready: ['<a:1420362408937132113:1564401878995832934>', '🟢'],
    loading: ['<a:loading:1582655317307555840>', '⏳'],
    sold: ['<a:chiuboal:1582656062488584202>', '🔒']
};
const em = (k) => emojis.fx(...E[k]);
const buttonEmoji = () => em('buy');

// Hàng nút dưới card bán: available (Mua Account / Sẵn sàng giao dịch), pending (đang giao dịch), sold (đã bán)
function buildCardRow(state, username) {
    const lower = String(username).toLowerCase();
    // Nút thứ 2 (bấm vào vẫn hiện hướng dẫn cách mua): nhãn theo trạng thái acc
    const guide = (emoji, label) => new ButtonBuilder()
        .setCustomId('guide_how_to_buy')
        .setLabel(label)
        .setEmoji(emoji)
        .setStyle(ButtonStyle.Secondary);

    if (state === 'pending') {
        return new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`pending_acc_${lower}`)
                .setLabel('    Đang Giao Dịch    ')
                .setEmoji(em('loading'))
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(true),
            guide(em('loading'), '      Đang bán      ')
        );
    }
    if (state === 'locked') {
        return new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`locked_acc_${lower}`)
                .setLabel('       Đã khóa       ')
                .setEmoji('🔐')
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(true),
            guide('ℹ️', '      Tạm ngưng bán      ')
        );
    }
    if (state === 'sold') {
        return new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId(`sold_acc_${lower}`)
                .setLabel('         SOLD         ')
                .setEmoji(em('sold'))
                .setStyle(ButtonStyle.Secondary)
                .setDisabled(true),
            guide(em('sold'), '      Đã bán      ')
        );
    }
    return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
            .setCustomId(`buy_acc_${lower}`)
            .setLabel('     Mua Account     ')
            .setEmoji(em('buy'))
            .setStyle(ButtonStyle.Success),
        guide(em('ready'), '  Sẵn sàng giao dịch  ')
    );
}

module.exports = { buildCardRow, setEmojiChecker: emojis.setEmojiChecker, buttonEmoji };
