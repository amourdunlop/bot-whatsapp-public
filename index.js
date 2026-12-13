const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion
} = require('@whiskeysockets/baileys');
const TelegramBot = require('node-telegram-bot-api');
const pino = require('pino');
const express = require('express');
const fs = require('fs');
const { handleCommand } = require('./commands');

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const ADMIN_TELEGRAM_ID = 8292857430;

const DB_FILE = 'config.json';
let config = { lang: 'fr', prefix: '/', autoview: true, groups: {} };
if (fs.existsSync(DB_FILE)) {
    try { config = JSON.parse(fs.readFileSync(DB_FILE)); } catch (e) {}
}
function saveConfig() { fs.writeFileSync(DB_FILE, JSON.stringify(config, null, 2)); }
function getGroupConfig(gid) {
    if (!config.groups[gid]) {
        config.groups[gid] = { welcome: false, welcomeMsg: "Bienvenue @user dans @group !", byeMsg: "BYE @user...", antilink: false, antistatusMax: 0, statusCounts: {} };
    }
    return config.groups[gid];
}

const TEXTS = {
    fr: { langChanged: "✅ Langue changée en *Français*.", prefixChanged: "✅ Nouveau préfixe des commandes :", adminOnly: "❌ Réservé aux administrateurs.", groupOnly: "❌ Uniquement dans un groupe.", botNotAdmin: "❌ Je dois être administrateur du groupe.", pong: "🏓 Pong ! DUNLOP Bot est actif.", menuTitle: "🤖 *MENU DE DUNLOP BOT*", catParam: "⚙️ *PARAMÈTRES & LANGUES*", catGroup: "🛡️ *GESTION DE GROUPE*", catMedia: "🎨 *MÉDIAS & OUTILS*", catGames: "🎮 *MINI-JEUX*" },
    en: { langChanged: "✅ Language changed to *English*.", prefixChanged: "✅ New command prefix:", adminOnly: "❌ Group admins only.", groupOnly: "❌ Group only.", botNotAdmin: "❌ I need to be group admin.", pong: "🏓 Pong! DUNLOP Bot is active.", menuTitle: "🤖 *DUNLOP BOT MENU*", catParam: "⚙️ *SETTINGS & LANGUAGES*", catGroup: "🛡️ *GROUP MANAGEMENT*", catMedia: "🎨 *MEDIA & TOOLS*", catGames: "🎮 *MINI-GAMES*" },
    pt: { langChanged: "✅ Idioma alterado para *Português*.", prefixChanged: "✅ Novo prefixo:", adminOnly: "❌ Apenas para administradores.", groupOnly: "❌ Apenas em grupos.", botNotAdmin: "❌ Preciso ser administrador.", pong: "🏓 Pong! DUNLOP Bot está ativo.", menuTitle: "🤖 *MENU DO DUNLOP BOT*", catParam: "⚙️ *CONFIGURAÇÕES*", catGroup: "🛡️ *GESTÃO DE GRUPO*", catMedia: "🎨 *MÍDIA E FERRAMENTAS*", catGames: "🎮 *MINI-JOGOS*" },
    ht: { langChanged: "✅ Lang lan chanje an *Kreyòl Ayisyen*.", prefixChanged: "✅ Nouvo prefiks :", adminOnly: "❌ Pou administratè sèlman.", groupOnly: "❌ Nan gwoup sèlman.", botNotAdmin: "❌ Mwen dwe administratè.", pong: "🏓 Pong ! DUNLOP Bot aktif.", menuTitle: "🤖 *MENI DUNLOP BOT*", catParam: "⚙️ *PARAMÈT AK LANG*", catGroup: "🛡️ *JESYON GWOUP*", catMedia: "🎨 *MEDYA AK ZOUTI*", catGames: "🎮 *TI JWÈT*" }
};
function t(key) { return TEXTS[config.lang]?.[key] || TEXTS['fr'][key]; }

const app = express();
app.get('/', (req, res) => res.send('DUNLOP Bot en ligne !'));
app.listen(process.env.PORT || 3000);

const tgBot = new TelegramBot(TELEGRAM_TOKEN, { polling: true });
let waSock = null;
let estConnecte = false;

