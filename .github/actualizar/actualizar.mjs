// Tarea diaria de la web: actualiza datos/directos.js (los cuadros de la portada) y datos/stream.js con la API oficial de Twitch.
// (LoL ya no sale en la web desde el 11/12/2026: no se pide a Riot.)
// La lanza .github/workflows/actualizar.yml cada mañana. Las claves van en los "secrets" del repositorio:
//   RIOT_API_KEY                        → clave personal de Riot (developer.riotgames.com)
//   TWITCH_CLIENT_ID, TWITCH_CLIENT_SECRET → app de Twitch (dev.twitch.tv)
// Si falta una clave o una API falla, esa parte se queda como estaba y la tarea sale en rojo para avisar.
import fs from "node:fs";

const CANAL = "tajochungo";
const ZONA = "Europe/Madrid";
const hoy = fecha(new Date());
let fallos = 0;

function fecha(d) { return new Intl.DateTimeFormat("sv-SE", { timeZone: ZONA }).format(d); } // AAAA-MM-DD en hora de España
function aviso(msg) { console.log("::warning::" + msg); fallos++; }

function leer(ruta, nombre) {
  const s = fs.readFileSync(ruta, "utf8");
  const cabecera = s.slice(0, s.indexOf("var " + nombre));
  return { cabecera, datos: JSON.parse(s.slice(s.indexOf("{"), s.lastIndexOf("}") + 1)) };
}
// Escribe el archivo con el mismo formato de siempre: cada mes y cada cuenta en una línea
function escribir(ruta, nombre, cabecera, datos) {
  const cuerpo = Object.entries(datos).map(([k, v]) => {
    if (Array.isArray(v) && v.length && typeof v[0] === "object")
      return `  ${JSON.stringify(k)}: [\n${v.map((x) => "    " + JSON.stringify(x)).join(",\n")}\n  ]`;
    return `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`;
  }).join(",\n");
  fs.writeFileSync(ruta, `${cabecera}var ${nombre} = {\n${cuerpo}\n};\n`);
}

async function pedir(url, opciones = {}) {
  for (let intento = 1; ; intento++) {
    const r = await fetch(url, opciones);
    if (r.status === 429 && intento < 4) { await new Promise((ok) => setTimeout(ok, 2000 * intento)); continue; }
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`${r.status} en ${url.split("?")[0]}`);
    return r.json();
  }
}

// ---------- League of Legends ----------
async function actualizarLoL() {
  const clave = process.env.RIOT_API_KEY;
  if (!clave) return aviso("Falta RIOT_API_KEY: LoL se queda como estaba.");
  const { cabecera, datos } = leer("datos/lol.js", "LOL_DATOS");
  const h = { headers: { "X-Riot-Token": clave } };
  let version = null;
  for (const c of datos.cuentas) {
    try {
      const acc = await pedir(`https://europe.api.riotgames.com/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(c.nombre)}/${encodeURIComponent(c.tag)}`, h);
      if (!acc) throw new Error("no se encuentra la cuenta");
      const inv = await pedir(`https://euw1.api.riotgames.com/lol/summoner/v4/summoners/by-puuid/${acc.puuid}`, h);
      const ligas = await pedir(`https://euw1.api.riotgames.com/lol/league/v4/entries/by-puuid/${acc.puuid}`, h);
      const solo = (ligas || []).find((l) => l.queueType === "RANKED_SOLO_5x5");
      c.nivel = inv.summonerLevel;
      if (inv.profileIconId !== c.icono || !c.iconoExt) {
        // Icono nuevo: se baja de Riot si aún no está en la web
        const webp = `media/lol/icono-${inv.profileIconId}.webp`, png = `media/lol/icono-${inv.profileIconId}.png`;
        if (fs.existsSync(webp)) c.iconoExt = "webp";
        else {
          if (!fs.existsSync(png)) {
            version = version || (await pedir("https://ddragon.leagueoflegends.com/api/versions.json"))[0];
            const r = await fetch(`https://ddragon.leagueoflegends.com/cdn/${version}/img/profileicon/${inv.profileIconId}.png`);
            if (!r.ok) throw new Error("no se pudo bajar el icono " + inv.profileIconId);
            fs.writeFileSync(png, Buffer.from(await r.arrayBuffer()));
          }
          c.iconoExt = "png";
        }
        c.icono = inv.profileIconId;
      }
      if (solo) Object.assign(c, { liga: solo.tier, division: solo.rank, lp: solo.leaguePoints, victorias: solo.wins, derrotas: solo.losses });
      else Object.assign(c, { liga: null, division: null, lp: 0 });
      console.log(`LoL ${c.nombre}#${c.tag}: ${c.liga || "sin clasificar"} ${c.division || ""} ${c.lp} LP, ${c.victorias}V ${c.derrotas}D, nivel ${c.nivel}`);
    } catch (e) {
      aviso(`LoL ${c.nombre}#${c.tag}: ${e.message}. Se queda como estaba.`);
    }
  }
  datos.actualizado = hoy;
  escribir("datos/lol.js", "LOL_DATOS", cabecera, datos);
}

