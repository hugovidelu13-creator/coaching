const API = "https://discord.com/api/v10";
const VER = 1n << 10n, ESCRIBIR = 1n << 11n;
const MOD = 2n | 4n | (1n << 13n) | (1n << 22n) | (1n << 40n);

const ROLES = [
  ["👑 Fundador", 8n, 0xf1c40f], ["⚙️ Administrador", 8n, 0xe74c3c], ["🛡️ Moderador", MOD, 0x3498db],
  ["🎓 Head Coach", 0n, 0x9b59b6], ["📚 Coach", 0n, 0x8e44ad], ["💎 Cliente Premium", 0n, 0x1abc9c],
  ["🥇 Cliente", 0n, 0xe67e22], ["🆓 Prueba", 0n, 0x95a5a6], ["👤 Miembro", 0n, 0],
  ..."🎯 Aim,🧱 Builder,🧠 IGL,⚔️ Fragger,🤝 Support,💻 PC,🎮 PlayStation,🟢 Xbox,📱 Móvil".split(",").map(n => [n, 0n, 0])
];
const STAFF = ["👑 Fundador", "⚙️ Administrador", "🛡️ Moderador", "🎓 Head Coach", "📚 Coach"];
const CLIENTES = ["💎 Cliente Premium", "🥇 Cliente"];

// [categoría, canales de texto, canales de voz]
const ESTRUCTURA = [
  ["📌 INFORMACIÓN", "📢・anuncios,👋・bienvenida,📜・normativa,🎭・elige-tus-roles,❓・información-coaching"],
  ["🌐 COMUNIDAD", "💬・chat-general,🎮・chat-fortnite,🏆・logros-y-rank,🤝・busca-dúo,🎬・clips-y-jugadas,📸・capturas"],
  ["🎓 ACADEMIA", "📚・planes-de-coaching,📝・solicitar-coaching,🔎・diagnóstico,📅・reservar-sesión,📈・progreso"],
  ["📖 RECURSOS", "🎯・aim-y-mecánicas,🧱・build-y-edición,🧠・game-sense,👑・igl-y-liderazgo,⚔️・análisis-de-partidas,💡・consejos-y-tips"],
  ["🎫 SOPORTE", "🎟️・abrir-ticket,❔・preguntas-frecuentes,⭐・valoraciones"],
  ["🔒 CLIENTES", "📂・material-clientes,📊・seguimiento-clientes,📢・avisos-clientes", "🔊・coaching-privado-1,🔊・coaching-privado-2"],
  ["🛡️ STAFF", "💬・staff-chat,👥・gestión-clientes,📅・agenda-coaches,📊・seguimiento-interno", "🔊・reunión-staff"],
  ["🔊 SALAS DE VOZ", "", "🎙️・sala-general,🎮・ranked-1,🎮・ranked-2,🤝・dúos"]
];

const igual = n => n.replace(/\uFE0F/g, "").toLowerCase();
const hex = h => new Uint8Array(h.match(/../g).map(x => parseInt(x, 16)));

async function discord(env, metodo, ruta, cuerpo) {
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: { Authorization: "Bot " + env.DISCORD_TOKEN, "Content-Type": "application/json" },
    body: cuerpo && JSON.stringify(cuerpo)
  });
  if (r.status === 429) throw new Error("Discord pide una pausa. Espera un minuto");
  if (!r.ok) throw new Error(`Discord ${r.status}: ${await r.text()}`);
  return r.json();
}

