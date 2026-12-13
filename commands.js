const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const yts = require('yt-search');
const ytdl = require('@distube/ytdl-core');
const math = require('mathjs');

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

async function handleCommand({ waSock, msg, jid, isGroup, sender, botId, isMe, isAdmin, isBotAdmin, groupMetadata, body, config, saveConfig, getGroupConfig, t }) {
    const p = config.prefix;
    if (!body.startsWith(p)) return;

    const args = body.slice(p.length).trim().split(/ +/);
    const command = args.shift().toLowerCase();
    const textArg = args.join(' ');
    const quoted = msg.message.extendedTextMessage?.contextInfo?.quotedMessage;

    const reply = (txt, mentions = []) => waSock.sendMessage(jid, { text: txt, mentions }, { quoted: msg });

    if (command === 'menu' || command === 'aide' || command === 'help') {
        const menu = `${t('menuTitle')} (Préfixe: \`${p}\` | Langue: \`${config.lang.toUpperCase()}\`)

${t('catParam')}
• \`${p}menu\` — Afficher ce menu
• \`${p}setlang [fr|en|pt|ht]\` — Changer la langue
• \`${p}setprefix [symbole]\` — Changer le préfixe
• \`${p}ping\` — Tester la vitesse
• \`${p}autoview [on|off]\` — Vue auto des statuts
• \`${p}antistatus [1-5]\` — Limite mentions statut

${t('catGroup')}
• \`${p}promote @user\` — Nommer Admin
• \`${p}demote @user\` — Retirer Admin
• \`${p}tagall [msg]\` — Mentionner tout le monde
• \`${p}hidetag [msg]\` — Notification discrète
• \`${p}antilink [on|off]\` — Bloquer les liens
• \`${p}setwelcome [texte]\` — Définir accueil (@user, @group)
• \`${p}setbye [texte]\` — Définir message départ
• \`${p}welcome [on|off]\` — Activer accueil/départ
• \`${p}approve\` — Approuver demandes d'adhésion
• \`${p}reject\` — Refuser demandes d'adhésion
• \`${p}groupe [ouvrir|fermer]\` — Ouvrir/Fermer groupe
• \`${p}kickall\` — Retirer tous les membres

${t('catMedia')}
• \`${p}sticker\` — Photo/Vidéo en Sticker
• \`${p}toimg\` — Sticker en Photo
• \`${p}vv\` — Ouvrir vue unique
• \`${p}play [titre]\` — Télécharger audio MP3
• \`${p}tr [fr|en|pt|es|ht] [texte]\` — Traducteur
• \`${p}calc [calcul]\` — Calculatrice
• \`${p}meteo [ville]\` — Météo en direct

${t('catGames')}
• \`${p}quiz\` — Question culture générale
• \`${p}devinette\` — Énigme
• \`${p}blague\` — Blague aléatoire
• \`${p}pileouface\` — Pile ou Face`;
        return reply(menu);
    }

    if (command === 'ping') return reply(t('pong'));

    if (command === 'setlang') {
        const l = args[0]?.toLowerCase();
        if (!['fr', 'en', 'pt', 'ht'].includes(l)) return reply("❌ Choisissez : `fr`, `en`, `pt` ou `ht`");
        config.lang = l;
        saveConfig();
        return reply(t('langChanged'));
    }

    if (command === 'setprefix') {
        if (!isMe) return;
        if (!args[0]) return reply("❌ Indiquez un symbole (ex: `.` ou `!` ou `/`)");
        config.prefix = args[0][0];
        saveConfig();
        return reply(`${t('prefixChanged')} \`${config.prefix}\``);
    }

    if (command === 'autoview') {
        if (!isMe) return;
        const mode = args[0]?.toLowerCase();
        if (mode !== 'on' && mode !== 'off') return reply(`Utilisation : \`${p}autoview on\` ou \`off\``);
        config.autoview = (mode === 'on');
        saveConfig();
        return reply(`👁️ Vue automatique des statuts : *${mode.toUpperCase()}*`);
    }

    if (command === 'antistatus') {
        if (!isGroup) return reply(t('groupOnly'));
        if (!isAdmin) return reply(t('adminOnly'));
        const num = parseInt(args[0]);
        if (isNaN(num) || num < 0 || num > 5) return reply(`Utilisation : \`${p}antistatus [1 à 5]\` (ou \`0\` pour désactiver)`);
        const gConf = getGroupConfig(jid);
        gConf.antistatusMax = num;
        gConf.statusCounts = {};
        saveConfig();
        return reply(`✅ Limite de mentions de statut réglée sur : *${num}*`);
    }

    if (['promote', 'demote', 'tagall', 'hidetag', 'antilink', 'setwelcome', 'setbye', 'welcome', 'approve', 'reject', 'groupe', 'kickall', 'confirm'].includes(command)) {
        if (!isGroup) return reply(t('groupOnly'));
        if (!isAdmin) return reply(t('adminOnly'));

        const getTargetUser = () => {
            const mentioned = msg.message.extendedTextMessage?.contextInfo?.mentionedJid?.[0];
            if (mentioned) return mentioned;
            const quotedSender = msg.message.extendedTextMessage?.contextInfo?.participant;
            if (quotedSender) return quotedSender;
            if (args[0]) {
                let num = args[0].replace(/[^0-9]/g, '');
                if (num.startsWith('0')) num = '242' + num;
                return num + '@s.whatsapp.net';
            }
            return null;
        };

        if (command === 'promote') {
            if (!isBotAdmin) return reply(t('botNotAdmin'));
            const target = getTargetUser();
            if (!target) return reply(`❌ Mentionnez un membre ou tapez son numéro (ex: \`${p}promote 06...\`)`);
            await waSock.groupParticipantsUpdate(jid, [target], 'promote');
            return reply(`👑 @${target.split('@')[0]} est maintenant Administrateur !`, [target]);
        }

        if (command === 'demote') {
            if (!isBotAdmin) return reply(t('botNotAdmin'));
            const target = getTargetUser();
            if (!target) return reply(`❌ Mentionnez un administrateur ou tapez son numéro.`);
            await waSock.groupParticipantsUpdate(jid, [target], 'demote');
            return reply(`📉 @${target.split('@')[0]} n'est plus Administrateur.`, [target]);
        }

        if (command === 'tagall') {
            const members = groupMetadata.participants.map(m => m.id);
            const txt = `${textArg || '📢 *Appel général*'}\n\n` + members.map(m => `• @${m.split('@')[0]}`).join('\n');
            return reply(txt, members);
        }

        if (command === 'hidetag') {
            const members = groupMetadata.participants.map(m => m.id);
            return waSock.sendMessage(jid, { text: textArg || '📢 Notification', mentions: members });
        }

        if (command === 'antilink') {
            const mode = args[0]?.toLowerCase();
            if (mode !== 'on' && mode !== 'off') return reply(`Utilisation : \`${p}antilink on\` ou \`off\``);
            getGroupConfig(jid).antilink = (mode === 'on');
            saveConfig();
            return reply(`🔗 Anti-lien : *${mode.toUpperCase()}*`);
        }

        if (command === 'setwelcome') {
            if (!textArg) return reply(`❌ Écrivez votre message (ex: \`${p}setwelcome Bienvenue @user dans @group !\`)`);
            getGroupConfig(jid).welcomeMsg = textArg;
            getGroupConfig(jid).welcome = true;
            saveConfig();
            return reply(`✅ Message de bienvenue enregistré :\n"${textArg}"`);
        }

        if (command === 'setbye') {
            if (!textArg) return reply(`❌ Écrivez votre message d'au revoir (ex: \`${p}setbye BYE @user !\`)`);
            getGroupConfig(jid).byeMsg = textArg;
            getGroupConfig(jid).welcome = true;
            saveConfig();
            return reply(`✅ Message d'au revoir enregistré :\n"${textArg}"`);
        }

        if (command === 'welcome') {
            const mode = args[0]?.toLowerCase();
            if (mode !== 'on' && mode !== 'off') return reply(`Utilisation : \`${p}welcome on\` ou \`off\``);
            getGroupConfig(jid).welcome = (mode === 'on');
            saveConfig();
            return reply(`👋 Messages Bienvenue / Au revoir : *${mode.toUpperCase()}*`);
        }

        if (command === 'approve' || command === 'reject') {
            if (!isBotAdmin) return reply(t('botNotAdmin'));
            const requests = await waSock.groupRequestParticipantsList(jid);
            if (!requests.length) return reply("ℹ️ Aucune demande d'adhésion en attente.");
            const jids = requests.map(r => r.jid);
            await waSock.groupRequestParticipantsUpdate(jid, jids, command === 'approve' ? 'approve' : 'reject');
            return reply(command === 'approve' ? `✅ ${jids.length} membre(s) approuvé(s) !` : `❌ ${jids.length} demande(s) refusée(s).`);
        }

        if (command === 'groupe') {
            if (!isBotAdmin) return reply(t('botNotAdmin'));
            const action = args[0]?.toLowerCase();
            if (action === 'fermer') {
                await waSock.groupSettingUpdate(jid, 'announcement');
                return reply("🔒 Groupe fermé (seuls les admins peuvent écrire).");
            } else if (action === 'ouvrir') {
                await waSock.groupSettingUpdate(jid, 'not_announcement');
                return reply("🔓 Groupe ouvert à tous les membres.");
            }
            return reply(`Utilisation : \`${p}groupe ouvrir\` ou \`${p}groupe fermer\``);
        }

        if (command === 'kickall') {
            if (!isBotAdmin) return reply(t('botNotAdmin'));
            pendingKickAll[jid] = sender;
            return reply(`⚠️ *ATTENTION :* Vous allez retirer tous les membres non-admins du groupe.\nTapez \`${p}confirm\` dans les 15 secondes pour valider.`);
        }

        if (command === 'confirm' && pendingKickAll[jid] === sender) {
            delete pendingKickAll[jid];
            const nonAdmins = groupMetadata.participants.filter(m => !m.admin && m.id !== botId).map(m => m.id);
            if (!nonAdmins.length) return reply("ℹ️ Aucun membre non-admin à retirer.");
  
