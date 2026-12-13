const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const { Sticker, StickerTypes } = require('wa-sticker-formatter');
const yts = require('yt-search');
const ytdl = require('@distube/ytdl-core');
const math = require('mathjs');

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

async function handleMediaAndGames({ waSock, msg, jid, command, args, textArg, quoted, p, reply }) {
    if (command === 'sticker' || command === 's') {
        const targetMsg = quoted || msg.message;
        const imgMsg = targetMsg.imageMessage;
        const vidMsg = targetMsg.videoMessage;
        if (!imgMsg && !vidMsg) return reply(`❌ Répondez à une photo ou une courte vidéo avec \`${p}sticker\``);
        try {
            const mediaType = imgMsg ? 'image' : 'video';
            const stream = await downloadContentFromMessage(imgMsg || vidMsg, mediaType);
            const buffer = await streamToBuffer(stream);
            const sticker = new Sticker(buffer, { pack: 'DUNLOP Bot', author: 'DUNLOP', type: StickerTypes.FULL, quality: 60 });
            return waSock.sendMessage(jid, await sticker.toMessage(), { quoted: msg });
        } catch (e) {
            return reply("❌ Impossible de créer le sticker.");
        }
    }

    if (command === 'toimg') {
        const stkMsg = quoted?.stickerMessage;
        if (!stkMsg) return reply(`❌ Répondez à un sticker avec \`${p}toimg\``);
        const stream = await downloadContentFromMessage(stkMsg, 'sticker');
        const buffer = await streamToBuffer(stream);
        return waSock.sendMessage(jid, { image: buffer, caption: "🖼️ Voici l'image !" }, { quoted: msg });
    }

    if (command === 'vv') {
        const viewOnce = quoted?.viewOnceMessageV2?.message || quoted?.viewOnceMessage?.message;
        if (!viewOnce) return reply(`❌ Répondez à une photo ou vidéo en vue unique avec \`${p}vv\``);
        const img = viewOnce.imageMessage;
        const vid = viewOnce.videoMessage;
        const stream = await downloadContentFromMessage(img || vid, img ? 'image' : 'video');
        const buffer = await streamToBuffer(stream);
        if (img) return waSock.sendMessage(jid, { image: buffer, caption: img.caption || "👁️ Vue unique extraite" }, { quoted: msg });
        if (vid) return waSock.sendMessage(jid, { video: buffer, caption: vid.caption || "👁️ Vue unique extraite" }, { quoted: msg });
    }

    if (command === 'play' || command === 'song') {
        if (!textArg) return reply(`❌ Indiquez le titre (ex: \`${p}play Dadju Reine\`)`);
        await reply("🔎 Recherche audio en cours...");
        try {
            const search = await yts(textArg);
            const video = search.videos[0];
            if (!video) return reply("❌ Aucun résultat trouvé.");
            const audioStream = ytdl(video.url, { filter: 'audioonly', quality: 'lowestaudio' });
            const buffer = await streamToBuffer(audioStream);
            return waSock.sendMessage(jid, { audio: buffer, mimetype: 'audio/mp4', ptt: false }, { quoted: msg });
        } catch (e) {
            return reply("⚠️ Erreur lors du téléchargement de l'audio.");
        }
    }

    if (command === 'tr') {
        const targetLang = args[0]?.toLowerCase();
        if (!['fr', 'en', 'pt', 'es', 'ht'].includes(targetLang)) {
            return reply(`❌ Langues : \`fr\`, \`en\`, \`pt\`, \`es\`, \`ht\`.\nEx: \`${p}tr en Bonjour\``);
        }
        const quotedText = quoted?.conversation || quoted?.extendedTextMessage?.text;
        const toTranslate = args.slice(1).join(' ') || quotedText;
        if (!toTranslate) return reply("❌ Écrivez le texte à traduire ou répondez à un message.");
        const translated = await traduireTexte(toTranslate, targetLang);
        return reply(`🌍 *Traduction (${targetLang.toUpperCase()}) :*\n${translated}`);
    }

    if (command === 'calc') {
        if (!textArg) return reply(`❌ Exemple : \`${p}calc (1500 * 3) + 250\``);
        try {
            return reply(`🧮 *Résultat :* ${math.evaluate(textArg)}`);
        } catch (e) {
            return reply("❌ Calcul invalide.");
        }
    }

    if (command === 'meteo') {
        if (!textArg) return reply(`❌ Exemple : \`${p}meteo Pointe-Noire\``);
        try {
            const url = "https://wttr.in" + encodeURIComponent(textArg) + "?format=3&lang=fr";
            const res = await fetch(url);
            return reply(`🌦️ ${await res.text()}`);
        } catch (e) {
            return reply("❌ Ville introuvable.");
        }
    }

    if (command === 'pileouface') return reply(Math.random() < 0.5 ? "🪙 *PILE !*" : "🪙 *FACE !*");

    if (command === 'blague') {
        const blagues = [
            "Pourquoi les plongeurs plongent-ils toujours en arrière et jamais en avant ? Parce que sinon ils tombent dans le bateau !",
            "Que dit une imprimante dans l'eau ? J'ai papier !",
            "Quel est le comble pour un électricien ? De ne pas être au courant !"
        ];
        return reply(`😂 ${blagues[Math.floor(Math.random() * blagues.length)]}`);
    }

    if (command === 'devinette') {
        const devinettes = [
            "❓ *Devinette :* J'ai des villes mais pas de maisons, des montagnes mais pas d'arbres, et de l'eau mais pas de poissons. Qui suis-je ?\n\n_(Réponse : Une carte géographique)_",
            "❓ *Devinette :* Plus on m'enlève de choses, plus je deviens grand. Qui suis-je ?\n\n_(Réponse : Un trou)_"
        ];
        return reply(devinettes[Math.floor(Math.random() * devinettes.length)]);
    }

    if (command === 'quiz') {
        const quizzes = [
            "🧠 *QUIZ :* Quelle est la planète la plus proche du Soleil ?\nA) Vénus\nB) Mercure\nC) Mars\n\n_(Bonne réponse : B - Mercure)_",
            "🧠 *QUIZ :* Combien y a-t-il de continents sur Terre ?\nA) 5\nB) 6\nC) 7\n\n_(Bonne réponse : C - 7)_"
        ];
        return reply(quizzes[Math.floor(Math.random() * quizzes.length)]);
    }
}

module.exports = { handleMediaAndGames };
  
