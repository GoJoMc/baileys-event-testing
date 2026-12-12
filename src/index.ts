import makeWASocket, {
  Browsers,
  useSqliteAuthState,
  DisconnectReason,
} from "baileys";
import type { Boom } from "@hapi/boom";
import pino from "pino";
import fs from "fs";

import { join } from "path";

const dbDir = join(import.meta.dirname, "database");
const dbPath = join(dbDir, "session.db");

const number = "nomorlu";

async function main() {
  fs.mkdirSync(dbDir, { recursive: true });

  const dbAda = fs.existsSync(dbPath);
  console.log(
    dbAda
      ? `database ada: ${dbPath} (${fs.statSync(dbPath).size} byte)`
      : "database belum ada, bakal dibuat baru (perlu pairing)",
  );

  const { state, saveCreds, close } = await useSqliteAuthState({ dbPath });

  const conn = makeWASocket({
    auth: state,
    browser: Browsers.macOS("Chrome"),
    logger: pino({ level: "fatal" }),
  });

  let pairingRequested = false;

  conn.ev.on(
    "connection.update",
    async ({ connection, lastDisconnect, qr }) => {
      // qr keluar berkali-kali, jadi pakai flag biar cuma minta sekali
      if (qr && !conn.authState.creds.registered && !pairingRequested) {
        pairingRequested = true;
        try {
          const code = await conn.requestPairingCode(number);
          console.log("Pairing code:", code);
        } catch (err) {
          console.error("Gagal minta pairing code:", err);
          pairingRequested = false;
        }
      }

      if (connection === "close") {
        const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
        const shouldReconnect = statusCode !== DisconnectReason.loggedOut;
        console.log(
          "connection closed:",
          lastDisconnect?.error,
          "| reconnect:",
          shouldReconnect,
        );
        close(); // tutup handle sqlite yang lama
        if (shouldReconnect) main().catch(console.error);
      } else if (connection === "open") {
        console.log("opened connection");
      }
    },
  );

  //untuk message yang masuk
  conn.ev.on("messages.upsert", async (update) => {
    console.log("MESSAGES UPSERT - ", update);

    const msg = update.messages[0];
    const text =
      msg?.message?.conversation ??
      msg?.message?.extendedTextMessage?.text ??
      msg;

    if (typeof text === "string" && text === "tes") {
      await conn.presenceSubscribe(msg?.key.remoteJid!);
    }
  });

  //untuk message yang udah ada terus ada perubahan kayak di edit
  conn.ev.on("messages.update", (update) => {
    console.log("MESSAGES UPDATE - ", update);
  });

  //untuk message yang diberikan reaksi
  conn.ev.on("messages.reaction", (update) => {
    console.log("MESSAGES REACTION - ", update);
  });

  //untuk message dari bot yang hapus untuk saya
  conn.ev.on("messages.delete", (update) => {
    console.log("MESSAGES DELETE - ", update);
  });

  //untuk media message yang udah 404 dan minta lagi
  conn.ev.on("messages.media-update", (update) => {
    console.log("MESSAGES MEDIA-UPDATE - ", update);
  });

  //untuk melihat batasan chat dinomor baru
  conn.ev.on("message-capping.update", (update) => {
    console.log("MESSAGE CAPPING-UPDATE - ", update);
  });

  //untuk info message yang lihat siapa yang membaca atau membiarkan yaaa kayak info di wa gituu loh
  conn.ev.on("message-receipt.update", (update) => {
    console.log("MESSAGE RECEIPT-UPDATE - ", update);
  });

  //untuk ngedapetin message yang lama
  conn.ev.on("messaging-history.set", (update) => {
    console.log(" MESSAGING HISTORY-SET - Ada Di JSON FILE");
    fs.writeFileSync("history.json", JSON.stringify(update, null, 2));
  });

  //untuk ngeliat status messaging-history.set
  conn.ev.on("messaging-history.status", (update) => {
    console.log("MESSAGING HISTORY-STATUS - ", update);
  });

  //untuk chat yang dihapus
  conn.ev.on("chats.delete", (update) => {
    console.log("CHATS DELETE - ", update);
  });

  //untuk chats yang baru aja di lock/kunci
  conn.ev.on("chats.lock", (update) => {
    console.log("CHATS LOCK - ", update);
  });

  //untuk chats yang update yaaa sama kayak message update lah tapi ini chats
  conn.ev.on("chats.update", (update) => {
    console.log("CHATS UPDATE - ", update);
  });

  //untuk chats baru
  conn.ev.on("chats.upsert", (update) => {
    console.log("CHATS UPSERT - ", update);
  });

  //sama kayak *.update lainnya
  conn.ev.on("contacts.update", (update) => {
    console.log("CONTACTS UPDATE - ", update);
  });

  //sama kayak *.upsert lainnya
  conn.ev.on("contacts.upsert", (update) => {
    console.log("CONTACTS UPSERT - ", update);
  });

  //sama kayak *.update lainnya
  conn.ev.on("groups.update", (update) => {
    console.log("GROUPS UPDATE - ", update);
  });

  //sama kayak *.upsert lainnya
  conn.ev.on("groups.upsert", (update) => {
    console.log("GROUPS UPSERT - ", update);
  });

  //member grup: masuk, keluar, dikick, jadi admin, dicopot admin, atau modify
  //action: "add" | "remove" | "promote" | "demote" | "modify"
  conn.ev.on("group-participants.update", (update) => {
    console.log("GROUP PARTICIPANTS-UPDATE - ", update);
  });

  //ada yang minta gabung ke grup yang pakai persetujuan admin
  //action: "created" | "revoked" | "rejected"
  //method: "invite_link" | "linked_group_join" | "non_admin_add"
  conn.ev.on("group.join-request", (update) => {
    console.log("GROUP JOIN-REQUEST - ", update);
    // field: id, action, method, participant, participantPn,
    //        author, authorPn, authorUsername
  });

  //label/tag member di grup berubah (label kosong '' = tag dihapus)
  conn.ev.on("group.member-tag.update", (update) => {
    console.log("GROUP MEMBER-TAG-UPDATE - ", update);
    // field: groupId, participant, participantAlt, label, messageTimestamp
  });

  //daftar nomor yang diblokir (isi lengkap), biasanya muncul sekali pas konek
  conn.ev.on("blocklist.set", (update) => {
    console.log("BLOCKLIST SET - ", update);
    // blocklist: string[] (JID yang lagi diblokir)
  });

  //INI KEKNYA KAGA WORK DEH DI BAILEYS 7.2.1, GW MALES DOWNGRADE VERSI
  //ada yang baru diblokir atau di-unblock
  conn.ev.on("blocklist.update", (update) => {
    console.log("BLOCKLIST UPDATE - ", update);
    // type: "add" (diblokir) | "remove" (di-unblock)
    // blocklist: string[] (JID yang kena)
  });

  //label dibuat, diedit, atau dihapus (daftar label-nya sendiri)
  conn.ev.on("labels.edit", (update) => {
    console.log("LABELS EDIT - ", update);
    // update: objek Label (isinya nggak dirinci di docs)
  });

  //label dipasang/dicopot dari chat atau pesan
  conn.ev.on("labels.association", (update) => {
    console.log("LABELS ASSOCIATION - ", update);
    // update.type: "add" | "remove"
    // update.association: LabelAssociation (chat/pesan mana yang kena label)
  });

  //buat telpon yang masuk
  conn.ev.on("call", (update) => {
    console.log("CALL - ", update);
  });

  //untuk log perubahan disettings nomor bot lu
  conn.ev.on("settings.update", (update) => {
    console.log("SETTINGS UPDATE - ", update);
  });

  //untuk info status nomor, kayak lagi ngetik/online
  conn.ev.on("presence.update", (update) => {
    console.log("PRESENCE UPDATE - ", update);
    // update.id: JID chat (kontak atau grup)
    // update.presences: { [jidPeserta]: { lastKnownPresence, lastSeen? } }
  });

  //untuk pasangan pn dan lid yang baru ketemu
  conn.ev.on("lid-mapping.update", (update) => {
    console.log("LID MAPPING UPDATE - ", update);
    // update.lid: "1234...@lid"
    // update.pn:  "62812...@s.whatsapp.net"
  });

  //UNTUK NEWSLETTER* DIVERSI 7.2.1 ITU GW TES KAGA ADA YANG RESPON, YAA KEMUNGKINAN GW SALAH ATAU GIMANA GW GTW, GW UDH CAPE JING NULIS KODENYAAAAA

  //jumlah tayangan (views) sebuah postingan saluran
  conn.ev.on("newsletter.view", (update) => {
    console.log("NEWSLETTER VIEW - ", update);
    // update.id: JID saluran
    // update.server_id: ID postingan
    // update.count: jumlah view
  });

  //reaksi di postingan saluran
  conn.ev.on("newsletter.reaction", (update) => {
    console.log("NEWSLETTER REACTION - ", update);
    // update.id: JID saluran
    // update.server_id: ID postingan
    // update.reaction.code: emoji (opsional)
    // update.reaction.count: jumlah reaksi (opsional)
    // update.reaction.removed: true kalau reaksi dicabut (opsional)
  });

  //pengaturan saluran berubah (nama, deskripsi, foto)
  conn.ev.on("newsletter-settings.update", (update) => {
    console.log("NEWSLETTER SETTINGS-UPDATE - ", update);
    // update.id: JID saluran
    // update.update: any (docs nggak ngerinci isinya)
  });

  //anggota/admin saluran berubah
  conn.ev.on("newsletter-participants.update", (update) => {
    console.log("NEWSLETTER PARTICIPANTS-UPDATE - ", update);
    // update.id: JID saluran
    // update.action: string
    // update.author: yang melakukan
    // update.user: yang kena aksi
    // update.new_role: string (role barunya)
  });

  conn.ev.on("creds.update", saveCreds);
}

main().catch(console.error);