async function montar(env, guild) {
  // Límite por ejecución: el plan gratis de Cloudflare permite pocas peticiones
  let nuevos = 0;
  const inicio = Date.now();
  const puedo = () => nuevos < 35 && Date.now() - inicio < 20000;
  const g = `/guilds/${guild}`;
  const roles = await discord(env, "GET", g + "/roles");
  const canales = await discord(env, "GET", g + "/channels");
  const id = {};
  try {
    for (const [name, permisos, color] of ROLES) {
      let rol = roles.find(r => igual(r.name) === igual(name));
      if (!rol) {
        if (!puedo()) return pendiente(nuevos);
        rol = await discord(env, "POST", g + "/roles", { name, permissions: String(permisos), color });
        nuevos++;
      }
      id[name] = rol.id;
    }

    const crear = async (name, type, parent_id, extra) => {
      let c = canales.find(c => c.type === type && igual(c.name) === igual(name) && (c.parent_id || null) === parent_id);
      if (!c) {
        if (!puedo()) return null;
        c = await discord(env, "POST", g + "/channels", { name, type, parent_id, ...extra });
        nuevos++;
      }
      return c;
    };
    const permiso = (rid, allow, deny) => ({ id: rid, type: 0, allow: String(allow), deny: String(deny) });

    for (const [categoria, texto, voz = ""] of ESTRUCTURA) {
      let privado = [];
      if (categoria.includes("CLIENTES")) privado = [...STAFF, ...CLIENTES];
      else if (categoria.includes("STAFF")) privado = STAFF;
      const overwrites = privado.length
        ? [permiso(guild, 0n, VER), ...privado.map(n => permiso(id[n], VER, 0n))]
        : [];
      const cat = await crear(categoria, 4, null, { permission_overwrites: overwrites });
      if (!cat) return pendiente(nuevos);
      for (const nombre of texto.split(",").filter(Boolean)) {
        // En INFORMACIÓN solo escribe el staff
        const extra = categoria.includes("INFORMACIÓN")
          ? { permission_overwrites: [permiso(guild, 0n, ESCRIBIR), ...STAFF.map(n => permiso(id[n], ESCRIBIR, 0n))] }
          : {};
        if (!await crear(nombre, 0, cat.id, extra)) return pendiente(nuevos);
      }
      for (const nombre of voz.split(",").filter(Boolean)) {
        if (!await crear(nombre, 2, cat.id)) return pendiente(nuevos);
      }
    }
  } catch (e) {
    return `⚠️ ${e.message}. Creados ahora: ${nuevos}. Vuelve a usar /montar.`;
  }
  return `✅ Servidor completo. Creados ahora: ${nuevos}. Ya puedes echar al bot.`;
}
const pendiente = n => `⏳ Creados ${n}. Falta una parte: vuelve a usar /montar.`;

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);

    if (pathname === "/registrar") {
      try {
        await discord(env, "PUT", `/applications/${env.DISCORD_APP_ID}/commands`, [{
          name: "montar", description: "Crea los roles y canales del servidor",
          default_member_permissions: "8", contexts: [0]
        }]);
        return new Response("Comando /montar registrado");
      } catch (e) {
        return new Response(e.message, { status: 500 });
      }
    }

    if (pathname !== "/discord") return env.ASSETS.fetch(request);
    if (request.method !== "POST") return new Response("Bot activo");

    const cuerpo = await request.text();
    let valido = false;
    try {
      const clave = await crypto.subtle.importKey("raw", hex(env.DISCORD_PUBLIC_KEY), { name: "Ed25519" }, false, ["verify"]);
      valido = await crypto.subtle.verify("Ed25519", clave,
        hex(request.headers.get("x-signature-ed25519")),
        new TextEncoder().encode(request.headers.get("x-signature-timestamp") + cuerpo));
    } catch {}
    if (!valido) return new Response("Firma no válida", { status: 401 });

    const i = JSON.parse(cuerpo);
    if (i.type === 1) return Response.json({ type: 1 });

    const esAdmin = i.guild_id && (BigInt(i.member.permissions) & 8n) === 8n;
    if (!esAdmin) return Response.json({ type: 4, data: { content: "Solo administradores.", flags: 64 } });

    ctx.waitUntil((async () => {
      let content;
      try { content = await montar(env, i.guild_id); }
      catch (e) { content = "⚠️ " + e.message; }
      await fetch(`${API}/webhooks/${i.application_id}/${i.token}/messages/@original`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: content.slice(0, 1900) })
      });
    })());
    return Response.json({ type: 5, data: { flags: 64 } });
  }
};