// ---------- Twitch ----------
// "3h2m10s" → horas
function duracion(t) {
  const m = t.match(/(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/);
  return (+(m[1] || 0)) + (+(m[2] || 0)) / 60 + (+(m[3] || 0)) / 3600;
}
const r1 = (n) => Math.round(n * 10) / 10;

async function actualizarTwitch() {
  const id = process.env.TWITCH_CLIENT_ID, secreto = process.env.TWITCH_CLIENT_SECRET;
  const { cabecera, datos } = leer("datos/stream.js", "STREAM_DATOS");
  const mesHoy = hoy.slice(0, 7);
  const buscarMes = (k) => datos.meses.find((m) => m[0] === k);

  if (!id || !secreto) aviso("Faltan TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET: horas y seguidores de Twitch se quedan como estaban.");
  else {
    try {
      const tok = await pedir(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${secreto}&grant_type=client_credentials`, { method: "POST" });
      const h = { headers: { "Client-Id": id, Authorization: "Bearer " + tok.access_token } };
      const usuario = (await pedir(`https://api.twitch.tv/helix/users?login=${CANAL}`, h)).data[0];

      // Seguidores (Twitch da el total con una app normal)
      const seg = await pedir(`https://api.twitch.tv/helix/channels/followers?broadcaster_id=${usuario.id}&first=1`, h);
      datos.seguidores = seg.total;

      // Directos guardados (VODs): cada directo nuevo suma sus horas a su mes.
      // Se guarda cuánto se contó de cada uno, porque mientras está en directo la duración va creciendo.
      const vids = (await pedir(`https://api.twitch.tv/helix/videos?user_id=${usuario.id}&type=archive&first=100`, h)).data;
      const contados = new Map(datos.vods.map((v) => [v[0], v]));
      const diasConDirecto = new Set(datos.vods.map((v) => v[1]));
      for (const v of vids.reverse()) {
        const dia = fecha(new Date(v.created_at));
        if (dia <= datos.base) continue; // eso ya venía en los datos de TwitchTracker
        const horas = duracion(v.duration), previo = contados.get(v.id), sumar = horas - (previo ? previo[2] : 0);
        if (sumar < 0.01) continue;
        const k = dia.slice(0, 7);
        let mes = buscarMes(k);
        if (!mes) { mes = [k, 0, 0, 0, datos.seguidores, 0]; datos.meses.push(mes); datos.meses.sort((a, b) => a[0].localeCompare(b[0])); }
        mes[1] = r1(mes[1] + sumar);
        if (!diasConDirecto.has(dia)) { datos.dias++; diasConDirecto.add(dia); }
        if (previo) previo[2] = r1(horas); else { const nuevo = [v.id, dia, r1(horas)]; datos.vods.push(nuevo); contados.set(v.id, nuevo); }
        console.log(`Twitch: directo del ${dia} → +${r1(sumar)} h en ${k}`);
      }
      datos.vods = datos.vods.slice(-300);

      // Cuadros de la portada: horas de cada día según los directos guardados (Twitch guarda las últimas semanas)
      const dir = leer("datos/directos.js", "DIRECTOS"), porDia = {};
      for (const v of vids) { const dia = fecha(new Date(v.created_at)); porDia[dia] = (porDia[dia] || 0) + duracion(v.duration); }
      for (const [dia, h] of Object.entries(porDia)) { dir.datos.dias[dia] = r1(h); console.log(`Cuadros: ${dia} → ${r1(h)} h`); }
      dir.datos.dias = Object.fromEntries(Object.entries(dir.datos.dias).sort((a, b) => b[0].localeCompare(a[0])));
      dir.datos.actualizado = hoy;
      fs.writeFileSync("datos/directos.js", dir.cabecera + "var DIRECTOS = {\n  \"actualizado\": " + JSON.stringify(hoy) + ",\n  \"dias\": {\n" +
        Object.entries(dir.datos.dias).map(([k, v]) => `    "${k}": ${v}`).join(",\n") + "\n  }\n};\n");

      // Seguidores del mes en curso (si ese mes hubo directo, tiene su fila)
      const actual = buscarMes(mesHoy);
      if (actual) {
        const i = datos.meses.indexOf(actual), anterior = datos.meses[i - 1];
        actual[4] = datos.seguidores;
        actual[5] = anterior ? datos.seguidores - anterior[4] : 0;
      }
      console.log(`Twitch: ${datos.seguidores} seguidores, ${datos.dias} días en directo`);
    } catch (e) {
      aviso("Twitch: " + e.message + ". Se queda como estaba.");
    }
  }

  // Media y pico de espectadores: TwitchTracker solo los da de los últimos 30 días,
  // así que el día 1 se apuntan al mes que acaba de terminar (que es justo esa ventana).
  if (hoy.slice(8) === "01") {
    try {
      const tt = await pedir(`https://twitchtracker.com/api/channels/summary/${CANAL}`, { headers: { "User-Agent": "tajochungo.com" } });
      const d = new Date(hoy + "T12:00:00Z"); d.setUTCDate(0);
      const mesPasado = buscarMes(d.toISOString().slice(0, 7));
      if (tt && mesPasado && !mesPasado[2]) { mesPasado[2] = tt.avg_viewers; mesPasado[3] = tt.max_viewers; console.log(`TwitchTracker: ${mesPasado[0]} media ${tt.avg_viewers}, pico ${tt.max_viewers}`); }
    } catch (e) {
      aviso("TwitchTracker: " + e.message);
    }
  }

  datos.actualizado = hoy;
  escribir("datos/stream.js", "STREAM_DATOS", cabecera, datos);
}

await actualizarTwitch();
if (fallos) process.exitCode = 1;
