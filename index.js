const {
    default: makeWASocket,
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    downloadContentFromMessage
} = require('@whiskeysockets/baileys');
const TelegramBot = require('node-telegram-bot-api');
const pino = require('pino');
const express = require('express');
const fs = require('fs');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const yts = require('yt-search');
const ytdl = require('@distube/ytdl-core');
const math = require('mathjs');

const TELEGRAM_TOKEN = process.env.TELEGRAM_TOKEN;
const ADMIN_TELEGRAM_ID = 8292857430;

const DB_FILE = 'config.json';
let config = {
    lang: 'fr',
    prefix: '/',
    autoview: true,
    groups: {}
};

if (fs.existsSync(DB_FILE)) {
    try { config = JSON.parse(fs.readFileSync(DB_FILE)); } catch (e) {}
}
function saveConfig() {
    fs.writeFileSync(DB_FILE, JSON.stringify(config, null, 2));
}
function getGroupConfig(gid) {
    if (!config.groups[gid]) {
        config.groups[gid] = {
            welcome: false,
            welcomeMsg: "Bienvenue @user dans @group !",
            byeMsg: "BYE @user...",
            antilink: false,
            antistatusMax: 0,
            statusCounts: {}
        };
    }
    return config.groups[gid];
}

const TEXTS = {
    fr: {
        langChanged: "✅ Langue changée en *Français*.",
        prefixChanged: "✅ Nouveau préfixe des commandes :",
        adminOnly: "❌ Cette commande est réservée aux administrateurs du groupe.",
        groupOnly: "❌ Cette commande fonctionne uniquement dans un groupe.",
        botNotAdmin: "❌ Je dois être administrateur du groupe pour faire cela.",
        pong: "🏓 Pong ! DUNLOP Bot est actif et rapide.",
        menuTitle: "🤖 *MENU DE DUNLOP BOT*",
        catParam: "⚙️ *PARAMÈTRES & LANGUES*",
        catGroup: "🛡️ *GESTION DE GROUPE*",
        catMedia: "🎨 *MÉDIAS & OUTILS*",
        catGames: "🎮 *MINI-JEUX*"
    },
    en: {
        langChanged: "✅ Language changed to *English*.",
        prefixChanged: "✅ New command prefix:",
        adminOnly: "❌ This command is for group admins only.",
        groupOnly: "❌ This command only works in a group.",
        botNotAdmin: "❌ I need to be a group admin to do this.",
        pong: "🏓 Pong! DUNLOP Bot is active and fast.",
        menuTitle: "🤖 *DUNLOP BOT MENU*",
        catParam: "⚙️ *SETTINGS & LANGUAGES*",
        catGroup: "🛡️ *GROUP MANAGEMENT*",
        catMedia: "🎨 *MEDIA & TOOLS*",
        catGames: "🎮 *MINI-GAMES*"
    },
    pt: {
        langChanged: "✅ Idioma alterado para *Português*.",
        prefixChanged: "✅ Novo prefixo de comando:",
        adminOnly: "❌ Este comando é apenas para administradores do grupo.",
        groupOnly: "❌ Este comando funciona apenas em grupos.",
        botNotAdmin: "❌ Preciso ser administrador do grupo para fazer isso.",
        pong: "🏓 Pong! DUNLOP Bot está ativo e rápido.",
        menuTitle: "🤖 *MENU DO DUNLOP BOT*",
        catParam: "⚙️ *CONFIGURAÇÕES E IDIOMAS*",
        catGroup: "🛡️ *GESTÃO DE GRUPO*",
        catMedia: "🎨 *MÍDIA E FERRAMENTAS*",
        catGames: "🎮 *MINI-JOGOS*"
    },
    ht: {
        langChanged: "✅ Lang lan chanje an *Kreyòl Ayisyen*.",
        prefixChanged: "✅ Nouvo prefiks kòmand lan :",
        adminOnly: "❌ Kòmand sa a se pou administratè gwoup la sèlman.",
        groupOnly: "❌ Kòmand sa a mache nan gwoup sèlman.",
        botNotAdmin: "❌ Mwen dwe administratè gwoup la pou m fè sa.",
        pong: "🏓 Pong ! DUNLOP Bot aktif epi li rapid.",
        menuTitle: "🤖 *MENI DUNLOP BOT*",
        catParam: "⚙️ *PARAMÈT AK LANG*",
        catGroup: "🛡️ *JESYON GWOUP*",
        catMedia: "🎨 *MEDYA AK ZOUTI*",
        catGames: "🎮 *TI JWÈT*"
    }
};