async function demarrerWhatsApp(numeroPourCode = null, chatIdTelegram = null) {
    const { state, saveCreds } = await useMultiFileAuthState('session_wa');
    const { version } = await fetchLatestBaileysVersion();

    waSock = makeWASocket({ version, logger: pino({ level: 'silent' }), printQRInTerminal: false, auth: state, browser: ["Ubuntu", "Chrome", "20.0.04"] });

    if (!waSock.authState.creds.registered && numeroPourCode) {
        setTimeout(async () => {
            try {
                const code = await waSock.requestPairingCode(numeroPourCode.replace(/[^0-9]/g, ''));
                if (chatIdTelegram) tgBot.sendMessage(chatIdTelegram, `🔑 *Code DUNLOP Bot :*\n\n\`${code}\`\n\n👉 WhatsApp > *Appareils connectés* > *Connecter un appareil* > *Lier avec le numéro de téléphone*.`, { parse_mode: 'Markdown' });
            } catch (err) {
                if (chatIdTelegram) tgBot.sendMessage(chatIdTelegram, `❌ Erreur : ${err.message}`);
            }
        }, 3000);
    }

    waSock.ev.on('creds.update', saveCreds);

    waSock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === 'close') {
            estConnecte = false;
            if (lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) demarrerWhatsApp();
            else tgBot.sendMessage(ADMIN_TELEGRAM_ID, "⚠️ Session déconnectée. Utilisez `/connect VOTRE_NUMERO`.");
        } else if (connection === 'open') {
            estConnecte = true;
            tgBot.sendMessage(ADMIN_TELEGRAM_ID, "✅ *DUNLOP Bot est connecté avec les 29 commandes !*", { parse_mode: 'Markdown' });
        }
    });

    waSock.ev.on('group-participants.update', async (anu) => {
        const gConf = getGroupConfig(anu.id);
        if (!gConf.welcome) return;
        try {
            const metadata = await waSock.groupMetadata(anu.id);
            for (const participant of anu.participants) {
                const tag = `@${participant.split('@')[0]}`;
                if (anu.action === 'add') await waSock.sendMessage(anu.id, { text: gConf.welcomeMsg.replace(/@user/g, tag).replace(/@group/g, metadata.subject), mentions: [participant] });
                else if (anu.action === 'remove') await waSock.sendMessage(anu.id, { text: gConf.byeMsg.replace(/@user/g, tag).replace(/@group/g, metadata.subject), mentions: [participant] });
            }
        } catch (e) {}
    });

    waSock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message) return;
        const jid = msg.key.remoteJid;

        if (jid === 'status@broadcast') {
            if (config.autoview && !msg.key.fromMe) await waSock.readMessages([msg.key]);
            return;
        }

        const isGroup = jid.endsWith('@g.us');
        const sender = isGroup ? msg.key.participant : jid;
        const botId = waSock.user.id.split(':')[0] + '@s.whatsapp.net';
        const isMe = msg.key.fromMe;
        const body = (msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || msg.message.videoMessage?.caption || "").trim();

        let isAdmin = isMe, isBotAdmin = false, groupMetadata = null;
        if (isGroup) {
            groupMetadata = await waSock.groupMetadata(jid);
            const admins = groupMetadata.participants.filter(p => p.admin).map(p => p.id);
            isAdmin = isMe || admins.includes(sender);
            isBotAdmin = admins.includes(botId);
            const gConf = getGroupConfig(jid);

            if (gConf.antilink && !isAdmin && isBotAdmin && /(https?:\/\/[^\s]+)/gi.test(body)) {
                await waSock.sendMessage(jid, { delete: msg.key });
                await waSock.sendMessage(jid, { text: `🚫 Liens interdits ici @${sender.split('@')[0]} !`, mentions: [sender] });
                return;
            }
            const isStatusMention = msg.message.groupStatusMentionMessage || body.includes('@status');
            if (gConf.antistatusMax > 0 && !isAdmin && isBotAdmin && isStatusMention) {
                gConf.statusCounts[sender] = (gConf.statusCounts[sender] || 0) + 1;
                saveConfig();
                if (gConf.statusCounts[sender] >= gConf.antistatusMax) {
                    await waSock.sendMessage(jid, { delete: msg.key });
                    await waSock.sendMessage(jid, { text: `⚠️ @${sender.split('@')[0]}, limite de ${gConf.antistatusMax} mention(s) de statut atteinte.`, mentions: [sender] });
                    return;
                }
            }
        }

        await handleCommand({ waSock, msg, jid, isGroup, sender, botId, isMe, isAdmin, isBotAdmin, groupMetadata, body, config, saveConfig, getGroupConfig, t });
    });
}

tgBot.onText(/^\/start/, (msg) => {
    if (msg.from.id !== ADMIN_TELEGRAM_ID) return;
    tgBot.sendMessage(msg.chat.id, "👋 *Panneau DUNLOP Bot*\n\n• `/connect 24206XXXXXXX`\n• `/status`\n• `/reset`", { parse_mode: 'Markdown' });
});
tgBot.onText(/^\/connect (.+)/, async (msg, match) => {
    if (msg.from.id !== ADMIN_TELEGRAM_ID) return;
    const num = match[1].trim();
    tgBot.sendMessage(msg.chat.id, `⏳ Code en cours pour *${num}*...`, { parse_mode: 'Markdown' });
    await demarrerWhatsApp(num, msg.chat.id);
});
tgBot.onText(/^\/status/, (msg) => {
    if (msg.from.id !== ADMIN_TELEGRAM_ID) return;
    tgBot.sendMessage(msg.chat.id, estConnecte ? "🟢 *CONNECTÉ*" : "🔴 *DÉCONNECTÉ*", { parse_mode: 'Markdown' });
});
tgBot.onText(/^\/reset/, (msg) => {
    if (msg.from.id !== ADMIN_TELEGRAM_ID) return;
    fs.rmSync('session_wa', { recursive: true, force: true });
    estConnecte = false;
    tgBot.sendMessage(msg.chat.id, "🗑️ Session effacée.");
});

if (fs.existsSync('session_wa')) demarrerWhatsApp();