function t(key) {
    return TEXTS[config.lang]?.[key] || TEXTS['fr'][key];
}

const app = express();
app.get('/', (req, res) => res.send('DUNLOP Bot WhatsApp en ligne !'));
app.listen(process.env.PORT || 3000);

const tgBot = new TelegramBot(TELEGRAM_TOKEN, { polling: true });
let waSock = null;
let estConnecte = false;
let pendingKickAll = {};

async function streamToBuffer(stream) {
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    return Buffer.concat(chunks);
}

async function traduireTexte(texte, langueCible) {
    const url = "https://googleapis.com" + langueCible + "&dt=t&q=" + encodeURIComponent(texte);
    const res = await fetch(url);
    const data = await res.json();
    return data[0].map(item => item[0]).join('');
}

async function demarrerWhatsApp(numeroPourCode = null, chatIdTelegram = null) {
    const { state, saveCreds } = await useMultiFileAuthState('session_wa');
    const { version } = await fetchLatestBaileysVersion();

    waSock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        auth: state,
        browser: ["Ubuntu", "Chrome", "20.0.04"]
    });

    if (!waSock.authState.creds.registered && numeroPourCode) {
        setTimeout(async () => {
            try {
                const num = numeroPourCode.replace(/[^0-9]/g, '');
                const code = await waSock.requestPairingCode(num);
                if (chatIdTelegram) {
                    tgBot.sendMessage(
                        chatIdTelegram,
                        `🔑 *Code de connexion DUNLOP Bot :*\n\n\`${code}\`\n\n👉 WhatsApp > *Appareils connectés* > *Connecter un appareil* > *Lier avec le numéro de téléphone*.`,
                        { parse_mode: 'Markdown' }
                    );
                }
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
            const shouldReconnect = lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;
            if (shouldReconnect) demarrerWhatsApp();
            else tgBot.sendMessage(ADMIN_TELEGRAM_ID, "⚠️ Session DUNLOP Bot déconnectée. Utilisez `/connect VOTRE_NUMERO`.");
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
                if (anu.action === 'add') {
                    const msg = gConf.welcomeMsg.replace(/@user/g, tag).replace(/@group/g, metadata.subject);
                    await waSock.sendMessage(anu.id, { text: msg, mentions: [participant] });
                } else if (anu.action === 'remove') {
                    const msg = gConf.byeMsg.replace(/@user/g, tag).replace(/@group/g, metadata.subject);
                    await waSock.sendMessage(anu.id, { text: msg, mentions: [participant] });
                }
            }
        } catch (e) {}
    });

    waSock.ev.on('messages.upsert', async ({ messages }) => {
        const msg = messages[0];
        if (!msg.message) return;

        const jid = msg.key.remoteJid;

        if (jid === 'status@broadcast') {
            if (config.autoview && !msg.key.fromMe) {
                await waSock.readMessages([msg.key]);
            }
            return;
        }

        const isGroup = jid.endsWith('@g.us');
        const sender = isGroup ? msg.key.participant : jid;
        const botId = waSock.user.id.split(':')[0] + '@s.whatsapp.net';
        const isMe = msg.key.fromMe;

        const body = (
            msg.message.conversation ||
            msg.message.extendedTextMessage?.text ||
            msg.message.imageMessage?.caption ||
            msg.message.videoMessage?.caption ||
            ""
        ).trim();

        let isAdmin = isMe;
        let isBotAdmin = false;
        let groupMetadata = null;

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
                    await waSock.sendMessage(jid, {
                        text: `⚠️ @${sender.split('@')[0]}, limite de ${gConf.antistatusMax} mention(s) de statut atteinte. Message supprimé.`,
                        mentions: [sender]
                    });
                    return;
                }
            }
        }

        const p = config.prefix;
        if (!body.startsWith(p)) return;

        const args = body.slice(p.length).trim().split(/ +/);
          
